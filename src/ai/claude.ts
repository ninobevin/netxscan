import Anthropic from '@anthropic-ai/sdk';
import type { AiAccount, AiFile, AiQuestion } from './ask-ai';

const MAX_TOKENS = 32000;

function connect(apiKey: string): Anthropic {
  // Without authToken: null, the SDK would also read a token from the computer's environment.
  return new Anthropic({ apiKey, authToken: null });
}

/** Turns an SDK error into a message for the user. The most specific errors come first. */
function readableError(error: unknown): unknown {
  if (error instanceof Anthropic.AuthenticationError) {
    return new Error('Claude did not accept the API key. Check it in Settings.');
  }
  if (error instanceof Anthropic.PermissionDeniedError) {
    return new Error('This API key is not allowed to use the chosen Claude model.');
  }
  if (error instanceof Anthropic.NotFoundError) {
    return new Error('The chosen Claude model is not available for this API key.');
  }
  if (error instanceof Anthropic.RateLimitError) {
    return new Error('Claude is limiting requests for this API key. Try again in a few minutes.');
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return new Error('Claude could not be reached. Check the internet connection.');
  }
  if (error instanceof Anthropic.APIError) {
    return new Error(`Claude could not answer: ${error.message}`);
  }
  return error;
}

function fileBlocks({ kind, name, data }: AiFile): Anthropic.Beta.BetaContentBlockParam[] {
  switch (kind) {
    case 'pdf':
      return [
        {
          type: 'document',
          title: name,
          source: { type: 'base64', media_type: 'application/pdf', data },
        },
      ];
    case 'text':
      return [
        {
          type: 'document',
          title: name,
          source: { type: 'text', media_type: 'text/plain', data },
        },
      ];
    case 'image':
      return [
        { type: 'text', text: `Image: ${name}` },
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } },
      ];
  }
}

/** Looks up the model, which costs nothing. */
export async function checkClaudeKey({ apiKey, model }: AiAccount): Promise<void> {
  try {
    await connect(apiKey).models.retrieve(model, {}, { timeout: 20_000, maxRetries: 0 });
  } catch (error) {
    throw readableError(error);
  }
}

export async function askClaude(
  { apiKey, model }: AiAccount,
  { instructions, prompt, schema, files = [], signal }: AiQuestion,
): Promise<unknown> {
  let message;
  try {
    message = await connect(apiKey)
      .beta.messages.stream(
        {
          model,
          max_tokens: MAX_TOKENS,
          system: instructions,
          messages: [
            {
              role: 'user',
              content: [...files.flatMap(fileBlocks), { type: 'text', text: prompt }],
            },
          ],
          output_config: { effort: 'high', format: { type: 'json_schema', schema } },
          // Security scripts can be declined by mistake. Another Claude model then answers.
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
        },
        { signal },
      )
      .finalMessage();
  } catch (error) {
    throw readableError(error);
  }

  if (message.stop_reason === 'refusal') {
    throw new Error('Claude declined this request. Change it and try again, or do it by hand.');
  }
  const answer = message.content.findLast((block) => block.type === 'text');
  if (message.stop_reason !== 'end_turn' || !answer) {
    throw new Error('Claude did not finish its answer. Try again.');
  }
  return JSON.parse(answer.text);
}
