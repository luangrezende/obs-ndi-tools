#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { findOnsets, median, pairWithMotion, parseSeries } from '../lib/av-sync.mjs';

const file = process.argv[2];
if (!file || file === '-h' || file === '--help') {
  console.log(`usage: av-sync <recording>

Clap your hands in front of the camera a few times (about one second apart), record it, and pass the file.
Prints, for each clap, when it was heard and when the hands moved most, and the median video lag in ms
(positive = video behind audio: delay the audio by that much). Needs ffmpeg on PATH.`);
  process.exit(file ? 0 : 2);
}

const AUDIO_KEY = 'lavfi.astats.Overall.Peak_level';
const VIDEO_KEY = 'lavfi.signalstats.YAVG';
const ffmpeg = (args) => execFileSync('ffmpeg', ['-hide_banner', '-nostats', '-loglevel', 'error', '-i', file, ...args, '-f', 'null', '-'],
  { encoding: 'utf8', maxBuffer: 1 << 28 });

const audio = parseSeries(ffmpeg(['-map', '0:a:0', '-af',
  `asetnsamples=n=480:p=0,astats=metadata=1:reset=1,ametadata=print:key=${AUDIO_KEY}:file=-`]), AUDIO_KEY);
const video = parseSeries(ffmpeg(['-map', '0:v:0', '-vf',
  `scale=320:-2,tblend=all_mode=difference,signalstats,metadata=print:key=${VIDEO_KEY}:file=-`]), VIDEO_KEY);

const { floor, onsets } = findOnsets(audio);
const claps = pairWithMotion(onsets, video);
console.log(JSON.stringify({ audioFloorDb: floor, claps, medianVideoLagMs: median(claps.map((c) => c.lagMs)) }, null, 2));
