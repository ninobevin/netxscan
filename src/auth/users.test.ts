import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AppDatabase } from '../db/client';
import { openTestDatabase } from '../db/test-database';
import type { AppUser } from '../shared/auth-types';
import { login } from './login';
import { savePassword } from './password';
import { clearSession, getActiveSession } from './session';
import {
  addUser,
  deleteUser,
  listUsers,
  resetAuthenticator,
  updateOwnProfile,
  updateUser,
} from './users';

const ADMIN_PASSWORD = 'Admin-Password-1';

let db: AppDatabase;
let cleanUp: () => void;

function findUser(username: string): AppUser {
  const user = listUsers().find((item) => item.username === username);
  if (!user) {
    throw new Error(`No user named ${username}.`);
  }
  return user;
}

async function canSignIn(username: string, password: string): Promise<boolean> {
  return (await login({ username, password })).ok;
}

beforeEach(async () => {
  ({ db, cleanUp } = await openTestDatabase());
  db.exec("UPDATE users SET totp_enabled = 1 WHERE username = 'admin'");
  savePassword(findUser('admin').id, ADMIN_PASSWORD);
});

afterEach(() => {
  clearSession();
  cleanUp();
});

describe('adding a user', () => {
  it('creates an account that can sign in', async () => {
    addUser('nurse.1', 'Password-2468', 'user');
    expect(findUser('nurse.1').role).toBe('user');
    expect(await canSignIn('nurse.1', 'Password-2468')).toBe(true);
  });

  it('stores a hash, not the password', () => {
    addUser('nurse.1', 'Password-2468', 'user');
    const row = db.prepare("SELECT password_hash FROM users WHERE username = 'nurse.1'").get();
    expect(row?.password_hash).toMatch(/^\$2/);
    expect(row?.password_hash).not.toContain('Password-2468');
  });

  it.each([
    ['a short username', 'a', 'Password-2468', 'user', 'Username must be 2 to 64 characters.'],
    [
      'a space in the username',
      'front desk',
      'Password-2468',
      'user',
      'Username may use letters, numbers, dot, underscore, and hyphen.',
    ],
    [
      'a username already in use',
      'admin',
      'Password-2468',
      'user',
      'A user with that username already exists.',
    ],
    ['no password', 'nurse', '', 'user', 'Password is required.'],
    ['an unknown role', 'nurse', 'Password-2468', 'owner', 'Role must be Administrator or User.'],
  ])('refuses %s', (_case, username, password, role, error) => {
    const before = listUsers();
    expect(addUser(username, password, role)).toEqual({ error });
    expect(listUsers()).toEqual(before);
  });
});

describe('editing a user', () => {
  it('keeps the password when it is left blank', async () => {
    updateUser(findUser('support').id, 'helpdesk', '', 'administrator');
    expect(findUser('helpdesk').role).toBe('administrator');
    expect(await canSignIn('helpdesk', 'Support123!')).toBe(true);
  });

  it('changes the password when one is given', async () => {
    updateUser(findUser('support').id, 'support', 'Password-2468', 'user');
    expect(await canSignIn('support', 'Support123!')).toBe(false);
    expect(await canSignIn('support', 'Password-2468')).toBe(true);
  });

  it('updates the session when you rename yourself', async () => {
    await login({ username: 'admin', password: ADMIN_PASSWORD });
    updateUser(findUser('admin').id, 'manager', '', 'administrator');
    expect(getActiveSession()?.username).toBe('manager');
  });

  it('refuses a username already in use and an unknown user', () => {
    expect(updateUser(findUser('support').id, 'admin', '', 'user')).toEqual({
      error: 'A user with that username already exists.',
    });
    expect(updateUser(999, 'nurse', '', 'user')).toEqual({ error: 'User not found.' });
  });
});

describe('keeping an administrator', () => {
  it('refuses to demote or delete the last one', () => {
    const { id } = findUser('admin');
    const error = 'Keep at least one administrator.';
    expect(updateUser(id, 'admin', '', 'user')).toEqual({ error });
    expect(deleteUser(id, 'support')).toEqual({ error });
    expect(findUser('admin').role).toBe('administrator');
  });

  it('allows it when there is another one', () => {
    addUser('manager', 'Password-2468', 'administrator');
    deleteUser(findUser('admin').id, 'manager');
    expect(listUsers().map((user) => user.username)).toEqual(['manager', 'support']);
  });
});

describe('passwords set by an administrator', () => {
  it('must be changed by the user at the next sign-in', async () => {
    addUser('nurse.1', 'Password-2468', 'user');
    await login({ username: 'nurse.1', password: 'Password-2468' });
    expect(getActiveSession()?.mustChangePassword).toBe(true);
  });

  it('stay when administrators change their own', async () => {
    await login({ username: 'admin', password: ADMIN_PASSWORD });
    updateUser(findUser('admin').id, 'admin', 'Password-2468', 'administrator');
    expect(getActiveSession()?.mustChangePassword).toBe(false);
  });

  it('can’t be one the user had recently', () => {
    expect(updateUser(findUser('support').id, 'support', 'Password-2468', 'user')).not.toHaveProperty(
      'error',
    );
    expect(updateUser(findUser('support').id, 'support', 'Password-2468', 'user')).toEqual({
      error: 'Choose a password this user has not used recently.',
    });
  });
});

it('resets a lost authenticator, so the user sets up a new one', async () => {
  db.exec("UPDATE users SET totp_secret = 'OLD', totp_enabled = 1 WHERE username = 'support'");
  resetAuthenticator(findUser('support').id);
  await login({ username: 'support', password: 'Support123!' });
  expect(getActiveSession()?.totpEnabled).toBe(false);
  expect(() => resetAuthenticator(999)).toThrow('User not found.');
});

describe('deleting a user', () => {
  it('removes the account', async () => {
    deleteUser(findUser('support').id, 'admin');
    expect(await canSignIn('support', 'Support123!')).toBe(false);
  });

  it('refuses your own account and an unknown user', () => {
    expect(deleteUser(findUser('admin').id, 'admin')).toEqual({
      error: 'You cannot delete your own account.',
    });
    expect(deleteUser(999, 'admin')).toEqual({ error: 'User not found.' });
  });
});

describe('editing your own profile', () => {
  const profile = {
    fullName: 'Sam Cruz',
    address: 'Main Street',
    contact: '555-0100',
    email: 'sam@example.com',
    position: 'IT Officer',
  };

  it('saves it to the signed-in user only', async () => {
    await login({ username: 'admin', password: ADMIN_PASSWORD });
    expect(updateOwnProfile({ ...profile, username: 'support' })).toMatchObject({
      ...profile,
      username: 'admin',
    });
    expect(getActiveSession()).toMatchObject(profile);
    const support = db.prepare("SELECT full_name FROM users WHERE username = 'support'").get();
    expect(support?.full_name).toBe('');
  });

  it.each([
    [{ fullName: ' ' }, 'Full name is required.'],
    [{ position: '' }, 'Position is required.'],
    [{ email: 'sam@example' }, 'Enter a valid email address.'],
    [{ contact: '5'.repeat(81) }, 'Contact must be 80 characters or fewer.'],
  ])('refuses %j', async (change, error) => {
    await login({ username: 'admin', password: ADMIN_PASSWORD });
    expect(updateOwnProfile({ ...profile, ...change })).toEqual({ error });
  });
});
