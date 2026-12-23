import { DAYS, PARTS, MAX_QUESTIONS, dayPart, headline, timeText, dateText, planTime, spokenClock, pickAnswer, whenText, daysUntil, todaysPlan, mostAsked, medsDue, medsMissed, lastTaken, MAX_MEDS, REPEAT_MINUTES, nudgesDue, everyText, EVERY, MAX_NUDGES, hoursOk, newId, makeGate } from './logic.js';
import { load, save, backupFile, readBackup, examples } from './store.js';
import { startRecording, say, ring, readyBell, bellReady, hush, urlOf, MAX_SECONDS } from './sound.js';

const $ = s => document.querySelector(s);
const root = $('#app');
/** Build an element. Text always goes in as text, never as HTML. */
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k in e && k !== 'list') e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...kids.flat(9).filter(x => x != null && x !== false));
  return e;
}
const svg = (html, cls) => { const s = h('span', { class: cls, 'aria-hidden': 'true' }); s.innerHTML = html; return s; }; // only ever given fixed drawings from this file

let data, view = 'clock', drawn = '', idle = 0;

// "?now=2026-12-22T14:30" pretends it is another time, for testing
const pretend = new URLSearchParams(location.search).get('now');
const shift = pretend && !isNaN(new Date(pretend)) ? new Date(pretend) - Date.now() : 0;
const now = () => new Date(Date.now() + shift);

const keep = (...keys) => save(data, ...keys).catch(e => toast('Could not save: ' + e.message));
let toastTimer;
function toast(msg) {
  $('.toast')?.remove(); clearTimeout(toastTimer);
  document.body.append(h('div', { class: 'toast', role: 'status' }, msg));
  toastTimer = setTimeout(() => $('.toast')?.remove(), 4500);
}

// ---------- the clock ----------

function sky(d) {
  const hr = data.settings.hours, t = d.getHours() + d.getMinutes() / 60, night = dayPart(d, hr) === 'night';
  const f = night ? 0.5 : (t - hr.morning) / (hr.night - hr.morning), a = Math.PI * (1 - f);
  const x = 200 + 180 * Math.cos(a), y = 92 - 74 * Math.sin(a);
  const body = night
    ? `<path d="M${x + 5} ${y - 13}a14 14 0 1 0 9 20a11 11 0 0 1-9-20z" fill="var(--sun)"/>`
    : `<circle cx="${x}" cy="${y}" r="20" fill="var(--sun)" opacity=".25"/><circle cx="${x}" cy="${y}" r="13" fill="var(--sun)"/>`;
  return svg(`<svg viewBox="0 0 400 100"><path d="M20 92A180 74 0 0 1 380 92" fill="none" stroke="var(--line)" stroke-width="3" stroke-dasharray="1 9" stroke-linecap="round"/><path d="M4 92H396" stroke="var(--line)" stroke-width="3" stroke-linecap="round"/>${body}</svg>`, 'sky');
}

function drawClock() {
  const d = now(), s = data.settings, part = dayPart(d, s.hours), head = headline(d, s.hours);
  document.body.dataset.part = part;
  document.body.classList.toggle('dim', s.dim && part === 'night' && !alarm);
  const took = lastTaken(data.doses, d), plan = part === 'night' ? [] : todaysPlan(data.plan, d, took ? 2 : 3);
  const qs = data.questions.filter(q => q.label);
  root.replaceChildren(h('main', { class: `clock n${qs.length}` },
    h('button', { class: 'face', 'aria-label': 'Say the day and time', onclick: () => sayClock() },
      sky(d),
      h('span', { class: 'day' }, head.day),
      h('span', { class: 'part' }, head.part),
      h('span', { class: 'time' }, timeText(d, s.hour24)),
      h('span', { class: 'date' }, dateText(d)),
      plan.length || took ? h('span', { class: 'plan' }, took ? h('span', { class: 'pl took' }, h('b', {}, '✓ ' + timeText(new Date(took.t), s.hour24)), h('span', {}, `Taken: ${took.label || 'medicine'}`)) : null, plan.map(p => h('span', { class: 'pl' + (p.now ? ' on' : '') }, h('b', {}, p.now ? 'Now' : planTime(p.time, s.hour24)), h('span', {}, p.text)))) : null),
    qs.length ? h('div', { class: 'tiles' }, qs.map(q => h('button', { class: 'tile', onclick: () => answer(q) }, picture(q), h('span', { class: 'lbl' }, q.label)))) : null));
  if ((data.meds.length || data.nudges.length) && !bellReady()) root.append(h('div', { class: 'wake' }, 'Touch the screen once to turn on reminder sounds'));
  fitAll();
}
/** An emoji drawn as a picture, so it scales to any space. */
function emoji(ch) {
  const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), t = document.createElementNS(NS, 'text');
  s.setAttribute('viewBox', '0 0 100 100');
  for (const [k, v] of [['x', 50], ['y', 53], ['font-size', 78], ['text-anchor', 'middle'], ['dominant-baseline', 'central']]) t.setAttribute(k, v);
  t.textContent = ch; s.append(t);
  return h('span', { class: 'pic emo', 'aria-hidden': 'true' }, s);
}
const picture = q => (q.photo ? h('img', { class: 'pic', src: urlOf(q.photo), alt: '', draggable: false }) : emoji(q.emoji));

/** Shrink an element's words, a little at a time, until they fit. */
function fit(el, tooBig, least = 0.4) {
  let k = 1; el.style.setProperty('--k', k);
  while (k > least && tooBig()) { k -= 0.04; el.style.setProperty('--k', k); }
}
const spills = e => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1;
function fitAll() {
  const face = $('.face'), box = $('.answer');
  if (face) fit(face, () => spills(face));
  for (const t of document.querySelectorAll('.tile')) {
    const l = t.querySelector('.lbl'), css = getComputedStyle(t), room = (t.clientHeight - parseFloat(css.paddingTop) * 2) * (css.flexDirection === 'row' ? 1 : 0.46);
    fit(t, () => l.offsetHeight > room || l.scrollWidth > l.clientWidth + 1);
  }
  if (box) { const x = box.querySelector('.ans-txt'); fit(box, () => spills(x)); }
}
addEventListener('resize', fitAll);

function sayClock() {
  if ($('.answer')) return;
  const d = now(), head = headline(d, data.settings.hours);
  showAnswer({ pic: emoji(dayPart(d, data.settings.hours) === 'night' ? '🌙' : '☀️'), title: '', lines: [head.day + (/^Night/.test(head.day) ? '' : ' ' + head.part.toLowerCase()), dateText(d), timeText(d, data.settings.hour24)], sound: { text: spokenClock(d, data.settings) } });
}

function answer(q) {
  if ($('.answer')) return; // shaky or repeated taps don't restart it
  const d = now(), a = pickAnswer(q, d, data.settings.hours) || { text: '' }, when = whenText(q.date, d);
  data.taps.push({ q: q.id, t: d.getTime() });
  if (data.taps.length > 3000) data.taps.splice(0, 500);
  keep('taps');
  // with a recording, the date is only shown; with no recording it is read aloud too
  showAnswer({ pic: picture(q), title: q.label, lines: [a.text, when], sound: { audio: a.audio, text: [a.text, when].filter(Boolean).join('. ') } });
}

function showAnswer({ pic, title, lines, sound }) {
  let timer;
  const close = () => { clearTimeout(timer); hush(); box.remove(); };
  const play = async () => {
    clearTimeout(timer); box.classList.add('talking');
    timer = setTimeout(close, 90000);
    const finished = await say(sound, data.settings.speak);
    if (!finished) return; // replaced by a newer sound
    box.classList.remove('talking');
    clearTimeout(timer); timer = setTimeout(close, 20000); // go back to the clock by itself
  };
  const canPlay = sound.audio || (data.settings.speak && window.speechSynthesis);
  const box = h('div', { class: 'answer', role: 'dialog', 'aria-label': title || 'Day and time' },
    h('div', { class: 'ans-pic' }, pic),
    h('div', { class: 'ans-txt' },
      title ? h('p', { class: 'ans-q' }, title) : null,
      lines.filter(Boolean).map((t, i) => h('p', { class: i ? 'ans-when' : 'ans-a' }, t)),
      h('div', { class: 'ans-btns' },
        canPlay ? h('button', { class: 'big', onclick: play }, 'Hear it again') : null,
        h('button', { class: 'big ok', onclick: close }, 'OK'))));
  document.body.append(box);
  fitAll();
  play();
}

// ---------- medicine reminders ----------

let alarm = null; // the reminder on screen now
const later = {}; // "Not yet" was tapped: when to ask again
const medKey = x => x.m.id + x.due;

/** Show a reminder. With no `due` time it is only a try-out, and nothing is written down. */
function remind(m, due) {
  const opened = Date.now(), me = { m, due, next: 0 };
  const shut = () => { hush(); box.remove(); alarm = null; drawn = ''; };
  // a tap meant for the clock, just as this appears, must not count as "I took it"
  const careful = f => () => { if (Date.now() - opened > 1500) f(); };
  me.shut = shut;
  me.play = async () => {
    me.next = Date.now() + REPEAT_MINUTES * 60000; box.classList.add('talking');
    await ring({ audio: m.audio, text: words }, data.settings.speak);
    box.classList.remove('talking');
  };
  const words = m.text || 'It is time for your medicine.';
  const box = h('div', { class: 'answer alarm', role: 'alertdialog', 'aria-label': 'Medicine reminder' },
    h('div', { class: 'ans-pic' }, picture({ photo: m.photo, emoji: '💊' })),
    h('div', { class: 'ans-txt' },
      h('p', { class: 'ans-q' }, m.label || 'Medicine'), h('p', { class: 'ans-a' }, words),
      h('div', { class: 'ans-btns' },
        h('button', { class: 'big ok', onclick: careful(() => {
          shut();
          if (!due) return toast('That is how it will look and sound. Nothing was written down.');
          data.doses.push({ m: m.id, label: m.label, due, t: now().getTime() }); data.doses.splice(0, data.doses.length - 500);
          keep('doses'); draw();
        }) }, 'I took it'),
        h('button', { class: 'big', onclick: careful(() => { if (due) later[medKey(me)] = Date.now() + REPEAT_MINUTES * 60000; shut(); draw(); }) }, 'Not yet'),
        h('button', { class: 'big', onclick: () => me.play() }, 'Hear it again'))));
  alarm = me; document.body.classList.remove('dim'); document.body.append(box);
  fitAll(); me.play();
}

/** A gentle reminder: it chimes once and clears itself after 5 minutes. With no `due` time it is only a try-out. */
function nudge(r, due) {
  const opened = Date.now(), words = r.text || r.label || 'Here is a little reminder.';
  const shut = () => { hush(); box.remove(); alarm = null; drawn = ''; };
  const play = async () => { box.classList.add('talking'); await ring({ audio: r.audio, text: words }, data.settings.speak, true); box.classList.remove('talking'); };
  const done = () => { shut(); if (due) { r.last = due; keep('nudges'); draw(); } };
  const box = h('div', { class: 'answer', role: 'alertdialog', 'aria-label': 'Reminder' },
    h('div', { class: 'ans-pic' }, picture(r)),
    h('div', { class: 'ans-txt' }, r.label && r.label !== words ? h('p', { class: 'ans-q' }, r.label) : null, h('p', { class: 'ans-a' }, words),
      h('div', { class: 'ans-btns' }, h('button', { class: 'big', onclick: play }, 'Hear it again'), h('button', { class: 'big ok', onclick: () => { if (Date.now() - opened > 1500) done(); } }, 'OK'))));
  alarm = { gentle: true, due, shut, done, until: opened + 5 * 60000 };
  document.body.classList.remove('dim'); document.body.append(box);
  fitAll(); play();
}

function checkReminders() {
  if (!data.settings.setupDone) return;
  const d = now(), missed = medsMissed(data.meds, data.doses, d);
  if (missed.length) { data.doses.push(...missed); data.doses.splice(0, data.doses.length - 500); keep('doses'); }
  const due = medsDue(data.meds, data.doses, d);
  const next = due.find(x => Date.now() >= (later[medKey(x)] || 0));
  if (alarm) {
    if (!alarm.due) return;
    if (alarm.gentle) {
      if (next) { alarm.shut(); remind(next.m, next.due); } // medicine comes first; the gentle one returns afterwards
      else if (Date.now() >= alarm.until) alarm.done();
      return;
    }
    if (!due.some(x => medKey(x) === medKey(alarm))) { alarm.shut(); draw(); } // the hour is up
    else if (Date.now() >= alarm.next) alarm.play();
    return;
  }
  if (view !== 'clock' || $('.answer') || $('.gate')) return; // rings as soon as they are done
  if (next) return remind(next.m, next.due);
  const soft = nudgesDue(data.nudges, d)[0];
  if (soft) nudge(soft.r, soft.due);
}

// ---------- the way into family settings: hold the corner, then tap three numbers ----------

const corner = h('button', { class: 'corner', 'aria-label': 'Family settings: press and hold' }, svg('<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>'));
{
  let t;
  const off = () => { clearTimeout(t); corner.classList.remove('holding'); };
  corner.addEventListener('pointerdown', () => { off(); corner.classList.add('holding'); t = setTimeout(() => { off(); gate(); }, 2000); });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) corner.addEventListener(ev, off);
  corner.addEventListener('keydown', e => { if (e.key === 'Enter') gate(); });
}
function gate() {
  if ($('.gate')) return;
  const g = makeGate(); let typed = '';
  const dots = h('p', { class: 'dots' }, '– – –');
  const close = () => { clearTimeout(t); box.remove(); };
  const tap = n => {
    typed += n; dots.textContent = [0, 1, 2].map(i => typed[i] || '–').join(' ');
    if (typed.length < 3) return;
    if (typed === g.digits) { close(); go('family'); } else { typed = ''; dots.textContent = 'Not quite. Try again.'; }
  };
  const box = h('div', { class: 'gate', role: 'dialog', 'aria-label': 'Family settings' }, h('div', { class: 'gate-in' },
    h('h2', {}, 'Family settings'), h('p', {}, 'Tap these numbers: ', h('b', {}, g.words)), dots,
    h('div', { class: 'keys' }, [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => h('button', { onclick: () => tap(String(n)) }, String(n)))),
    h('button', { class: 'btn', onclick: close }, 'Back to the clock')));
  const t = setTimeout(close, 30000);
  document.body.append(box);
}

// ---------- family settings ----------

let editing = null, recorder = null;
function go(v, id = null) {
  if (recorder) { recorder.cancel(); recorder = null; }
  if (alarm) alarm.shut();
  hush(); $('.answer')?.remove();
  view = v; editing = id; drawn = ''; idle = Date.now();
  document.body.classList.toggle('settings', v !== 'clock');
  corner.hidden = v !== 'clock';
  draw(); scrollTo(0, 0);
}
const field = (label, input, hint) => h('label', { class: 'field' }, h('span', {}, label), input, hint ? h('small', {}, hint) : null);
const check = (label, on, change, hint) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: on, onchange: e => change(e.target.checked) }), h('span', {}, label, hint ? h('small', {}, hint) : null));
const chips = (all, chosen, change) => h('div', { class: 'chips' }, all.map(([v, label]) => h('button', {
  type: 'button', class: 'chip' + (chosen.includes(v) ? ' on' : ''), 'aria-pressed': String(chosen.includes(v)),
  onclick: e => { const i = chosen.indexOf(v); if (i < 0) chosen.push(v); else chosen.splice(i, 1); e.currentTarget.classList.toggle('on', i < 0); e.currentTarget.setAttribute('aria-pressed', String(i < 0)); change(); },
}, label)));
const DAY_CHIPS = [1, 2, 3, 4, 5, 6, 0].map(n => [n, DAYS[n].slice(0, 3)]);
const PART_CHIPS = PARTS.map(p => [p, p[0].toUpperCase() + p.slice(1)]);

function welcome() {
  return h('section', { class: 'page welcome' },
    svg('<svg viewBox="0 0 512 512" width="96"><rect width="512" height="512" rx="110" fill="#1f4e5f"/><path d="M116 236a140 140 0 0 1 280 0v18a140 140 0 0 1-140 140h-34l-74 50 12-74a140 140 0 0 1-44-102z" fill="#fdf6e9"/><path d="M256 162v82l54 34" fill="none" stroke="#1f4e5f" stroke-width="26" stroke-linecap="round"/></svg>'),
    h('h1', {}, 'Near & Clear'), h('p', { class: 'lead' }, 'A calm day clock that answers in your voice.'),
    h('div', { class: 'card' }, h('ol', {},
      h('li', {}, 'Add up to six questions they often ask.'), h('li', {}, 'Record your answer to each one, and add a photo.'), h('li', {}, 'Leave the tablet plugged in where they sit.'))),
    h('button', { class: 'btn primary wide', onclick: async () => { Object.assign(data, examples()); data.settings.setupDone = true; await keep(); go('family'); toast('These are only examples. Tap one to make it yours.'); } }, 'Start with examples'),
    h('button', { class: 'btn wide', onclick: async () => { data.settings.setupDone = true; await keep(); go('family'); } }, 'Start empty'),
    h('label', { class: 'btn wide' }, 'Restore a backup', restoreInput()),
    h('p', { class: 'fine' }, 'Everything stays on this device. Near & Clear is not an emergency alarm.'));
}

function family() {
  const s = data.settings, d = now(), asked = mostAsked(data.taps, data.questions, d.getTime());
  const clockTime = t => planTime(timeText(t, true), s.hour24);
  const setHour = (k, v) => {
    const n = { ...s.hours, [k]: Number(v) };
    if (!hoursOk(n)) { toast('Those times would overlap. Morning, afternoon, evening and night must be in order.'); return redraw(); }
    s.hours = n; keep('settings');
  };
  const hourSelect = (k, from, to) => h('select', { onchange: e => setHour(k, e.target.value) }, Array.from({ length: to - from + 1 }, (_, i) => from + i).map(n => h('option', { value: n, selected: s.hours[k] === n }, planTime(String(n).padStart(2, '0') + ':00', s.hour24))));
  return h('section', { class: 'page' },
    h('div', { class: 'bar' }, h('h1', {}, 'Family settings'), h('button', { class: 'btn primary', onclick: () => go('clock') }, 'Show the clock')),

    h('div', { class: 'card' }, h('h2', {}, 'Questions and answers'),
      data.questions.length ? null : h('p', {}, 'Add a question they often ask, such as “Where is Anna?”'),
      h('div', { class: 'rows' }, data.questions.map((q, i) => {
        const voices = q.answers.filter(a => a.audio).length, past = q.date && daysUntil(q.date, d) < 0;
        return h('div', { class: 'row' },
          h('button', { class: 'row-main', onclick: () => go('question', q.id) }, picture(q), h('span', {}, h('b', {}, q.label || 'New question'),
            h('small', { class: past || !voices ? 'warn' : '' }, past ? 'The date has passed. Please update this one.' : voices === q.answers.length ? 'Your voice is recorded' : voices ? `${voices} of ${q.answers.length} answers recorded` : 'Not recorded yet. A computer voice reads it.'))),
          i ? h('button', { class: 'icon', 'aria-label': `Move ${q.label} up`, onclick: () => { data.questions.splice(i - 1, 0, data.questions.splice(i, 1)[0]); keep('questions'); redraw(); } }, '↑') : null);
      })),
      data.questions.length < MAX_QUESTIONS
        ? h('button', { class: 'btn', onclick: async () => { const q = { id: newId(), label: '', emoji: '💙', photo: null, date: '', answers: [{ id: newId(), text: '', parts: [], days: [], audio: null }] }; data.questions.push(q); await keep('questions'); go('question', q.id); } }, '+ Add a question')
        : h('p', { class: 'fine' }, 'Six is the most, so the buttons stay big.')),

    h('div', { class: 'card' }, h('h2', {}, 'Today’s plan'), h('p', { class: 'fine' }, 'The next three things show on the clock.'),
      h('div', { class: 'rows' }, [...data.plan].sort((a, b) => a.time.localeCompare(b.time)).map(planRow)),
      h('button', { class: 'btn', onclick: () => { data.plan.push({ id: newId(), time: '12:00', text: '', days: [], date: '' }); keep('plan'); redraw(); } }, '+ Add to the plan')),

    h('div', { class: 'card' }, h('h2', {}, 'Medicine reminders'),
      h('p', { class: 'fine' }, 'A chime, then your voice. It asks again every 5 minutes until someone taps “I took it”, and stops after an hour.'),
      h('div', { class: 'rows' }, [...data.meds].sort((a, b) => a.time.localeCompare(b.time)).map(m => h('div', { class: 'row' },
        h('button', { class: 'row-main', onclick: () => go('medicine', m.id) }, picture({ photo: m.photo, emoji: '💊' }), h('span', {}, h('b', {}, `${planTime(m.time, s.hour24)}: ${m.label || 'Medicine'}`),
          h('small', { class: m.audio ? '' : 'warn' }, (m.days.length ? DAY_CHIPS.filter(([n]) => m.days.includes(n)).map(x => x[1]).join(', ') : 'Every day') + (m.audio ? '. Your voice is recorded' : '. Not recorded yet'))))))),
      data.meds.length < MAX_MEDS ? h('button', { class: 'btn', onclick: async () => { const m = { id: newId(), label: '', text: '', time: '08:00', days: [], since: now().getTime(), photo: null, audio: null }; data.meds.push(m); await keep('meds'); go('medicine', m.id); } }, '+ Add a medicine reminder') : null,
      data.doses.length ? h('div', {}, h('h3', {}, 'Latest reminders'), h('div', { class: 'log' }, [...data.doses].sort((a, b) => b.due - a.due).slice(0, 14).map(x => { const w = new Date(x.due); return h('div', {}, h('span', {}, `${DAYS[w.getDay()].slice(0, 3)} ${dateText(w).split(',')[0]}, ${clockTime(w)}`), h('span', {}, x.label || 'Medicine'), h('b', { class: x.t ? '' : 'warn' }, x.t ? 'Tapped at ' + clockTime(new Date(x.t)) : 'No tap')); }))) : null,
      h('p', { class: 'fine warnbox' }, h('b', {}, 'Please don’t rely on this alone. '), 'It only works while Near & Clear is open with the screen on and the volume up. A tap doesn’t prove the medicine was taken, so check the pill box. If a missed or double dose could be dangerous, ask the pharmacist about a locked pill dispenser.')),

    h('div', { class: 'card' }, h('h2', {}, 'Other reminders'),
      h('p', { class: 'fine' }, 'For water, washroom breaks, a walk and so on. One soft chime, then your voice. It clears by itself after 5 minutes.'),
      h('div', { class: 'rows' }, data.nudges.map(r => h('div', { class: 'row' },
        h('button', { class: 'row-main', onclick: () => go('nudge', r.id) }, picture(r), h('span', {}, h('b', {}, r.label || 'Reminder'),
          h('small', {}, (r.every ? `${everyText(r.every)}, ${planTime(r.from, s.hour24)} to ${planTime(r.to, s.hour24)}` : `Once, at ${planTime(r.from, s.hour24)}`) + (r.days.length ? '. ' + DAY_CHIPS.filter(([n]) => r.days.includes(n)).map(x => x[1]).join(', ') : '')),
          h('small', { class: r.audio ? '' : 'warn' }, r.audio ? 'Your voice is recorded' : 'Not recorded yet')))))),
      data.nudges.length < MAX_NUDGES ? h('div', {}, h('p', {}, h('b', {}, 'Add one:')), h('div', { class: 'chips' }, NUDGES.map(([emoji, label, text, every, from, to]) => h('button', { class: 'chip', onclick: async () => {
        const r = { id: newId(), label, text, emoji, every, from, to, days: [], last: now().getTime(), photo: null, audio: null };
        data.nudges.push(r); await keep('nudges'); go('nudge', r.id);
      } }, `${emoji} ${label || 'Something else'}`)))) : h('p', { class: 'fine' }, 'Eight is the most.')),

    h('div', { class: 'card' }, h('h2', {}, 'Asked most this week'),
      asked.length ? h('div', { class: 'asked' }, asked.map(a => h('div', {}, h('span', {}, a.label), h('meter', { min: 0, max: asked[0].n, value: a.n }), h('b', {}, String(a.n))))) : h('p', { class: 'fine' }, 'Nothing yet. This shows which questions are on their mind.')),

    h('div', { class: 'card' }, h('h2', {}, 'Clock'),
      check('24-hour time', s.hour24, v => { s.hour24 = v; keep('settings'); redraw(); }),
      check('Dim the screen at night', s.dim, v => { s.dim = v; keep('settings'); }),
      check('Computer voice', s.speak, v => { s.speak = v; keep('settings'); }, 'Reads the day aloud, and any answer you haven’t recorded.'),
      h('div', { class: 'grid4' }, field('Morning starts', hourSelect('morning', 4, 10)), field('Afternoon', hourSelect('afternoon', 11, 14)), field('Evening', hourSelect('evening', 15, 20)), field('Night', hourSelect('night', 18, 24 - 1)))),

    h('div', { class: 'card' }, h('h2', {}, 'Setting up the tablet'), h('ul', {},
      h('li', {}, 'Turn the volume up, and leave it plugged in.'),
      h('li', {}, h('b', {}, 'iPad: '), 'in Safari tap Share, then Add to Home Screen. Open it from the new icon ', h('b', {}, 'before'), ' you record anything. In Settings, set Display & Brightness, Auto-Lock to Never.'),
      h('li', {}, h('b', {}, 'Android: '), 'in Chrome tap ⋮, then Add to Home screen. Set the screen timeout as long as it goes.'),
      h('li', {}, 'To stop them leaving by accident, use Guided Access (iPad, under Accessibility) or App pinning (Android, under Security).')),
      h('p', { class: 'fine' }, awake ? '✓ Near & Clear is keeping this screen on.' : 'This device isn’t letting Near & Clear keep the screen on, so the Auto-Lock setting above matters.')),

    h('div', { class: 'card' }, h('h2', {}, 'Backup'), h('p', {}, 'Your recordings are only on this device. Save a backup after you change them, in case it breaks.'),
      h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: doBackup }, 'Save a backup'), h('label', { class: 'btn' }, 'Restore a backup', restoreInput()))),
    h('p', { class: 'fine' }, 'Near & Clear is not an emergency alarm, and does not replace care. Nothing you add leaves this device unless you save a backup and share it.'));
}

function planRow(p) {
  return h('div', { class: 'plan-row' },
    h('input', { type: 'time', value: p.time, 'aria-label': 'Time', onchange: e => { if (e.target.value) { p.time = e.target.value.slice(0, 5); keep('plan'); redraw(); } else e.target.value = p.time; } }),
    h('input', { type: 'text', value: p.text, maxLength: 40, placeholder: 'e.g. Lunch', 'aria-label': 'What happens', oninput: e => { p.text = e.target.value.trim(); keep('plan'); } }),
    h('button', { class: 'icon', 'aria-label': `Remove ${p.text || 'this'}`, onclick: () => { data.plan.splice(data.plan.indexOf(p), 1); keep('plan'); redraw(); } }, '✕'),
    h('details', { open: !!(p.days.length || p.date) }, h('summary', {}, p.date ? 'Only on ' + p.date : p.days.length ? 'Some days' : 'Every day'),
      chips(DAY_CHIPS, p.days, () => keep('plan')),
      field('Or only on one date', h('input', { type: 'date', value: p.date, onchange: e => { p.date = e.target.value; keep('plan'); } }))));
}

function photoRow(x, key) {
  return h('div', { class: 'photo-row' }, picture(x.emoji ? x : { photo: x.photo, emoji: '💊' }), h('div', {},
    h('label', { class: 'btn' }, x.photo ? 'Change the photo' : 'Add a photo', h('input', { type: 'file', accept: 'image/*', class: 'hide', onchange: async e => { const f = e.target.files[0]; if (!f) return; try { x.photo = await shrink(f); await keep(key); redraw(); } catch { toast('That picture could not be opened. Try another one.'); } } })),
    x.photo ? h('button', { class: 'btn', onclick: () => { x.photo = null; keep(key); redraw(); } }, 'Remove photo') : null));
}

function medicine() {
  const m = data.meds.find(x => x.id === editing);
  if (!m) return family();
  const moved = () => { m.since = now().getTime(); keep('meds'); }; // a new time starts from now, so it never rings for earlier today
  return h('section', { class: 'page' },
    h('div', { class: 'bar' }, h('h1', {}, 'Medicine reminder'), h('button', { class: 'btn primary', onclick: () => go('family') }, 'Done')),
    h('div', { class: 'card' },
      field('Time', h('input', { type: 'time', value: m.time, onchange: e => { if (e.target.value) { m.time = e.target.value.slice(0, 5); moved(); } else e.target.value = m.time; } })),
      h('p', {}, h('b', {}, 'Days'), ' (none chosen means every day)'), chips(DAY_CHIPS, m.days, moved),
      field('Name', h('input', { type: 'text', value: m.label, maxLength: 40, placeholder: 'Morning pills', oninput: e => { m.label = e.target.value.trim(); keep('meds'); } }), 'If several are taken at the same time, make one reminder for all of them.'),
      photoRow(m, 'meds'), h('p', { class: 'fine' }, 'A photo of the pill box, where it is kept, works well.')),
    h('div', { class: 'card' },
      field('Words on the screen', h('textarea', { rows: 2, value: m.text, maxLength: 160, placeholder: 'It is time for your medicine.', oninput: e => { m.text = e.target.value.trim(); keep('meds'); } }), 'Say where it is: “Your pills are in the blue box by the kettle.”'),
      recSlot(m, 'meds')),
    h('div', { class: 'btns' },
      h('button', { class: 'btn', onclick: () => { if (recorder) return toast('Finish the recording first.'); if (!alarm) remind(m, 0); } }, 'Try it now'),
      h('button', { class: 'btn danger', onclick: async () => { if (!confirm(`Remove “${m.label || 'this reminder'}” and its recording? This can’t be undone.`)) return; data.meds.splice(data.meds.indexOf(m), 1); await keep('meds'); go('family'); } }, 'Remove this reminder')));
}

const NUDGES = [ // picture, name, words, minutes between, first, last
  ['💧', 'Drink some water', 'It is time for a drink of water.', 120, '09:00', '19:00'],
  ['🚻', 'Washroom break', 'This is a good time for a washroom break.', 120, '08:00', '20:00'],
  ['🚶', 'Stretch or walk', 'Let’s get up and have a little stretch.', 0, '10:30', '10:30'],
  ['🍎', 'Have a snack', 'It is time for a little snack.', 0, '15:00', '15:00'],
  ['🛏️', 'Get ready for bed', 'It is time to get ready for bed.', 0, '20:30', '20:30'],
  ['🔔', '', '', 0, '12:00', '12:00'],
];
const NUDGE_EMOJI = ['💧', '☕', '🚻', '🚶', '🍎', '🍽️', '🛏️', '🦷', '👓', '👂', '📞', '🐕', '🔔'];
function nudgePage() {
  const r = data.nudges.find(x => x.id === editing);
  if (!r) return family();
  const moved = () => { r.last = now().getTime(); keep('nudges'); }; // a new time starts from now
  const time = k => h('input', { type: 'time', value: r[k], onchange: e => {
    const v = e.target.value.slice(0, 5); if (!v) { e.target.value = r[k]; return; }
    if (k === 'from' && (!r.every || v > r.to)) r.to = v;
    if (k === 'to' && v < r.from) { e.target.value = r.to; return toast('The last time must be after the first one.'); }
    r[k] = v; moved(); redraw();
  } });
  return h('section', { class: 'page' },
    h('div', { class: 'bar' }, h('h1', {}, 'Reminder'), h('button', { class: 'btn primary', onclick: () => go('family') }, 'Done')),
    h('div', { class: 'card' },
      field('Name', h('input', { type: 'text', value: r.label, maxLength: 40, placeholder: 'Water the plants', oninput: e => { r.label = e.target.value.trim(); keep('nudges'); } })),
      field('How often', h('select', { onchange: e => { r.every = Number(e.target.value); if (!r.every) r.to = r.from; else if (r.to <= r.from) r.to = r.from < '19:00' ? '19:00' : '23:00' > r.from ? '23:00' : r.from; moved(); redraw(); } }, [0, ...EVERY].map(n => h('option', { value: n, selected: r.every === n }, n ? everyText(n) : 'Once a day')))),
      r.every ? h('div', { class: 'grid4' }, field('First one', time('from')), field('No later than', time('to'))) : field('Time', time('from')),
      h('p', {}, h('b', {}, 'Days'), ' (none chosen means every day)'), chips(DAY_CHIPS, r.days, moved),
      photoRow(r, 'nudges'),
      r.photo ? null : h('div', { class: 'chips emoji' }, NUDGE_EMOJI.map(x => h('button', { class: 'chip' + (r.emoji === x ? ' on' : ''), 'aria-label': 'Picture ' + x, onclick: () => { r.emoji = x; keep('nudges'); redraw(); } }, x)))),
    h('div', { class: 'card' },
      field('Words on the screen', h('textarea', { rows: 2, value: r.text, maxLength: 160, placeholder: 'It is time to water the plants.', oninput: e => { r.text = e.target.value.trim(); keep('nudges'); } }), 'Visitors can see this too, so keep private things gently worded.'),
      recSlot(r, 'nudges')),
    /[💧☕]/u.test(r.emoji) ? h('p', { class: 'fine' }, 'Some people are told to limit how much they drink. If that might apply, check with their doctor first.') : null,
    h('div', { class: 'btns' },
      h('button', { class: 'btn', onclick: () => { if (recorder) return toast('Finish the recording first.'); if (!alarm) nudge(r, 0); } }, 'Try it now'),
      h('button', { class: 'btn danger', onclick: async () => { if (!confirm(`Remove “${r.label || 'this reminder'}” and its recording? This can’t be undone.`)) return; data.nudges.splice(data.nudges.indexOf(r), 1); await keep('nudges'); go('family'); } }, 'Remove this reminder')));
}

const EMOJI = ['👩', '👨', '👵', '👴', '🏠', '🍽️', '☕', '🚗', '🐕', '🐈', '💐', '⛪', '📺', '🛏️', '👛', '💙'];
const IDEAS = ['Where is Anna?', 'Where am I?', 'When are we going home?', 'When do we eat?', 'Where is my purse?', 'Who is coming today?'];
function question() {
  const q = data.questions.find(x => x.id === editing);
  if (!q) return family();
  const label = h('input', { type: 'text', value: q.label, maxLength: 40, placeholder: 'Where is Anna?', oninput: e => { q.label = e.target.value.trim(); keep('questions'); } });
  return h('section', { class: 'page' },
    h('div', { class: 'bar' }, h('h1', {}, 'One question'), h('button', { class: 'btn primary', onclick: () => go('family') }, 'Done')),
    h('div', { class: 'card' },
      field('What do they ask?', label, 'Use their own words.'),
      q.label ? null : h('div', { class: 'chips' }, IDEAS.map(t => h('button', { class: 'chip', onclick: () => { q.label = t; keep('questions'); redraw(); } }, t))),
      photoRow(q, 'questions'),
      q.photo ? null : h('div', { class: 'chips emoji' }, EMOJI.map(x => h('button', { class: 'chip' + (q.emoji === x ? ' on' : ''), 'aria-label': 'Picture ' + x, onclick: () => { q.emoji = x; keep('questions'); redraw(); } }, x)))),

    q.answers.map((a, i) => answerCard(q, a, i)),
    h('button', { class: 'btn', onclick: () => { q.answers.push({ id: newId(), text: '', parts: [], days: [], audio: null }); keep('questions'); redraw(); } }, '+ Add an answer for a certain time or day'),

    h('div', { class: 'card' }, field('Is it about a date? (optional)', h('input', { type: 'date', value: q.date, onchange: e => { q.date = e.target.value; keep('questions'); } }), 'For a visit or a trip. The screen adds “That is tomorrow” or “In 3 days” by itself, so don’t say the day in your recording.')),
    h('div', { class: 'btns' },
      h('button', { class: 'btn', onclick: () => { if (!q.label) return toast('Type the question first.'); answer(q); data.taps.pop(); keep('taps'); } }, 'Try it now'),
      h('button', { class: 'btn danger', onclick: async () => { if (!confirm(`Remove “${q.label || 'this question'}” and its recordings? This can’t be undone.`)) return; data.questions.splice(data.questions.indexOf(q), 1); await keep('questions'); go('family'); } }, 'Remove this question')));
}

/** Record, play and delete one voice recording. */
function recSlot(a, key) {
  const slot = h('div', { class: 'rec' });
  const show = () => {
    if (a.audio) slot.replaceChildren(
      h('button', { class: 'btn', onclick: () => say(a) }, '▶ Play'),
      h('button', { class: 'btn', onclick: start }, 'Record again'),
      h('button', { class: 'btn', onclick: () => { hush(); a.audio = null; keep(key); show(); } }, 'Delete recording'));
    else slot.replaceChildren(h('button', { class: 'btn rec-btn', onclick: start }, '● Record your voice'));
  };
  const start = async () => {
    if (recorder) return toast('Finish the other recording first.');
    hush();
    let rec, tick, t0;
    const finish = async () => {
      if (!rec || recorder !== rec) return;
      clearInterval(tick); recorder = null;
      slot.replaceChildren(h('p', { class: 'fine' }, 'Saving…'));
      try { a.audio = await rec.stop(); await keep(key); toast('Saved. Tap Play to hear it.'); } catch (e) { toast(e.message); }
      show();
    };
    slot.replaceChildren(h('p', { class: 'fine' }, 'Allow the microphone if you are asked…'));
    recorder = { cancel() {} }; // holds the place while the microphone is being allowed
    const place = recorder;
    try { rec = await startRecording(finish); } catch (e) { if (recorder === place) recorder = null; toast(e.message); return show(); }
    if (recorder !== place) return rec.cancel(); // they left the page
    recorder = rec; t0 = Date.now();
    const count = h('b', {}, '0');
    tick = setInterval(() => { if (recorder !== rec) return clearInterval(tick); count.textContent = String(Math.round((Date.now() - t0) / 1000)); idle = Date.now(); }, 500);
    slot.replaceChildren(h('button', { class: 'btn rec-btn on', onclick: finish }, '■ Stop'), h('span', { class: 'fine' }, count, ` of ${MAX_SECONDS} seconds`));
  };
  show();
  return slot;
}

function answerCard(q, a, i) {
  return h('div', { class: 'card' },
    h('h2', {}, i ? 'Answer for a certain time' : 'Usual answer'),
    i ? h('div', {}, h('p', { class: 'fine' }, 'Play this one instead when it is:'), chips(PART_CHIPS, a.parts, () => keep('questions')), chips(DAY_CHIPS, a.days, () => keep('questions'))) : null,
    field('Words on the screen', h('textarea', { rows: 2, value: a.text, maxLength: 160, placeholder: 'Anna is fine. She will be here soon.', oninput: e => { a.text = e.target.value.trim(); keep('questions'); } }), i ? null : 'Short and calm works best, as if they had never asked before.'),
    recSlot(a, 'questions'),
    i ? h('button', { class: 'btn danger', onclick: () => { if (a.audio && !confirm('Remove this answer and its recording?')) return; q.answers.splice(i, 1); keep('questions'); redraw(); } }, 'Remove this answer') : null);
}

/** Photos are made smaller so the clock stays quick on old tablets. */
async function shrink(file) {
  const img = new Image(); img.src = URL.createObjectURL(file);
  try {
    await img.decode();
    const k = Math.min(1, 1000 / Math.max(img.naturalWidth, img.naturalHeight)), c = h('canvas', { width: Math.max(1, Math.round(img.naturalWidth * k)), height: Math.max(1, Math.round(img.naturalHeight * k)) });
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('empty'))), 'image/jpeg', 0.85));
  } finally { URL.revokeObjectURL(img.src); }
}

async function doBackup() {
  try {
    const d = new Date(), name = `near-and-clear-backup-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
    const blob = await backupFile(data), file = new File([blob], name, { type: 'application/json' });
    if (/iPad|iPhone|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1 && navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); return; }
    const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    toast('Backup saved to your downloads.');
  } catch (e) { if (e.name !== 'AbortError') toast('The backup could not be saved: ' + e.message); }
}
function restoreInput() {
  return h('input', { type: 'file', accept: '.json,application/json', class: 'hide', onchange: async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const fresh = readBackup(await f.text());
      if (data.questions.length && !confirm('Replace everything on this device with the backup?')) return;
      fresh.settings.setupDone = true; for (const m of fresh.meds) m.since = now().getTime(); for (const r of fresh.nudges) r.last = now().getTime(); await save(fresh); data = fresh; go('family'); toast('Backup restored.');
    } catch (err) { toast(err.message); }
  } });
}

// ---------- keeping it running ----------

let awake = null;
async function stayAwake() {
  if (awake || !navigator.wakeLock || document.visibilityState !== 'visible') return;
  try { awake = await navigator.wakeLock.request('screen'); awake.addEventListener('release', () => { awake = null; }); } catch { awake = null; }
}
document.addEventListener('visibilitychange', () => { drawn = ''; stayAwake(); });
document.addEventListener('pointerdown', () => { idle = Date.now(); stayAwake(); });
for (const ev of ['pointerup', 'click', 'keydown']) document.addEventListener(ev, () => { if (!bellReady()) readyBell().then(() => { if (bellReady()) $('.wake')?.remove(); }); });
document.addEventListener('input', () => { idle = Date.now(); });
document.addEventListener('contextmenu', e => { if (view === 'clock') e.preventDefault(); });

const redraw = () => { const y = scrollY; drawn = ''; draw(); scrollTo(0, y); };
function draw() {
  if (!data.settings.setupDone) { document.body.classList.add('settings'); corner.hidden = true; if (drawn !== 'welcome') { drawn = 'welcome'; root.replaceChildren(welcome()); } return; }
  if (view === 'clock') {
    const d = now(), key = d.toDateString() + d.getHours() + ':' + d.getMinutes();
    if (key === drawn) return;
    drawn = key; drawClock();
    // move everything by a hair each minute so nothing burns into the screen
    root.style.transform = `translate(${(d.getMinutes() % 5) - 2}px, ${(Math.floor(d.getMinutes() / 5) % 5) - 2}px)`;
  } else {
    if (Date.now() - idle > 10 * 60000) return go('clock'); // never leave settings open for them to find
    if (drawn === view) return;
    drawn = view; root.style.transform = ''; document.body.classList.remove('dim'); document.body.dataset.part = 'morning';
    root.replaceChildren(view === 'question' ? question() : view === 'medicine' ? medicine() : view === 'nudge' ? nudgePage() : family());
  }
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
(async () => {
  try { data = await load(); } catch (e) {
    root.replaceChildren(h('section', { class: 'page' }, h('h1', {}, 'Near & Clear can’t open its storage'), h('p', {}, 'Private browsing blocks it. Open Near & Clear in a normal Safari or Chrome window. (' + e.message + ')')));
    return;
  }
  document.body.append(corner);
  await Promise.race([readyBell(), new Promise(r => setTimeout(r, 800))]);
  draw(); stayAwake(); checkReminders();
  setInterval(() => { draw(); checkReminders(); }, 1000);
})();
