export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' });
}

type LabelledDevice = { name?: string | null; hostname: string | null; ipv4: string };

/** The name someone gave it, or else its hostname or IP address. */
export function deviceLabel({ name, hostname, ipv4 }: LabelledDevice): string {
  return name || hostname?.trim() || ipv4;
}
