// Recording and playing voices.
import { tidySound, wavBytes, chimeSound } from './logic.js';

export const MAX_SECONDS = 30;
const RATE = 24000;

/** Start recording. Returns { stop() -> Promise<Blob>, cancel() }. onEnd fires if the time limit stops it. */
export async function startRecording(onEnd) {
  if (!navigator.mediaDevices || !window.MediaRecorder) throw new Error('This browser cannot record. Update the tablet, or open Near & Clear in Safari or Chrome.');
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } }); }
  catch (e) {
    throw new Error(e.name === 'NotFoundError' ? 'No microphone was found on this device.' : 'The microphone is switched off for this app. Allow the microphone in your browser or tablet settings, then try again.');
  }
  const rec = new MediaRecorder(stream), chunks = [];
  let limit;
  const done = new Promise((ok, no) => {
    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = () => { clearTimeout(limit); stream.getTracks().forEach(t => t.stop()); ok(new Blob(chunks, { type: rec.mimeType || 'audio/mp4' })); };
    rec.onerror = () => { stream.getTracks().forEach(t => t.stop()); no(new Error('The recording stopped by itself. Please try again.')); };
  });
  done.catch(() => {});
  const end = () => { if (rec.state !== 'inactive') rec.stop(); };
  rec.start();
  limit = setTimeout(() => { if (rec.state !== 'inactive') onEnd(); }, MAX_SECONDS * 1000);
  return { stop: async () => { end(); return polish(await done); }, cancel: end };
}

/** Trim silence, even out the loudness and store as WAV so it plays on any device. */
export async function polish(blob) {
  const AC = window.AudioContext || window.webkitAudioContext, ctx = new AC();
  try {
    const raw = await blob.arrayBuffer();
    const buf = await new Promise((ok, no) => { const p = ctx.decodeAudioData(raw, ok, no); if (p && p.catch) p.catch(no); });
    const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(buf.duration * RATE)), RATE), src = off.createBufferSource();
    src.buffer = buf; src.connect(off.destination); src.start();
    const x = tidySound((await off.startRendering()).getChannelData(0), RATE);
    if (!x) throw new Error('Nothing was heard. Hold the tablet closer and try again.');
    return new Blob([wavBytes(x, RATE)], { type: 'audio/wav' });
  } catch (e) {
    if (/^Nothing/.test(e.message)) throw e;
    if (!blob.size) throw new Error('Nothing was recorded. Please try again.');
    return blob; // could not be converted: keep what was recorded
  } finally { ctx.close().catch(() => {}); }
}

const urls = new WeakMap();
export const urlOf = b => { if (!urls.has(b)) urls.set(b, URL.createObjectURL(b)); return urls.get(b); };

let player = null, token = 0;
export function hush() {
  token++;
  if (player) { player.pause(); player = null; }
  if (window.speechSynthesis) speechSynthesis.cancel();
}
// The reminder bell. Browsers only let a page make sound by itself after someone has touched it,
// and iPads allow it one player at a time, so one player is kept ready and used for every reminder.
const bell = new Audio();
let ready = false, chime, soft, quiet;
export const bellReady = () => ready;
/** Try to get the bell ready. Works on any touch; some installed apps allow it with no touch at all. */
export async function readyBell() {
  if (ready || !bell.paused) return;
  quiet = quiet || new Blob([wavBytes(new Float32Array(2400), RATE)], { type: 'audio/wav' });
  bell.onended = bell.onerror = null; bell.src = urlOf(quiet);
  try { await bell.play(); ready = true; } catch { /* not allowed yet */ }
}
const onBell = blob => new Promise(ok => {
  bell.onended = () => ok(true); bell.onerror = () => ok(false);
  bell.src = urlOf(blob); bell.play().then(() => { ready = true; }).catch(() => ok(false));
});
/** Chime, then the family's voice (or the words read aloud). A gentle one chimes once, not three times. */
export async function ring({ audio, text }, speak = true, gentle = false) {
  hush();
  const mine = token; player = bell;
  chime = chime || new Blob([wavBytes(chimeSound(RATE), RATE)], { type: 'audio/wav' });
  soft = soft || new Blob([wavBytes(chimeSound(RATE).subarray(0, RATE * 1.4), RATE)], { type: 'audio/wav' });
  await onBell(gentle ? soft : chime);
  if (mine !== token) return;
  if (audio && await onBell(audio)) return;
  if (mine === token) await say({ text }, speak);
}

/** Play a recording, or read the words aloud if there is none. Resolves when it finishes. */
export function say({ audio, text }, speak = true) {
  hush();
  const mine = token;
  return new Promise(ok => {
    const end = () => { if (mine === token) ok(true); else ok(false); };
    const read = () => {
      if (!speak || !text || !window.speechSynthesis) return end();
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 0.85; u.lang = document.documentElement.lang || 'en';
      u.onend = u.onerror = end;
      window._utter = u; // Chrome forgets the ending if nothing holds on to this
      speechSynthesis.speak(u);
      setTimeout(end, 3000 + text.length * 160); // some tablets never report the end
    };
    if (!audio) return read();
    player = new Audio(urlOf(audio));
    player.onended = end;
    player.onerror = read;
    player.play().catch(() => { if (mine === token) read(); else ok(false); });
  });
}
