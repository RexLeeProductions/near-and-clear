// Family sharing: keeps a family's devices in step through the small online service in server/worker.js.
// Everything is locked with a key that only the family's devices have. The key travels in the invitation
// link after the "#", a part of a link that browsers never send to any website.
import { cleanData } from './logic.js';
import { loadShare, saveShare } from './store.js';

const PRACTICE = ['localhost', '127.0.0.1'].includes(location.hostname) && !location.search.includes('live'); // add ?live on this computer to use the real service
export const SERVER = PRACTICE ? 'http://localhost:8795/' : 'https://near-and-clear.rexleeproductions.workers.dev/'; // empty hides sharing

const WHY = {
  invite: 'That invitation has been used already or is too old. Ask for a new one.',
  people: 'This family already has the most people it can have. Remove someone first.',
  invites: 'There are ten unused invitations. Cancel them, then make a new one.',
  busy: 'Family sharing is very busy today. Please try again tomorrow.',
  full: 'There is no more room online for this family. Remove a few old stories or greetings.',
  big: 'One item is too big to send. Remove one of its recordings, or make it shorter.',
  level: 'Your access level doesn’t allow that change.',
  removed: 'This device is no longer part of the family.',
  offline: 'No connection right now. It will try again by itself.',
};
class Trouble extends Error { constructor(code) { super(WHY[code] || 'Family sharing had a problem. It will try again by itself.'); this.code = code; } }

// ---------- locking ----------

const to64 = u => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
const from64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const url64 = u => to64(u).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unurl64 = s => from64(s.replace(/-/g, '+').replace(/_/g, '/'));
const utf = s => new TextEncoder().encode(s);
let keyFor = '', key;
async function useKey(k) { if (k !== keyFor) { key = await crypto.subtle.importKey('raw', unurl64(k), 'AES-GCM', false, ['encrypt', 'decrypt']); keyFor = k; } return key; }
/** `place` says where the parcel belongs, so one can't be swapped for another. */
export async function lock(k, bytes, place) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), box = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf(place) }, await useKey(k), bytes));
  const out = new Uint8Array(12 + box.length); out.set(iv); out.set(box, 12); return to64(out);
}
export async function unlock(k, text, place) {
  const b = from64(text); return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12), additionalData: utf(place) }, await useKey(k), b.subarray(12)));
}

// ---------- making recordings four times smaller for the trip (IMA ADPCM) ----------

const STEP = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];
const TURN = [-1, -1, -1, -1, 2, 4, 6, 8];
function coder() {
  let at = 0, i = 0;
  const move = c => { const s = STEP[i]; let d = s >> 3; if (c & 4) d += s; if (c & 2) d += s >> 1; if (c & 1) d += s >> 2; at = Math.max(-32768, Math.min(32767, at + (c & 8 ? -d : d))); i = Math.max(0, Math.min(88, i + TURN[c & 7])); return at; };
  return { move, code(x) { let s = STEP[i], d = x - at, c = 0; if (d < 0) { c = 8; d = -d; } if (d >= s) { c |= 4; d -= s; } s >>= 1; if (d >= s) { c |= 2; d -= s; } s >>= 1; if (d >= s) c |= 1; move(c); return c; } };
}
const ourWav = b => b.length > 44 && b[0] === 82 && b[8] === 87 && b[20] === 1 && b[22] === 1 && b[34] === 16 && b[36] === 100; // the plain sort Near & Clear makes
export function squeeze(b) {
  const v = new DataView(b.buffer, b.byteOffset), n = (b.length - 44) >> 1, out = new Uint8Array((n + 1) >> 1), c = coder();
  for (let i = 0; i < n; i++) out[i >> 1] |= c.code(v.getInt16(44 + i * 2, true)) << (i & 1 ? 4 : 0);
  return { head: b.slice(0, 44), n, out };
}
export function unsqueeze(head, n, small) {
  const b = new Uint8Array(44 + n * 2), v = new DataView(b.buffer), c = coder(); b.set(head);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, c.move((small[i >> 1] >> (i & 1 ? 4 : 0)) & 15), true);
  return b;
}

// ---------- parcels: the words as JSON, then the photos and recordings ----------

const bytesOf = async b => new Uint8Array(await b.arrayBuffer());
const MEDIA = /^(image\/(jpeg|png|webp)|audio\/[\w.+-]+)$/;
async function swapMedia(x, change) { // rebuilds an item with each photo or recording changed
  if (x instanceof Blob || (x && x.$media)) return change(x);
  if (Array.isArray(x)) { const out = []; for (const y of x) out.push(await swapMedia(y, change)); return out; }
  if (x && typeof x === 'object') { const out = {}; for (const k of Object.keys(x)) out[k] = await swapMedia(x[k], change); return out; }
  return x;
}
export async function pack(item) {
  const parts = [];
  const words = utf(JSON.stringify(await swapMedia(item, async blob => {
    const b = await bytesOf(blob), type = blob.type.split(';')[0];
    if (ourWav(b)) { const s = squeeze(b); parts.push(s.out); return { $media: 1, type, size: s.out.length, n: s.n, head: to64(s.head) }; }
    parts.push(b); return { $media: 1, type, size: b.length };
  })));
  const out = new Uint8Array(4 + words.length + parts.reduce((n, p) => n + p.length, 0));
  new DataView(out.buffer).setUint32(0, words.length); out.set(words, 4);
  let at = 4 + words.length; for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
export async function unpack(b) {
  const n = new DataView(b.buffer, b.byteOffset).getUint32(0); let at = 4 + n;
  return swapMedia(JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n))), async m => {
    const part = b.subarray(at, at += m.size); if (!MEDIA.test(m.type)) return null;
    return new Blob([m.head && m.n <= part.length * 2 ? unsqueeze(from64(m.head), m.n, part) : part], { type: m.type });
  });
}

// ---------- what is shared ----------

const LISTS = { question: 'questions', nudge: 'nudges', story: 'stories', greeting: 'greetings' };
/** Everything this device could send, without the things that belong to one device only. */
export function pieces(data, role = 'tablet') {
  const out = [], s = data.settings;
  if (role !== 'family') {
    out.push({ id: 'settings', kind: 'settings', v: { hour24: s.hour24, dim: s.dim, speak: s.speak, hours: s.hours, greets: s.greets, order: data.questions.map(q => q.id) } });
    out.push({ id: 'plan', kind: 'plan', v: { plan: data.plan } });
  }
  for (const [kind, list] of Object.entries(LISTS)) {
    if (role === 'family' && kind !== 'story' && kind !== 'greeting') continue;
    for (const { last, heard, by, ...v } of data[list]) out.push({ id: v.id, kind, v });
  }
  return out;
}
const marks = new WeakMap();
async function mark(b) { if (!marks.has(b)) marks.set(b, url64(new Uint8Array(await crypto.subtle.digest('SHA-256', await b.arrayBuffer())))); return marks.get(b); }
/** The same for two items only when every word, photo and recording is the same. */
const print = async v => JSON.stringify(await swapMedia(v, mark));

const sortQuestions = data => { const o = data.settings.order || [], at = q => { const i = o.indexOf(q.id); return i < 0 ? 99 : i; }; data.questions.sort((a, b) => at(a) - at(b)); };
/** Put something that arrived into this device's data. Nothing from outside is used before cleanData has checked it. */
export function put(data, id, kind, v, author, now) {
  if (kind === 'settings') { const c = cleanData({ settings: v }).settings; for (const k of ['hour24', 'dim', 'speak', 'hours', 'greets', 'order']) data.settings[k] = c[k]; sortQuestions(data); return ['settings', 'questions']; }
  if (kind === 'plan') { data.plan = cleanData(v).plan; return ['plan']; }
  const list = LISTS[kind]; if (!list) return [];
  const [x] = cleanData({ [list]: [{ ...v, id }] })[list]; if (!x) return [];
  const old = data[list].find(y => y.id === id);
  if ('by' in x) x.by = author;
  if (kind === 'greeting') { // new words or a new recording make it a new greeting again
    const same = old && old.text === x.text && (old.audio ? old.audio.size : 0) === (x.audio ? x.audio.size : 0);
    x.last = old ? old.last : 0; x.heard = same ? old.heard : 0;
  }
  if (kind === 'nudge') x.last = old && old.from === x.from && old.to === x.to && old.every === x.every ? old.last : now; // a new time starts from now
  if (old) Object.assign(old, x); else data[list].push(x);
  if (kind === 'question') sortQuestions(data);
  return [list];
}

// ---------- talking to the service ----------

async function call(op, args = {}, body = '') {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 60000);
  let text;
  try {
    const r = await fetch(SERVER, { method: 'POST', body: JSON.stringify({ op, ...args }) + '\n' + body, signal: stop.signal, credentials: 'omit' });
    if (!r.ok) throw 0; text = await r.text();
  } catch { throw new Trouble('offline'); } finally { clearTimeout(t); }
  const cut = text.indexOf('\n'); let head;
  try { head = JSON.parse(text.slice(0, cut)); } catch { throw new Trouble('offline'); } // a hotel sign-in page, say
  if (head.error) throw new Trouble(head.error);
  return { ...head, body: text.slice(cut + 1) };
}

/**
 * One device's side of the sharing.
 * hooks: data() the app's data, save(...lists), changed(peopleOnly) to redraw, fresh() to empty the data, ended(wasTablet) when this device is out, editing() true while a pull would get in someone's way.
 */
export function makeShare(hooks) {
  let s = null, running = null, timer = 0, trouble = '';
  const mine = (op, args, body) => call(op, { token: s.token, ...args }, body);
  const keep = () => saveShare(s);
  const nameBox = (k, home, name) => lock(k, utf(name), home + '/name');

  async function receive() {
    const got = await mine('items', { since: s.rev }), data = hooks.data();
    if (got.role !== s.role) { // someone changed this phone's access level: start again with only what the new level may see
      Object.assign(s, { role: got.role, rev: 0, known: {}, gone: [], first: false }); await hooks.fresh(); await keep(); return receive();
    }
    const before = JSON.stringify(s.people); s.people = {};
    for (const p of got.people) { let name = ''; try { name = new TextDecoder().decode(await unlock(s.key, p.name, s.home + '/name')).slice(0, 30); } catch { /* unreadable */ } s.people[p.id] = { name, role: p.role, ago: Math.max(0, got.now - p.seen), at: Date.now() }; }
    const orderKept = async () => { const k = s.known.settings, p = pieces(data, 'tablet')[0]; return k && k.print === await print(p.v); };
    let news = false, tidy = await orderKept();
    for (const c of got.items) {
      if (hooks.editing()) return false; // carry on from here once they are done
      const k = s.known[c.id], list = LISTS[c.kind];
      if (k && k.rev >= c.rev) continue;
      if (c.gone) {
        delete s.known[c.id]; s.gone = s.gone.filter(x => x !== c.id);
        if (list && data[list].some(x => x.id === c.id)) { data[list] = data[list].filter(x => x.id !== c.id); await hooks.save(list); news = true; }
        continue;
      }
      if (s.gone.includes(c.id)) continue;
      const own = pieces(data, s.role).find(p => p.id === c.id);
      if (k && own && await print(own.v) !== k.print) { k.rev = c.rev; continue; } // changed here as well: this one is sent next, and wins
      let parcel, v;
      try { parcel = await mine('get', { id: c.id }); } catch (e) { if (e.code === 'missing') continue; throw e; }
      try { v = await unpack(await unlock(s.key, parcel.body, `${s.home}/${c.id}/${parcel.kind}`)); } catch { continue; } // damaged, or not ours
      if (hooks.editing()) return false;
      const lists = put(data, c.id, parcel.kind, v, parcel.author, Date.now());
      await hooks.save(...lists); if (parcel.kind === 'settings') tidy = true;
      const p = pieces(data, 'tablet').find(x => x.id === c.id); if (p) s.known[c.id] = { rev: parcel.rev, print: await print(p.v) };
      await keep(); news = true;
    }
    if (tidy && s.known.settings) s.known.settings.print = await print(pieces(data, 'tablet')[0].v); // questions coming and going is not a change of settings
    s.rev = got.rev; s.first = true; await keep();
    if (news) hooks.changed(false); else if (JSON.stringify(s.people).replace(/"(ago|at)":\d+/g, '') !== before.replace(/"(ago|at)":\d+/g, '')) hooks.changed(true);
    return true;
  }
  async function send() {
    if (!s.first) return; // never send a new phone's empty pages over the tablet's
    let problem = null;
    for (const id of [...s.gone]) { try { await mine('del', { id }); } catch (e) { if (e.code !== 'level') throw e; } s.gone = s.gone.filter(x => x !== id); delete s.known[id]; await keep(); }
    for (const p of pieces(hooks.data(), s.role)) {
      const now = await print(p.v), k = s.known[p.id];
      if (k && k.print === now) continue;
      if (!k && (p.kind === 'story' || p.kind === 'greeting') && !p.v.audio && !p.v.text) continue; // not ready yet
      if (!k && p.kind === 'question' && !p.v.label) continue;
      try {
        const parcel = await lock(s.key, await pack(p.v), `${s.home}/${p.id}/${p.kind}`);
        const { rev } = await mine('put', { id: p.id, kind: p.kind }, parcel);
        s.known[p.id] = { rev, print: now }; await keep();
      } catch (e) { if (!['big', 'full', 'level'].includes(e.code)) throw e; problem = e; }
    }
    if (problem) throw problem;
  }
  async function round(force) {
    try {
      if (!hooks.editing()) await receive();
      if (s && (force || !hooks.editing())) await send();
      trouble = '';
    } catch (e) {
      if (e.code === 'removed' && s) return void await out();
      trouble = e.code ? e.message : 'Family sharing had a problem: ' + e.message;
    }
    if (s) s.checked = trouble ? s.checked : Date.now();
    hooks.status();
  }
  async function out() { const was = s.role; s = null; trouble = ''; await saveShare(null); await hooks.ended(was === 'tablet'); }

  const me = {
    get on() { return !!s; }, get role() { return s ? s.role : ''; }, get id() { return s ? s.me : ''; }, get people() { return s ? s.people : {}; },
    get phone() { return !!s && s.role !== 'tablet'; }, get trouble() { return trouble; }, get checked() { return s ? s.checked : 0; }, get arrived() { return !!s && s.first; },
    async load() { s = await loadShare() || null; },
    /** Make the devices match. One round at a time; calls in between share the next one. */
    async sync(force = false) {
      if (!s) return;
      if (running) { await running; if (!s) return; }
      if (!running) running = round(force).finally(() => { running = null; });
      return running;
    },
    soon(ms = 3000) { if (s) { clearTimeout(timer); timer = setTimeout(() => me.sync(), ms); } },
    async start() { // the tablet turns sharing on
      const k = url64(crypto.getRandomValues(new Uint8Array(32)));
      const got = await call('start', { name: '' });
      s = { home: got.home, me: got.me, token: got.token, role: got.role, key: k, rev: 0, known: {}, gone: [], people: {}, first: true, checked: 0 };
      await keep(); await me.sync();
    },
    async invite(role) { const { invite, ends } = await mine('invite', { role }); return { link: `${location.origin}${location.pathname.replace(/index\.html$/, '')}#join=${invite}.${s.key}`, ends }; },
    async join({ invite, key: k }, name) {
      // the name can only be locked once the family's id is known, so the service hands the id out on joining and the name follows
      const got = await call('join', { invite, name: '' });
      s = { home: got.home, me: got.me, token: got.token, role: got.role, key: k, rev: 0, known: {}, gone: [], people: {}, first: false, checked: 0 };
      await hooks.fresh(); await keep();
      await mine('name', { name: await nameBox(k, got.home, name) });
      await me.sync();
    },
    async setRole(id, role) { await mine('role', { id, role }); await me.sync(); },
    async remove(id) { await mine('remove', { id }); await me.sync(); },
    async uninvite() { await mine('uninvite'); },
    async leave() { try { await mine('remove', { id: s.me }); } catch (e) { if (e.code !== 'removed') throw e; } await out(); },
    async end() { try { await mine('end'); } catch (e) { if (e.code !== 'removed') throw e; } await out(); },
    /** Something was removed on purpose here, so remove it everywhere. Things that merely go missing are never removed elsewhere. */
    async drop(...ids) { if (!s) return; s.gone.push(...ids.filter(id => s.known[id] && !s.gone.includes(id))); await keep(); },
    from: x => (x.by && s && s.people[x.by] ? s.people[x.by].name : ''),
  };
  return me;
}

/** Reads an invitation out of a link, or out of any text with one in it. */
export function readInvite(text) {
  const m = /#join=([\w-]{22})\.([\w-]{43})(?![\w-])/.exec(text || '');
  return m ? { invite: m[1], key: m[2] } : null;
}
