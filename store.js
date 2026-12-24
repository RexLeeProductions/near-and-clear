// Everything is kept on this device, in one small database. Only share.js ever sends anything, and only when family sharing is on.
import { cleanData, newId } from './logic.js';

let dbp;
const open = () => dbp || (dbp = new Promise((ok, no) => {
  const r = indexedDB.open('near-and-clear', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => { dbp = null; no(r.error); };
}));
const get = async k => { const db = await open(); return new Promise((ok, no) => { const r = db.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
async function put(pairs) {
  const db = await open();
  return new Promise((ok, no) => {
    const t = db.transaction('kv', 'readwrite');
    for (const [k, v] of pairs) t.objectStore('kv').put(v, k);
    t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error || new Error('Could not save'));
  });
}

const KEYS = ['settings', 'questions', 'plan', 'nudges', 'stories', 'greetings', 'taps'];
export async function load() {
  const vals = await Promise.all(KEYS.map(get)), raw = {};
  KEYS.forEach((k, i) => { raw[k] = vals[i]; });
  return cleanData(raw);
}
export const loadShare = () => get('share'); // this device's side of family sharing; never part of a backup
export const saveShare = s => put([['share', s]]);
export const loadCode = () => get('code'); // the unlock code typed on this device; never part of a backup or family sharing
export const saveCode = c => put([['code', c]]);
export const save = (data, ...keys) => put((keys.length ? keys : KEYS).map(k => [k, data[k]]));

const toUrl = b => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(b); });
function fromUrl(u) {
  const m = /^data:((?:image|audio)\/[\w.+-]+)(?:;[\w=.-]+)*;base64,([A-Za-z0-9+/=]*)$/.exec(u || '');
  if (!m) return null;
  return new Blob([Uint8Array.from(atob(m[2]), c => c.charCodeAt(0))], { type: m[1] });
}

/** One file holding the photos, the recordings and every setting. */
export async function backupFile(data) {
  const questions = await Promise.all(data.questions.map(async q => ({
    ...q, photo: q.photo ? await toUrl(q.photo) : null,
    answers: await Promise.all(q.answers.map(async a => ({ ...a, audio: a.audio ? await toUrl(a.audio) : null }))),
  })));
  const media = x => Promise.all(x.map(async m => ({ ...m, photo: m.photo ? await toUrl(m.photo) : null, audio: m.audio ? await toUrl(m.audio) : null })));
  const nudges = await media(data.nudges), stories = await media(data.stories), greetings = await media(data.greetings);
  return new Blob([JSON.stringify({ app: 'near-and-clear', version: 1, ...data, questions, nudges, stories, greetings })], { type: 'application/json' });
}
export function readBackup(text) {
  let raw;
  try { raw = JSON.parse(text); } catch { throw new Error('That file is not a Near & Clear backup.'); }
  if (!raw || raw.app !== 'near-and-clear') throw new Error('That file is not a Near & Clear backup.');
  return cleanData(raw, fromUrl);
}

/** Starter questions, so the clock can be tried before anything is recorded. */
export function examples() {
  const a = (text, parts = [], days = []) => ({ id: newId(), text, parts, days, audio: null });
  const q = (label, emoji, ...answers) => ({ id: newId(), label, emoji, photo: null, date: '', answers });
  return {
    questions: [
      q('Where is Anna?', '👩', a('Anna is fine. She will be here soon.'), a('Anna is at work. She will be home for supper.', ['morning', 'afternoon'], [1, 2, 3, 4, 5])),
      q('Where am I?', '🏠', a('You are at home, safe and sound.')),
      q('When do we eat?', '🍽️', a('There is always something good to eat. Just ask.'), a('Lunch is at noon.', ['morning']), a('Supper is at half past five.', ['afternoon']), a('We have had supper. Breakfast is in the morning.', ['night'])),
      q('What do I do now?', '💙', a('There is nothing you need to do. You can sit and relax.')),
    ],
    stories: [
      { id: newId(), label: 'You are loved', text: 'You are safe, and you are loved. Everything is taken care of today.', emoji: '💙', photo: null, audio: null },
      { id: newId(), label: 'A sunny garden', text: 'Picture a sunny garden. The birds are singing, the roses are out, and there is a warm cup of tea in your hand.', emoji: '🌷', photo: null, audio: null },
    ],
    greetings: [{ id: newId(), label: 'Hello from the family', text: 'Hello from all of us. We love you, and we are thinking of you.', emoji: '💛', photo: null, audio: null, date: '', last: 0 }],
    plan: [
      { id: newId(), time: '08:30', text: 'Breakfast', days: [], date: '' },
      { id: newId(), time: '12:00', text: 'Lunch', days: [], date: '' },
      { id: newId(), time: '15:00', text: 'Tea and a visit', days: [], date: '' },
      { id: newId(), time: '17:30', text: 'Supper', days: [], date: '' },
    ],
  };
}
