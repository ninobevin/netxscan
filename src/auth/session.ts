import type { PublicSession, UserRole } from '../shared/auth-types';
import { broadcast } from '../ipc/broadcast';
import { ipcChannels } from '../shared/ipc-channels';

let session: PublicSession | null = null;

// The renderer listens for this instead of polling getSession.
export function setSession(next: PublicSession): void {
  session = next;
  broadcast(ipcChannels.sessionChanged, next);
}

export function clearSession(): void {
  session = null;
  broadcast(ipcChannels.sessionChanged, null);
}

export function getActiveSession(): PublicSession | null {
  return session;
}

export function requireSession(): PublicSession {
  if (!session) {
    throw new Error('Not signed in.');
  }

  return session;
}

export function requireAppSession(): PublicSession {
  const active = requireSession();
  if (active.setupRequired) {
    throw new Error('Finish account setup first.');
  }
  return active;
}

export function requireRole(role: UserRole): PublicSession {
  const active = requireAppSession();
  if (active.role !== role) {
    throw new Error('Not allowed.');
  }

  return active;
}
