import type { AdhicsScript } from '../../shared/adhics-types';

/** A check the app adds once. Device types are named, because their ids differ per database. */
export type BasicCheck = Pick<AdhicsScript, 'name' | 'description' | 'runner' | 'severity' | 'body'> & {
  controlCode: string;
  deviceTypes: string[];
  /** The version of the basic checks that first had it. Left out for version 1. */
  addedIn?: number;
};

export const WINDOWS_PCS = ['Workstation (PC)', 'Workstation (Laptop)'];

/** Devices on the network that cannot run a Windows script. */
export const NETWORK_DEVICES = [
  'CCTV Camera',
  'NVR',
  'Managed Switch',
  'Firewall',
  'Printer',
  'Biometric device',
  'NAS',
  'Other device',
];
