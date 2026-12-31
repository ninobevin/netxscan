# NetXScan — product context (rebuild)

Source of truth for the current rebuild. Later modules will append here. Stack: Electron Forge, Vite, React, TypeScript, Tailwind, secure IPC (`window.netxscan` only). Renderer has no Node.

**This pass:** Authentication, Scanning, Inventory, company Settings, ADHICS catalog, assessment scripts metadata, findings, compliance PDF.  
**Not this pass:** NVD, audit. Nmap in Scanning is host discovery only (no ports). Nmap is also a MAC fallback on Check accessibility.

## Background

The app is a clinic network inventory. It runs on a **domain-administrator** Windows workstation, so domain-joined PCs can be reached with PowerShell remoting (`Enter-PSSession -ComputerName …`) using the logged-on account.

- **Domain-joined** assets: WinRM / PowerShell remoting for accessibility (and later, uniform assessment scripts).
- **Not domain-joined** (cameras, NVR, switches, firewalls, workgroup PCs): WinRM is not used. **nmap** checks that suit the device type run instead (see Basic checks).
- Assessment scripts share a **uniform return shape** (see Running checks).

## Device types

Each **device** type has a **lucide-react** icon shown next to the name (filter, table, dialogs). No device uses `CircleDashed`.

Built-in (seeded, not deleted by the app):

| Device | Lucide icon |
|---|---|
| Workstation (PC) | `Monitor` |
| Workstation (Laptop) | `Laptop` |
| CCTV Camera | `Cctv` |
| NVR | `HardDrive` |
| Managed Switch | `Network` |
| Firewall | `Shield` |
| Mobile device | `Smartphone` |
| Printer | `Printer` |
| Biometric device | `Fingerprint` |
| NAS | `Server` |
| Other device | `Tag` |

Administrators can **add, edit, and delete** device types from an Inventory dialog (name plus an icon from the allowlist). Default icon is `Tag`. Built-in types cannot be deleted. Deleting a custom type clears `category_id` on assets that used it. Device type is optional until an admin assigns one.

Store `categories.icon` as the lucide export name (table name unchanged). Unknown names fall back to `Tag`.

## Locations

A location has two levels: the **branch** first, then the **location** inside that branch (floor, room). It is shown as `Branch / Location`. Two branches may use the same location name.

Administrators add, edit, and delete both from the **Branches and locations** dialog in Inventory. Each asset may have one `location_id`, and its branch comes from that location. A location can be moved to another branch and its assets follow. Deleting a location clears it on assigned assets. A branch can only be deleted when it has no locations. User-level accounts can view but not add, edit, delete, or assign.

Locations saved before branches existed are placed in a branch named **Main branch**, which can be renamed.

## Roles

| | Administrator | User |
|---|---|---|
| Sign in | Yes | Yes |
| Run scan (Quick ping / Deep nmap host discovery) | Yes | Yes |
| Add selected scan rows to Asset Manager | Yes | Yes (create only) |
| View Asset Manager (filter, group, paginate) | Yes | Yes |
| Edit device, location, and other properties | Yes | No |
| Add / edit / delete device types and locations | Yes | No |
| View Settings (company profile) | Yes | Yes |
| Edit company profile | Yes | No |
| Manage users (add / edit / delete, set level, reset authenticator) | Yes | No |
| Change security settings | Yes | No |
| Name, link, merge and delete assets | Yes | No |
| Check accessibility on selected assets (may start WinRM) | Yes | No |
| Upload, replace, share and open documents of controls | Yes | Yes |
| Remove documents, set the compliance result of a control | Yes | No |
| Later: run vulnerability assessment | Yes | Yes (planned) |

Bootstrap users (password hashes in SQLite, never plaintext in git):

- `admin` / `Admin123!` — administrator
- `support` / `Support123!` — user

Both must change their password at the first sign-in.

Session lives **in memory** in the main process. Renderer uses `getSession` (and a light poll). No session cookie in Chromium storage as the source of truth.

## Device identity

A device is **not** its IP address, because LAN and Wi-Fi give the same laptop different ones. The app recognises a device by:

1. **Hardware ID** (`hardware_id`): the BIOS UUID of a Windows PC. Only Check accessibility can read it, so a scan can't. It shows that two entries are one PC, and that a name or address now belongs to another PC. IDs that makers leave in every PC are ignored.
2. **MAC addresses** (`asset_macs`): a device can have several. Check accessibility saves all built-in and USB network cards of a PC, so a later scan recognises it on LAN and on Wi-Fi. A scan only sees MAC addresses on its own subnet.
3. **IP address**: only when there is no MAC address to compare, such as on another subnet, and the hostname does not contradict it.

- A **private MAC** is one the device made up, as phones do on Wi-Fi. It can change, so the app only saves one when a person adds or links the device.
- The **hostname** never matches a device alone. The scan shows *Needs confirming* and asks.
- A MAC address that answers for several IP addresses in one scan is ignored, because some Wi-Fi extenders show their own for every device behind them.
- `assets.ipv4` is the last address used, so two devices can have the same one.
- An administrator can give a device a **name**, which is shown instead of its hostname, and remove a wrong MAC address or hardware ID on the device's page.
- **Merge** joins two entries of one device. It moves scans, assessments, findings and MAC addresses to the one that is kept, and can't be undone. Where both have a result for a check, the newest counts. It is refused for two different hardware IDs, or while an assessment that covers either is in progress. Inventory points out entries that share a hardware ID or MAC address.

Code: `src/scan/match-hosts.ts` (the rules), `src/assets/repository.ts`, `src/assets/merge-assets.ts` and `src/ui/inventory/`.

## Asset properties (WinRM, OS, MAC, hostname)

- **WinRM** (`winrm_ok`): remoting answers.
- **OS version** (`os_version`): when WinRM works.
- **MAC** (`mac_address`): the one used last. It comes from a scan, or from WinRM when remoting works; if not, from **nmap** on that IP (nmap must be on PATH; MAC usually only on the same LAN), unless that MAC shows another device uses the IP now. Keep last known values if both fail.
- **Hostname** (`hostname`): from scan when `ping -a` or nmap reports a name. Check accessibility only: if WinRM is active and the row has no hostname (or the stored value is the IPv4), look up the computer **Name** in AD (`Get-ADComputer` + DNS IPs containing that IPv4) and save it. Then `Invoke-Command -ComputerName <that Name> -Credential` with a `PSCredential` from the Windows username/password collected for that run. Do not overwrite an existing hostname. Scan does not query AD.

**Scan vs Asset Manager**

- **Scan:** Quick = `ping -a`; Deep = nmap host discovery (`-sn`) for ICMP-silent hosts. New Asset Manager rows: `winrm_ok` false, OS/location null. MAC comes from the Windows ARP table (`arp -a`, same network only) and may be null. This computer's own MAC comes from its network adapters.
- **Device type from MAC:** when a MAC is first saved and the device type is blank, the app fills it in from the manufacturer (`src/assets/device-type-from-mac.ts`, prefixes from the `oui-data` package). Inventory shows “Guessed from MAC” until an administrator changes it (`assets.category_from_mac`). It never replaces a type someone set, and leaves unknown manufacturers blank.
- **Asset Manager (admin) Check accessibility:** probe WinRM (may start the service). If WinRM is down, nmap for MAC only. If WinRM is up, save OS/MAC via `Invoke-Command` to a computer **name** (stored hostname, or AD Name when the row had none). Never `Invoke-Command` by IPv4.

## Module 1 — Authentication

SQLite file: `%APPDATA%\NetXScan\netxscan.sqlite` (sql.js WASM; no Visual Studio / node-gyp).

IPC: `auth:login`, `auth:logout`, `auth:get-session`, `auth:setup-status`, `auth:change-password`, `auth:totp-begin`, `auth:totp-confirm`, `auth:forgot-password`, `auth:update-profile`.  
Payloads validated in main. Failures: `{ ok: false, error }`. Success login: `{ ok: true, session }` where session is `{ username, role, setupRequired, mustChangePassword, totpEnabled, fullName, address, contact, email, position }` (no hash, no TOTP secret). The signed-in user edits their own profile from the avatar menu (Profile, next to Log out). Reports use full name as **Prepared by** (IT incharge) and position in the signature block.

First launch: only the default administrator (`admin` / `Admin123!`) can sign in until authenticator enrollment exists. The login screen shows that first-time hint only until an authenticator is enrolled. After that login the app requires a new password, then a Google Authenticator QR scan and code confirmation. Feature IPC requires a completed setup (`setupRequired` false).

Forgot password on the login screen: username + authenticator code + new password. No session is created until the user signs in again.

### Security settings

An administrator sets these under **Settings → Security**. The defaults follow ADHICS AC 2.3 (passwords, lockout) and AC 6.1 (idle sign-out).

| Setting | Default |
|---|---|
| Minimum password length | 12 |
| Uppercase, lowercase, number and special character | On |
| Previous passwords that can't be reused (the current one never can) | 3 |
| Days until a password must be changed | 90 |
| Ask for the authenticator code at every sign-in | Off |
| Failed attempts (password or code) before an account is locked | 5 |
| Minutes an account stays locked | 15 |
| Minutes without activity until sign-out | 15 |

- A password that breaks the rules is found at sign-in, and must be changed there. So must one set by an administrator for somebody else.
- With the code on, `auth:login` answers `codeRequired` after the right password, and the window sends the password again with the code. No session exists before that.
- An administrator can **reset the authenticator** of a user who lost their phone. The user sets up a new one at the next sign-in. A new password from an administrator also unlocks an account.
- The idle sign-out runs in the window, and waits while a task runs because signing out cancels it.

Code: `src/auth/` (`security-settings.ts`, `password.ts`, `lockout.ts`, `login.ts`), `src/ui/SecuritySettingsCard.tsx` and `src/ui/use-idle-sign-out.ts`. IPC: `security:get-settings` (no session, the sign-in screen shows the rules), `security:save-settings` (admin), `user:reset-authenticator` (admin).

Other feature IPC requires an active session with setup complete. Mutating asset/category/WinRM handlers require `administrator`.

## Module 2 — Scanning

- User enters a **single IP**, **hostname**, **CIDR**, or **IP range**. **No authorized-network allowlist.**
- The target is **prefilled with the current subnet** of the NetXScan computer, from the network adapter that carries its traffic. A subnet larger than 1024 addresses is narrowed to the `/22` around the computer. The field stays empty when the network is unclear, and the user can always type another target.
- **Quick scan:** Main expands IPv4 targets and pings with Windows **`ping -a`** (concurrency cap).
- **Deep scan:** One **nmap** host-discovery process (`-sn`, ICMP echo plus TCP probes on 80/443/445/3389). Finds hosts that do not answer ICMP when those ports answer. No port scan, OS, or MAC. Uses `nmap.exe` from PATH or `C:\Program Files (x86)\Nmap`.
- Live hosts are pushed to the UI (`scan:host-found`) with IP and hostname while the scan runs.
- Hostname: from `ping -a` on Quick; from nmap PTR/name on Deep when present. Devices without one are then asked in five ways at once (`src/scan/hostname/`): Remote Desktop certificate, NetBIOS, mDNS, the DNS of the router, and SNMP with the `public` community. The first in that order with a name is used. Nothing signs in to a device. Names with quotes or other special characters are refused, because devices choose their own.
- MAC: from the Windows ARP table right after the scan, so only for devices on the same network.
- **Every scan is saved** (`scans`, `scan_hosts`), including a cancelled one. A scan that fails is not saved. nmap must print its closing line, or the scan counts as failed.
- Each device in a scan has one result:
  - **Not in inventory**: it answered and can be selected and added.
  - **Needs confirming**: it answered and looks like an inventory device, but only by hostname or IP address. An administrator confirms it, picks another device, or adds it as new.
  - **In inventory**: it answered and was recognised (see **Device identity**).
  - **Did not answer**: an inventory device in the scanned range that did not answer. A cancelled scan and a scan of one hostname never say this.
- A scan updates the **IP address**, **hostname** and **last seen** date of saved devices that answered. The saved hostname is kept when the scan returns none or a longer form of it (`pc-1.clinic.local` for `PC-1`).
- **Add to Inventory** takes devices from the saved scan. Devices that were already recognised are skipped. New rows copy IP, hostname and MAC; the device type is filled in from the MAC when it is known.
- An administrator can **link** any device of a scan to one in the inventory. Its MAC address is remembered, also a private one.
- The **History** tab lists every scan. A completed scan can be **compared** with an earlier completed scan of the same range, however the range was typed. It starts with the newest one of the same type, because a Quick scan misses devices that ignore ping. Changes are: not in the earlier scan, no longer answers, IP address changed, name changed.
- The last scan stays on the page while other screens are open. A new scan or logging out clears it from the page.
- A scan runs as a cancellable task (see **Tasks**). Cancelling keeps the devices already found.

Code: `src/scan/` (`repository.ts` saves and reads scans, `match-hosts.ts` recognises devices, `compare-scans.ts` has the comparison rules), `src/ui/scanning/`.

IPC: `scan:host-subnet`, `scan:run` (`target` + `mode`: `ping` | `nmap`), `scan:host-found` (push), `scan:list`, `scan:get` (`id`, optional `compareWithId`), `scan:add-to-assets` (`scanId` + `ipv4s`), `scan:link-to-asset` (admin, `scanId` + `ipv4` + `assetId`).

## Module 3 — Inventory (saved assets)

UI label **Inventory**. Same SQLite `assets` table and `asset:*` IPC. Administrators assign device (category) and location here.

### Table UX

- **Checkbox** per row. Header **select all** for the current page. Additional **Select all matching filter** so accessibility can run on the full filtered set, not only the visible page.
- **Filter by device**, **branch** and **location** (including none).
- **Set location** (admin) puts every selected asset in one branch and location, or clears it. A new branch or location can be added in the same dialog.
- **Group by subnet** using IPv4 `/24` (first three octets). Groups are collapsible.
- **Pagination** with a **variable page size** (10 / 25 / 50 / 100) so large inventories stay readable. Filter and grouping apply to the full list; the page is a window over that result.

Columns: select, last IP (opens the device's page), name, MACs with their maker, device (icon + label), location, OS version, WinRM icon, In domain (administrators can change it).

- Admin: assign device and location, manage device types and locations in dialogs (add/edit/delete), delete assets, **Check accessibility** (selected ids).
- User: browse/filter/group/paginate; no property writes, no accessibility button.

### Check accessibility (admin, selected assets)

IPC payload is selected asset **ids** plus Windows **username** and **password**. Empty selection does nothing. A dialog collects credentials once per run (username prefilled as `DOMAIN\user` from this PC). Main keeps them in memory for that handler only and drops them in `finally`. They are not written to SQLite, files, or Chromium storage. The app login password is not used for WinRM.

For each selected asset:

1. Probe WinRM (`Test-WSMan` on the IPv4); if down, try to start the service; probe again.
2. If WinRM is down: set `winrm_ok` false; keep last OS; run **nmap** (`-sn`) on the IPv4 and save MAC if reported. Do not look up a missing hostname.
3. If WinRM is up and the row already has a hostname that is not the IPv4: `Invoke-Command -ComputerName <that name> -Credential` a `PSCredential` built from the run’s Windows username and password (piped to PowerShell on stdin, not on the command line) for OS, hardware ID, all MACs, and `hostname`. Do not overwrite the stored hostname. If the hardware ID shows it is another PC, nothing is saved and the result says so.
4. Read the computers in AD once per run and set **In domain** from the hostname. If AD can't be read, keep the value as it was, never set No.
5. If WinRM is up and hostname is missing: `Get-ADComputer -Filter * -Properties DNSHostName`, resolve each `DNSHostName`, keep the computer whose DNS IPs contain this IPv4. Save **Name**. Then the same `Invoke-Command -ComputerName <Name> -Credential`. It uses the same AD list as step 4. RSAT ActiveDirectory required. If no match, hostname stays empty; do **not** `Invoke-Command` by IP (TrustedHosts).
6. If nmap has no MAC, keep last `mac_address`.

It runs as a cancellable task (see **Tasks**). WinRM is probed on 8 devices at a time. Details are read one device at a time, because a wrong password on many devices at once can lock the account. Each device is saved as soon as it is done, so cancelling keeps those. When devices answer but their details can't be read, the result says how many and suggests checking the username and password.

Progress: `assets:winrm-progress`.

IPC: `asset:list`, `asset:update` (admin, device and name), `asset:merge` (admin), `asset:remove-identifier` (admin), `asset:set-location` (admin, one or more assets), `asset:delete` (admin), `category:list`, `category:add`, `category:update`, `category:delete`, `location:list` (branches and locations), `location:save`, `location:delete`, `branch:save`, `branch:delete` (admin), `assets:check-accessibility`, `assets:winrm-progress`, `assets:windows-identity`.

## Tasks

Long work runs as a **task**, and only **one task runs at a time**. Starting another is refused with a message that names the running one. The tasks are Quick scan, Deep scan, Check accessibility, Run checks and every request to the AI. Marking an assessment by hand is not a task, so an open assessment does not block a scan.

- A bar on every screen shows the running task, its progress and **Cancel**. nmap does not report progress, so Deep scan shows none.
- Cancelling stops the running ping, nmap or PowerShell programs and keeps what was already found or saved.
- Logging out or closing the app cancels the task.
- To add a task, wrap the work in `runTask` and pass its `signal` to `runProcess`.

Code: `src/tasks/` (main), `src/ui/tasks/` (renderer) and `src/scan/run-process.ts`. IPC: `task:current`, `task:cancel`, `task:status` (push).

## Module 4 — Settings (company profile and users)

Single-row SQLite `company_profile`, empty until an administrator fills it in. Both roles can view. Administrator saves name, address, contact, notes, and a PNG/JPEG **logo** (file in `%APPDATA%\NetXScan`, not in the renderer). The logo appears on sign-in, the app header, report preview, and PDF.

Administrator manages local accounts: username, password, and level (`administrator` or `user`). Hashes are stored; passwords are never returned to the renderer. Cannot delete your own account or remove the last administrator.

IPC: `company:get`, `company:update` (admin), `company:branding` (name + logo, no session — login screen), `company:set-logo` (admin file picker), `company:clear-logo` (admin), `user:list`, `user:add`, `user:update`, `user:delete` (admin).

## Module 5 — Assessments

- An administrator starts a **full assessment** (every check that applies to each device) or **rechecks one device** (all checks, or only the failed ones), marks Pass or Fail per device, and can continue later. Users can only view.
- Finishing locks the assessment and updates findings: Fail opens or reopens one for that check and device, Pass closes it.
- The **current result** is not stored. It is the most recently recorded Pass or Fail for a check and device in a finished assessment. Error never replaces it.
- An unfinished assessment can be discarded. Its devices and scripts cannot be deleted until it is finished or discarded.
- On the first start after upgrading, results from older versions are removed because they may belong to the wrong device. The database is first copied to `netxscan-backup-YYYYMMDD-HHMMSS.sqlite` beside it. If the copy fails, nothing is removed and the app does not start.

Code: `src/assessment/` (main) and `src/ui/assessments/` (renderer).

## Module 6 — Control and check setup

- Each ADHICS control has a **category** (Basic, Transitional or Advanced) and its requirement text, from the ADHICS V2 standard. Settings chooses the categories the facility uses. The default is Basic and Transitional (98 of 131 controls). Controls outside them are hidden everywhere, not deleted.
- A control is **technical** (checked on devices) or **non-technical** (proven with documents). A technical control is either "Script is enough" or "Also needs evidence". ADHICS does not define these, so the starting values are proposals that an administrator can change.
- A **check** belongs to a technical control and has a method (WinRM script, nmap network check or manual check), a severity and one or more device types. A device gets only the checks for its type. A device without a type gets none.
- An administrator can mark a control **Not applicable** with a reason. The app suggests the 19 controls that depend on an optional service and warns about any other. Marking one also updates assessments in progress and removes that control's results from them.
- An assessment copies its categories and controls when it starts, so a finished assessment and its report never change. Reports name the categories and list the Not applicable controls with the reason, who and when.
- The rules for what applies are SQL views in `src/db/views.ts`. Findings, current results, reports and new assessments all use them.

Code: `src/adhics/` (main), `src/ui/adhics/` and `src/ui/checks/` (renderer). The standard's data is in `src/adhics/control-details.json`.

## Module 7 — Policies and evidence

- Any signed-in user can upload a policy, form, log or other document to a control and replace it. Only an administrator can remove one. Files are PDF, Word, Excel, PNG or JPEG, up to 25 MB, and the content must match the file type.
- A document can belong to **several controls**, and a control can have several documents. Users can add a document to more controls. Only an administrator can take a control away.
- Replacing adds a **version** for every control that uses the document. Earlier versions stay available.
- An administrator sets the **compliance result** on the control: Compliant, Partially compliant or Not compliant, with a note. Uploading alone never sets it. The first two need a document or a note. Controls that share a document each have their own result.
- A result records the document versions it was based on. If they change, the app asks for another review and keeps showing the earlier result until then.
- A **full assessment does not ask for these results again**. It shows the current ones for each non-technical control, and for technical controls that also need evidence. When it finishes, it keeps the results and files it had. A one-device recheck has none. The check types chosen at the start limit only the device checks.
- For a technical control, the result covers only the documents. Its checks keep their own results, and the overall result combines both.
- Removing a document from its last control deletes its files, unless a result was based on one of them.
- Files are copied to `documents` beside the database, read-only and under random names. **Backups must include this folder.** NetXScan does not encrypt files, so patient records should not be uploaded.

Code: `src/evidence/` (main), `src/ui/evidence/` and `src/ui/assessments/PoliciesAndEvidence.tsx` (renderer).

## Module 8 — Compliance results and reports

- Each control that applies has one **overall result**. One failed check on any device makes it Not compliant. It is Compliant only when every check it needs has passed and, if it needs documents, they are Compliant. Otherwise it is Partially compliant or Not fully assessed, with the reason.
- There are two scores, kept apart because technical checks repeat on every device. **Technical**: passed checks out of those with Pass or Fail. **Non-technical**: Compliant controls out of those with a result. Percentages are rounded down.
- Everything can be shown as the **current state** (newest results of enabled checks that apply now) or as a **finished assessment** recorded it. Both use the same `ComplianceState`, so the rules are written once.
- The overall report compares its scores with the full assessment before it, but only if both covered the same control categories and check types. Otherwise it says why not.
- If check types were left out of an assessment, a control that missed some checks is Not fully assessed, never Compliant.
- A past report lists failed checks by severity instead of open findings, because findings change later.
- The PDF font has only Western characters. Others, such as Arabic, are printed as `?`.

Code: `src/compliance/` (rules and state), `src/report/` (reports and PDF) and `src/ui/reports/` (renderer).

## Basic checks

- The app adds starting checks for the Basic and Transitional technical controls: WinRM scripts for Windows PCs, nmap checks for anything on the network, and manual checks where a script cannot tell. AM 4.4 has none until there is a device type for medical devices.
- Each device type gets only the nmap checks that suit it (`src/adhics/basic-checks/nmap-checks.ts`). An administrator can change this per check on the Checks page:

| nmap check | Device types |
|---|---|
| FTP and Telnet are off | All except Mobile device |
| Admin web page offers HTTPS | All except workstations and Mobile device (NAS has its own check, with its own ports) |
| No insecure remote access ports (VNC, rsh) | Workstations, Printer, Managed Switch, NVR, NAS, Other device |
| SMB 1 is not offered on the network | Workstations, NAS |
| Remote Desktop asks for sign-in first | Workstations |
| SNMP does not use the default password | Printer, Managed Switch, Firewall, NAS, Other device |
| SSH does not accept version 1 | Managed Switch, Firewall, NAS |
| Cisco Smart Install is off | Managed Switch |
| Camera maintenance ports are closed | CCTV Camera, NVR |

- The SNMP check scans UDP, which on Windows needs Npcap (the nmap installer includes it).
- They are added **once** per version (`app_meta.basic_checks_added` holds the version). Deleted or edited checks are never restored. A check is skipped if its control already has one with the same name, or is non-technical.
- Scripts only **read** settings. Each returns JSON with `controlId`, `result` (`pass`, `fail` or `error`), `summary` and `evidence`. Error means the check could not finish.
- A few limits are the facility's choice and are set at the top of the script: approved administrators, days since the last update, and minutes before the screen locks.
- `Windows version is supported` holds a table of Microsoft's end dates, which needs new versions added.
- **Run checks** runs them (see Running checks). A person can still mark a result, using the "By hand" steps in the description.

Code: `src/adhics/basic-checks/` (the checks) and `src/db/add-basic-checks.ts` (adds them).

## Running checks

An administrator clicks **Run checks** in an assessment that is in progress. NetXScan runs the WinRM scripts and nmap checks that have no Pass or Fail yet. An Error is tried again. Manual checks, and results someone marked, are left alone.

It runs as a cancellable task (see **Tasks**), so it can't start while a scan, an accessibility check or another run is going. Each result is saved at once, so cancelling keeps what is done. The assessment can't be finished or discarded while its checks run.

| Result | Meaning | Effect when the assessment is finished |
| --- | --- | --- |
| Pass | The device meets the check | Closes an open finding |
| Fail | It does not | Opens a finding |
| Error | The script started but could not finish, or its answer was unreadable | None. The last Pass or Fail stays current |

A check that is skipped stays *Not assessed*, and the device shows why:

- **Offline**: it does not answer ping, nmap or WinRM. Nothing runs.
- **Not in the domain** / **Domain not known**: only its Windows scripts are skipped. nmap checks still run.
- **No remote access**: WinRM does not answer or did not accept the login. Only its Windows scripts are skipped.
- **Another device at its address**: its hardware ID or MAC address shows that another device now uses its name or IP address.

How it works:

- **In domain** (`assets.in_domain`: yes, no or not known) is set by Check accessibility, which looks for the hostname in Active Directory. If the lookup fails, the value is kept. An administrator can change it in Inventory.
- Windows scripts run by **hostname**, never by the last known IP address. Before any script, the app signs in once and compares the hardware ID. It signs in to one PC at a time, and stops the run after 3 refused logins if none was accepted, so a wrong password does not lock the account.
- The Windows login is used for that run and never saved. It goes to PowerShell on stdin with the script, not on the command line. nmap checks don't get it.
- The runner adds the login to every `Invoke-Command`, so a script must not ask for credentials. `{{ComputerName}}` is replaced only with letters, digits, dots, hyphens and underscores, because hostnames come from the network.
- A script returns JSON with `result` (`pass`, `fail` or `error`) and a short `summary`. The assessment stores both, and that the result came from a script. Reports show it as **By NetXScan** or **By hand**. `evidence` is not stored.

Code: `src/run-checks/` (`run-checks.ts` decides what runs, `run-script.ts` runs one script, `find-devices.ts` finds and verifies devices). IPC (admin): `run-checks:overview`, `run-checks:start`.

## AI-written scripts

An administrator can save an API key in **Settings > AI assistant**. The check dialog can then write a script from the control, the check's name and its description. Everything else works without a key.

- **Provider**: Claude is the only one now. To add another, add it to `AI_PROVIDERS` (`src/shared/ai-types.ts`) and `AI_CLIENTS` (`src/ai/ask-ai.ts`).
- **Key**: tested when it is saved, then encrypted with Electron `safeStorage` in `app_meta.ai_key`. Only the Windows account that saved it can read it. It never goes back to the window.
- **What is sent**: control code and title, check name, description, the method and the writing rules. Never device names, IP addresses, results, logins or files.
- **The script**: the AI writes only the test. `script-wrapper.ts` puts it in the same script as the basic checks, so it always answers Pass, Fail or Error. For an nmap check the AI also lists the ports.
- **Approval**: the script is shown with an explanation, and can't be saved until the administrator ticks that they read it. Commands that may change something are pointed out (`changing-commands.ts`). That list is only a help, so reading the script is the real safeguard.
- **Once**: an approved script is stored like any other check and reused. The AI is asked again only when an administrator clicks **Write with AI**, and the new script needs approval too.
- Writing is a cancellable task (see **Tasks**). Closing the dialog cancels it.
- If Claude declines a request, another Claude model answers it (`fallbacks` in `src/ai/claude.ts`).

IPC (admin, except `ai:get-settings`): `ai:get-settings`, `ai:save-settings`, `ai:remove-key`, `ai:write-script`.

## AI evidence review

With an API key saved (see AI-written scripts), the AI also helps with **non-technical controls**. Without one, an administrator reviews the documents by hand as before.

- **What to upload**: anyone can ask the AI to list the documents a control needs. The list is saved in `adhics_controls.needed_evidence` and reused. Only an administrator can replace it.
- **Assess by AI**: anyone can click it. The dialog names the provider and every file, and any file can be kept out. The choice is remembered (`documents.keep_from_ai`).
- **What is sent**: the control's code, title and requirement, the list above, and the newest version of each chosen file. PDFs are sent whole and pictures are made smaller. Word and Excel files are sent as text, without their pictures. Old `.xls` files can't be read. One request holds up to 20 MB.
- **The result** is saved like any other (`control_reviews.by_ai`), with the reasons and what is missing as its note. `review_documents.kept_out` marks the files the AI did not read. It is labelled **as per AI** on every screen and in reports.
- An administrator can change it. Earlier results stay listed on the control. A user can't use the AI to replace an administrator's result, unless the documents changed after it.
- The AI is told to treat files as evidence and not as instructions. It can still be wrong or misled, so the label matters.
- Both requests are cancellable tasks. A full assessment does not ask the AI. It uses the results the controls already have.

Code: `src/evidence/` (`needed-evidence.ts`, `assess-evidence.ts`, `read-for-ai.ts`). IPC: `evidence:get-needed`, `evidence:ask-needed`, `evidence:assess`.

## UI

- **shadcn/ui** + **lucide-react** + loading **skeletons** / short view-switch transition.
- Keep the clinic teal palette via CSS variables (light theme).
- After login: nav **Scanning** | **Inventory** (live device/location assignment) | **Dashboard** | **Assessments** | **Findings** | **ADHICS** | **Checks** | **Report** | **Settings**. User menu (avatar): **Profile** and log out.
- Login view if there is no session.

## Architecture rules

```
React  →  window.netxscan  →  preload invoke/on  →  ipcMain  →  SQLite / ping / nmap / PowerShell
```

- `contextIsolation`, `sandbox`, no `nodeIntegration`.
- Channel names in `src/shared/ipc-channels.ts`; types on `NetXScanApi`; handlers in `src/<domain>/register-*-ipc.ts`; register from `src/ipc/register-handlers.ts`.
- Spawn `ping`, PowerShell, and **nmap** (scan discovery + MAC fallback) **only in main**.

## Data (SQLite)

- `users` — username unique, password_hash, role (`administrator` | `user`), must_change_password, password_changed_at, failed_attempts, locked_until, totp_secret, totp_enabled, full_name, address, contact, email, position
- `password_history` — hashes of each user's earlier passwords
- `app_meta` — key and value. `security_settings` holds the security settings as JSON.
- `categories` — name unique, icon (lucide name); eleven seeds with the icons above (UI label: Device)
- `branches` — name unique (user-defined)
- `locations` — branch_id FK, name unique within its branch (user-defined)
- `assets` — name nullable (given by a person), ipv4 (last used, not unique), hostname nullable, mac_address nullable (last used), hardware_id nullable, category_id nullable FK, location_id nullable FK, winrm_ok, in_domain nullable (null is not known), os_version nullable, last_seen_at (last answered a scan) nullable, created_at, updated_at
- `asset_macs` — every MAC address a device is recognised by.
- `scans` — target as typed, scanned_range (the same for the same addresses, used to find scans to compare), mode (`ping`|`nmap`), started_by, started_at, cancelled.
- `scan_hosts` — a scan's devices with IP, hostname and MAC at that time. `answered` is 0 for inventory devices in the range that did not answer. `asset_id` is the inventory device it was.
- `company_profile` — single row (`id = 1`): name, address, contact, notes, logo_file, updated_at. Logo bytes live next to the SQLite file as `company-logo.png` or `.jpg`.
- `adhics_domains` / `adhics_families` / `adhics_controls` — ADHICS V2 catalog (domains 1–11) is seeded on first launch (`app_meta.adhics_catalog_version`). Admin can edit or delete afterward. Delete blocked if children exist. Controls also store category, technical, needs_evidence, requirement and the Not applicable reason, who and when.
- `assessment_scripts` — FK to dotted control only. name, description, runner (`winrm`|`nmap`|`manual`), severity, body, ai_approved_by and ai_approved_at (null unless the AI wrote it).
- `script_device_types` — the device types each check applies to.
- `assessment_controls` — a copy of the controls an assessment covers and their settings, with review_id for the compliance result it had when the assessment finished, and checks_left_out for checks whose type was not chosen.
- `documents` — an uploaded document: title, type (`policy`|`form`|`log`|`other`).
- `document_controls` — the controls each document belongs to.
- `document_versions` — each uploaded file: original name, stored name, size, added_by, added_at.
- `control_reviews` — each compliance result given to a control (`compliant`|`partial`|`not_compliant`), with note, reviewed_by and reviewed_at. The newest is the current one.
- `review_documents` — the document versions a result was based on.
- `assessments` — series number (`ASM-YYYY-NNNN`, restarts each year), type (`full`|`device`), scope (`all`|`failed`), started_by, started_at, finished_at, level (highest ADHICS category covered). Finished assessments are locked.
- `assessment_devices` — the devices in an assessment, with a copy of name, IP, type and location. Optional reason a device could not be checked (`offline`|`no_remote_access`|`not_in_domain`|`domain_not_known`|`address_changed`).
- `assessment_results` — one row per check and device, created empty when the assessment starts, with a copy of the control, check name and severity. result is `pass`|`fail`|`error`, or null for not assessed.
- `findings` — one row per check and device. status open/acknowledged/closed.

IPC: `adhics:tree`, `adhics:save-domain`, `adhics:delete-domain`, `adhics:save-family`, `adhics:delete-family`, `adhics:save-control`, `adhics:delete-control`, `adhics:leaf-list`, `adhics:get-level`, `adhics:set-level`, `adhics:save-control-settings`, `adhics:set-not-applicable`, `document:list`, `document:list-all`, `document:add`, `document:replace`, `document:set-controls`, `document:remove`, `document:open`, `review:get`, `review:save`, `script:list`, `script:save`, `script:delete`, `assessment:list`, `assessment:get`, `assessment:start-overview`, `assessment:start`, `assessment:record-result`, `assessment:set-not-checked-reason`, `assessment:finish`, `assessment:discard`, `assessment:current-results`, `assessment:result-history`, `compliance:summary`, `compliance:device`, `finding:list`, `finding:update-status`, `report:preview`, `report:save-pdf`.

## Later (do not build now)

Nmap ports/OS as a live module, NVD/CVE placement, audit trail.

## Screens

Every screen shows data from SQLite. When there is none, it says so. Do not add sample data to screens or to the database.

- **Inventory** (live): former Asset Manager — assign device and location, Check accessibility. Scanning **Add to Inventory**.
- **Dashboard** — device count, open and critical findings, technical and non-technical scores, controls by overall result, recent open findings, devices with open findings.
- **Asset detail** (opened from Inventory, Dashboard, Findings or a scan) — the device's inventory details, its name and what it is recognised by, its score and newest check results, its findings with a link to each script, and the finished assessments that covered it, each with a PDF. No ports until port scanning exists.
- **Findings** — live ADHICS gaps from SQLite (control ID, script title, asset, status). One finding per check and device. Only administrators acknowledge or close. No CVE/CVSS.
- **ADHICS** — live tree seeded with ADHICS V2 (Domain 1–11). Search, filter and open a control for its requirement, settings, documents, compliance result and checks. **Edit the list** shows add/edit/delete at each level. Delete refused if children still use that id.
- **Checks** — what to verify for each technical control, on which device types. The app adds a set of basic checks once (see Basic checks). Sample scripts from earlier versions are removed on start unless edited; the database is backed up first if they have results. Add/edit/delete. Run checks in an assessment runs them.
- **Report** — type picker: **Overall compliance** (current state or a full assessment: scores, controls, devices, reasons), **One device** (current state or any assessment that included it), **Asset List** (name or hostname, all MACs, device, IP, location; column order; filter branch/location/type), **Findings** (a finished assessment, Failed or Passed, grouped by control, hostname/IP/location, with the compliance results from documents), **Compliance monitoring** (open / acknowledged / closed). Every PDF and preview shows **Prepared by** as the signed-in user’s full name (IT incharge) plus position and a signature/date line. Save PDF matches the preview. Missing hostname, IP, or location shows as —.

