import { winrmScript } from './script-wrapper';
import { WINDOWS_PCS, type BasicCheck } from './types';

type WindowsCheck = Omit<BasicCheck, 'runner' | 'body' | 'deviceTypes'> & {
  /** PowerShell that only reads settings, then sets $result, $summary and $evidence. */
  test: string;
};

const CHECKS: WindowsCheck[] = [
  {
    controlCode: 'AC 2.2',
    name: 'Only approved accounts are administrators',
    description:
      'Pass: the Administrators group holds only the built-in Administrator, Domain Admins and the accounts listed in $approved. Add your approved accounts to that list first.\nBy hand: Computer Management > Local Users and Groups > Groups > Administrators.',
    severity: 'high',
    test: String.raw`
# Add approved accounts here, such as 'CLINIC\it.support'
$approved = @()
$members = @(Get-LocalGroupMember -SID 'S-1-5-32-544')
$evidence += $members | ForEach-Object { 'administrator=' + $_.Name }
$extra = @($members | Where-Object {
  "$($_.SID)" -notlike 'S-1-5-21-*-500' -and "$($_.SID)" -notlike 'S-1-5-21-*-512' -and $_.Name -notin $approved
})
if ($extra.Count -eq 0) {
  $result = 'pass'
  $summary = 'Only approved accounts are administrators.'
} else {
  $result = 'fail'
  $summary = 'Not on the approved list: ' + ($extra.Name -join ', ') + '.'
}`,
  },
  {
    controlCode: 'AC 2.3',
    name: 'Password rules meet ADHICS',
    description:
      'Pass: Group Policy requires at least 12 characters, complex passwords, a change after a set time, and blocks the last 3 passwords.\nBy hand: run rsop.msc, then Windows Settings > Security Settings > Account Policies > Password Policy.',
    severity: 'high',
    test: String.raw`
$numbers = @(Get-CimInstance -Namespace root\rsop\computer -ClassName RSOP_SecuritySettingNumeric | Where-Object { $_.Precedence -eq 1 })
$switches = @(Get-CimInstance -Namespace root\rsop\computer -ClassName RSOP_SecuritySettingBoolean | Where-Object { $_.Precedence -eq 1 })
if ($numbers.Count + $switches.Count -eq 0) {
  throw 'No Group Policy security settings were found on this device.'
}
$length = ($numbers | Where-Object { $_.KeyName -eq 'MinimumPasswordLength' }).Setting
$history = ($numbers | Where-Object { $_.KeyName -eq 'PasswordHistorySize' }).Setting
$maxAge = ($numbers | Where-Object { $_.KeyName -eq 'MaximumPasswordAge' }).Setting
$complex = ($switches | Where-Object { $_.KeyName -eq 'PasswordComplexity' }).Setting
$evidence += "minimumLength=$length", "history=$history", "maximumAgeDays=$maxAge", "complexity=$complex"
$problems = @()
if (-not ($length -ge 12)) { $problems += 'fewer than 12 characters allowed' }
if (-not $complex) { $problems += 'complexity not required' }
if (-not ($history -ge 3)) { $problems += 'last 3 passwords not blocked' }
if (-not ($maxAge -ge 1)) { $problems += 'passwords never expire' }
if ($problems.Count -eq 0) {
  $result = 'pass'
  $summary = 'The password rules meet ADHICS.'
} else {
  $result = 'fail'
  $summary = 'Password rules: ' + ($problems -join ', ') + '.'
}`,
  },
  {
    controlCode: 'AC 2.3',
    name: 'Account locks after failed sign-ins',
    description:
      'Pass: Group Policy locks an account after 5 failed attempts or fewer.\nBy hand: run rsop.msc, then Windows Settings > Security Settings > Account Policies > Account Lockout Policy.',
    severity: 'high',
    test: String.raw`
$maxAttempts = 5
$numbers = @(Get-CimInstance -Namespace root\rsop\computer -ClassName RSOP_SecuritySettingNumeric | Where-Object { $_.Precedence -eq 1 })
if ($numbers.Count -eq 0) {
  throw 'No Group Policy security settings were found on this device.'
}
$attempts = ($numbers | Where-Object { $_.KeyName -eq 'LockoutBadCount' }).Setting
$evidence += "lockoutThreshold=$attempts"
if ($attempts -ge 1 -and $attempts -le $maxAttempts) {
  $result = 'pass'
  $summary = "Accounts lock after $attempts failed attempts."
} else {
  $result = 'fail'
  $summary = $(if ($attempts -ge 1) { "Accounts lock only after $attempts failed attempts." } else { 'Accounts never lock.' })
}`,
  },
  {
    controlCode: 'AC 3.1',
    name: 'Removable drives are blocked or encrypted',
    description:
      'Pass: a policy blocks USB drives, or allows writing only to drives protected by BitLocker.\nBy hand: plug in an unencrypted USB drive and try to copy a test file to it. It should be refused.',
    severity: 'medium',
    test: String.raw`
$storage = 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\RemovableStorageDevices'
$disks = $storage + '\{53f5630d-b6bf-11d0-94f2-00a0c91efb8b}'
$denyAll = (Get-ItemProperty -Path $storage -ErrorAction SilentlyContinue).Deny_All
$denyWrite = (Get-ItemProperty -Path $disks -ErrorAction SilentlyContinue).Deny_Write
$bitLockerOnly = (Get-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Policies\Microsoft\FVE' -ErrorAction SilentlyContinue).RDVDenyWriteAccess
$usbDriver = (Get-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Services\USBSTOR' -ErrorAction SilentlyContinue).Start
$evidence += "Deny_All=$denyAll", "Deny_Write=$denyWrite", "RDVDenyWriteAccess=$bitLockerOnly", "USBSTOR.Start=$usbDriver"
if ($denyAll -eq 1 -or $denyWrite -eq 1 -or $usbDriver -eq 4) {
  $result = 'pass'
  $summary = 'Copying to removable drives is blocked.'
} elseif ($bitLockerOnly -eq 1) {
  $result = 'pass'
  $summary = 'Only removable drives protected by BitLocker can be written to.'
} else {
  $result = 'fail'
  $summary = 'Files can be copied to an unencrypted removable drive.'
}`,
  },
  {
    controlCode: 'AC 5.1',
    name: 'Remote Desktop is off or secure',
    description:
      'Pass: Remote Desktop is off, or needs Network Level Authentication over TLS.\nBy hand: Settings > System > Remote Desktop.',
    severity: 'high',
    test: String.raw`
$namespace = 'root\cimv2\TerminalServices'
$allowed = (Get-CimInstance -Namespace $namespace -ClassName Win32_TerminalServiceSetting).AllowTSConnections
$evidence += "AllowTSConnections=$allowed"
if ($allowed -eq 0) {
  $result = 'pass'
  $summary = 'Remote Desktop is off.'
} else {
  $listeners = @(Get-CimInstance -Namespace $namespace -ClassName Win32_TSGeneralSetting)
  if ($listeners.Count -eq 0) { throw 'The Remote Desktop settings could not be read.' }
  $evidence += $listeners | ForEach-Object { "$($_.TerminalName): UserAuthenticationRequired=$($_.UserAuthenticationRequired), SecurityLayer=$($_.SecurityLayer)" }
  $weak = @($listeners | Where-Object { $_.UserAuthenticationRequired -ne 1 -or $_.SecurityLayer -lt 2 })
  if ($weak.Count -eq 0) {
    $result = 'pass'
    $summary = 'Remote Desktop needs Network Level Authentication.'
  } else {
    $result = 'fail'
    $summary = 'Remote Desktop is on without Network Level Authentication over TLS.'
  }
}`,
  },
  {
    controlCode: 'AC 6.1',
    name: 'Screen locks when idle',
    description:
      'Pass: Windows locks after 15 minutes or less without activity. The script reads the computer policy "Interactive logon: Machine inactivity limit", so it does not see a screen saver lock set per user.\nBy hand: leave the computer idle and see if it locks.',
    severity: 'medium',
    test: String.raw`
$maxMinutes = 15
$path = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System'
$seconds = (Get-ItemProperty -Path $path -ErrorAction SilentlyContinue).InactivityTimeoutSecs
$evidence += "InactivityTimeoutSecs=$seconds"
if ($seconds -ge 1 -and $seconds -le $maxMinutes * 60) {
  $result = 'pass'
  $summary = "The screen locks after $seconds seconds."
} else {
  $result = 'fail'
  $summary = "No computer policy locks the screen within $maxMinutes minutes."
}`,
  },
  {
    controlCode: 'AC 6.1',
    name: 'Logon banner is shown',
    description:
      'Pass: a security message with a title and text appears before sign-in.\nBy hand: sign out, press Ctrl+Alt+Del and see if the message appears.',
    severity: 'low',
    test: String.raw`
$path = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System'
$settings = Get-ItemProperty -Path $path -ErrorAction SilentlyContinue
$title = "$($settings.legalnoticecaption)".Trim()
$text = "$($settings.legalnoticetext)".Trim()
$evidence += "title=$title", "textLength=$($text.Length)"
if ($title -and $text) {
  $result = 'pass'
  $summary = 'A logon banner is shown.'
} else {
  $result = 'fail'
  $summary = 'The logon banner has no title or no text.'
}`,
  },
  {
    controlCode: 'AC 6.2',
    name: 'Guest account is off',
    description:
      'Pass: the built-in Guest account is disabled.\nBy hand: Computer Management > Local Users and Groups > Users.',
    severity: 'high',
    test: String.raw`
$guest = Get-LocalUser | Where-Object { "$($_.SID)" -like 'S-1-5-21-*-501' }
$evidence += "guest=$($guest.Name)", "enabled=$($guest.Enabled)"
if ($guest.Enabled) {
  $result = 'fail'
  $summary = 'The Guest account is enabled.'
} else {
  $result = 'pass'
  $summary = 'The Guest account is off.'
}`,
  },
  {
    controlCode: 'AC 6.2',
    name: 'Sign-ins are logged',
    description:
      'Pass: the Security log holds a successful sign-in (event 4624) from the last day.\nBy hand: Event Viewer > Windows Logs > Security.',
    severity: 'medium',
    test: String.raw`
$filter = @{ LogName = 'Security'; Id = 4624; StartTime = (Get-Date).AddDays(-1) }
$signIn = $null
try {
  $signIn = Get-WinEvent -FilterHashtable $filter -MaxEvents 1
} catch {
  if ($_.FullyQualifiedErrorId -notlike 'NoMatchingEventsFound*') { throw }
}
if ($signIn) {
  $result = 'pass'
  $summary = 'Sign-ins are recorded in the Security log.'
  $evidence += 'lastSignInEvent=' + $signIn.TimeCreated.ToString('s')
} else {
  $result = 'fail'
  $summary = 'No sign-in was recorded in the last day.'
}`,
  },
  {
    controlCode: 'CO 2.1',
    name: 'User Account Control is on',
    description:
      'Pass: Windows asks before a program makes administrator changes. This is one basic hardening setting, not the whole baseline.\nBy hand: search for "Change User Account Control settings". It should not be on "Never notify".',
    severity: 'medium',
    test: String.raw`
$path = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System'
$settings = Get-ItemProperty -Path $path
$evidence += "EnableLUA=$($settings.EnableLUA)", "ConsentPromptBehaviorAdmin=$($settings.ConsentPromptBehaviorAdmin)"
# 0 means that administrators are never asked. A missing value means the Windows default, which asks.
if ($settings.EnableLUA -eq 1 -and $settings.ConsentPromptBehaviorAdmin -ne 0) {
  $result = 'pass'
  $summary = 'User Account Control is on.'
} else {
  $result = 'fail'
  $summary = 'User Account Control is off or never asks administrators.'
}`,
  },
  {
    controlCode: 'CO 4.1',
    name: 'Antivirus is on and up to date',
    description:
      'Pass: Windows Security reports an antivirus with real-time protection on and current definitions.\nBy hand: Windows Security > Virus & threat protection.',
    severity: 'critical',
    test: String.raw`
$products = @(Get-CimInstance -Namespace root\SecurityCenter2 -ClassName AntiVirusProduct)
$evidence += $products | ForEach-Object { '{0}: productState=0x{1:X}' -f $_.displayName, $_.productState }
# In productState, 0x1000 means on and 0x10 means the definitions are out of date
$active = @($products | Where-Object { $_.productState -band 0x1000 })
$current = @($active | Where-Object { -not ($_.productState -band 0x10) })
if ($current.Count -gt 0) {
  $result = 'pass'
  $summary = ($current.displayName -join ', ') + ' is on and up to date.'
} elseif ($active.Count -gt 0) {
  $result = 'fail'
  $summary = ($active.displayName -join ', ') + ' is on but out of date.'
} else {
  $result = 'fail'
  $summary = 'No antivirus is on.'
}`,
  },
  {
    controlCode: 'CO 4.1',
    name: 'AutoRun is off',
    description:
      'Pass: a computer policy turns AutoPlay off for all drives.\nBy hand: gpedit.msc > Computer Configuration > Administrative Templates > Windows Components > AutoPlay Policies.',
    severity: 'medium',
    test: String.raw`
$path = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\Explorer'
$value = (Get-ItemProperty -Path $path -ErrorAction SilentlyContinue).NoDriveTypeAutoRun
$evidence += "NoDriveTypeAutoRun=$value"
if ($value -eq 255) {
  $result = 'pass'
  $summary = 'AutoRun is off for all drives.'
} else {
  $result = 'fail'
  $summary = 'No computer policy turns AutoRun off for all drives.'
}`,
  },
  {
    controlCode: 'CO 6.3',
    name: 'Clock follows a time source',
    description:
      'Pass: the Windows Time service is running and gets the time from the domain or a time server.\nBy hand: run w32tm /query /source. It should not say Local CMOS Clock or Free-running System Clock.',
    severity: 'medium',
    test: String.raw`
$service = (Get-Service -Name W32Time).Status
$type = (Get-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Services\W32Time\Parameters').Type
$evidence += "service=$service", "type=$type"
if ("$service" -ne 'Running' -or $type -eq 'NoSync') {
  $result = 'fail'
  $summary = 'Windows is not set to synchronize its clock.'
} else {
  $source = "$(w32tm /query /source)".Trim()
  if ($LASTEXITCODE -ne 0) { throw "The time source could not be read. $source" }
  $evidence += "source=$source"
  if ($source -match 'CMOS|Free-running') {
    $result = 'fail'
    $summary = 'The clock is not following a time source.'
  } else {
    $result = 'pass'
    $summary = "The clock follows $source."
  }
}`,
  },
  {
    controlCode: 'CO 8.1',
    name: 'Security updates are recent',
    description:
      'Pass: a Windows security update was installed in the last 45 days. Microsoft releases them every month. Change $maxDays to match your patch procedure.\nBy hand: Settings > Windows Update > Update history.',
    severity: 'high',
    test: String.raw`
$maxDays = 45
$latest = Get-HotFix | Where-Object { $_.Description -eq 'Security Update' -and $_.InstalledOn } |
  Sort-Object InstalledOn | Select-Object -Last 1
if (-not $latest) {
  throw 'Windows did not report an installed security update.'
}
$date = $latest.InstalledOn.ToString('yyyy-MM-dd')
$evidence += "latest=$($latest.HotFixID)", "installedOn=$date"
if ($latest.InstalledOn -ge (Get-Date).AddDays(-$maxDays)) {
  $result = 'pass'
  $summary = "The last security update was installed on $date."
} else {
  $result = 'fail'
  $summary = "No security update in the last $maxDays days. The last one was on $date."
}`,
  },
  {
    controlCode: 'CO 8.1',
    name: 'Windows version is supported',
    description:
      'Pass: Microsoft still releases updates for this Windows version. The dates in the script are from December 2026, so add new versions as they come out. Windows 10 fails, except LTSC. Mark it Pass by hand if it has paid Extended Security Updates.\nBy hand: run winver and compare with Microsoft’s list of supported Windows versions.',
    severity: 'critical',
    test: String.raw`
# Last day of updates, from learn.microsoft.com/windows/release-health/supported-versions-windows-client
$proDates = @{ 26100 = '2026-10-13'; 26200 = '2027-10-12'; 26300 = '2028-10-10'; 28000 = '2028-03-14' }
$enterpriseDates = @{ 22631 = '2026-11-10'; 26100 = '2027-10-12'; 26200 = '2028-10-10'; 26300 = '2029-10-09'; 28000 = '2029-03-13' }
$ltscDates = @{ 17763 = '2029-01-09'; 19044 = '2027-01-12'; 26100 = '2029-10-09' }
$windows = Get-ItemProperty -Path 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion'
$build = [int]$windows.CurrentBuildNumber
$edition = $windows.EditionID
$evidence += "edition=$edition", "version=$($windows.DisplayVersion)", "build=$build"
$dates = $(if ($edition -match '^(IoT)?EnterpriseSN?$') { $ltscDates }
  elseif ($edition -match '^((IoT)?Enterprise|Education|ServerRdsh)') { $enterpriseDates }
  else { $proDates })
$lastDay = $dates[$build]
if (-not $lastDay -and $build -gt 22631) {
  throw "Build $build is not in this script. Add its last day of updates."
}
if ($lastDay -and (Get-Date).ToString('yyyy-MM-dd') -le $lastDay) {
  $result = 'pass'
  $summary = "Windows gets updates until $lastDay."
} else {
  $result = 'fail'
  $summary = "Windows build $build ($edition) no longer gets updates."
}`,
  },
  {
    controlCode: 'CO 12.1',
    name: 'SMB 1 file sharing is off',
    description:
      'Pass: the old SMB 1 file sharing protocol is off.\nBy hand: run Get-SmbServerConfiguration in PowerShell as administrator. EnableSMB1Protocol should be False.',
    severity: 'high',
    test: String.raw`
$enabled = (Get-SmbServerConfiguration).EnableSMB1Protocol
$evidence += "EnableSMB1Protocol=$enabled"
if ($null -eq $enabled) { throw 'The file sharing settings could not be read.' }
if ($enabled) {
  $result = 'fail'
  $summary = 'SMB 1 is on.'
} else {
  $result = 'pass'
  $summary = 'SMB 1 is off.'
}`,
  },
  {
    controlCode: 'CO 12.1',
    name: 'Windows Firewall is on',
    description:
      'Pass: the firewall is on for the domain, private and public profiles.\nBy hand: Windows Security > Firewall & network protection.',
    severity: 'high',
    test: String.raw`
$profiles = @(Get-NetFirewallProfile -PolicyStore ActiveStore)
if ($profiles.Count -eq 0) { throw 'The firewall settings could not be read.' }
$evidence += $profiles | ForEach-Object { "$($_.Name)=$($_.Enabled)" }
$off = @($profiles | Where-Object { "$($_.Enabled)" -ne 'True' })
if ($off.Count -eq 0) {
  $result = 'pass'
  $summary = 'The firewall is on for every profile.'
} else {
  $result = 'fail'
  $summary = 'The firewall is off for: ' + ($off.Name -join ', ') + '.'
}`,
  },
  {
    controlCode: 'CO 12.3',
    name: 'Saved Wi-Fi networks are encrypted',
    description:
      'Pass: every Wi-Fi network saved on the computer uses WPA2 or WPA3 with AES, or none is saved.\nBy hand: Settings > Network & internet > Wi-Fi > Manage known networks, then open each network.',
    severity: 'high',
    test: String.raw`
$folder = Join-Path $env:ProgramData 'Microsoft\Wlansvc\Profiles\Interfaces'
$files = @()
if (Test-Path $folder) {
  $files = @(Get-ChildItem -Path $folder -Filter *.xml -Recurse)
}
$weak = @()
foreach ($file in $files) {
  $saved = New-Object System.Xml.XmlDocument
  $saved.Load($file.FullName)
  $name = $saved.WLANProfile.name
  $security = $saved.WLANProfile.MSM.security.authEncryption
  $evidence += "$($name): $($security.authentication)/$($security.encryption)"
  if ($security.authentication -notmatch '^WPA[23]' -or $security.encryption -notin 'AES', 'GCMP256') {
    $weak += $name
  }
}
if ($weak.Count -gt 0) {
  $result = 'fail'
  $summary = 'Saved networks without WPA2 or WPA3 and AES: ' + ($weak -join ', ') + '.'
} else {
  $result = 'pass'
  $summary = $(if ($files.Count -gt 0) { 'Every saved Wi-Fi network uses WPA2 or WPA3.' } else { 'No Wi-Fi network is saved.' })
}`,
  },
  {
    controlCode: 'SA 3.1',
    name: 'Drives are encrypted',
    description:
      'Pass: BitLocker protects the Windows drive and every other internal drive.\nBy hand: Control Panel > BitLocker Drive Encryption.',
    severity: 'high',
    test: String.raw`
$namespace = 'root\cimv2\Security\MicrosoftVolumeEncryption'
# VolumeType 2 is a removable drive. ProtectionStatus 0 is off, 1 is on and 2 is unknown.
$drives = @(Get-CimInstance -Namespace $namespace -ClassName Win32_EncryptableVolume |
  Where-Object { $_.VolumeType -ne 2 -and $_.DriveLetter })
if ($drives.Count -eq 0) { throw 'No internal drive was found.' }
$evidence += $drives | ForEach-Object { "$($_.DriveLetter) ProtectionStatus=$($_.ProtectionStatus)" }
$off = @($drives | Where-Object { $_.ProtectionStatus -eq 0 })
$unknown = @($drives | Where-Object { $_.ProtectionStatus -eq 2 })
if ($off.Count -gt 0) {
  $result = 'fail'
  $summary = 'Not protected by BitLocker: ' + ($off.DriveLetter -join ', ')
} elseif ($unknown.Count -gt 0) {
  throw 'BitLocker did not report the status of ' + ($unknown.DriveLetter -join ', ')
} else {
  $result = 'pass'
  $summary = 'BitLocker protects every internal drive.'
}`,
  },
];

export const WINRM_CHECKS: BasicCheck[] = CHECKS.map(({ test, ...check }) => ({
  ...check,
  runner: 'winrm',
  deviceTypes: WINDOWS_PCS,
  body: winrmScript(check.controlCode, test),
}));
