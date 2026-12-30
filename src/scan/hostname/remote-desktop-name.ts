import { connect } from 'node:net';
import { connect as startTls } from 'node:tls';
import { LOOKUP_TIMEOUT_MS } from './ask-udp';

const RDP_PORT = 3389;
/** Asks Remote Desktop to switch to TLS. This is the first step of every connection. */
const TLS_REQUEST = Buffer.from([
  0x03, 0x00, 0x00, 0x13, 0x0e, 0xe0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x08, 0x00, 0x03,
  0x00, 0x00, 0x00,
]);
const ANSWER_KIND_OFFSET = 11;
const ACCEPTED = 0x02;

/**
 * Reads the computer name from the certificate that Windows made for Remote Desktop. It only
 * looks at the certificate, then disconnects. It never signs in.
 */
export function askRemoteDesktop(ipv4: string, signal: AbortSignal): Promise<string | null> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve(null);
      return;
    }
    const socket = connect({ host: ipv4, port: RDP_PORT });
    const finish = (name: string | null) => {
      clearTimeout(timer);
      signal.removeEventListener('abort', giveUp);
      socket.destroy();
      resolve(name);
    };
    const giveUp = () => finish(null);
    const timer = setTimeout(giveUp, LOOKUP_TIMEOUT_MS);
    signal.addEventListener('abort', giveUp, { once: true });
    socket.on('error', giveUp);
    socket.once('close', giveUp);
    socket.once('connect', () => socket.write(TLS_REQUEST));
    socket.once('data', (answer) => {
      if (answer[ANSWER_KIND_OFFSET] !== ACCEPTED) {
        giveUp();
        return;
      }
      // Windows signs this certificate itself, so it can't be verified. Nothing secret is sent.
      const tls = startTls({ socket, rejectUnauthorized: false });
      tls.on('error', giveUp);
      tls.once('secureConnect', () => {
        const name = tls.getPeerCertificate().subject?.CN;
        finish(typeof name === 'string' ? name : null);
      });
    });
  });
}
