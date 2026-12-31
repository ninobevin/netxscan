import bcrypt from 'bcryptjs';
import { getDb } from '../db/client';
import type { AppUser, PublicSession, UserRole } from '../shared/auth-types';
import { isRecentPassword, parsePassword, savePassword } from './password';
import { getActiveSession, requireAppSession, setSession } from './session';
import { loadAuthRow, publicSessionFromRow, refreshSessionFor } from './totp';

function mapRole(value: unknown): UserRole {
  if (value === 'administrator') {
    return 'administrator';
  }
  return 'user';
}

function mapUser(row: { id: number; username: string; role: unknown }): AppUser {
  return {
    id: row.id,
    username: row.username,
    role: mapRole(row.role),
  };
}

export function listUsers(): AppUser[] {
  const rows = getDb()
    .prepare('SELECT id, username, role FROM users ORDER BY username')
    .all() as Array<{ id: number; username: string; role: unknown }>;
  return rows.map(mapUser);
}

function getUserById(id: number): AppUser | null {
  const row = getDb()
    .prepare('SELECT id, username, role FROM users WHERE id = ?')
    .get(id) as { id: number; username: string; role: unknown } | undefined;
  return row ? mapUser(row) : null;
}

function adminCount(): number {
  const row = getDb()
    .prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'administrator'")
    .get() as { n: number } | undefined;
  return Number(row?.n ?? 0);
}

function parseUsername(value: unknown): string | { error: string } {
  const username = String(value ?? '').trim();
  if (username.length < 2 || username.length > 64) {
    return { error: 'Username must be 2 to 64 characters.' };
  }
  if (!/^[A-Za-z0-9._-]+$/.test(username)) {
    return { error: 'Username may use letters, numbers, dot, underscore, and hyphen.' };
  }
  return username;
}

function parseRole(value: unknown): UserRole | { error: string } {
  if (value === 'administrator' || value === 'user') {
    return value;
  }
  return { error: 'Role must be Administrator or User.' };
}

function syncSession(previousUsername: string, next: AppUser): void {
  const active = getActiveSession();
  if (!active || active.username !== previousUsername) {
    return;
  }
  const row = loadAuthRow(next.username);
  if (row) {
    setSession(publicSessionFromRow(row));
  }
}

export function addUser(
  usernameRaw: unknown,
  passwordRaw: unknown,
  roleRaw: unknown,
): AppUser[] | { error: string } {
  const username = parseUsername(usernameRaw);
  if (typeof username !== 'string') {
    return username;
  }
  const password = parsePassword(passwordRaw, true);
  if (password === null || typeof password !== 'string') {
    return password ?? { error: 'Password is required.' };
  }
  const role = parseRole(roleRaw);
  if (typeof role !== 'string') {
    return role;
  }
  try {
    getDb()
      .prepare(
        `INSERT INTO users (username, password_hash, role, must_change_password, password_changed_at)
         VALUES (?, ?, ?, 1, ?)`,
      )
      .run(username, bcrypt.hashSync(password, 10), role, new Date().toISOString());
  } catch {
    return { error: 'A user with that username already exists.' };
  }
  return listUsers();
}

export function updateUser(
  id: number,
  usernameRaw: unknown,
  passwordRaw: unknown,
  roleRaw: unknown,
): AppUser[] | { error: string } {
  const existing = getUserById(id);
  if (!existing) {
    return { error: 'User not found.' };
  }
  const username = parseUsername(usernameRaw);
  if (typeof username !== 'string') {
    return username;
  }
  const password = parsePassword(passwordRaw, false);
  if (password !== null && typeof password !== 'string') {
    return password;
  }
  const role = parseRole(roleRaw);
  if (typeof role !== 'string') {
    return role;
  }
  if (
    existing.role === 'administrator' &&
    role === 'user' &&
    adminCount() <= 1
  ) {
    return { error: 'Keep at least one administrator.' };
  }
  if (password && isRecentPassword(id, password)) {
    return { error: 'Choose a password this user has not used recently.' };
  }
  try {
    getDb()
      .prepare('UPDATE users SET username = ?, role = ? WHERE id = ?')
      .run(username, role, id);
  } catch {
    return { error: 'A user with that username already exists.' };
  }
  if (password) {
    // Only the user should know their password, so one set by somebody else is temporary.
    savePassword(id, password, existing.username !== getActiveSession()?.username);
  }
  const updated = getUserById(id);
  if (updated) {
    syncSession(existing.username, updated);
  }
  return listUsers();
}

/** For a lost or new phone: the user sets up an authenticator again at the next sign-in. */
export function resetAuthenticator(id: number): void {
  const user = getUserById(id);
  if (!user) {
    throw new Error('User not found.');
  }
  getDb().prepare('UPDATE users SET totp_secret = NULL, totp_enabled = 0 WHERE id = ?').run(id);
  syncSession(user.username, user);
}

export function deleteUser(id: number, actorUsername: string): AppUser[] | { error: string } {
  const existing = getUserById(id);
  if (!existing) {
    return { error: 'User not found.' };
  }
  if (existing.username === actorUsername) {
    return { error: 'You cannot delete your own account.' };
  }
  if (existing.role === 'administrator' && adminCount() <= 1) {
    return { error: 'Keep at least one administrator.' };
  }
  getDb().prepare('DELETE FROM users WHERE id = ?').run(id);
  return listUsers();
}

function parseProfileText(
  value: unknown,
  label: string,
  max: number,
  required = false,
): string | { error: string } {
  const text = String(value ?? '').trim();
  if (required && text.length < 1) {
    return { error: `${label} is required.` };
  }
  if (text.length > max) {
    return { error: `${label} must be ${max} characters or fewer.` };
  }
  return text;
}

export function updateOwnProfile(input: unknown): PublicSession | { error: string } {
  const active = requireAppSession();
  const body = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  const fullName = parseProfileText(body.fullName, 'Full name', 120, true);
  if (typeof fullName !== 'string') {
    return fullName;
  }
  const address = parseProfileText(body.address, 'Address', 200);
  if (typeof address !== 'string') {
    return address;
  }
  const contact = parseProfileText(body.contact, 'Contact', 80);
  if (typeof contact !== 'string') {
    return contact;
  }
  const email = parseProfileText(body.email, 'Email', 120);
  if (typeof email !== 'string') {
    return email;
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: 'Enter a valid email address.' };
  }
  const position = parseProfileText(body.position, 'Position', 80, true);
  if (typeof position !== 'string') {
    return position;
  }
  getDb()
    .prepare(
      `UPDATE users
          SET full_name = ?, address = ?, contact = ?, email = ?, position = ?
        WHERE username = ?`,
    )
    .run(fullName, address, contact, email, position, active.username);
  const session = refreshSessionFor(active.username);
  if (!session) {
    return { error: 'Could not update profile.' };
  }
  return session;
}
