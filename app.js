import { drawing } from './icons.js';
import { ETSY, isUnlocked, loadUnlock, redeem } from './unlock.js';
import { DAYS, PARTS, MAX_QUESTIONS, dayPart, headline, timeText, dateText, planTime, spokenClock, pickAnswer, whenText, daysUntil, todaysPlan, mostAsked, MAX_STORIES, storyReady, pickStory, MAX_SHARED, MAX_GREETS, greetingDue, pickGreeting, waitingGreetings, earlierGreetings, cleanData, nudgesDue, everyText, EVERY, MAX_NUDGES, hoursOk, newId, makeGate } from './logic.js';
import { load, save, backupFile, readBackup, examples } from './store.js';
import { SERVER, makeShare, readInvite } from './share.js';
import { qrSvg } from './qr.js';
import { startRecording, say, ring, readyBell, bellReady, hush, urlOf, MAX_SECONDS, STORY } from './sound.js';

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

const keep = (...keys) => save(data, ...keys).then(() => { if (keys[0] !== 'taps') share.soon(); }).catch(e => toast('Could not save: ' + e.message));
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
  return svg(`<svg viewBox="0 0 400 100"><path d="M20 92A180 74 0 0 1 380 92" fill="none" stroke="var(--line)" stroke-width="2.5" stroke-dasharray="1 8" stroke-linecap="round"/><path d="M4 92H396" stroke="var(--line)" stroke-width="2" stroke-linecap="round"/>${body}</svg>`, 'sky');
}

function drawClock() {
  const d = now(), s = data.settings, part = dayPart(d, s.hours), head = headline(d, s.hours);
  document.body.dataset.part = part;
  document.body.classList.toggle('dim', s.dim && part === 'night' && !alarm);
  const plan = part === 'night' ? [] : todaysPlan(data.plan, d);
  const qs = data.questions.filter(q => q.label).slice(0, MAX_QUESTIONS), story = data.stories.some(storyReady);
  const wait = waitingGreetings(data.greetings, d).length, hello = wait || earlierGreetings(data.greetings, d).length;
  const tile = (cls, pic, words, tap, count) => h('button', { class: cls, 'aria-label': count ? `${words}, ${count} to hear` : null, onclick: tap }, pic, h('span', { class: 'lbl' }, words), count ? h('span', { class: 'badge' }, String(count)) : null);
  const tiles = qs.length ? h('div', { class: 'tiles' }, qs.map(q => tile('tile', picture(q), q.label, () => answer(q)))) : null;
  const more = cls => [story ? tile(cls, emoji('📖'), 'Tell me a story', tellStory) : null, hello ? tile(cls, emoji('💬'), 'Play today’s greetings', playGreeting, wait) : null].filter(Boolean);
  const extras = more(tiles ? 'story' : 'tile');
  const side = !extras.length ? tiles : tiles ? h('div', { class: 'side' }, tiles, h('div', { class: 'extras' }, extras)) : h('div', { class: 'tiles' }, extras);
  root.replaceChildren(h('main', { class: `clock n${qs.length || extras.length}${extras.length && tiles ? ' has-story' : ''}` },
    h('button', { class: 'face', 'aria-label': 'Say the day and time', onclick: () => sayClock() },
      sky(d),
      h('span', { class: 'day' }, head.day),
      h('span', { class: 'part' }, head.part),
      h('span', { class: 'time' }, timeText(d, s.hour24)),
      h('span', { class: 'date' }, dateText(d)),
      plan.length ? h('span', { class: 'plan' }, plan.map(p => h('span', { class: 'pl' + (p.now ? ' on' : '') }, h('b', {}, p.now ? 'Now' : planTime(p.time, s.hour24)), h('span', {}, p.text)))) : null),
    side));
  if ((data.nudges.length || data.greetings.length) && !bellReady()) root.append(h('div', { class: 'wake' }, 'Touch the screen once to turn on reminder sounds'));
  fitAll();
}
/** The picture for an emoji (see icons.js). It scales to any space. */
const emoji = ch => h('span', { class: 'pic emo', 'aria-hidden': 'true' }, drawing(ch));
const mini = ch => h('span', { class: 'mini', 'aria-hidden': 'true' }, drawing(ch));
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
  const extras = $('.extras'); // both bottom buttons keep the same size of words, on two lines at most and never split inside a word
  if (extras) fit(extras, () => [...extras.querySelectorAll('.lbl')].some(l => l.scrollWidth > l.clientWidth + 1 || l.offsetHeight > parseFloat(getComputedStyle(l).fontSize) * 2.6));
  for (const p of document.querySelectorAll('.pick')) fit(p, () => spills(p));
  const said = box && box.querySelector('.ans-txt');
  if (said) { const x = said; fit(box, () => spills(x)); }
}
addEventListener('resize', fitAll);

function sayClock() {
  if ($('.answer')) return;
  const d = now(), head = headline(d, data.settings.hours);
  showAnswer({ pic: emoji(dayPart(d, data.settings.hours) === 'night' ? '🌙' : '☀️'), title: '', lines: [head.day + (/^Night/.test(head.day) ? '' : ' ' + head.part.toLowerCase()), dateText(d), timeText(d, data.settings.hour24)], sound: { text: spokenClock(d, data.settings) }, longest: 25000, bar: true });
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

const heard = []; // stories already told, so none comes round again too soon
function tellStory() {
  if ($('.answer')) return;
  const s = pickStory(data.stories, heard); if (!s) return;
  showAnswer({ pic: picture(s), title: from(s) || (s.text ? s.label : ''), lines: [s.text || s.label || 'A story for you'], sound: { audio: s.audio, text: s.text }, longest: 240000, more: data.stories.filter(storyReady).length > 1 ? ['Another story', tellStory] : null });
}

/** Each tap plays one greeting and takes one off the red number. With none left, it offers the earlier ones. */
function playGreeting() {
  if ($('.answer')) return;
  const [g] = waitingGreetings(data.greetings, now());
  if (g) hearGreeting(g); else earlierOnes();
}
function hearGreeting(g) {
  g.last = g.heard = now().getTime(); keep('greetings'); drawn = ''; draw();
  showAnswer({ pic: picture(g), title: from(g) || (g.text ? g.label : ''), lines: [g.text || g.label || 'A greeting for you'], sound: { audio: g.audio, text: g.text }, longest: 240000, bar: true,
    more: waitingGreetings(data.greetings, now()).length ? ['Next greeting', playGreeting] : null });
}
const SHOWN = 6;
function earlierOnes(at = 0) {
  const all = earlierGreetings(data.greetings, now()), page = all.slice(at, at + SHOWN); if (!page.length) return;
  const close = () => { clearTimeout(timer); box.remove(); };
  const box = h('div', { class: 'answer picker', role: 'dialog', 'aria-label': 'Earlier greetings' },
    h('p', { class: 'ans-q' }, 'Tap one to hear it again'),
    h('div', { class: 'picks' }, page.map(g => h('button', { class: 'pick', onclick: () => { close(); hearGreeting(g); } }, picture(g), h('span', {}, h('b', {}, from(g) || g.label || 'A greeting'), from(g) && g.label ? h('small', {}, g.label) : null)))),
    h('div', { class: 'ans-btns' }, all.length > SHOWN ? h('button', { class: 'big', onclick: () => { close(); earlierOnes(at + SHOWN < all.length ? at + SHOWN : 0); } }, 'Show others') : null, h('button', { class: 'big ok', onclick: close }, 'Back to the clock')));
  const timer = setTimeout(close, 60000); // goes back by itself after a minute
  document.body.append(box); fitAll();
}

/** With `bar`, a bar fills for 6 seconds once the voice has finished, then the clock comes back. Otherwise it waits 20 seconds. */
function showAnswer({ pic, title, lines, sound, longest = 90000, more = null, bar = false }) {
  let timer;
  const filling = bar ? h('div', { class: 'ans-bar', 'aria-hidden': 'true' }, h('i')) : null;
  const close = () => { clearTimeout(timer); hush(); box.remove(); };
  const play = async () => {
    clearTimeout(timer); box.classList.add('talking'); filling?.classList.remove('on');
    timer = setTimeout(close, longest);
    const finished = await say(sound, data.settings.speak);
    if (!finished) return; // replaced by a newer sound
    box.classList.remove('talking');
    clearTimeout(timer); if (filling && filling.offsetWidth) filling.classList.add('on'); /* measuring it makes the bar start again from empty */ timer = setTimeout(close, bar ? 6000 : 20000); // go back to the clock by itself
  };
  const canPlay = sound.audio || (data.settings.speak && window.speechSynthesis);
  const box = h('div', { class: 'answer', role: 'dialog', 'aria-label': title || 'Day and time' },
    h('div', { class: 'ans-pic' }, pic),
    h('div', { class: 'ans-txt' },
      title ? h('p', { class: 'ans-q' }, title) : null,
      lines.filter(Boolean).map((t, i) => h('p', { class: i ? 'ans-when' : 'ans-a' }, t)),
      h('div', { class: 'ans-btns' },
        canPlay ? h('button', { class: 'big', onclick: play }, 'Hear it again') : null,
        more ? h('button', { class: 'big', onclick: () => { close(); more[1](); } }, more[0]) : null,
        h('button', { class: 'big ok', onclick: close }, 'OK'))), filling);
  document.body.append(box);
  fitAll();
  play();
}

// ---------- reminders ----------

let alarm = null; // the reminder on screen now

/** A gentle reminder: it chimes once and clears itself after 5 minutes. With no `due` time it is only a try-out. */
function nudge(r, due, title = r.label, seen = () => { r.last = due; keep('nudges'); }) {
  const opened = Date.now(), words = r.text || r.label || 'Here is a little reminder.'; let there = false; // has anybody touched it?
  const shut = () => { hush(); box.remove(); alarm = null; drawn = ''; };
  const play = async () => { box.classList.add('talking'); await ring({ audio: r.audio, text: words }, data.settings.speak); box.classList.remove('talking'); };
  const done = () => { shut(); if (due) { seen(there); draw(); } };
  const box = h('div', { class: 'answer', role: 'alertdialog', 'aria-label': 'Reminder' },
    h('div', { class: 'ans-pic' }, picture(r)),
    h('div', { class: 'ans-txt' }, title && title !== words ? h('p', { class: 'ans-q' }, title) : null, h('p', { class: 'ans-a' }, words),
      h('div', { class: 'ans-btns' }, h('button', { class: 'big', onclick: () => { there = true; play(); } }, 'Hear it again'), h('button', { class: 'big ok', onclick: () => { if (Date.now() - opened > 1500) { there = true; done(); } } }, 'OK'))));
  alarm = { due, shut, done, until: opened + 5 * 60000 };
  document.body.classList.remove('dim'); document.body.append(box);
  fitAll(); play();
}

function checkReminders() {
  if (!data.settings.setupDone || share.phone) return;
  if (alarm) { if (alarm.due && Date.now() >= alarm.until) alarm.done(); return; }
  if (view !== 'clock' || $('.answer') || $('.gate')) return; // shows as soon as they are done
  const next = nudgesDue(data.nudges, now())[0];
  if (next) return nudge(next.r, next.due);
  const due = greetingDue(data.settings.greets, data.settings.greetLast, now()), g = due && pickGreeting(data.greetings, now());
  if (g) nudge(g, due, from(g) || g.label, there => { data.settings.greetLast = due; g.last = now().getTime(); if (there) g.heard = g.last; /* otherwise it waits behind the greetings button */ keep('settings', 'greetings'); });
}

// ---------- the way into family settings: hold the corner, then tap three numbers ----------

const corner = h('button', { class: 'corner', 'aria-label': 'Settings: press and hold' }, svg('<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>'));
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
  const box = h('div', { class: 'gate', role: 'dialog', 'aria-label': 'Settings' }, h('div', { class: 'gate-in' },
    h('h2', {}, 'Settings'), h('p', {}, 'Tap these numbers: ', h('b', {}, g.words)), dots,
    h('div', { class: 'keys' }, [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => h('button', { onclick: () => tap(String(n)) }, String(n)))),
    h('button', { class: 'btn', onclick: close }, 'Back to the clock')));
  const t = setTimeout(close, 30000);
  document.body.append(box);
}

// ---------- family settings ----------

let editing = null, recorder = null;
function go(v, id = null) {
  if (v === 'clock' && share.phone) v = 'family'; // a family phone has no clock of its own
  if (v === 'family') share.soon(500);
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

/** Shown before the first set-up, and before family settings if nobody has agreed yet. Never over the clock itself. */
function agree() {
  return h('section', { class: 'page' },
    h('div', { class: 'bar' }, h('h1', {}, 'Before you start')),
    h('div', { class: 'card' },
      h('p', {}, h('b', {}, 'This page is for the family member or caregiver setting up Near & Clear.')),
      h('p', {}, 'Near & Clear is a comfort and memory aid. Please agree to the following:'),
      h('ul', {},
        h('li', {}, h('b', {}, 'It does not replace care or supervision. '), 'Someone who needs a person with them still needs a person with them.'),
        h('li', {}, h('b', {}, 'It is not a medical device or an emergency alarm. '), 'It cannot call for help or tell you if something is wrong.'),
        h('li', {}, h('b', {}, 'It can fail. '), 'The clock, answers and reminders may stop if the app is closed, the screen or sound is off, the battery runs out, or the device has a problem.'),
        h('li', {}, h('b', {}, 'Don’t rely on it for safety. '), 'Don’t use it for anything where a missed reminder or a wrong answer could cause harm.'),
        h('li', {}, h('b', {}, 'You choose what it says. '), 'Please keep the answers and reminders right and up to date.'))),
    h('button', { class: 'btn primary wide', onclick: async () => { data.settings.agreed = Date.now(); await keep('settings'); drawn = ''; draw(); scrollTo(0, 0); } }, 'I agree'),
    data.settings.setupDone && !share.phone ? h('button', { class: 'btn wide', onclick: () => go('clock') }, 'Back to the clock') : null);
}

const logo = () => svg('<svg viewBox="0 0 512 512" width="96"><rect width="512" height="512" rx="110" fill="#1f4e5f"/><path d="M116 236a140 140 0 0 1 280 0v18a140 140 0 0 1-140 140h-34l-74 50 12-74a140 140 0 0 1-44-102z" fill="#fdf6e9"/><path d="M256 162v82l54 34" fill="none" stroke="#1f4e5f" stroke-width="26" stroke-linecap="round"/></svg>');
const joinButton = () => (SERVER ? h('button', { class: 'btn wide', onclick: () => { joining = {}; drawn = ''; draw(); scrollTo(0, 0); } }, 'Join a family') : null);
/** Asked once, before the first set-up. Family phones join with an invitation instead. */
function unlockPage() {
  const box = h('input', { type: 'text', class: 'code', maxLength: 40, placeholder: 'NEAR-XXXX-XXXX-XXXX', autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, onkeydown: e => { if (e.key === 'Enter') go1.click(); } });
  const go1 = h('button', { class: 'btn primary wide', onclick: e => {
    if (!box.value.trim()) return toast('Type the code from your instruction sheet.');
    busyWith(e, async () => { if (!await redeem(box.value)) throw new Error('That code doesn’t match. Please check each letter and number.'); drawn = ''; draw(); scrollTo(0, 0); toast('Unlocked. Thank you!'); });
  } }, 'Unlock');
  return h('section', { class: 'page welcome' }, logo(),
    h('h1', {}, 'Near & Clear'), h('p', { class: 'lead' }, 'A calm day clock that answers in your voice.'),
    h('div', { class: 'card' }, field('Your unlock code', box, 'It is on page 1 of the instruction sheet that came with your Etsy purchase. You only need it once on each device.'), go1),
    SERVER ? h('div', { class: 'card' }, h('p', {}, h('b', {}, 'Were you invited by family? '), 'You don’t need a code.'), joinButton()) : null,
    h('p', { class: 'fine' }, 'Don’t have Near & Clear yet? ', h('a', { href: ETSY, target: '_blank', rel: 'noopener' }, 'Get it on Etsy'), '.'));
}
function welcome() {
  return h('section', { class: 'page welcome' },
    logo(),
    h('h1', {}, 'Near & Clear'), h('p', { class: 'lead' }, 'A calm day clock that answers in your voice.'),
    h('div', { class: 'card' }, h('ol', {},
      h('li', {}, 'Add up to six questions they often ask.'), h('li', {}, 'Record your answer to each one, and add a photo.'), h('li', {}, 'Record a few happy stories or comforting words.'), h('li', {}, 'Leave the tablet plugged in where they sit.'))),
    h('button', { class: 'btn primary wide', onclick: async () => { Object.assign(data, examples()); data.settings.setupDone = true; data.settings.greetLast = now().getTime(); /* greetings start from the next greeting time */ await keep(); go('family'); toast('These are only examples. Tap one to make it yours.'); } }, 'Start with examples'),
    h('button', { class: 'btn wide', onclick: async () => { data.settings.setupDone = true; await keep(); go('family'); } }, 'Start empty'),
    h('label', { class: 'btn wide' }, 'Restore a backup', restoreInput()),
    joinButton(),
    h('p', { class: 'fine' }, 'Everything stays on this device unless you turn on family sharing. Near & Clear is not an emergency alarm.'));
}

function family() {
  const s = data.settings, d = now(), asked = mostAsked(data.taps, data.questions, d.getTime());
  const setHour = (k, v) => {
    const n = { ...s.hours, [k]: Number(v) };
    if (!hoursOk(n)) { toast('Those times would overlap. Morning, afternoon, evening and night must be in order.'); return redraw(); }
    s.hours = n; keep('settings');
  };
  const hourSelect = (k, from, to) => h('select', { onchange: e => setHour(k, e.target.value) }, Array.from({ length: to - from + 1 }, (_, i) => from + i).map(n => h('option', { value: n, selected: s.hours[k] === n }, planTime(String(n).padStart(2, '0') + ':00', s.hour24))));
  const phone = share.phone, full = share.role !== 'family', only = (yes, make) => (yes ? make() : null);
  return h('section', { class: 'page' },
    h('div', { class: 'bar' }, h('h1', {}, phone ? 'Family page' : 'Settings'), phone ? h('button', { class: 'btn primary', onclick: e => busyWith(e, async () => { await share.sync(true); if (share.on) toast(share.trouble || 'Up to date.'); }) }, 'Update now') : h('button', { class: 'btn primary', onclick: () => go('clock') }, 'Show the clock')),
    phone ? sharingCard() : null,

    only(full, () => h('div', { class: 'card' }, h('h2', {}, 'Questions and answers'),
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
        : h('p', { class: 'fine' }, 'Six is the most, so the buttons stay big.'))),

    h('div', { class: 'card' }, h('h2', {}, 'Daily greetings'),
      h('p', { class: 'fine' }, 'A short hello that plays by itself, once at each greeting time. New ones play first. Any that nobody was there to hear wait behind the “Play today’s greetings” button, which shows how many in red.'),
      full ? h('div', {}, s.greets.map((t, i) => h('div', { class: 'greet' }, h('input', { type: 'time', value: t, 'aria-label': 'Greeting time', onchange: e => { const v = e.target.value.slice(0, 5); if (!v || s.greets.includes(v)) { e.target.value = t; return; } s.greets[i] = v; s.greets.sort(); s.greetLast = d.getTime(); keep('settings'); redraw(); } }),
        h('button', { class: 'icon', 'aria-label': 'Remove this time', onclick: () => { s.greets.splice(i, 1); keep('settings'); redraw(); } }, '✕'))),
        s.greets.length < MAX_GREETS ? h('button', { class: 'btn', onclick: () => { s.greets.push(['09:00', '13:00', '18:00', '10:00'].find(t => !s.greets.includes(t))); s.greets.sort(); s.greetLast = d.getTime(); keep('settings'); redraw(); } }, '+ Add a greeting time') : null)
        : h('p', {}, 'They play at ' + (s.greets.map(t => planTime(t, s.hour24)).join(', ') || 'the times the main account sets') + '.'),
      voiceList('greetings', GREETINGS, MAX_STORIES)),

    h('div', { class: 'card' }, h('h2', {}, 'Stories and comforting words'),
      h('p', { class: 'fine' }, 'These add a “Tell me a story” button to the clock. Each tap plays one at random, and none repeats until all have been heard.'),
      data.stories.length < 3 && full ? h('p', {}, h('b', {}, 'Three or more works best. '), 'It can be one kind sentence or a story of up to two minutes.') : null,
      voiceList('stories', STORIES, MAX_STORIES)),

    only(full, () => h('div', { class: 'card' }, h('h2', {}, 'Today’s plan'), h('p', { class: 'fine' }, 'The next three things show on the clock.'),
      h('div', { class: 'rows' }, [...data.plan].sort((a, b) => a.time.localeCompare(b.time)).map(planRow)),
      h('button', { class: 'btn', onclick: () => { data.plan.push({ id: newId(), time: '12:00', text: '', days: [], date: '' }); keep('plan'); redraw(); } }, '+ Add to the plan'))),

    only(full, () => h('div', { class: 'card' }, h('h2', {}, 'Reminders'),
      h('p', { class: 'fine' }, 'For water, washroom breaks, a walk and so on. One soft chime, then your voice. It clears by itself after 5 minutes.'),
      h('div', { class: 'rows' }, data.nudges.map(r => h('div', { class: 'row' },
        h('button', { class: 'row-main', onclick: () => go('nudge', r.id) }, picture(r), h('span', {}, h('b', {}, r.label || 'Reminder'),
          h('small', {}, (r.every ? `${everyText(r.every)}, ${planTime(r.from, s.hour24)} to ${planTime(r.to, s.hour24)}` : `Once, at ${planTime(r.from, s.hour24)}`) + (r.days.length ? '. ' + DAY_CHIPS.filter(([n]) => r.days.includes(n)).map(x => x[1]).join(', ') : '')),
          h('small', { class: r.audio ? '' : 'warn' }, r.audio ? 'Your voice is recorded' : 'Not recorded yet')))))),
      data.nudges.length < MAX_NUDGES ? h('div', {}, h('p', {}, h('b', {}, 'Add one:')), h('div', { class: 'chips' }, NUDGES.map(([emoji, label, text, every, from, to]) => h('button', { class: 'chip', onclick: async () => {
        const r = { id: newId(), label, text, emoji, every, from, to, days: [], last: now().getTime(), photo: null, audio: null };
        data.nudges.push(r); await keep('nudges'); go('nudge', r.id);
      } }, mini(emoji), label || 'Something else')))) : h('p', { class: 'fine' }, 'Eight is the most.'),
      h('p', { class: 'fine warnbox' }, 'Reminders only work while Near & Clear is open with the screen on and the volume up, and they can fail. Don’t rely on them for anything where a missed reminder could cause harm.'))),

    only(!phone, () => h('div', { class: 'card' }, h('h2', {}, 'Asked most this week'),
      asked.length ? h('div', { class: 'asked' }, asked.map(a => h('div', {}, h('span', {}, a.label), h('meter', { min: 0, max: asked[0].n, value: a.n }), h('b', {}, String(a.n))))) : h('p', { class: 'fine' }, 'Nothing yet. This shows which questions are on their mind.'))),

    phone ? null : sharingCard(),

    only(full, () => h('div', { class: 'card' }, h('h2', {}, 'Clock'),
      check('24-hour time', s.hour24, v => { s.hour24 = v; keep('settings'); redraw(); }),
      check('Dim the screen at night', s.dim, v => { s.dim = v; keep('settings'); }),
      check('Computer voice', s.speak, v => { s.speak = v; keep('settings'); }, 'Reads the day aloud, and any answer you haven’t recorded.'),
      h('div', { class: 'grid4' }, field('Morning starts', hourSelect('morning', 4, 10)), field('Afternoon', hourSelect('afternoon', 11, 14)), field('Evening', hourSelect('evening', 15, 20)), field('Night', hourSelect('night', 18, 24 - 1))))),

    only(!phone, () => h('div', { class: 'card' }, h('h2', {}, 'Setting up the tablet'), h('ul', {},
      h('li', {}, 'Turn the volume up, and leave it plugged in.'),
      h('li', {}, h('b', {}, 'iPad: '), 'in Safari tap Share, then Add to Home Screen. Open it from the new icon ', h('b', {}, 'before'), ' you record anything. In Settings, set Display & Brightness, Auto-Lock to Never.'),
      h('li', {}, h('b', {}, 'Android: '), 'in Chrome tap ⋮, then Add to Home screen. Set the screen timeout as long as it goes.'),
      h('li', {}, 'To stop them leaving by accident, use Guided Access (iPad, under Accessibility) or App pinning (Android, under Security).')),
      h('p', { class: 'fine' }, awake ? '✓ Near & Clear is keeping this screen on.' : 'This device isn’t letting Near & Clear keep the screen on, so the Auto-Lock setting above matters.'))),

    only(!phone, () => h('div', { class: 'card' }, h('h2', {}, 'Backup'), h('p', {}, 'Save a backup after you change things, in case this device breaks.'),
      h('div', { class: 'btns' }, h('button', { class: 'btn', onclick: doBackup }, 'Save a backup'), h('label', { class: 'btn' }, 'Restore a backup', restoreInput())))),
    h('p', { class: 'fine' }, 'Near & Clear is not an emergency alarm, and does not replace care or supervision. ' + (share.on ? 'What you add is locked, then shared with your family’s devices.' : 'Nothing you add leaves this device unless you turn on family sharing, or save a backup and send it.')));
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
  return h('div', { class: 'photo-row' }, picture(x), h('div', {},
    h('label', { class: 'btn' }, x.photo ? 'Change the photo' : 'Add a photo', h('input', { type: 'file', accept: 'image/*', class: 'hide', onchange: async e => { const f = e.target.files[0]; if (!f) return; try { x.photo = await shrink(f); await keep(key); redraw(); } catch { toast('That picture could not be opened. Try another one.'); } } })),
    x.photo ? h('button', { class: 'btn', onclick: () => { x.photo = null; keep(key); redraw(); } }, 'Remove photo') : null));
}

const STORIES = [['💙', 'You are loved'], ['👧', 'When I was little'], ['😄', 'A funny family story'], ['🌷', 'Your garden'], ['🐕', 'A favourite pet'], ['🏖️', 'A happy holiday'], ['🙏', 'A prayer or poem'], ['📖', '']];
let slow;
const keepSoon = key => { clearTimeout(slow); slow = setTimeout(() => keep(key), 500); }; // recordings here are big, so don't save on every letter
const GREETINGS = [['☀️', 'Good morning'], ['💛', 'Thinking of you'], ['🌸', 'Have a lovely day'], ['🎂', 'Happy birthday'], ['💬', '']];
const from = x => { const n = share.from(x); return n ? 'From ' + n : ''; };
/** The rows for stories or greetings, and buttons to add one. */
function voiceList(key, ideas, most) {
  const room = share.on ? MAX_SHARED : most;
  return [h('div', { class: 'rows' }, data[key].map(x => { const past = x.date && daysUntil(x.date, now()) < 0; return h('div', { class: 'row' }, h('button', { class: 'row-main', onclick: () => go(key === 'stories' ? 'story' : 'greeting', x.id) }, picture(x), h('span', {}, h('b', {}, x.label || (key === 'stories' ? 'New story' : 'New greeting')),
      from(x) || x.date ? h('small', { class: past ? 'warn' : '' }, [from(x), x.date && (past ? 'Its date has passed' : 'Only on ' + x.date)].filter(Boolean).join('. ')) : null,
      h('small', { class: x.audio ? '' : 'warn' }, x.audio ? 'Voice recorded' : x.text ? 'Not recorded yet. A computer voice reads it.' : 'Empty, so it won’t play yet')))); })),
    data[key].length < room ? h('div', {}, h('p', {}, h('b', {}, 'Ideas to add:')), h('div', { class: 'chips' }, ideas.map(([emoji, label]) => h('button', { class: 'chip', onclick: async () => {
      const x = { id: newId(), by: share.id, label, text: '', emoji, photo: null, audio: null, ...(key === 'greetings' ? { date: '', last: 0, heard: 0 } : {}) };
      data[key].push(x); await keep(key); go(key === 'stories' ? 'story' : 'greeting', x.id);
    } }, mini(emoji), label || 'Something else')))) : h('p', { class: 'fine' }, `${room} is the most.`)];
}

function voicePage() {
  const greeting = view === 'greeting', key = greeting ? 'greetings' : 'stories', what = greeting ? 'greeting' : 'story', x = data[key].find(s => s.id === editing);
  if (!x) return family();
  const show = () => showAnswer({ pic: picture(x), title: from(x) || (x.text ? x.label : ''), lines: [x.text || x.label || 'Something nice for you'], sound: x, longest: 240000 });
  let voice = x.audio;
  const label = h('span'), hint = h('span'); // these words are needed only while there is no recording
  const words = () => {
    if (greeting && x.audio && x.audio !== voice) { x.heard = 0; keepSoon(key); } // a new recording is a new greeting
    voice = x.audio;
    label.textContent = x.audio ? 'Words on the screen (optional)' : `Type your ${what} here if you don’t record it`;
    hint.textContent = x.audio ? 'Your recording plays, and these words show on the screen.' : 'A computer voice will read these words aloud, and they show on the screen.';
  };
  return h('section', { class: 'page' },
    h('div', { class: 'bar' }, h('h1', {}, 'One ' + what), h('button', { class: 'btn primary', onclick: () => go('family') }, 'Done')),
    h('div', { class: 'card' }, h('h2', {}, greeting ? 'Tips for a greeting' : 'Tips for telling it'), greeting ? h('ul', {},
      h('li', {}, 'Say who you are first: “Good morning, Mom. It’s Sarah.”'),
      h('li', {}, 'Keep it short and cheerful. A greeting without a date is used again on other days, so don’t mention the day or the news.')) : h('ul', {},
      h('li', {}, 'Start with “I remember…”, not “Do you remember?”, so it never feels like a test.'),
      h('li', {}, 'Choose happy, simple memories. Leave out anything that might bring sadness or worry.'),
      h('li', {}, 'Speak slowly, as if you were sitting beside them. End with something warm, like “I love you.”'))),
    h('div', { class: 'card' },
      field(greeting ? 'Greeting name' : 'Story name', h('input', { type: 'text', value: x.label, maxLength: 40, placeholder: greeting ? 'Good morning from Sarah' : 'The day we got the puppy', oninput: e => { x.label = e.target.value.trim(); keepSoon(key); } })),
      recSlot(x, key, { ...(greeting ? {} : STORY), changed: words }),
      field(label, h('textarea', { rows: greeting ? 2 : 4, value: x.text, maxLength: 400, placeholder: 'Place your text here', oninput: e => { x.text = e.target.value.trim(); keepSoon(key); } }), hint),
      greeting ? field('Only on one date (optional)', h('input', { type: 'date', value: x.date, onchange: e => { x.date = e.target.value; keep(key); } }), 'For a birthday or holiday. It plays first that day.') : null,
      photoRow(x, key)),
    h('div', { class: 'btns' },
      h('button', { class: 'btn', onclick: () => { if (recorder) return toast('Finish the recording first.'); if (!storyReady(x)) return toast('Record your voice or type some text first.'); if (!$('.answer')) show(); } }, 'Try it now'),
      h('button', { class: 'btn danger', onclick: async () => { if (!confirm(`Remove “${x.label || 'this ' + what}” and its recording? This can’t be undone.`)) return; data[key].splice(data[key].indexOf(x), 1); await share.drop(x.id); await keep(key); go('family'); } }, 'Remove this ' + what)));
}

// ---------- family sharing ----------

const LEVELS = { owner: ['Main', 'Can change everything and add people'], helper: ['Helper', 'Can change everything except people'], family: ['Family', 'Can add greetings and stories, and change only their own'] };
const ago = ms => (ms < 11 * 60000 ? 'a few minutes ago' : ms < 90 * 60000 ? `${Math.round(ms / 60000)} minutes ago` : ms < 36 * 36e5 ? `${Math.round(ms / 36e5)} hours ago` : `${Math.round(ms / 864e5)} days ago`);
const busyWith = async (e, job) => { const b = e.currentTarget; b.disabled = true; try { await job(); } catch (err) { toast(err.message); } b.disabled = false; };
let invited = null;

function syncLine() {
  const tab = Object.values(share.people).find(p => p.role === 'tablet');
  return share.trouble || (!share.checked ? 'Getting the family’s setup…' : !share.phone ? 'Sharing is on. Changes from family arrive within about 3 minutes, or 15 at night.'
    : 'Up to date.' + (tab ? ` The tablet last checked in ${ago(tab.ago + Date.now() - tab.at)}.` : ''));
}
function sharingCard() {
  if (!SERVER) return null;
  if (!share.on) return h('div', { class: 'card' }, h('h2', {}, 'Family sharing'),
    h('p', {}, 'Let family add greetings and stories, or change the clock, from their own phones and computers.'),
    h('p', { class: 'fine' }, 'If you turn this on, what you add here is copied to an online service so it can reach their phones. Names, words, photos and recordings are locked before they leave, and only your family’s devices have the key.'),
    h('button', { class: 'btn primary', onclick: e => busyWith(e, async () => { await share.start(); redraw(); toast('Family sharing is on. Now add the first person.'); }) }, 'Turn on family sharing'));
  const boss = share.role === 'tablet' || share.role === 'owner', people = Object.entries(share.people).filter(([, p]) => p.role !== 'tablet');
  const invite = role => async e => busyWith(e, async () => { invited = { role, ...await share.invite(role) }; redraw(); $('.invite')?.scrollIntoView({ block: 'center' }); });
  return h('div', { class: 'card' }, h('h2', {}, 'Family sharing'),
    h('p', { class: 'fine sync' }, syncLine()),
    boss ? [
      people.length ? h('div', { class: 'rows' }, people.map(([id, p]) => h('div', { class: 'person' }, h('span', {}, h('b', {}, (p.name || 'Someone') + (id === share.id ? ' (you)' : '')), h('small', {}, LEVELS[p.role][1])),
        id === share.id ? h('b', {}, LEVELS[p.role][0]) : [
          h('select', { 'aria-label': 'Access level for ' + p.name, onchange: e => { const s = e.currentTarget; busyWith(e, async () => { try { await share.setRole(id, s.value); } finally { redraw(); } }); } }, Object.entries(LEVELS).map(([v, l]) => h('option', { value: v, selected: v === p.role }, l[0]))),
          h('button', { class: 'icon', 'aria-label': 'Remove ' + p.name, onclick: e => { if (confirm(`Remove ${p.name || 'this person'}? Their phone loses access. Greetings and stories they made stay until you remove them.`)) busyWith(e, async () => { await share.remove(id); redraw(); }); } }, '✕')]))) : h('p', {}, 'Nobody is added yet. Start with your own phone as the main one.'),
      invited ? h('div', { class: 'invite' },
        h('h2', {}, `Add someone: ${LEVELS[invited.role][0]}`), h('p', {}, LEVELS[invited.role][1] + '.'),
        svg(qrSvg(invited.link), 'qr'),
        h('p', {}, h('b', {}, 'Beside you? '), 'Point their phone’s camera at the square. ', h('b', {}, 'Far away? '), 'Send them the link.'),
        h('div', { class: 'btns' },
          navigator.share ? h('button', { class: 'btn primary', onclick: () => navigator.share({ title: 'Near & Clear', text: 'Join our family on Near & Clear:', url: invited.link }).catch(() => {}) }, 'Send the link') : null,
          h('button', { class: 'btn', onclick: () => copy(invited.link) }, 'Copy the link'),
          h('button', { class: 'btn', onclick: () => { invited = null; redraw(); } }, 'Done')),
        h('p', { class: 'fine warnbox' }, 'It works once, for 2 days. Anyone who opens it first joins your family, so send it only to that person.'))
        : [h('p', {}, h('b', {}, 'Add a person. What may they do?')), h('div', { class: 'levels' }, Object.entries(LEVELS).map(([role, l]) => h('button', { class: 'level', onclick: invite(role) }, h('b', {}, '+ ' + l[0]), h('small', {}, l[1])))),
          h('button', { class: 'btn', onclick: e => busyWith(e, async () => { await share.uninvite(); toast('Any unused invitations no longer work.'); }) }, 'Cancel unused invitations')],
    ] : h('p', {}, h('b', {}, `Your access level is ${LEVELS[share.role]?.[0]}. `), LEVELS[share.role]?.[1] + '.'),
    h('div', { class: 'btns' },
      share.phone ? h('button', { class: 'btn danger', onclick: e => { if (confirm('Leave the family on this device? It is emptied here, and stays on the tablet.')) busyWith(e, () => share.leave()); } }, 'Leave on this device') : null,
      boss ? h('button', { class: 'btn danger', onclick: e => { if (confirm('Turn off family sharing for everyone? Family phones lose access and the online copy is deleted. The tablet keeps everything it has now.')) busyWith(e, () => share.end()); } }, 'Turn off sharing') : null));
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Copied. Paste it into a message.'); } catch { prompt('Copy this link:', text); }
}

let joining = null; // set while this device is joining a family
const appleTab = /iPad|iPhone/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? !(navigator.standalone || matchMedia('(display-mode: standalone)').matches) : false;
function joinPage() {
  const page = (...x) => h('section', { class: 'page' }, h('div', { class: 'bar' }, h('h1', {}, 'Join a family')), x, h('button', { class: 'btn wide', onclick: () => { joining = null; drawn = ''; go(view); } }, 'Not now'));
  if (share.on) return page(h('div', { class: 'card' }, h('p', {}, share.phone ? 'This device is already in a family. To join a different one, leave the first one in Family sharing.' : 'This is the family’s tablet, so it can’t join as a phone. Open the invitation on your own phone or computer.')));
  if (!joining.key) {
    const box = h('textarea', { rows: 3, placeholder: 'https://…#join=…' });
    return page(h('div', { class: 'card' }, field('Paste the invitation link you were sent', box),
      h('button', { class: 'btn primary', onclick: () => { const i = readInvite(box.value); if (!i) return toast('That isn’t a full invitation link. Copy all of it and try again.'); joining = i; redraw(); } }, 'Continue')));
  }
  if (appleTab && !joining.here) return page(h('div', { class: 'card' }, h('p', {}, h('b', {}, 'First, put Near & Clear on your home screen. '), 'The invitation works once, so use it from there.'), h('ol', {},
    h('li', {}, h('button', { class: 'btn', onclick: () => copy(joining.link) }, 'Copy the invitation')), h('li', {}, 'In Safari, tap Share, then Add to Home Screen, then Add.'), h('li', {}, 'Open Near & Clear from its new icon and tap ', h('b', {}, 'Join a family'), '.'), h('li', {}, 'Paste the invitation.'))),
    h('button', { class: 'btn wide', onclick: () => { joining.here = true; redraw(); } }, 'Join in this browser instead'));
  const name = h('input', { type: 'text', maxLength: 30, placeholder: 'Sarah', autocomplete: 'given-name' }), has = data.settings.setupDone && (data.questions.length || data.stories.length);
  return page(
    has ? h('div', { class: 'card warnbox' }, h('b', {}, 'This device has its own clock set up. '), 'Joining replaces it with the family’s. Save a backup first if you want to keep it.', h('div', {}, h('button', { class: 'btn', onclick: doBackup }, 'Save a backup'))) : null,
    h('div', { class: 'card' }, h('p', {}, 'This phone or computer becomes a way to look after the family’s clock from anywhere.'), field('Your first name', name, 'Shown with the greetings and stories you add.')),
    h('button', { class: 'btn primary wide', onclick: e => { const n = name.value.trim(); if (!n) return toast('Type your first name.'); if (has && !confirm('Replace the clock setup on this device?')) return;
      busyWith(e, async () => { try { await share.join(joining, n); } finally { if (share.on) { joining = null; invited = null; go('family'); } } }); } }, 'Join'));
}
const share = makeShare({
  data: () => data, save: (...k) => save(data, ...k),
  fresh: () => { data = cleanData({ settings: { setupDone: true, agreed: data.settings.agreed } }); return save(data); },
  changed: () => { if (view === 'clock') drawn = ''; else if (view === 'family' && !joining) redraw(); },
  status: () => { const l = $('.sync'); if (l) l.textContent = syncLine(); },
  editing: () => !!recorder || !!joining || !['clock', 'family'].includes(view) || (view === 'family' && document.hasFocus() && !!document.activeElement?.matches('input[type=text], input[type=time], input[type=date], textarea, select')),
  ended: async wasTablet => {
    invited = null;
    if (wasTablet) { toast('Family sharing is off. Everything is still on this tablet.'); if (view !== 'clock') go('family'); return; }
    data = cleanData({ settings: { agreed: data.settings.agreed } }); await save(data); toast('This device has left the family.'); view = 'clock'; drawn = ''; draw(); scrollTo(0, 0);
  },
});
let nextLook = 0;
function lookForNews() {
  if (!share.on || document.visibilityState !== 'visible' || Date.now() < nextLook) return;
  nextLook = Date.now() + (share.phone ? 60000 : dayPart(now(), data.settings.hours) === 'night' ? 900000 : 180000);
  share.sync();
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
      r.photo ? null : h('div', { class: 'chips emoji' }, NUDGE_EMOJI.map(x => h('button', { class: 'chip' + (r.emoji === x ? ' on' : ''), 'aria-label': 'Picture ' + x, onclick: () => { r.emoji = x; keep('nudges'); redraw(); } }, mini(x))))),
    h('div', { class: 'card' },
      field('Words on the screen', h('textarea', { rows: 2, value: r.text, maxLength: 160, placeholder: 'Place your text here', oninput: e => { r.text = e.target.value.trim(); keep('nudges'); } }), 'Visitors can see this too, so keep private things gently worded.'),
      recSlot(r, 'nudges')),
    /[💧☕]/u.test(r.emoji) ? h('p', { class: 'fine' }, 'Some people are told to limit how much they drink. If that might apply, check with their doctor first.') : null,
    h('div', { class: 'btns' },
      h('button', { class: 'btn', onclick: () => { if (recorder) return toast('Finish the recording first.'); if (!alarm) nudge(r, 0); } }, 'Try it now'),
      h('button', { class: 'btn danger', onclick: async () => { if (!confirm(`Remove “${r.label || 'this reminder'}” and its recording? This can’t be undone.`)) return; data.nudges.splice(data.nudges.indexOf(r), 1); await share.drop(r.id); await keep('nudges'); go('family'); } }, 'Remove this reminder')));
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
      q.photo ? null : h('div', { class: 'chips emoji' }, EMOJI.map(x => h('button', { class: 'chip' + (q.emoji === x ? ' on' : ''), 'aria-label': 'Picture ' + x, onclick: () => { q.emoji = x; keep('questions'); redraw(); } }, mini(x))))),

    q.answers.map((a, i) => answerCard(q, a, i)),
    h('button', { class: 'btn', onclick: () => { q.answers.push({ id: newId(), text: '', parts: [], days: [], audio: null }); keep('questions'); redraw(); } }, '+ Add an answer for a certain time or day'),

    h('div', { class: 'card' }, field('Is it about a date? (optional)', h('input', { type: 'date', value: q.date, onchange: e => { q.date = e.target.value; keep('questions'); } }), 'For a visit or a trip. The screen adds “That is tomorrow” or “In 3 days” by itself, so don’t say the day in your recording.')),
    h('div', { class: 'btns' },
      h('button', { class: 'btn', onclick: () => { if (!q.label) return toast('Type the question first.'); answer(q); data.taps.pop(); keep('taps'); } }, 'Try it now'),
      h('button', { class: 'btn danger', onclick: async () => { if (!confirm(`Remove “${q.label || 'this question'}” and its recordings? This can’t be undone.`)) return; data.questions.splice(data.questions.indexOf(q), 1); await share.drop(q.id); await keep('questions'); go('family'); } }, 'Remove this question')));
}

/** Record, play and delete one voice recording. */
function recSlot(a, key, { max = MAX_SECONDS, rate, changed } = {}) {
  const slot = h('div', { class: 'rec' });
  const show = () => {
    if (a.audio) slot.replaceChildren(
      h('button', { class: 'btn', onclick: () => say(a) }, '▶ Play'),
      h('button', { class: 'btn', onclick: start }, 'Record again'),
      h('button', { class: 'btn', onclick: () => { hush(); a.audio = null; keep(key); show(); } }, 'Delete recording'));
    else slot.replaceChildren(h('button', { class: 'btn rec-btn', onclick: start }, '● Record your voice'));
    changed?.();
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
    try { rec = await startRecording(finish, max, rate); } catch (e) { if (recorder === place) recorder = null; toast(e.message); return show(); }
    if (recorder !== place) return rec.cancel(); // they left the page
    recorder = rec; t0 = Date.now();
    const count = h('b', {}, '0');
    tick = setInterval(() => { if (recorder !== rec) return clearInterval(tick); count.textContent = String(Math.round((Date.now() - t0) / 1000)); idle = Date.now(); }, 500);
    slot.replaceChildren(h('button', { class: 'btn rec-btn on', onclick: finish }, '■ Stop'), h('span', { class: 'fine' }, count, ` of ${max} seconds`));
  };
  show();
  return slot;
}

function answerCard(q, a, i) {
  return h('div', { class: 'card' },
    h('h2', {}, i ? 'Answer for a certain time' : 'Usual answer'),
    i ? h('div', {}, h('p', { class: 'fine' }, 'Play this one instead when it is:'), chips(PART_CHIPS, a.parts, () => keep('questions')), chips(DAY_CHIPS, a.days, () => keep('questions'))) : null,
    field('Words on the screen', h('textarea', { rows: 2, value: a.text, maxLength: 160, placeholder: 'Place your text here', oninput: e => { a.text = e.target.value.trim(); keep('questions'); } }), i ? null : 'Short and calm works best, as if they had never asked before.'),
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
      if (data.questions.length && !confirm(share.on ? 'Replace everything with the backup, on this tablet and on the family’s phones? Greetings and stories added since then are removed.' : 'Replace everything on this device with the backup?')) return;
      const ids = x => ['questions', 'nudges', 'stories', 'greetings'].flatMap(k => x[k].map(y => y.id)), kept = ids(fresh); await share.drop(...ids(data).filter(i => !kept.includes(i)));
      fresh.settings.setupDone = true; fresh.settings.agreed = data.settings.agreed; // agreeing belongs to this device, not the backup
      for (const r of fresh.nudges) r.last = now().getTime(); await save(fresh); data = fresh; go('family'); toast('Backup restored.');
    } catch (err) { toast(err.message); }
  } });
}

// ---------- keeping it running ----------

let awake = null;
async function stayAwake() {
  if (awake || share.phone || !navigator.wakeLock || document.visibilityState !== 'visible') return;
  try { awake = await navigator.wakeLock.request('screen'); awake.addEventListener('release', () => { awake = null; }); } catch { awake = null; }
}
document.addEventListener('visibilitychange', () => { if (view === 'clock') drawn = ''; stayAwake(); if (document.visibilityState === 'hidden') share.sync(true); else nextLook = 0; });
document.addEventListener('pointerdown', () => { idle = Date.now(); stayAwake(); });
for (const ev of ['pointerup', 'click', 'keydown']) document.addEventListener(ev, () => { if (!bellReady()) readyBell().then(() => { if (bellReady()) $('.wake')?.remove(); }); });
document.addEventListener('input', () => { idle = Date.now(); });
document.addEventListener('contextmenu', e => { if (view === 'clock') e.preventDefault(); });

const redraw = () => { const y = scrollY; drawn = ''; draw(); scrollTo(0, y); };
function draw() {
  if (joining) { if (drawn !== 'join') { drawn = 'join'; root.style.transform = ''; document.body.classList.add('settings'); document.body.classList.remove('dim'); document.body.dataset.part = 'morning'; corner.hidden = true; root.replaceChildren(joinPage()); } return; }
  if (!data.settings.setupDone) { document.body.classList.add('settings'); corner.hidden = true; const first = !isUnlocked() ? 'unlock' : data.settings.agreed ? 'welcome' : 'agree'; if (drawn !== first) { drawn = first; root.replaceChildren(first === 'unlock' ? unlockPage() : first === 'agree' ? agree() : welcome()); } return; }
  if (view === 'clock') {
    const d = now(), key = d.toDateString() + d.getHours() + ':' + d.getMinutes();
    if (key === drawn) return;
    drawn = key; drawClock();
    // move everything by a hair each minute so nothing burns into the screen
    root.style.transform = `translate(${(d.getMinutes() % 5) - 2}px, ${(Math.floor(d.getMinutes() / 5) % 5) - 2}px)`;
  } else {
    if (!share.phone && Date.now() - idle > 10 * 60000) return go('clock'); // never leave settings open for them to find
    if (drawn === view) return;
    drawn = view; root.style.transform = ''; document.body.classList.remove('dim'); document.body.dataset.part = 'morning';
    root.replaceChildren(!data.settings.agreed ? agree() : view === 'question' ? question() : view === 'nudge' ? nudgePage() : view === 'story' || view === 'greeting' ? voicePage() : family());
  }
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
(async () => {
  try { data = await load(); await share.load(); await loadUnlock(); } catch (e) {
    root.replaceChildren(h('section', { class: 'page' }, h('h1', {}, 'Near & Clear can’t open its storage'), h('p', {}, 'Private browsing blocks it. Open Near & Clear in a normal Safari or Chrome window. (' + e.message + ')')));
    return;
  }
  document.body.append(corner);
  const invitation = () => { const got = SERVER && readInvite(location.hash); if (got) { joining = { ...got, link: location.href }; history.replaceState(null, '', location.pathname + location.search); } return got; }; // don't leave it in the address bar
  invitation(); addEventListener('hashchange', () => { if (invitation()) { if (recorder) { recorder.cancel(); recorder = null; } hush(); $('.answer')?.remove(); alarm = null; drawn = ''; draw(); scrollTo(0, 0); } });
  await Promise.race([readyBell(), new Promise(r => setTimeout(r, 800))]);
  if (share.phone && !joining) go('family');
  draw(); stayAwake(); checkReminders();
  setInterval(() => { draw(); checkReminders(); lookForNews(); }, 1000);
})();
