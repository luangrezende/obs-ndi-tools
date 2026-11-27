#!/usr/bin/env node
import { appendFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { connect, connectionSettings, sha256b64 } from '../lib/obs.mjs';
import { FreezeDetector } from '../lib/freeze.mjs';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    interval: { type: 'string', default: '5' },
    checks: { type: 'string', default: '2' },
    log: { type: 'string' },
    help: { type: 'boolean', short: 'h' },
  },
});
if (values.help || positionals.length !== 1) {
  console.log(`usage: obs-freeze-watchdog <source name> [--interval 5] [--checks 2] [--log file]

Grabs a small thumbnail of the source every --interval seconds. When it is identical for --checks checks in a row,
the source is deactivated and reactivated (the same as unticking and ticking "active" on an NDI source).`);
  process.exit(values.help ? 0 : 2);
}

const source = positionals[0];
const intervalMs = Number(values.interval) * 1000;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (msg) => {
  const line = `${new Date().toISOString()} ${msg}`;
  console.log(line);
  if (values.log) try { appendFileSync(values.log, line + '\n'); } catch { /* keep watching even if the log is locked */ }
};

async function watch({ ws, call }) {
  log(`watching '${source}'`);
  const detector = new FreezeDetector(Number(values.checks));
  while (ws.readyState === WebSocket.OPEN) {
    const { imageData } = await call('GetSourceScreenshot', { sourceName: source, imageFormat: 'png', imageWidth: 160, imageHeight: 90 });
    if (detector.observe(sha256b64(imageData))) {
      log('frame frozen; reactivating the source');
      await call('SetInputSettings', { inputName: source, inputSettings: { active: false } });
      await wait(1500);
      await call('SetInputSettings', { inputName: source, inputSettings: { active: true } });
      await wait(5000);
    }
    await wait(intervalMs);
  }
}

for (;;) {
  try { await watch(await connect(connectionSettings())); } catch (e) { log(e.message); }
  await wait(10_000);
}
