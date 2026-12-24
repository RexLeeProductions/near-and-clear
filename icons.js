// The app's own pictures: calm two-tone line drawings on a 64 x 64 grid. Choices are still saved as emoji, so
// older setups, backups and phones keep working; each emoji is only looked up here when it is drawn.
// t = soft fill, s = solid fill, w = background fill; everything else is a line.

const HEART = '<path class="t" d="M32 53S10 40.5 10 25.5C10 18 15.5 12.5 22 12.5c4.5 0 8 2.5 10 6 2-3.5 5.5-6 10-6 6.5 0 12 5.5 12 13C54 40.5 32 53 32 53z"/>';
const BODY = '<path class="t" d="M10 57c1-10 8-14.5 16-15.5 1.5 4.5 10.5 4.5 12 0 8 1 15 5.5 16 15.5z"/>';
const SPECS = '<circle cx="27.3" cy="26" r="3.7"/><circle cx="36.7" cy="26" r="3.7"/><path d="M31 26h2"/>';

const ART = {
  '☀️': '<circle class="t" cx="32" cy="32" r="11.5"/><path d="M32 8v6M32 50v6M8 32h6M50 32h6M15 15l4.2 4.2M44.8 44.8 49 49M49 15l-4.2 4.2M19.2 44.8 15 49"/>',
  '🌙': '<path class="t" d="M51 38A21.5 21.5 0 1 1 27 12a19 19 0 0 0 24 26z"/>',
  '📖': '<path class="t" d="M32 18c-5-4-12-5-22-5v34c10 0 17 1 22 5 5-4 12-5 22-5V13c-10 0-17 1-22 5z"/><path d="M32 18v34M17 23c4 0 7 .6 9 1.6M17 31c4 0 7 .6 9 1.6M47 23c-4 0-7 .6-9 1.6M47 31c-4 0-7 .6-9 1.6"/>',
  '💙': HEART, '💛': HEART,
  '🏠': '<path class="t" d="M15 27v26h34V27L32 12z"/><path d="M8 32.5 32 11l24 21.5M27 53V39h10v14"/>',
  '🍽️': '<circle class="t" cx="32" cy="32" r="11.5"/><circle cx="32" cy="32" r="6"/><path d="M8 12v9a4.5 4.5 0 0 0 9 0v-9M12.5 12v41M53 53V12c-5 4-6.5 12-5.5 22H53"/>',
  '☕': '<path class="t" d="M13 24h32v13a13 13 0 0 1-13 13h-6a13 13 0 0 1-13-13z"/><path d="M45 28h2.5a6.5 6.5 0 0 1 0 13h-3M23 17c-2-3 2-4 0-7M34 17c-2-3 2-4 0-7M11 56h36"/>',
  '💧': '<path class="t" d="M32 9S15 28 15 39a17 17 0 0 0 34 0C49 28 32 9 32 9z"/><path d="M23 40a9 9 0 0 0 7.5 8.5"/>',
  '🚻': '<circle class="t" cx="18" cy="13" r="4.5"/><circle class="t" cx="46" cy="13" r="4.5"/><path class="t" d="M11 23h14v15h-3v16h-8V38h-3zM42 23h8l6 17h-5v14H41V40h-5z"/><path d="M31 9v46"/>',
  '🚶': '<circle class="t" cx="35" cy="12" r="5"/><path class="t" d="M29 23.5 36.5 22l1.5 3-3.5 14-7.5-1z"/><path d="m31 38.5 7.5 6.5L41 56M29 38.5 27 47l-7.5 9M37.5 24l4.5 7 7 2M29.5 23.5 22 28l-2 8.5"/>',
  '🍎': '<path class="t" d="M32 22c-4-4-20-5-20 11 0 12 8 21 14 21 3 0 4-1.5 6-1.5s3 1.5 6 1.5c6 0 14-9 14-21 0-16-16-15-20-11z"/><path d="M32 22c0-5 .5-8 3-11.5"/><path class="t" d="M37 16.5c2-5 7-7 12-6-1 5-6 8-12 6z"/>',
  '🛏️': '<path class="t" d="M27 28h22a7 7 0 0 1 7 7v9H27z"/><path d="M8 15v37M8 44h48v8"/><circle class="t" cx="17.5" cy="34.5" r="5"/>',
  '🔔': '<path class="t" d="M32 11a15 15 0 0 1 15 15c0 13 6 16 6 20H11c0-4 6-7 6-20a15 15 0 0 1 15-15z"/><path d="M32 6.5V11M26 46a6 6 0 0 0 12 0"/>',
  '🦷': '<path class="t" d="M32 16c-4-3-8-4-12-3-7 2-9 9-7 17 2 7 3 10 4 16 .5 4 2 7 4 7 4 0 4-14 11-14s7 14 11 14c2 0 3.5-3 4-7 1-6 2-9 4-16 2-8 0-15-7-17-4-1-8 0-12 3z"/><path d="M26 19.5c3 1.5 6 2 9 1.5"/>',
  '👓': '<circle class="t" cx="18.5" cy="37" r="10"/><circle class="t" cx="45.5" cy="37" r="10"/><path d="M28.5 35c1.5-3 5.5-3 7 0M8.5 35l4-15h5M55.5 35l-4-15h-5"/>',
  '👂': '<path class="t" d="M18 28a14.5 14.5 0 0 1 29 0c0 11-8.5 12-9.5 19A8 8 0 0 1 22 49.5C20 44 18 37 18 28z"/><path d="M25.5 29a7 7 0 0 1 14 0c0 5.5-6 5.5-6 11"/>',
  '📞': '<path class="t" d="m22 10-8 3c-3 1-4 4-3.5 7 3 17 16.5 30.5 33.5 33.5 3 .5 6-.5 7-3.5l3-8-12-6-5 5c-6-3-10.5-7.5-13.5-13.5l5-5z"/>',
  '🚗': '<path class="t" d="M8 45V34a4 4 0 0 1 3-4l7-2 5-8a6 6 0 0 1 5-3h11a6 6 0 0 1 5 2.5L51 28l2 .6a4 4 0 0 1 3 4V45z"/><path d="M18 28h33M34 17v11"/><circle class="w" cx="19" cy="45.5" r="5.5"/><circle class="w" cx="45" cy="45.5" r="5.5"/>',
  '📺': '<rect class="t" x="8" y="17" width="48" height="31" rx="4"/><path d="m24 8 8 9 8-9M22 55h20M32 48v7"/>',
  '👛': '<path class="t" d="M13 27h38l3 25a2 2 0 0 1-2 2.5H12A2 2 0 0 1 10 52z"/><path d="M22 34V22a10 10 0 0 1 20 0v12"/>',
  '⛪': '<path class="t" d="M18 41 8 47v8h48v-8l-10-6z"/><path class="t" d="M18 55V34l14-10 14 10v21z"/><path d="M32 7v17M26.5 12.5h11M27 55v-9a5 5 0 0 1 10 0v9"/>',
  '🌷': '<path class="t" d="M20 13c3 1 5 3 6 5 1-4 3-7 6-9 3 2 5 5 6 9 1-2 3-4 6-5 1 13-3 20-12 20S19 26 20 13z"/><path d="M32 33v24"/><path class="t" d="M32 55c-1-9-7-13-14-13 0 8 6 13 14 13zM32 55c1-7 6-11 13-11 0 7-5 11-13 11z"/>',
  '🌸': '<circle class="t" cx="32" cy="19.5" r="9"/><circle class="t" cx="44" cy="28" r="9"/><circle class="t" cx="39.5" cy="42" r="9"/><circle class="t" cx="24.5" cy="42" r="9"/><circle class="t" cx="20" cy="28" r="9"/><circle class="w" cx="32" cy="32" r="6"/>',
  '💐': '<path d="M28 45 23 58M32 45v13M36 45l5 13"/><path class="t" d="M14 29h36L38 46H26z"/><circle class="t" cx="20" cy="23" r="8"/><circle class="t" cx="44" cy="23" r="8"/><circle class="t" cx="32" cy="16" r="8"/><circle class="s" cx="20" cy="23" r="2.2"/><circle class="s" cx="44" cy="23" r="2.2"/><circle class="s" cx="32" cy="16" r="2.2"/><path d="M25 46h14"/>',
  '🎂': '<path class="t" d="M12 54V38a5 5 0 0 1 5-5h30a5 5 0 0 1 5 5v16z"/><path d="M12 41q5 6 10 0 5 6 10 0 5 6 10 0 5 6 10 0M7 54h50M22 33v-9M32 33v-9M42 33v-9"/><path class="s" d="M22 13c3 4 3 7 0 7s-3-3 0-7zM32 13c3 4 3 7 0 7s-3-3 0-7zM42 13c3 4 3 7 0 7s-3-3 0-7z"/>',
  '💬': '<path class="t" d="M14 11h36a5 5 0 0 1 5 5v22a5 5 0 0 1-5 5H31L19 54V43h-5a5 5 0 0 1-5-5V16a5 5 0 0 1 5-5z"/><path d="M20 23h24M20 31h15"/>',
  '😄': '<circle class="t" cx="32" cy="32" r="22"/><circle class="s" cx="24.5" cy="27" r="2.4"/><circle class="s" cx="39.5" cy="27" r="2.4"/><path d="M21 37c4 9 18 9 22 0"/>',
  '🙏': '<path class="t" d="M24 29h16v26H24z"/><path class="t" d="M32 7c5 6 5.5 9 5.5 11.5a5.5 5.5 0 0 1-11 0C26.5 16 27 13 32 7z"/><path d="M32 24v5M15 55h34"/>', // a candle, for a prayer or poem
  '🏖️': '<path class="t" d="M9 33a23 23 0 0 1 46 0z"/><path d="M23 33c0-10 3-18 9-23 6 5 9 13 9 23M32 33v21M13 56c10-3 28-3 38 0"/>',
  '👧': '<rect class="t" x="11" y="9" width="42" height="46" rx="3"/><rect class="w" x="17" y="15" width="30" height="34" rx="1.5"/><circle class="t" cx="32" cy="27" r="5.5"/><path class="t" d="M21.5 49c.5-8 4.5-11.5 10.5-11.5S42 41 42.5 49"/>', // an old photograph, for childhood
  '🐕': '<path class="t" d="M19 24c0-7 5-11 13-11s13 4 13 11v10c0 11-5 19-13 19s-13-8-13-19z"/><path class="t" d="M20 18c-7-3-12 3-12 12 0 6 2 9 5 9 4 0 6-6 6-13zM44 18c7-3 12 3 12 12 0 6-2 9-5 9-4 0-6-6-6-13z"/><circle class="s" cx="26.5" cy="28" r="2.2"/><circle class="s" cx="37.5" cy="28" r="2.2"/><ellipse class="s" cx="32" cy="38" rx="4" ry="3"/><path d="M32 41v3c-1 3-5 3-6 1M32 44c1 3 5 3 6 1"/>',
  '🐈': '<path class="t" d="m14 11 10 8c5-2 11-2 16 0l10-8v23c0 11-8 19-18 19S14 45 14 34z"/><circle class="s" cx="25" cy="32" r="2.2"/><circle class="s" cx="39" cy="32" r="2.2"/><path class="s" d="M29 38h6l-3 3.5z"/><path d="M32 41c0 3-4 4-6 2M32 41c0 3 4 4 6 2M5 36l8 1M6 44l8-2M59 36l-8 1M58 44l-8-2"/>',
  '👩': `<path class="s" d="M32 7c-10 0-15 7-15 16 0 8-1 13-4 17 4 4 11 4 14 3h10c3 1 10 1 14-3-3-4-4-9-4-17 0-9-5-16-15-16z"/><path class="w" d="M23 24c5 0 10-2 13-6 1 3 3 5 5 6 0 8-4 13.5-9 13.5S23 32 23 24z"/>${BODY}`,
  '👨': `<path class="w" d="M22 21v5c0 8 4 13 10 13s10-5 10-13v-5z"/><path class="s" d="M21 26c-3-11 2-19 12-19 9 0 13 7 10 19-2-2-2-5-3-7.5-5 1-11 0-14-2-1 3-3 5-5 9.5z"/>${BODY}<path d="m26 42 6 9 6-9"/>`,
  '👵': `<circle class="t" cx="32" cy="8.5" r="5"/><path class="t" d="M19 30c-4-11 2-18 13-18s17 7 13 18z"/><path class="w" d="M22 24c4-1 7-3 10-6 3 3 6 5 10 6v2c0 8-4 13-10 13s-10-5-10-13z"/>${SPECS}<path d="M29 34c2 1.5 4 1.5 6 0"/>${BODY}`,
  '👴': `<path class="t" d="M23 18c-5 2-6 9-2 14zM41 18c5 2 6 9 2 14z"/><path class="w" d="M22 21c0-7 4-11 10-11s10 4 10 11v5c0 8-4 13-10 13s-10-5-10-13z"/>${SPECS}<path class="s" d="M26.5 34c1.5-2.5 4-2.5 5.5-1.3 1.5-1.2 4-1.2 5.5 1.3-2 1-4 .8-5.5 0-1.5.8-3.5 1-5.5 0z"/>${BODY}<path d="m26 42 6 9 6-9"/>`,
};

/** A picture for this emoji, as an <svg>. One we have not drawn is shown as the emoji itself. */
export function drawing(ch) {
  const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg');
  if (Object.prototype.hasOwnProperty.call(ART, ch)) { s.setAttribute('viewBox', '0 0 64 64'); s.setAttribute('class', 'art'); s.innerHTML = ART[ch]; return s; } // only ever fixed drawings from this file
  const t = document.createElementNS(NS, 'text');
  s.setAttribute('viewBox', '0 0 100 100');
  for (const [k, v] of [['x', 50], ['y', 53], ['font-size', 78], ['text-anchor', 'middle'], ['dominant-baseline', 'central']]) t.setAttribute(k, v);
  t.textContent = ch; s.append(t);
  return s;
}
export const DRAWN = Object.keys(ART);
