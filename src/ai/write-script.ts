import { nmapScript, winrmScript } from '../adhics/basic-checks/script-wrapper';
import type { ScriptRequest, WrittenScript } from '../shared/ai-types';
import type { AiQuestion } from './ask-ai';

const SCHEMA = {
  type: 'object',
  properties: {
    possible: {
      type: 'boolean',
      description: 'False when this kind of check cannot answer the question.',
    },
    explanation: {
      type: 'string',
      description:
        'For an administrator who does not write PowerShell: what the script reads, when it passes and when it fails. If it is not possible, why. At most 4 short sentences.',
    },
    ports: {
      type: 'array',
      items: { type: 'integer' },
      description: 'TCP ports to scan, for a network check. Empty for a Windows check.',
    },
    test: { type: 'string', description: 'The PowerShell test. Empty when it is not possible.' },
  },
  required: ['possible', 'explanation', 'ports', 'test'],
  additionalProperties: false,
};

const RULES = `You write PowerShell tests for NetXScan, an app that checks the devices of a clinic against the ADHICS security standard. An administrator reads your test before it is saved, and the app then runs it on many devices.

The app puts your test inside its own script. That script already declares $result, $summary and $evidence, catches errors and prints the JSON answer. Your test must:
- Set $result to 'pass' or 'fail', and $summary to one short plain sentence that says what was found.
- Add what it read to $evidence, as 'name=value' strings.
- throw when it cannot find out, such as when a setting can't be read. Never guess Pass or Fail. A setting that is missing counts as its Windows default, if you are sure of that default.
- Only read. Never change a setting, file, service, account or registry value, install anything, download anything or contact another computer.
- Work in Windows PowerShell 5.1 with what is built into Windows, without asking for input or credentials.
- Not print anything, call exit or return, or use Invoke-Command.
- Be short and easy to read, with a comment where a reader needs one.

If the description does not say what counts as a pass, choose the usual secure setting and say so in the explanation. If the check can't be done this way, set possible to false.`;

const METHOD_RULES: Record<ScriptRequest['runner'], string> = {
  winrm: 'This is a Windows check. The test runs as an administrator on the Windows PC itself.',
  nmap: `This is a network check. The app runs a TCP port scan of the device with nmap from its own PC, for the ports you list. The test then runs on that PC and can use only $open, an array of the open port numbers as strings, and $scan, the nmap XML document. It must not start nmap or connect to the device.`,
};

type ScriptControl = { code: string; title: string };

type Answer = { possible: boolean; explanation: string; ports: number[]; test: string };

export function scriptQuestion(
  request: ScriptRequest,
  control: ScriptControl,
): Omit<AiQuestion, 'signal'> {
  return {
    instructions: `${RULES}\n\n${METHOD_RULES[request.runner]}`,
    prompt: [
      `ADHICS control: ${control.code} ${control.title}`,
      `Check: ${request.name}`,
      `Description: ${request.description}`,
    ].join('\n'),
    schema: SCHEMA,
  };
}

function isAnswer(value: unknown): value is Answer {
  const answer = value as Partial<Answer> | null;
  return (
    typeof answer?.possible === 'boolean' &&
    typeof answer.explanation === 'string' &&
    typeof answer.test === 'string' &&
    Array.isArray(answer.ports) &&
    answer.ports.every((port) => Number.isInteger(port) && port > 0 && port < 65536)
  );
}

/** Puts the AI's test in the same script as the basic checks, so every script answers alike. */
export function buildScript(
  answer: unknown,
  runner: ScriptRequest['runner'],
  controlCode: string,
): WrittenScript {
  if (!isAnswer(answer)) {
    throw new Error('The AI did not return a usable script. Try again.');
  }
  const { possible, explanation, ports, test } = answer;
  if (!possible) {
    throw new Error(`The AI could not write this check: ${explanation}`);
  }
  if (!test.trim() || (runner === 'nmap' && ports.length === 0)) {
    throw new Error('The AI did not return a usable script. Try again.');
  }
  const body =
    runner === 'nmap' ? nmapScript(controlCode, ports, test) : winrmScript(controlCode, test);
  return { body, explanation: explanation.trim() };
}
