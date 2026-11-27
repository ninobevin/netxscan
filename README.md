# NetXScan

Dental clinic network-based IT asset inventory.

Electron Forge, React, Tailwind, [shadcn/ui](https://ui.shadcn.com), secure IPC, SQLite via sql.js (no C++ Build Tools) in `%APPDATA%\NetXScan\netxscan.sqlite`.

```bash
nvm use 24.6.0
npm install
npm start
```

Bootstrap accounts:

- `admin` / `Admin123!` (administrator)
- `support` / `Support123!` (user)

After main-process IPC changes, type `rs` in the `npm start` terminal.

Product scope: [docs/product-context.md](docs/product-context.md).

Existing databases are migrated automatically on start (old locations move under a "Main" branch; assets without a MAC become "MAC pending").

Commands: `npm test` (unit tests), `npm run typecheck`, `npm run update-oui` (refresh the bundled MAC vendor list from IEEE; needs internet).

Active Directory scanning needs RSAT "Active Directory Domain Services" PowerShell module on this PC and runs as the signed-in Windows (domain admin) account.
