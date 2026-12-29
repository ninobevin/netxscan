export type Branch = {
  id: number;
  name: string;
};

/** A place inside a branch, such as a room. */
export type Location = {
  id: number;
  name: string;
  branchId: number;
  /** The branch and location together, such as "Main branch / Reception". */
  fullName: string;
};

export type LocationListResult =
  | { ok: true; branches: Branch[]; locations: Location[] }
  | { ok: false; error: string };
