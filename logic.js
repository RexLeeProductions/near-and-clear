// The thinking parts of Near & Clear, with no screen or storage code, so tests/test.html can check them.

export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const PARTS = ['morning', 'afternoon', 'evening', 'night'];
export const MAX_QUESTIONS = 6;

export const DEFAULTS = {
  name: '', hour24: false, dim: true, speak: true, setupDone: false,
  hours: { morning: 6, afternoon: 12, evening: 17, night: 21 },
};

/** Which part of the day it is, from the hours the family chose. */
export function dayPart(d, hours = DEFAULTS.hours) {
  const t = d.getHours() + d.getMinutes() / 60;
  if (t >= hours.night || t < hours.morning) return 'night';
  if (t >= hours.evening) return 'evening';
  if (t >= hours.afternoon) return 'afternoon';
  return 'morning';
}

/** Hours must run in order, or a part of the day would vanish. */
export const hoursOk = h => [h.morning, h.afternoon, h.evening, h.night].every(n => Number.isFinite(n) && n >= 0 && n <= 24)
  && h.morning < h.afternoon && h.afternoon < h.evening && h.evening < h.night;

/** After midnight but before morning, people still think of it as last night. */
export function feltDay(d, hours = DEFAULTS.hours) {
  const t = d.getHours() + d.getMinutes() / 60;
  return t < hours.morning ? (d.getDay() + 6) % 7 : d.getDay();
}
export const isSmallHours = (d, hours = DEFAULTS.hours) => d.getHours() + d.getMinutes() / 60 < hours.morning;

/** The two big lines on the clock. */
export function headline(d, hours = DEFAULTS.hours) {
  if (isSmallHours(d, hours)) return { day: 'Night time', part: 'Time to rest' };
  const p = dayPart(d, hours);
  return { day: DAYS[d.getDay()], part: p[0].toUpperCase() + p.slice(1) };
}

export function timeText(d, hour24 = false) {
  const m = String(d.getMinutes()).padStart(2, '0'), H = d.getHours();
  return hour24 ? `${String(H).padStart(2, '0')}:${m}` : `${H % 12 || 12}:${m}`;
}
export const dateText = d => `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;

/** "12:00" -> "noon", "15:30" -> "3:30" (with am/pm when asked) */
export function planTime(hhmm, hour24 = false) {
  const [H, m] = hhmm.split(':').map(Number);
  if (hour24) return hhmm;
  if (H === 12 && m === 0) return 'Noon';
  return `${H % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''} ${H < 12 ? 'am' : 'pm'}`;
}

/** What the clock says aloud when it is tapped. */
export function spokenClock(d, s = DEFAULTS) {
  const day = `${DAYS[d.getDay()]}, ${MONTHS[d.getMonth()]} ${d.getDate()}`;
  if (isSmallHours(d, s.hours)) return `It is ${timeText(d)}, in the middle of the night. It is time to rest.`;
  const p = dayPart(d, s.hours);
  return `It is ${DAYS[d.getDay()]} ${p}. Today is ${day}. The time is ${timeText(d)}.`;
}

/**
 * The answer that fits right now. An answer with no times or days fits always.
 * The most exact match wins: day and time, then day, then time, then "any time".
 */
export function pickAnswer(q, d, hours = DEFAULTS.hours) {
  const part = dayPart(d, hours), day = feltDay(d, hours);
  let best = null, bestScore = -1;
  for (const a of q.answers || []) {
    const parts = a.parts || [], days = a.days || [];
    if (parts.length && !parts.includes(part)) continue;
    if (days.length && !days.includes(day)) continue;
    const score = (days.length ? 2 : 0) + (parts.length ? 1 : 0);
    if (score > bestScore) { best = a; bestScore = score; }
  }
  return best;
}

export const isoDate = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Whole days from now until an ISO date (0 = today, negative = past). Built in UTC so clock changes can't add an hour. */
export function daysUntil(iso, d) {
  const [y, m, day] = iso.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, day) - Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
}
/** "Today", "Tomorrow", "Friday, December 26 (3 sleeps)", or '' when it is over. */
export function whenText(iso, d) {
  if (!/^\d{4}-\d\d-\d\d$/.test(iso || '')) return '';
  const n = daysUntil(iso, d);
  if (n < 0) return '';
  if (n === 0) return 'That is today';
  if (n === 1) return 'That is tomorrow';
  const [y, m, day] = iso.split('-').map(Number), t = new Date(y, m - 1, day);
  return `${DAYS[t.getDay()]}, ${MONTHS[m - 1]} ${day}. In ${n} days`;
}

/** Today's plan in time order. Things that started over an hour ago drop off. */
export function todaysPlan(items, d, max = 3) {
  const now = d.getHours() * 60 + d.getMinutes(), iso = isoDate(d);
  return items
    .filter(i => /^\d\d:\d\d$/.test(i.time) && i.text && (i.date ? i.date === iso : !(i.days || []).length || i.days.includes(d.getDay())))
    .map(i => { const [H, m] = i.time.split(':').map(Number); return { ...i, mins: H * 60 + m }; })
    .filter(i => i.mins > now - 60)
    .sort((a, b) => a.mins - b.mins)
    .slice(0, max)
    .map(i => ({ ...i, now: i.mins <= now }));
}

// ---------- medicine reminders ----------

export const MAX_MEDS = 8;
export const RING_MINUTES = 60; // after this it stops asking, so nobody is told to take a dose very late
export const REPEAT_MINUTES = 5;

/** The times (newest first) this reminder has come round, today and `back` days before. Built from the calendar, so clock changes are fine. */
function timesDue(m, d, back) {
  const [H, M] = m.time.split(':').map(Number), out = [];
  for (let i = 0; i <= back; i++) {
    const t = new Date(d.getFullYear(), d.getMonth(), d.getDate() - i, H, M);
    if (t <= d && +t >= m.since && (!m.days.length || m.days.includes(t.getDay()))) out.push(+t);
  }
  return out;
}
const answered = (doses, m, due) => doses.some(x => x.m === m.id && x.due === due);

/** Reminders that should be ringing now, oldest first. Looks at yesterday too, for one set just before midnight. */
export function medsDue(meds, doses, d) {
  return meds.flatMap(m => timesDue(m, d, 1).filter(t => d - t < RING_MINUTES * 60000 && !answered(doses, m, t)).map(due => ({ m, due }))).sort((a, b) => a.due - b.due);
}
/** Reminders from the last week that nobody tapped and that nobody has written down yet. */
export function medsMissed(meds, doses, d) {
  return meds.flatMap(m => timesDue(m, d, 7).filter(t => d - t >= RING_MINUTES * 60000 && !answered(doses, m, t)).map(due => ({ m: m.id, label: m.label, due, t: 0 })));
}
/** The last one tapped today, for the "did I take my pills?" line on the clock. */
export function lastTaken(doses, d) {
  return doses.filter(x => x.t && x.t <= +d && isoDate(new Date(x.t)) === isoDate(d)).sort((a, b) => b.t - a.t)[0] || null;
}

// ---------- other reminders: water, washroom, a walk ----------

export const MAX_NUDGES = 8;
export const NUDGE_MINUTES = 15; // one that could not be shown by then is skipped
const minutes = t => { const [H, M] = t.split(':').map(Number); return H * 60 + M; };

/** The reminders to show now, oldest first. `every` is in minutes (0 = once a day, at `from`); `last` is the newest one already dealt with. */
export function nudgesDue(nudges, d) {
  const out = [];
  for (const r of nudges) {
    if (r.days.length && !r.days.includes(d.getDay())) continue;
    const from = minutes(r.from), to = r.every ? minutes(r.to) : from;
    for (let m = to - (r.every ? (to - from) % r.every : 0); m >= from; m -= r.every || 1e4) {
      const t = +new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, m);
      if (t > d) continue;
      if (d - t < NUDGE_MINUTES * 60000 && t > r.last) out.push({ r, due: t });
      break; // only the newest matters
    }
  }
  return out.sort((a, b) => a.due - b.due);
}
/** 120 -> "Every 2 hours" */
export const everyText = n => (n === 60 ? 'Every hour' : n === 30 ? 'Every 30 minutes' : n === 90 ? 'Every hour and a half' : `Every ${n / 60} hours`);
export const EVERY = [30, 60, 90, 120, 180, 240];

/** How often each question was tapped in the last 7 days, most first. */
export function mostAsked(taps, questions, now) {
  const since = now - 7 * 864e5, n = {};
  for (const t of taps) if (t.t >= since && t.t <= now) n[t.q] = (n[t.q] || 0) + 1;
  return questions.map(q => ({ id: q.id, label: q.label, n: n[q.id] || 0 })).filter(x => x.n).sort((a, b) => b.n - a.n);
}

// ---------- sound ----------

/** Cut the silence off both ends (leaving a short breath) and make quiet voices louder. */
export function tidySound(x, rate) {
  let peak = 0;
  for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
  if (peak < 0.004) return null; // nothing was said
  const gate = Math.max(0.01, peak * 0.06), pad = Math.round(rate * 0.2);
  let a = 0, b = x.length - 1;
  while (a < b && Math.abs(x[a]) < gate) a++;
  while (b > a && Math.abs(x[b]) < gate) b--;
  a = Math.max(0, a - pad); b = Math.min(x.length - 1, b + pad);
  const gain = Math.min(8, 0.92 / peak), out = new Float32Array(b - a + 1);
  for (let i = 0; i < out.length; i++) out[i] = x[a + i] * gain;
  return out;
}

/** Three soft pairs of bell notes. */
export function chimeSound(rate) {
  const x = new Float32Array(Math.round(rate * 4.2));
  [[0, 659], [0.45, 523], [1.4, 659], [1.85, 523], [2.8, 659], [3.25, 523]].forEach(([at, hz]) => {
    for (let i = 0, a = Math.round(at * rate); i < rate * 0.95 && a + i < x.length; i++) {
      const t = i / rate, w = 2 * Math.PI * hz * t;
      x[a + i] += 0.5 * Math.min(1, t / 0.01) * Math.exp(-4 * t) * (Math.sin(w) + 0.35 * Math.sin(2 * w)) * Math.min(1, (0.95 - t) / 0.05);
    }
  });
  return x;
}

/** A plain WAV file, because every phone and tablet can play one (an Android recording may not play on an old iPad). */
export function wavBytes(x, rate) {
  const buf = new ArrayBuffer(44 + x.length * 2), v = new DataView(buf);
  const put = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  put(0, 'RIFF'); v.setUint32(4, 36 + x.length * 2, true); put(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  put(36, 'data'); v.setUint32(40, x.length * 2, true);
  for (let i = 0; i < x.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i])) * 32767, true);
  return buf;
}

// ---------- backup ----------

const str = (s, n) => String(s == null ? '' : s).slice(0, n);
const list = x => (Array.isArray(x) ? x : []);
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/** Make anything loaded from a backup safe to use. Media fields are passed through `media`. */
export function cleanData(raw, media = x => x) {
  const s = raw.settings || {}, hours = { ...DEFAULTS.hours, ...(s.hours || {}) };
  for (const k in hours) hours[k] = Number(hours[k]);
  const days = x => list(x).filter(n => Number.isInteger(n) && n >= 0 && n < 7);
  const iso = x => (/^\d{4}-\d\d-\d\d$/.test(x || '') ? x : '');
  return {
    settings: { name: str(s.name, 30), hour24: !!s.hour24, dim: s.dim !== false, speak: s.speak !== false, setupDone: !!s.setupDone, hours: hoursOk(hours) ? hours : { ...DEFAULTS.hours } },
    questions: list(raw.questions).slice(0, MAX_QUESTIONS).map(q => {
      const answers = list(q.answers).map(a => ({ id: str(a.id, 40) || newId(), text: str(a.text, 160), parts: list(a.parts).filter(p => PARTS.includes(p)), days: days(a.days), audio: media(a.audio) || null }));
      // the first answer is always the "any time" one, so a question can never go unanswered
      if (!answers.length) answers.push({ id: newId(), text: '', parts: [], days: [], audio: null });
      answers[0].parts = []; answers[0].days = [];
      return { id: str(q.id, 40) || newId(), label: str(q.label, 40), emoji: str(q.emoji, 8) || '💙', photo: media(q.photo) || null, date: iso(q.date), answers };
    }),
    plan: list(raw.plan).filter(p => /^([01]\d|2[0-3]):[0-5]\d$/.test(p.time || '')).map(p => ({ id: str(p.id, 40) || newId(), time: p.time, text: str(p.text, 40), days: days(p.days), date: iso(p.date) })),
    meds: list(raw.meds).filter(m => m && /^([01]\d|2[0-3]):[0-5]\d$/.test(m.time || '')).slice(0, MAX_MEDS).map(m => ({ id: str(m.id, 40) || newId(), label: str(m.label, 40), text: str(m.text, 160), time: m.time, days: days(m.days), since: Number.isFinite(m.since) ? m.since : 0, photo: media(m.photo) || null, audio: media(m.audio) || null })),
    nudges: list(raw.nudges).filter(r => r && /^([01]\d|2[0-3]):[0-5]\d$/.test(r.from || '')).slice(0, MAX_NUDGES).map(r => ({ id: str(r.id, 40) || newId(), label: str(r.label, 40), text: str(r.text, 160), emoji: str(r.emoji, 8) || '🔔', every: EVERY.includes(r.every) ? r.every : 0, from: r.from, to: /^([01]\d|2[0-3]):[0-5]\d$/.test(r.to || '') && r.to >= r.from ? r.to : r.from, days: days(r.days), last: Number.isFinite(r.last) ? r.last : 0, photo: media(r.photo) || null, audio: media(r.audio) || null })),
    doses: list(raw.doses).filter(x => x && Number.isFinite(x.due)).map(x => ({ m: str(x.m, 40), label: str(x.label, 40), due: x.due, t: Number.isFinite(x.t) ? x.t : 0 })).slice(-500),
    taps: list(raw.taps).filter(t => t && Number.isFinite(t.t)).map(t => ({ q: str(t.q, 40), t: t.t })).slice(-3000),
  };
}

const NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
/** Three numbers written as words. Easy for family, and there is no code to forget. */
export function makeGate(rand = Math.random) {
  const d = [];
  while (d.length < 3) { const n = 1 + Math.floor(rand() * 9); if (!d.includes(n)) d.push(n); }
  return { digits: d.join(''), words: d.map(n => NUM[n]).join(', ') };
}
