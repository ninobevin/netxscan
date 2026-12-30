import { createSocket } from 'node:dgram';

export const LOOKUP_TIMEOUT_MS = 1500;

type Question = {
  ipv4: string;
  port: number;
  message: Buffer;
  /** Reads the name from the answer. May throw when the answer is damaged. */
  parse: (answer: Buffer) => string | null;
};

/** Sends one UDP message and reads the name in the answer, or null when there is none. */
export function askUdp(
  { ipv4, port, message, parse }: Question,
  signal: AbortSignal,
): Promise<string | null> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve(null);
      return;
    }
    const socket = createSocket('udp4');
    const finish = (name: string | null) => {
      clearTimeout(timer);
      signal.removeEventListener('abort', giveUp);
      socket.removeAllListeners('message');
      socket.close(() => resolve(name));
    };
    const giveUp = () => finish(null);
    const timer = setTimeout(giveUp, LOOKUP_TIMEOUT_MS);
    signal.addEventListener('abort', giveUp, { once: true });
    socket.once('error', giveUp);
    socket.on('message', (answer, sender) => {
      if (sender.address !== ipv4) {
        return;
      }
      try {
        finish(parse(answer));
      } catch {
        finish(null);
      }
    });
    socket.send(message, port, ipv4);
  });
}
