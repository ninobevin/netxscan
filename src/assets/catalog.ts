import { getDb } from '../db/client';
import { CATEGORY_ICON_ALLOWLIST } from '../shared/asset-types';
import type {
  Branch,
  BranchSubnet,
  Catalog,
  Category,
  DeviceRule,
  Location,
  RuleConfidence,
  TtlClass,
} from '../shared/asset-types';
import { cidrContains, cidrsOverlap, parseCidr, type Cidr } from '../shared/ip';
import { validateRegex } from '../identify/rules';

type Fail = { error: string };

const num = (value: unknown): number => Number(value);
const numOrNull = (value: unknown): number | null =>
  value === null || value === undefined ? null : Number(value);
const str = (value: unknown): string => (value === null || value === undefined ? '' : String(value));

// ---------- read ----------

export function listCategories(): Category[] {
  return getDb()
    .prepare('SELECT id, name, icon, builtin FROM categories ORDER BY name')
    .all()
    .map((row) => ({
      id: num(row.id),
      name: str(row.name),
      icon: str(row.icon),
      builtin: Boolean(row.builtin),
    }));
}

export function listLocations(): Location[] {
  return getDb()
    .prepare(
      `SELECT l.id, l.branch_id, b.name AS branch_name, l.name
         FROM locations l JOIN branches b ON b.id = l.branch_id
        ORDER BY b.name, l.name`,
    )
    .all()
    .map((row) => ({
      id: num(row.id),
      branchId: num(row.branch_id),
      branchName: str(row.branch_name),
      name: str(row.name),
    }));
}

export function listSubnets(): BranchSubnet[] {
  return getDb()
    .prepare('SELECT id, branch_id, cidr, label, default_location_id FROM branch_subnets ORDER BY cidr')
    .all()
    .map((row) => ({
      id: num(row.id),
      branchId: num(row.branch_id),
      cidr: str(row.cidr),
      label: str(row.label),
      defaultLocationId: numOrNull(row.default_location_id),
    }));
}

export function listBranches(): Branch[] {
  const subnets = listSubnets();
  return getDb()
    .prepare('SELECT id, name, notes FROM branches ORDER BY name')
    .all()
    .map((row) => ({
      id: num(row.id),
      name: str(row.name),
      notes: str(row.notes),
      subnets: subnets.filter((subnet) => subnet.branchId === num(row.id)),
    }));
}

export function listRules(): DeviceRule[] {
  return getDb()
    .prepare(
      `SELECT id, priority, vendor_regex, hostname_regex, ttl_class, category_id, confidence
         FROM device_rules ORDER BY priority DESC, id`,
    )
    .all()
    .map((row) => ({
      id: num(row.id),
      priority: num(row.priority),
      vendorRegex: str(row.vendor_regex),
      hostnameRegex: str(row.hostname_regex),
      ttlClass: (row.ttl_class ? str(row.ttl_class) : null) as TtlClass | null,
      categoryId: num(row.category_id),
      confidence: str(row.confidence) as RuleConfidence,
    }));
}

export function getCatalog(): Catalog {
  return {
    branches: listBranches(),
    locations: listLocations(),
    categories: listCategories(),
    rules: listRules(),
  };
}

// ---------- subnet → branch lookup (used by scanning) ----------

export type SubnetMatcher = (ipv4: string) => { branchId: number; defaultLocationId: number | null } | null;

export function subnetMatcher(): SubnetMatcher {
  const parsed = listSubnets()
    .map((subnet) => ({ subnet, cidr: parseCidr(subnet.cidr) }))
    .filter((item): item is { subnet: BranchSubnet; cidr: Cidr } => item.cidr !== null)
    // Most specific subnet first.
    .sort((a, b) => b.cidr.prefix - a.cidr.prefix);
  return (ipv4) => {
    const hit = parsed.find((item) => cidrContains(item.cidr, ipv4));
    return hit ? { branchId: hit.subnet.branchId, defaultLocationId: hit.subnet.defaultLocationId } : null;
  };
}

// ---------- branches ----------

export function saveBranch(input: { id?: number; name: unknown; notes: unknown }): Fail | null {
  const name = str(input.name).trim();
  const notes = str(input.notes).trim().slice(0, 500);
  if (!name) {
    return { error: 'Branch name is required.' };
  }
  if (name.length > 80) {
    return { error: 'Branch name is too long.' };
  }
  try {
    if (input.id) {
      const changes = getDb()
        .prepare('UPDATE branches SET name = ?, notes = ? WHERE id = ?')
        .run(name, notes, input.id).changes;
      return changes > 0 ? null : { error: 'Branch not found.' };
    }
    getDb().prepare('INSERT INTO branches (name, notes) VALUES (?, ?)').run(name, notes);
    return null;
  } catch {
    return { error: 'A branch with that name already exists.' };
  }
}

export function deleteBranch(id: number): Fail | null {
  const db = getDb();
  const used = Number(db.prepare('SELECT COUNT(*) AS n FROM assets WHERE branch_id = ?').get(id)?.n ?? 0);
  if (used > 0) {
    return { error: `${used} asset(s) still belong to this branch. Move them first.` };
  }
  const run = db.transaction(() => {
    db.prepare('UPDATE branch_subnets SET default_location_id = NULL WHERE branch_id = ?').run(id);
    db.prepare('DELETE FROM branch_subnets WHERE branch_id = ?').run(id);
    db.prepare('DELETE FROM locations WHERE branch_id = ?').run(id);
    return db.prepare('DELETE FROM branches WHERE id = ?').run(id).changes;
  });
  return run(undefined) > 0 ? null : { error: 'Branch not found.' };
}

/**
 * Replace a branch's subnets in one go. Validates CIDR syntax, overlaps (within the list and
 * against other branches) and that default locations belong to this branch.
 */
export function setBranchSubnets(
  branchId: number,
  raw: Array<{ cidr: unknown; label: unknown; defaultLocationId: unknown }>,
): Fail | null {
  const db = getDb();
  if (!db.prepare('SELECT id FROM branches WHERE id = ?').get(branchId)) {
    return { error: 'Branch not found.' };
  }
  const branchLocations = new Set(
    listLocations()
      .filter((location) => location.branchId === branchId)
      .map((location) => location.id),
  );
  const next: Array<{ cidr: Cidr; label: string; defaultLocationId: number | null }> = [];
  for (const item of raw) {
    const cidr = parseCidr(str(item.cidr));
    if (!cidr) {
      return { error: `"${str(item.cidr)}" is not a valid subnet (use e.g. 10.1.20.0/24, prefix /8–/32).` };
    }
    const locationId = numOrNull(item.defaultLocationId === '' ? null : item.defaultLocationId);
    if (locationId !== null && !branchLocations.has(locationId)) {
      return { error: `Default location for ${cidr.text} must belong to this branch.` };
    }
    const clash = next.find((other) => cidrsOverlap(other.cidr, cidr));
    if (clash) {
      return { error: `${cidr.text} overlaps ${clash.cidr.text}.` };
    }
    next.push({ cidr, label: str(item.label).trim().slice(0, 80), defaultLocationId: locationId });
  }
  for (const other of listSubnets().filter((subnet) => subnet.branchId !== branchId)) {
    const otherCidr = parseCidr(other.cidr);
    const clash = otherCidr && next.find((item) => cidrsOverlap(item.cidr, otherCidr));
    if (clash) {
      const owner = listBranches().find((branch) => branch.id === other.branchId)?.name ?? 'another branch';
      return { error: `${clash.cidr.text} overlaps ${other.cidr} in ${owner}.` };
    }
  }
  const run = db.transaction(() => {
    db.prepare('DELETE FROM branch_subnets WHERE branch_id = ?').run(branchId);
    const insert = db.prepare(
      'INSERT INTO branch_subnets (branch_id, cidr, label, default_location_id) VALUES (?, ?, ?, ?)',
    );
    for (const item of next) {
      insert.run(branchId, item.cidr.text, item.label, item.defaultLocationId);
    }
  });
  run(undefined);
  return null;
}

// ---------- locations ----------

export function saveLocation(input: { id?: number; branchId: unknown; name: unknown }): Fail | null {
  const name = str(input.name).trim();
  const branchId = Number(input.branchId);
  if (!name) {
    return { error: 'Location name is required.' };
  }
  if (!Number.isInteger(branchId) || !getDb().prepare('SELECT id FROM branches WHERE id = ?').get(branchId)) {
    return { error: 'Choose a branch for the location.' };
  }
  const db = getDb();
  try {
    if (input.id) {
      const existing = db.prepare('SELECT branch_id FROM locations WHERE id = ?').get(input.id);
      if (!existing) {
        return { error: 'Location not found.' };
      }
      if (num(existing.branch_id) !== branchId) {
        return { error: 'A location cannot move to another branch.' };
      }
      db.prepare('UPDATE locations SET name = ? WHERE id = ?').run(name, input.id);
      return null;
    }
    db.prepare('INSERT INTO locations (branch_id, name) VALUES (?, ?)').run(branchId, name);
    return null;
  } catch {
    return { error: 'That branch already has a location with this name.' };
  }
}

export function deleteLocation(id: number): Fail | null {
  const db = getDb();
  const now = new Date().toISOString();
  const run = db.transaction(() => {
    db.prepare('UPDATE assets SET location_id = NULL, updated_at = ? WHERE location_id = ?').run(now, id);
    db.prepare('UPDATE branch_subnets SET default_location_id = NULL WHERE default_location_id = ?').run(id);
    return db.prepare('DELETE FROM locations WHERE id = ?').run(id).changes;
  });
  return run(undefined) > 0 ? null : { error: 'Location not found.' };
}

// ---------- categories (device types) ----------

function resolveIcon(icon: string): string {
  return CATEGORY_ICON_ALLOWLIST.includes(icon as (typeof CATEGORY_ICON_ALLOWLIST)[number]) ? icon : 'Tag';
}

export function saveCategory(input: { id?: number; name: unknown; icon: unknown }): Fail | null {
  const name = str(input.name).trim();
  if (!name) {
    return { error: 'Device name is required.' };
  }
  try {
    if (input.id) {
      const changes = getDb()
        .prepare('UPDATE categories SET name = ?, icon = ? WHERE id = ?')
        .run(name, resolveIcon(str(input.icon)), input.id).changes;
      return changes > 0 ? null : { error: 'Device type not found.' };
    }
    getDb()
      .prepare('INSERT INTO categories (name, icon, builtin) VALUES (?, ?, 0)')
      .run(name, resolveIcon(str(input.icon)));
    return null;
  } catch {
    return { error: 'A device with that name already exists.' };
  }
}

export function deleteCategory(id: number): Fail | null {
  const db = getDb();
  const existing = db.prepare('SELECT builtin FROM categories WHERE id = ?').get(id);
  if (!existing) {
    return { error: 'Device type not found.' };
  }
  if (existing.builtin) {
    return { error: 'Built-in device types cannot be deleted.' };
  }
  const now = new Date().toISOString();
  const run = db.transaction(() => {
    db.prepare('UPDATE assets SET category_id = NULL, updated_at = ? WHERE category_id = ?').run(now, id);
    db.prepare(
      'UPDATE assets SET suggested_category_id = NULL, suggestion_reason = NULL WHERE suggested_category_id = ?',
    ).run(id);
    db.prepare('DELETE FROM device_rules WHERE category_id = ?').run(id);
    db.prepare('DELETE FROM categories WHERE id = ?').run(id);
  });
  run(undefined);
  return null;
}

// ---------- device identification rules ----------

const TTL_CLASSES: TtlClass[] = ['windows', 'unix', 'network'];
const CONFIDENCES: RuleConfidence[] = ['high', 'medium', 'low'];

export function saveRule(input: Record<string, unknown>): Fail | null {
  const vendorRegex = str(input.vendorRegex).trim().slice(0, 300);
  const hostnameRegex = str(input.hostnameRegex).trim().slice(0, 300);
  const ttlClass = TTL_CLASSES.includes(input.ttlClass as TtlClass) ? (input.ttlClass as TtlClass) : null;
  const confidence = CONFIDENCES.includes(input.confidence as RuleConfidence)
    ? (input.confidence as RuleConfidence)
    : 'medium';
  const priority = Math.max(0, Math.min(100, Math.round(Number(input.priority) || 50)));
  const categoryId = Number(input.categoryId);
  if (!vendorRegex && !hostnameRegex && !ttlClass) {
    return { error: 'A rule needs a vendor pattern, hostname pattern or TTL class.' };
  }
  const bad = validateRegex(vendorRegex) ?? validateRegex(hostnameRegex);
  if (bad) {
    return { error: bad };
  }
  if (!getDb().prepare('SELECT id FROM categories WHERE id = ?').get(categoryId)) {
    return { error: 'Choose a device type.' };
  }
  const id = Number(input.id);
  if (Number.isInteger(id) && id > 0) {
    getDb()
      .prepare(
        `UPDATE device_rules SET priority = ?, vendor_regex = ?, hostname_regex = ?, ttl_class = ?,
                category_id = ?, confidence = ? WHERE id = ?`,
      )
      .run(priority, vendorRegex, hostnameRegex, ttlClass, categoryId, confidence, id);
    return null;
  }
  getDb()
    .prepare(
      `INSERT INTO device_rules (priority, vendor_regex, hostname_regex, ttl_class, category_id, confidence)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(priority, vendorRegex, hostnameRegex, ttlClass, categoryId, confidence);
  return null;
}

export function deleteRule(id: number): Fail | null {
  return getDb().prepare('DELETE FROM device_rules WHERE id = ?').run(id).changes > 0
    ? null
    : { error: 'Rule not found.' };
}
