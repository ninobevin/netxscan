import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { askClaude, checkClaudeKey } from './claude';

const account = { apiKey: 'sk-test', model: 'claude-opus-5-6' };

/** Stands in for the Claude API. */
let respond: (response: http.ServerResponse) => void;
let request: { headers: http.IncomingHttpHeaders; body: string };
let server: http.Server;

beforeEach(async () => {
  server = http.createServer(async (incoming, response) => {
    let body = '';
    for await (const chunk of incoming) {
      body += chunk;
    }
    request = { headers: incoming.headers, body };
    respond(response);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  vi.stubEnv('ANTHROPIC_BASE_URL', `http://127.0.0.1:${port}`);
});

afterEach(() => {
  vi.unstubAllEnvs();
  server.closeAllConnections();
  server.close();
});

function failWith(status: number): void {
  respond = (response) => {
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end('{"type":"error","error":{"type":"some_error","message":"No."}}');
  };
}

function answerWith(text: string, stopReason: string): void {
  const events = [
    {
      type: 'message_start',
      message: {
        id: 'msg_1',
        type: 'message',
        role: 'assistant',
        model: account.model,
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 1, output_tokens: 1 },
      },
    },
    { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } },
    { type: 'content_block_stop', index: 0 },
    {
      type: 'message_delta',
      delta: { stop_reason: stopReason, stop_sequence: null },
      usage: { output_tokens: 1 },
    },
    { type: 'message_stop' },
  ];
  respond = (response) => {
    response.writeHead(200, { 'content-type': 'text/event-stream' });
    events.forEach((event) =>
      response.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`),
    );
    response.end();
  };
}

function ask(signal = new AbortController().signal) {
  return askClaude(account, {
    instructions: 'Rules',
    prompt: 'Question',
    schema: { type: 'object' },
    files: [
      { kind: 'pdf', name: 'a', data: 'YQ==' },
      { kind: 'text', name: 'b', data: 'Text' },
      { kind: 'image', name: 'c', data: 'Yw==' },
    ],
    signal,
  });
}

describe('asking Claude', () => {
  it('sends the files and the question with the key and returns the JSON answer', async () => {
    answerWith('{"possible":true}', 'end_turn');
    await expect(ask()).resolves.toEqual({ possible: true });
    expect(request.headers.authorization).toBe('Bearer sk-test');
    expect(JSON.parse(request.body)).toMatchObject({
      model: 'claude-opus-5-6',
      system: 'Rules',
      messages: [
        {
          role: 'user',
          content: [
            { type: 'document', title: 'a', source: { type: 'base64', data: 'YQ==' } },
            { type: 'document', title: 'b', source: { type: 'text', data: 'Text' } },
            { type: 'text', text: 'Image: c' },
            { type: 'image', source: { media_type: 'image/jpeg', data: 'Yw==' } },
            { type: 'text', text: 'Question' },
          ],
        },
      ],
    });
  });

  it.each([
    ['refusal', 'Claude declined this request.'],
    ['max_tokens', 'Claude did not finish its answer.'],
    ['schema_enforcement_failed', 'Claude did not finish its answer.'],
  ])('does not use an answer that stopped with %s', async (stopReason, message) => {
    answerWith('{"possible":', stopReason);
    await expect(ask()).rejects.toThrow(message);
  });

  it('stops when it is cancelled', async () => {
    respond = () => undefined;
    await expect(ask(AbortSignal.timeout(100))).rejects.toThrow();
  });
});

describe('checking a key', () => {
  it('accepts a key that can use the model', async () => {
    respond = (response) => {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end('{"type":"model","id":"claude-opus-5-6"}');
    };
    await expect(checkClaudeKey(account)).resolves.toBeUndefined();
  });

  it.each([
    [401, 'did not accept the API key'],
    [403, 'not allowed'],
    [404, 'not available'],
    [429, 'limiting requests'],
    [500, 'could not answer'],
  ])('explains status %i', async (status, message) => {
    failWith(status);
    await expect(checkClaudeKey(account)).rejects.toThrow(message);
  });

  it('explains when Claude cannot be reached', async () => {
    vi.stubEnv('ANTHROPIC_BASE_URL', 'http://127.0.0.1:1');
    await expect(checkClaudeKey(account)).rejects.toThrow('could not be reached');
  });
});
