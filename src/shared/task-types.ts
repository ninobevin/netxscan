/** The task that is running now. Only one task runs at a time. */
export type RunningTask = {
  kind: 'scan' | 'accessibility' | 'checks' | 'ai' | 'backup';
  /** What the user sees, such as "Quick scan of 192.168.1.0/24". */
  label: string;
  done: number;
  /** Null when the task can't tell how much work there is. */
  total: number | null;
};
