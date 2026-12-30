import { describe, expect, it } from 'vitest';
import { buildScript, scriptQuestion } from './write-script';

const answer = {
  possible: true,
  explanation: 'Reads the firewall profiles.',
  ports: [] as number[],
  test: `$result = 'pass'`,
};

describe('asking for a script', () => {
  it('sends the control and the check, with the rules for its method', () => {
    const { prompt, instructions } = scriptQuestion(
      { controlId: 1, name: 'Firewall is on', description: 'Pass: all on.', runner: 'winrm' },
      { code: 'CO 4.1', title: 'Malware' },
    );
    expect(prompt).toBe(
      'ADHICS control: CO 4.1 Malware\nCheck: Firewall is on\nDescription: Pass: all on.',
    );
    expect(instructions).toContain('This is a Windows check.');
  });
});

describe('the script from an answer', () => {
  it('runs a Windows test on the device', () => {
    const { body, explanation } = buildScript(answer, 'winrm', 'CO 4.1');
    expect(body).toMatch(/^Invoke-Command -ComputerName \{\{ComputerName\}\}/);
    expect(body).toContain(answer.test);
    expect(body).toContain(`controlId = 'CO 4.1'`);
    expect(explanation).toBe('Reads the firewall profiles.');
  });

  it('scans the listed ports for a network test', () => {
    const { body } = buildScript({ ...answer, ports: [80, 443] }, 'nmap', 'CO 12.1');
    expect(body).toContain('nmap -n -p 80,443 -oX - {{ComputerName}}');
    expect(body).not.toContain('Invoke-Command');
  });

  it('gives the reason when the check is not possible', () => {
    expect(() => buildScript({ ...answer, possible: false }, 'winrm', 'CO 4.1')).toThrow(
      'The AI could not write this check: Reads the firewall profiles.',
    );
  });

  it.each([
    [null, 'winrm'],
    [{ ...answer, test: ' ' }, 'winrm'],
    [{ ...answer, ports: ['80; whoami'] }, 'nmap'],
    [{ ...answer, ports: [70000] }, 'nmap'],
    [answer, 'nmap'],
  ] as const)('refuses an answer it cannot use: %j', (value, runner) => {
    expect(() => buildScript(value, runner, 'CO 4.1')).toThrow('did not return a usable script');
  });
});
