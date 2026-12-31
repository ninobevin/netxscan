export type UserRole = 'administrator' | 'user';

export type UserProfile = {
  fullName: string;
  address: string;
  contact: string;
  email: string;
  position: string;
};

export type PublicSession = {
  username: string;
  role: UserRole;
  setupRequired: boolean;
  mustChangePassword: boolean;
  totpEnabled: boolean;
} & UserProfile;

export type AppUser = {
  id: number;
  username: string;
  role: UserRole;
};

/** `codeRequired` means the password was right and the authenticator code is still needed. */
export type LoginResult =
  | { ok: true; session: PublicSession }
  | { ok: false; error: string; codeRequired?: boolean };

export type TotpBeginResult =
  | { ok: true; qrDataUrl: string }
  | { ok: false; error: string };

export type UserListResult =
  | { ok: true; users: AppUser[] }
  | { ok: false; error: string };
