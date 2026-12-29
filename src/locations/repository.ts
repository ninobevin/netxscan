import { getDb } from '../db/client';
import type { Branch, Location } from '../shared/location-types';

function requireName(name: string, message: string): string {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error(message);
  }
  return trimmed;
}

/** Runs a save and replaces SQLite's duplicate name error with a readable one. */
function saveUnique<T>(save: () => T, duplicateMessage: string): T {
  try {
    return save();
  } catch (error) {
    if (error instanceof Error && error.message.includes('UNIQUE')) {
      throw new Error(duplicateMessage);
    }
    throw error;
  }
}

export function listBranches(): Branch[] {
  return getDb()
    .prepare('SELECT id, name FROM branches ORDER BY name COLLATE NOCASE')
    .all() as Branch[];
}

export function listLocations(): Location[] {
  return getDb()
    .prepare(
      `SELECT id, name, branch_id AS branchId, full_name AS fullName
         FROM location_names
        ORDER BY branch_name COLLATE NOCASE, name COLLATE NOCASE`,
    )
    .all() as Location[];
}

function requireBranch(id: number): void {
  if (!getDb().prepare('SELECT 1 FROM branches WHERE id = ?').get(id)) {
    throw new Error('Branch not found.');
  }
}

function requireLocation(id: number): void {
  if (!getDb().prepare('SELECT 1 FROM locations WHERE id = ?').get(id)) {
    throw new Error('Location not found.');
  }
}

/** Adds a branch, or renames it when an id is given. */
export function saveBranch(input: { id?: number; name: string }): void {
  const name = requireName(input.name, 'Branch name is required.');
  const { id } = input;
  if (id !== undefined) {
    requireBranch(id);
  }
  saveUnique(
    () =>
      id === undefined
        ? getDb().prepare('INSERT INTO branches (name) VALUES (?)').run(name)
        : getDb().prepare('UPDATE branches SET name = ? WHERE id = ?').run(name, id),
    'A branch with that name already exists.',
  );
}

export function deleteBranch(id: number): void {
  requireBranch(id);
  if (getDb().prepare('SELECT 1 FROM locations WHERE branch_id = ?').get(id)) {
    throw new Error('Move or delete the locations in this branch first.');
  }
  getDb().prepare('DELETE FROM branches WHERE id = ?').run(id);
}

/** Adds a location to a branch. When an id is given, renames it or moves it to another branch. */
export function saveLocation(input: { id?: number; branchId: number; name: string }): void {
  const name = requireName(input.name, 'Location name is required.');
  const { id, branchId } = input;
  requireBranch(branchId);
  if (id !== undefined) {
    requireLocation(id);
  }
  saveUnique(
    () =>
      id === undefined
        ? getDb()
            .prepare('INSERT INTO locations (branch_id, name) VALUES (?, ?)')
            .run(branchId, name)
        : getDb()
            .prepare('UPDATE locations SET branch_id = ?, name = ? WHERE id = ?')
            .run(branchId, name, id),
    'This branch already has a location with that name.',
  );
}

/** Deletes a location. Devices that were there are left without a location. */
export function deleteLocation(id: number): void {
  requireLocation(id);
  const remove = getDb().transaction(() => {
    getDb()
      .prepare('UPDATE assets SET location_id = NULL, updated_at = ? WHERE location_id = ?')
      .run(new Date().toISOString(), id);
    getDb().prepare('DELETE FROM locations WHERE id = ?').run(id);
  });
  remove(undefined);
}

/** Puts every given device in one location, or clears it when the location is null. */
export function setAssetsLocation(assetIds: number[], locationId: number | null): void {
  if (locationId !== null) {
    requireLocation(locationId);
  }
  const now = new Date().toISOString();
  const assign = getDb().transaction((ids: number[]) => {
    const update = getDb().prepare(
      'UPDATE assets SET location_id = ?, updated_at = ? WHERE id = ?',
    );
    ids.forEach((id) => update.run(locationId, now, id));
  });
  assign(assetIds);
}
