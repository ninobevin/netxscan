export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' });
}

export function deviceLabel(device: { hostname: string | null; ipv4: string }): string {
  return device.hostname?.trim() || device.ipv4;
}
