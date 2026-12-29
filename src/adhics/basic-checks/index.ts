import { MANUAL_CHECKS } from './manual-checks';
import { NMAP_CHECKS } from './nmap-checks';
import type { BasicCheck } from './types';
import { WINRM_CHECKS } from './winrm-checks';

/**
 * Starting checks for the Basic and Transitional technical controls.
 * AM 4.4 has none, because there is no device type for medical devices.
 */
export const BASIC_CHECKS: BasicCheck[] = [...WINRM_CHECKS, ...NMAP_CHECKS, ...MANUAL_CHECKS];
