#!/usr/bin/env node
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect, connectionSettings } from '../lib/obs.mjs';

const USAGE = `usage: obs-cli <command>

  inspect <scene> <source>     canvas, program scene, source transform, settings and filters
  record [seconds=20]          start a recording, stop after N seconds, print the file path
  meter <input> [seconds=5]    peak audio level of an input, in dBFS
  shot <source> [file]         save a 1280x720 PNG screenshot of a source
  call <Request> [json]        send any obs-websocket request and print the response`;

const [command, a, b] = process.argv.slice(2);
if (!command || command === '-h' || command === '--help') {
  console.log(USAGE);
  process.exit(command ? 0 : 2);
}
const INPUT_VOLUME_METERS = 1 << 16;
const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));

let obs;
try {
  obs = await connect({ ...connectionSettings(), events: command === 'meter' ? INPUT_VOLUME_METERS : 0 });
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
try {
  if (command === 'record') {
    await obs.call('StartRecord');
    await sleep(Number(a ?? 20));
    console.log((await obs.call('StopRecord')).outputPath);
  } else if (command === 'meter') {
    if (!a) throw new Error('meter needs an input name');
    let peak = 0;
    let samples = 0;
    obs.onEvent((e) => {
      if (e.eventType !== 'InputVolumeMeters') return;
      for (const i of e.eventData.inputs) {
        if (i.inputName !== a || !i.inputLevelsMul.length) continue;
        peak = Math.max(peak, ...i.inputLevelsMul.map((c) => c[2]));
        samples++;
      }
    });
    const seconds = Number(b ?? 5);
    await sleep(seconds);
    console.log(`${a}: peak ${peak > 0 ? (20 * Math.log10(peak)).toFixed(1) : '-inf'} dBFS over ${seconds}s (${samples} readings)`);
  } else if (command === 'shot') {
    if (!a) throw new Error('shot needs a source name');
    const out = b ?? join(tmpdir(), 'obs-source-shot.png');
    await obs.call('SaveSourceScreenshot', { sourceName: a, imageFormat: 'png', imageFilePath: out, imageWidth: 1280, imageHeight: 720 });
    console.log(out);
  } else if (command === 'call') {
    if (!a) throw new Error('call needs a request type, e.g. GetVersion');
    console.log(JSON.stringify(await obs.call(a, b ? JSON.parse(b) : {}), null, 2));
  } else if (command === 'inspect') {
    if (!a || !b) throw new Error('inspect needs <scene> <source>');
    const video = await obs.call('GetVideoSettings');
    const { sceneItemId } = await obs.call('GetSceneItemId', { sceneName: a, sourceName: b });
    const { sceneItemTransform } = await obs.call('GetSceneItemTransform', { sceneName: a, sceneItemId });
    const { currentProgramSceneName } = await obs.call('GetCurrentProgramScene');
    const { inputSettings } = await obs.call('GetInputSettings', { inputName: b });
    const { filters } = await obs.call('GetSourceFilterList', { sourceName: b });
    const vcam = await obs.call('GetVirtualCamStatus').catch(() => ({}));
    console.log(JSON.stringify({
      canvas: `${video.baseWidth}x${video.baseHeight}`, programScene: currentProgramSceneName, virtualCam: vcam.outputActive,
      sceneItemId, transform: sceneItemTransform, inputSettings,
      filters: filters.map((f) => `${f.filterName} (${f.filterKind}) ${f.filterEnabled ? 'on' : 'off'}`),
    }, null, 2));
  } else {
    throw new Error(`unknown command '${command}'\n\n${USAGE}`);
  }
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  obs.close();
}
