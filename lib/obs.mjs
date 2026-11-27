import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { homedir } from 'node:os';

export const sha256b64 = (s) => createHash('sha256').update(s).digest('base64');

// obs-websocket v5 auth: base64(sha256(base64(sha256(password + salt)) + challenge))
export const authResponse = (password, salt, challenge) => sha256b64(sha256b64(password + salt) + challenge);

export function obsConfigPath(env = process.env) {
  const appData = env.APPDATA
    ?? (process.platform === 'darwin' ? join(homedir(), 'Library', 'Application Support') : join(homedir(), '.config'));
  return join(appData, 'obs-studio', 'plugin_config', 'obs-websocket', 'config.json');
}

/** Port and password from OBS_WS_* env vars, falling back to OBS's own obs-websocket config file. */
export function connectionSettings(env = process.env, readFile = readFileSync) {
  let file = {};
  try { file = JSON.parse(readFile(obsConfigPath(env), 'utf8')); } catch { /* not on this machine */ }
  return {
    host: env.OBS_WS_HOST ?? '127.0.0.1',
    port: Number(env.OBS_WS_PORT ?? file.server_port ?? 4455),
    password: env.OBS_WS_PASSWORD ?? (file.auth_required === false ? '' : file.server_password ?? ''),
  };
}

export function connect({ host, port, password, events = 0 } = connectionSettings()) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://${host}:${port}`);
    const pending = new Map();
    const listeners = new Set();
    let nextId = 1;
    const call = (requestType, requestData = {}) => new Promise((res, rej) => {
      const requestId = String(nextId++);
      pending.set(requestId, { res, rej });
      ws.send(JSON.stringify({ op: 6, d: { requestType, requestId, requestData } }));
    });
    const onEvent = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
    ws.onerror = () => reject(new Error(`cannot connect to obs-websocket at ${host}:${port} (is OBS running with WebSocket enabled?)`));
    ws.onclose = () => { for (const p of pending.values()) p.rej(new Error('connection closed')); pending.clear(); };
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.op === 0) {
        const identify = { rpcVersion: 1, eventSubscriptions: events };
        if (msg.d.authentication) identify.authentication = authResponse(password, msg.d.authentication.salt, msg.d.authentication.challenge);
        ws.send(JSON.stringify({ op: 1, d: identify }));
      } else if (msg.op === 2) {
        resolve({ ws, call, onEvent, close: () => ws.close() });
      } else if (msg.op === 5) {
        for (const fn of listeners) fn(msg.d);
      } else if (msg.op === 7) {
        const p = pending.get(msg.d.requestId);
        if (!p) return;
        pending.delete(msg.d.requestId);
        if (msg.d.requestStatus.result) p.res(msg.d.responseData ?? {});
        else p.rej(new Error(`${msg.d.requestType}: ${msg.d.requestStatus.code} ${msg.d.requestStatus.comment ?? ''}`.trim()));
      }
    };
  });
}
