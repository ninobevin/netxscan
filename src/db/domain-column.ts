import type { AppDatabase } from './client';
import { addMissingColumns } from './add-missing-columns';
import { dropTableRule } from './device-identity';

/**
 * Adds whether each device is in the Windows domain, where null means not known. Earlier versions
 * allowed only two reasons for not checking a device, so that rule goes.
 */
export function migrateDomainColumn(db: AppDatabase): void {
  addMissingColumns(db, 'assets', { in_domain: 'INTEGER' });
  dropTableRule(
    db,
    'assessment_devices',
    /(?<=\bnot_checked_reason TEXT)\s+CHECK\s*\(not_checked_reason IN \([^)]*\)\)/i,
  );
}
