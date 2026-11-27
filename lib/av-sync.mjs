/** Parses ffmpeg `metadata=print` / `ametadata=print` output into time and value series for one key. */
export function parseSeries(text, key) {
  const pts = [];
  const val = [];
  let t = null;
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/pts_time:([\d.]+)/);
    if (m) { t = Number(m[1]); continue; }
    if (line.startsWith(key + '=') && t !== null) {
      const v = Number(line.slice(key.length + 1));
      pts.push(t);
      val.push(Number.isFinite(v) ? v : -120);
    }
  }
  return { pts, val };
}

/** Clap onsets: audio peak rises well above the median floor, at least `gap` seconds apart. */
export function findOnsets(audio, { riseDb = 25, minDb = -30, gap = 0.8 } = {}) {
  if (!audio.val.length) return { floor: null, onsets: [] };
  const floor = [...audio.val].sort((a, b) => a - b)[Math.floor(audio.val.length * 0.5)];
  const onsets = [];
  for (let i = 1; i < audio.val.length; i++) {
    const t = audio.pts[i];
    const rising = audio.val[i] > floor + riseDb && audio.val[i] > minDb && audio.val[i - 1] <= floor + riseDb;
    if (rising && (!onsets.length || t - onsets.at(-1) > gap)) onsets.push(t);
  }
  return { floor, onsets };
}

/** For each audio onset, the video frame with the most motion in [-before, +after] seconds around it. */
export function pairWithMotion(onsets, video, { before = 0.15, after = 0.8 } = {}) {
  return onsets.map((ta) => {
    let best = -1;
    let bt = null;
    for (let i = 0; i < video.pts.length; i++) {
      const tv = video.pts[i];
      if (tv < ta - before || tv > ta + after) continue;
      if (video.val[i] > best) { best = video.val[i]; bt = tv; }
    }
    return bt === null ? null : { audio: ta, video: bt, lagMs: Math.round((bt - ta) * 1000) };
  }).filter(Boolean);
}

export function median(values) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}
