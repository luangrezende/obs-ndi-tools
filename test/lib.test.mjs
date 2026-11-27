import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { authResponse, connectionSettings, obsConfigPath } from '../lib/obs.mjs';
import { FreezeDetector } from '../lib/freeze.mjs';
import { findOnsets, median, pairWithMotion, parseSeries } from '../lib/av-sync.mjs';

const b64sha = (s) => createHash('sha256').update(s).digest('base64');

test('auth response follows the obs-websocket v5 two-step hash', () => {
  const secret = b64sha('pw' + 'salt');
  assert.equal(authResponse('pw', 'salt', 'challenge'), b64sha(secret + 'challenge'));
});

test('connection settings come from the OBS config file', () => {
  const env = { APPDATA: 'C:\\AppData' };
  const read = (path) => {
    assert.equal(path, obsConfigPath(env));
    return JSON.stringify({ server_port: 4466, server_password: 'secret', auth_required: true });
  };
  assert.deepEqual(connectionSettings(env, read), { host: '127.0.0.1', port: 4466, password: 'secret' });
});

test('env vars override the file and a missing file falls back to defaults', () => {
  const missing = () => { throw new Error('ENOENT'); };
  assert.deepEqual(connectionSettings({ APPDATA: 'x' }, missing), { host: '127.0.0.1', port: 4455, password: '' });
  const env = { APPDATA: 'x', OBS_WS_HOST: '10.0.0.2', OBS_WS_PORT: '4460', OBS_WS_PASSWORD: 'p' };
  assert.deepEqual(connectionSettings(env, () => '{"server_port":1,"server_password":"q"}'),
    { host: '10.0.0.2', port: 4460, password: 'p' });
});

test('password is ignored when the config says auth is off', () => {
  const read = () => JSON.stringify({ server_port: 4455, server_password: 'old', auth_required: false });
  assert.equal(connectionSettings({ APPDATA: 'x' }, read).password, '');
});

test('freeze detector fires after N identical thumbnails and then starts over', () => {
  const d = new FreezeDetector(2);
  assert.deepEqual(['a', 'a', 'a'].map((f) => d.observe(f)), [false, false, true]);
  assert.deepEqual(['a', 'a', 'a'].map((f) => d.observe(f)), [false, false, true]);
});

test('freeze detector resets on any change', () => {
  const d = new FreezeDetector(2);
  assert.deepEqual(['a', 'a', 'b', 'b', 'c', 'c', 'c'].map((f) => d.observe(f)),
    [false, false, false, false, false, false, true]);
});

const ffmpegOutput = (key, points) => points
  .map(([t, v]) => `frame:0    pts:0       pts_time:${t}\n${key}=${v}`).join('\n');

test('parseSeries reads pts_time / value pairs and maps -inf to -120', () => {
  const text = ffmpegOutput('k', [[0.01, -60], [0.02, '-inf'], [0.03, -10]]) + '\nunrelated=1';
  assert.deepEqual(parseSeries(text, 'k'), { pts: [0.01, 0.02, 0.03], val: [-60, -120, -10] });
});

test('claps are found once per rise above the floor and paired with the biggest motion', () => {
  const audioPoints = [];
  for (let i = 0; i < 400; i++) {
    const t = +(i * 0.01).toFixed(2);
    const clap = (t >= 1.0 && t < 1.05) || (t >= 2.5 && t < 2.55);
    audioPoints.push([t, clap ? -6 : -55]);
  }
  const audio = parseSeries(ffmpegOutput('a', audioPoints), 'a');
  const { floor, onsets } = findOnsets(audio);
  assert.equal(floor, -55);
  assert.deepEqual(onsets, [1, 2.5]);

  const video = { pts: [0.9, 1.08, 1.2, 2.4, 2.62, 3.0], val: [1, 30, 5, 2, 40, 3] };
  const pairs = pairWithMotion(onsets, video);
  assert.deepEqual(pairs.map((p) => p.lagMs), [80, 120]);
  assert.equal(median(pairs.map((p) => p.lagMs)), 120);
});

test('an onset with no video frame in range is dropped, and median of nothing is null', () => {
  assert.deepEqual(pairWithMotion([5], { pts: [1, 2], val: [9, 9] }), []);
  assert.equal(median([]), null);
  assert.deepEqual(findOnsets({ pts: [], val: [] }), { floor: null, onsets: [] });
});
