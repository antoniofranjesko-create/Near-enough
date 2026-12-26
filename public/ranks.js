// NEAR ENOUGH: the titles of infinite mode, and a badge for each. Used by the server (when a title is reached) and the page (names and pictures).
// One little bird, from egg to crown. To change a title, edit its line. "at" is the streak that earns it, and "pay" is how puzzles score from then on:
// [exact, [1 away, 2 away...], what each 1 further away costs, the most you can lose]. From a streak of 100, only exact answers score,
// and the clock loses a second every puzzle until it reaches 30. From 160 on, nothing changes any more.
(function (root, make) { if (typeof module === 'object') module.exports = make(); else root.Ranks = make(); })(this, function () {
  'use strict';
  const INK = '#14213D', TAPE = '#FFC91F', RED = '#C1272D', BLUE = '#1B5DB8', GREEN = '#1E7A3E', SKIN = '#FFD75E';
  const LIST = [
    { at: 1, name: 'Doing well', tier: 0, pay: [25, [15, 10, 7, 4, 2], 1, 25], art: () => egg(60, 66) },
    { at: 10, name: 'Keep it up', tier: 0, pay: [24, [13, 9, 6, 3, 1], 1, 25], art: () => egg(60, 50, 'rotate(14 60 50)') + `<path d="M42 96h36M48 104h24" ${line()}/><path d="M26 62q-5-12 0-24M94 62q5-12 0-24" ${line()}/>` },
    { at: 20, name: 'A true beginner', tier: 1, pay: [22, [11, 7, 4, 2], 2, 25], art: () => egg(60, 66, '', true) },
    { at: 35, name: 'Experienced beginner', tier: 1, pay: [20, [9, 5, 2], 2, 30], art: () => bird({ y: -4, shell: true }) },
    { at: 55, name: 'Very experienced beginner', tier: 1, pay: [18, [7, 3], 3, 30], art: () => bird({ hat: shellHat() }) },
    { at: 65, name: 'Intermediate trainee', tier: 2, pay: [16, [5, 2], 3, 35], art: () => bird({ front: lplate() }) },
    { at: 80, name: 'Getting the hang of it', tier: 2, pay: [15, [3], 4, 35], art: () => `<path d="M14 26h92" stroke="${TAPE}" stroke-width="13"/><path d="M14 19.5h92v13H14zM26 20v7M38 20v5M50 20v7M62 20v5M74 20v7M86 20v5M98 20v7" ${line(2.5)}/>` + bird({ y: 10, wings: 'hang' }) },
    { at: 100, name: 'Intermediate', tier: 2, pay: [15, [], 5, 40], art: () => bird({ wings: 'out' }) },
    { at: 120, name: 'Experienced intermediate', tier: 2, art: () => bird({ wings: 'out', neck: scarf(RED) }) },
    { at: 140, name: 'Very experienced intermediate', tier: 2, art: () => bird({ wings: 'out', neck: scarf(RED), eyes: goggles() }) },
    { at: 160, name: 'Advanced trainee', tier: 3, art: () => bird({ eyes: glasses(), front: book() }) },
    { at: 180, name: 'Nearly advanced', tier: 3, art: () => bird({ eyes: glasses(), hat: `<g transform="rotate(-24 60 34) translate(-9 -3)">${gradHat()}</g>` }) },
    { at: 200, name: 'Advanced', tier: 3, art: () => bird({ eyes: glasses(), hat: gradHat(), front: medal() }) },
    { at: 225, name: 'Suspiciously advanced', tier: 3, art: () => bird({ eyes: shades(), hat: trilby(), front: moustache() }) },
    { at: 250, name: 'Expert', tier: 4, art: () => bird({ back: cape(), wings: 'hips', front: `<path d="M60 74l4 8 9 1-6.5 6 1.5 9-8-4-8 4 1.5-9-6.5-6 9-1z" fill="${RED}" stroke="${INK}" stroke-width="2.5" stroke-linejoin="round"/>` }) },
    { at: 275, name: 'Near enough a genius', tier: 4, art: () => bird({ y: 6, hair: true, eyes: glasses(), hat: bulb() }) },
    { at: 300, name: 'Near enough perfect', tier: 4, art: () => laurel() + bird({ hat: crown(), wings: 'hips', front: medal() }) },
    { at: 500, name: 'Go outside', tier: 1, art: () => `<circle cx="94" cy="26" r="10" ${fill(TAPE, 3)}/><path d="M4 88c20-9 36-6 56-3s40 0 58-6v44H4z" fill="#7CC98B" stroke="${INK}" stroke-width="3"/>` + bird({ y: 2, wings: 'out', eyes: shades() }) + `<path d="M20 104v-9M20 95l-5-4M20 95l5-4M100 106v-9M100 97l-5-4M100 97l5-4" ${line(2.6, GREEN)}/>` },
  ];
  const line = (w, c) => `fill="none" stroke="${c || INK}" stroke-width="${w || 3.5}" stroke-linecap="round" stroke-linejoin="round"`;
  const fill = (f, w) => `fill="${f}" stroke="${INK}" stroke-width="${w || 3.5}" stroke-linejoin="round" stroke-linecap="round"`;
  function egg(x, y, turn, peek) {
    return `<g transform="${turn || ''}"><path d="M${x} ${y - 34}c15 0 25 23 25 39a25 25 0 0 1-50 0c0-16 10-39 25-39z" ${fill('#FFF8E6')}/>` + (peek ? `<path d="M${x - 24} ${y + 2}l8-9 7 7 9-9 8 9 8-8 8 9-2 13H${x - 22}z" fill="${INK}"/><circle cx="${x - 8}" cy="${y + 7}" r="4" fill="#fff"/><circle cx="${x + 8}" cy="${y + 7}" r="4" fill="#fff"/><circle cx="${x - 7}" cy="${y + 7}" r="1.8"/><circle cx="${x + 9}" cy="${y + 7}" r="1.8"/>`
      : `<circle cx="${x - 9}" cy="${y - 6}" r="2.6" fill="#D9B96A"/><circle cx="${x + 8}" cy="${y - 13}" r="2.2" fill="#D9B96A"/><circle cx="${x + 3}" cy="${y + 10}" r="3" fill="#D9B96A"/><circle cx="${x - 12}" cy="${y + 11}" r="1.8" fill="#D9B96A"/>`) + '</g>';
  }
  const WINGS = {
    down: `<path d="M37 66c-9 5-11 16-7 23 5-2 10-6 11-12M83 66c9 5 11 16 7 23-5-2-10-6-11-12" ${'%'}/>`,
    out: `<path d="M38 68C28 56 17 53 9 55c1 6 4 9 8 11-4 0-6 1-7 3 3 5 8 7 13 7-2 1-3 3-3 5 8 4 16 1 20-3M82 68c10-12 21-15 29-13-1 6-4 9-8 11 4 0 6 1 7 3-3 5-8 7-13 7 2 1 3 3 3 5-8 4-16 1-20-3" ${'%'}/>`,
    hang: `<path d="M40 68C31 58 31 38 36 24M80 68c9-10 9-30 4-44" stroke="${INK}" stroke-width="13" fill="none" stroke-linecap="round"/><path d="M40 68C31 58 31 38 36 24M80 68c9-10 9-30 4-44" stroke="${SKIN}" stroke-width="6.5" fill="none" stroke-linecap="round"/>`,
    hips: `<path d="M38 66c-13 1-18 10-13 15 5 4 11 1 15-2M82 66c13 1 18 10 13 15-5 4-11 1-15-2" ${'%'}/>`,
  };
  function bird(o) {
    const wings = (WINGS[o.wings || 'down']).replace('%', fill(SKIN)), eyes = o.eyes || `<circle cx="50" cy="51" r="4" fill="${INK}"/><circle cx="70" cy="51" r="4" fill="${INK}"/><circle cx="51.5" cy="49.5" r="1.3" fill="#fff"/><circle cx="71.5" cy="49.5" r="1.3" fill="#fff"/>`;
    return `<g transform="translate(0 ${o.y || 0})">${o.back || ''}${o.shell ? '' : `<path d="M50 97v8m-5 0h10M70 97v8m-5 0h10" ${line(3.5)}/>`}${o.wings === 'hang' ? wings : ''}<path d="M60 31c16 0 26 11 26 25 0 6 3 11 3 18 0 15-12 25-29 25S31 89 31 74c0-7 3-12 3-18 0-14 10-25 26-25z" ${fill(SKIN)}/><path d="M44 82a16 14 0 0 0 32 0c0-7-7-11-16-11s-16 4-16 11z" fill="#FFF1C4"/>`
      + (o.hair ? `<path d="M37 42c-9-3-12-10-10-15 4 3 8 3 10 2-3-5-2-11 1-14 3 5 7 8 11 8M83 42c9-3 12-10 10-15-4 3-8 3-10 2 3-5 2-11-1-14-3 5-7 8-11 8" ${fill('#fff')}/>` : o.hat ? '' : `<path d="M60 31c-3-6-1-10 3-12M60 31c0-5 4-8 8-7" ${line(3.2)}/>`)
      + (o.wings === 'hang' ? '' : wings) + eyes + `<path d="M54 58h12l-6 8z" ${fill('#F28C28', 2.8)}/>` + (o.neck || '') + (o.front || '') + (o.hat || '')
      + (o.shell ? `<path d="M28 74l9-8 8 8 8-8 7 8 8-8 8 8 8-8 8 8c0 19-13 31-32 31S28 93 28 74z" ${fill('#FFF8E6')}/><circle cx="46" cy="88" r="2.6" fill="#D9B96A"/><circle cx="70" cy="92" r="3" fill="#D9B96A"/>` : '') + '</g>';
  }
  const shellHat = () => `<path d="M36 40c0-15 10-25 24-25s24 10 24 25l-7 6-8-7-9 7-9-7-8 7z" ${fill('#FFF8E6')}/><circle cx="52" cy="27" r="2.4" fill="#D9B96A"/><circle cx="68" cy="31" r="2.4" fill="#D9B96A"/>`;
  const lplate = () => `<path d="M48 72h24v24H48z" ${fill('#fff', 3)}/><path d="M56 77v13h9" ${line(5, RED)}/>`;
  const scarf = c => `<path d="M37 65c14 9 32 9 46 0l2 8c-15 9-35 9-50 0z" ${fill(c, 3)}/><path d="M73 75l11 16-10 4-7-17z" ${fill(c, 3)}/>`;
  const goggles = () => `<path d="M34 49h52" stroke="${INK}" stroke-width="8"/><circle cx="49" cy="50" r="10" ${fill('#BFE3FF')}/><circle cx="71" cy="50" r="10" ${fill('#BFE3FF')}/><circle cx="50" cy="51" r="3.5" fill="${INK}"/><circle cx="70" cy="51" r="3.5" fill="${INK}"/>`;
  const glasses = () => `<circle cx="49" cy="51" r="9.5" ${fill('#fff', 3)}/><circle cx="71" cy="51" r="9.5" ${fill('#fff', 3)}/><path d="M58.5 50h3" ${line(3)}/><circle cx="50" cy="52" r="3.5" fill="${INK}"/><circle cx="70" cy="52" r="3.5" fill="${INK}"/>`;
  const shades = () => `<path d="M37 45h46v3c0 8-5 12-11 12s-10-4-11-10h-2c-1 6-5 10-11 10s-11-4-11-12z" fill="${INK}"/><path d="M43 49l6 5M67 49l6 5" ${line(2, '#8FA3C4')}/>`;
  const book = () => `<path d="M38 74c8-3 15-2 22 2 7-4 14-5 22-2v20c-8-3-15-2-22 2-7-4-14-5-22-2z" ${fill('#fff', 3)}/><path d="M60 76v20M45 81l9 1M45 87l9 1M66 82l9-1M66 88l9-1" ${line(2.4)}/>`;
  const gradHat = () => `<path d="M43 31v9c10 6 24 6 34 0v-9" ${fill(INK)}/><path d="M60 15l34 13-34 13-34-13z" ${fill('#2C3E66')}/><path d="M60 28l25 5v12" ${line(2.6, TAPE)}/><circle cx="85" cy="47" r="3.5" fill="${TAPE}"/>`;
  const medal = () => `<path d="M50 68l10 13 10-13" ${line(5, BLUE)}/><circle cx="60" cy="87" r="9" ${fill(TAPE, 3)}/><path d="M57 87l2.5 2.5 4.5-5" ${line(2.6)}/>`;
  const trilby = () => `<path d="M41 36c1-14 6-20 13-20 3 0 4 2 6 2s3-2 6-2c7 0 12 6 13 20z" ${fill('#5B6B8C')}/><path d="M41 31h38v6H41z" fill="${RED}"/><path d="M28 38c18-5 46-5 64 0-14 7-50 7-64 0z" ${fill('#5B6B8C')}/>`;
  const moustache = () => `<path d="M60 68c-5-4-11-1-13 3-3 1-6 0-8-3 0 8 7 12 13 11 4-1 7-3 8-6 1 3 4 5 8 6 6 1 13-3 13-11-2 3-5 4-8 3-2-4-8-7-13-3z" fill="${INK}"/>`;
  const cape = () => `<path d="M40 58C22 74 16 92 14 104c10-3 14-1 20 2 8-5 16-6 26-2 10-4 18-3 26 2 6-3 10-5 20-2-2-12-8-30-26-46z" ${fill(RED)}/>`;
  const bulb = () => `<g transform="translate(12.5 5) scale(.79)"><path d="M60 2a12 12 0 0 1 7 21.500V28H53v-4.500A12 12 0 0 1 60 2z" ${fill(TAPE, 3)}/><path d="M54 32h12" ${line(3)}/><path d="M38 14h-7M82 14h7M43 3l-4-3M77 3l4-3" ${line(3, TAPE)}/></g>`;
  const crown = () => `<path d="M39 37l-4-22 13 9 12-15 12 15 13-9-4 22c-12 4-30 4-42 0z" ${fill(TAPE)}/><circle cx="60" cy="29" r="3.5" fill="${RED}"/><circle cx="47" cy="31" r="2.6" fill="${BLUE}"/><circle cx="73" cy="31" r="2.6" fill="${GREEN}"/>`;
  const laurel = () => [-1, 1].map(k => `<g transform="translate(60 60) scale(${k * .95} .95)">${[[-46, 26, -20], [-50, 12, -5], [-50, -3, 10], [-46, -17, 25], [-38, -30, 42]].map(([x, y, t]) => `<ellipse cx="${x}" cy="${y}" rx="4.5" ry="9" transform="rotate(${t} ${x} ${y})" fill="${TAPE}"/>`).join('')}</g>`).join('');
  const TIERS = ['#DDE3EB', '#CFE3FF', '#CBEBD2', '#FFD6CE', '#22335C'];
  // a badge by its place in the list; locked ones show only the outline of a question
  function badge(i, size, locked) {
    const r = LIST[i], gold = r.tier === 4;
    return `<svg class="badge" width="${size}" height="${size}" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="57" fill="${locked ? '#DDE3EB' : TIERS[r.tier]}" stroke="${locked ? '#9AA6BA' : gold ? TAPE : INK}" stroke-width="5"/>${locked ? '<text x="60" y="82" text-anchor="middle" font-size="62" font-weight="700" fill="#6B7892" font-family="Barlow Condensed,Barlow,sans-serif">?</text>' : `<clipPath id="bc"><circle cx="60" cy="60" r="54.6"/></clipPath><g clip-path="url(#bc)">${r.art()}</g>`}</svg>`;
  }
  // which title a streak has earned (-1 for none yet), and whether a streak has just earned one
  const of = streak => { let k = -1; while (k + 1 < LIST.length && LIST[k + 1].at <= streak) k++; return k; };
  const reached = streak => LIST.some(r => r.at === streak);
  // what puzzles pay, and how long the clock is, once a streak has got this far
  const pay = streak => LIST.filter(r => r.pay && (r.at <= streak || r.at === 1)).pop().pay;
  const seconds = (streak, full) => streak <= 100 ? full : Math.max(30, full - (streak - 100));
  return { LIST, badge, of, reached, pay, seconds };
});
