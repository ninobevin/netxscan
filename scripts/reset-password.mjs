// Offline password reset for a local NetXScan account.
// Usage (close NetXScan first):  node scripts/reset-password.mjs
// - Backs up the database, lists the accounts, asks which one and the new password (hidden).
// - Clears that account's authenticator, so the next sign-in asks you to enrol Google Authenticator again.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import initSqlJs from 'sql.js';
import bcrypt from 'bcryptjs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const dbPath = path.join(process.env.APPDATA ?? '', 'NetXScan', 'netxscan.sqlite');

function ask(question, hidden = false) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      // Print the prompt, then echo nothing while the password is typed.
      rl._writeToOutput = (text) => {
        if (text.includes(question)) {
          process.stdout.write(text);
        }
      };
    }
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) {
        process.stdout.write('\n');
      }
      resolve(answer);
    });
  });
}

if (!fs.existsSync(dbPath)) {
  console.error(`Database not found: ${dbPath}`);
  process.exit(1);
}

const backup = `${dbPath}.backup-${new Date().toISOString().replace(/[:.]/g, '-')}`;
fs.copyFileSync(dbPath, backup);
console.log(`Backup saved: ${backup}`);

const wasm = fs.readFileSync(path.join(path.dirname(require.resolve('sql.js')), 'sql-wasm.wasm'));
const SQL = await initSqlJs({ wasmBinary: wasm });
const db = new SQL.Database(new Uint8Array(fs.readFileSync(dbPath)));

const users = db.exec('SELECT username, role FROM users ORDER BY username')[0]?.values ?? [];
if (users.length === 0) {
  console.error('No accounts found.');
  process.exit(1);
}
console.log('\nAccounts:');
users.forEach(([name, role]) => console.log(`  - ${name} (${role})`));

const username = (await ask('\nAccount to reset: ')).trim();
if (!users.some(([name]) => name === username)) {
  console.error(`No account named "${username}".`);
  process.exit(1);
}

const password = await ask('New password (min 8 characters): ', true);
if (password.length < 8) {
  console.error('Password must be at least 8 characters. Nothing changed.');
  process.exit(1);
}
const confirm = await ask('Type it again: ', true);
if (confirm !== password) {
  console.error('Passwords do not match. Nothing changed.');
  process.exit(1);
}

const statement = db.prepare(
  'UPDATE users SET password_hash = ?, must_change_password = 0, totp_secret = NULL, totp_enabled = 0 WHERE username = ?',
);
statement.run([bcrypt.hashSync(password, 10), username]);
statement.free();
fs.writeFileSync(dbPath, Buffer.from(db.export()));
db.close();

console.log(`\nPassword reset for "${username}". Authenticator cleared.`);
console.log('Start NetXScan, sign in with the new password, then scan the new QR code in Google Authenticator.');
