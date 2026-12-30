/** PowerShell verbs, and Windows programs, that usually change something. */
const CHANGING =
  /\b(?:(?:Set|Remove|Clear|Disable|Enable|Start|Stop|Restart|Install|Uninstall|New|Rename|Move|Copy|Reset|Register|Unregister|Add|Out|Export|Grant|Revoke|Update|Suspend)-[A-Za-z]+|Format-Volume|Invoke-(?:WebRequest|RestMethod|Expression|Item|CimMethod|WmiMethod)|(?:reg|sc|net|netsh|bcdedit|schtasks|shutdown|curl|certutil|del|rmdir|iex|iwr)(?:\.exe)?(?=\s+[/a-z-]))/gi;

/** Verbs above that only work inside the script. */
const HARMLESS =
  /^(?:New-(?:Object|TimeSpan)|Add-Member|Out-(?:String|Null)|Set-(?:StrictMode|Variable))$/i;

/** Points the reader at commands to look at. It can miss some, so it never replaces reading. */
export function findChangingCommands(script: string): string[] {
  const code = script.replace(/^\s*#.*$/gm, '').replace(/'[^'\n]*'/g, "''");
  const found = [...code.matchAll(CHANGING)].map(([command]) => command);
  return [...new Set(found)].filter((command) => !HARMLESS.test(command));
}
