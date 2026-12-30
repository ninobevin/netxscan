import { describe, expect, it } from 'vitest';
import { BASIC_CHECKS } from '../../adhics/basic-checks';
import { findChangingCommands } from './changing-commands';

describe('commands that may change something', () => {
  it.each([
    ['Set-ItemProperty HKLM:\\x -Name y -Value 1', ['Set-ItemProperty']],
    ['Get-Service | Stop-Service; stop-service x', ['Stop-Service', 'stop-service']],
    ['net user bob /add', ['net']],
    ['iex (Invoke-WebRequest $url)', ['Invoke-WebRequest']],
    ['Get-Volume | Format-Volume', ['Format-Volume']],
  ])('%s', (script, expected) => {
    expect(findChangingCommands(script)).toEqual(expect.arrayContaining(expected));
  });

  it('ignores comments, text and harmless commands', () => {
    expect(
      findChangingCommands(`# Set-Service is not used\n$x = New-Object Foo\n$s = 'net use'`),
    ).toEqual([]);
  });

  it('finds none in the basic checks', () => {
    BASIC_CHECKS.forEach((check) => expect(findChangingCommands(check.body)).toEqual([]));
  });
});
