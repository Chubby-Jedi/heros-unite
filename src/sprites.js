// Heros Unite character art: hand-drawn SVG, chibi proportions, cartoon outlines, light from the upper left.
// Characters are split into layers so the battle can animate them:
//   back  (behind the body)  base (body, head, static gear)  arm (the part that swings)  over (in front of everything)
// rig.kind names the basic-attack motion, rig.pivot is the shoulder/hand the arm rotates around (in 120x120 viewBox units).
(function (root) {
  'use strict';
  const O = '#1a1222';
  const S = `stroke="${O}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"`;
  const S1 = `stroke="${O}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"`;
  const shadow = (rx = 34, op = 0.35) => `<ellipse cx="60" cy="112" rx="${rx}" ry="5" fill="#000" opacity="${op}"/>`;
  // Outlined thick line (limbs, handles): dark stroke under a coloured one
  const limb = (d, fill, w = 6) => `<path d="${d}" stroke="${O}" stroke-width="${w + 3}" fill="none" stroke-linecap="round"/><path d="${d}" stroke="${fill}" stroke-width="${w}" fill="none" stroke-linecap="round"/>`;
  const eye = (x, y, r, iris) => `<ellipse cx="${x}" cy="${y}" rx="${(r * 0.82).toFixed(1)}" ry="${r}" fill="#fff" ${S1}/>` +
    `<circle cx="${(x + r * 0.15).toFixed(1)}" cy="${(y + r * 0.12).toFixed(1)}" r="${(r * 0.56).toFixed(1)}" fill="${iris}"/>` +
    `<circle cx="${(x + r * 0.2).toFixed(1)}" cy="${(y + r * 0.18).toFixed(1)}" r="${(r * 0.28).toFixed(1)}" fill="#120c18"/>` +
    `<circle cx="${(x - r * 0.12).toFixed(1)}" cy="${(y - r * 0.32).toFixed(1)}" r="${(r * 0.22).toFixed(1)}" fill="#fff"/>`;
  const rim = d => `<path d="${d}" stroke="#ffffff88" stroke-width="2.2" fill="none" stroke-linecap="round"/>`;
  const blush = (x1, x2, y) => `<circle cx="${x1}" cy="${y}" r="3.6" fill="#ff7f9a" opacity=".45"/><circle cx="${x2}" cy="${y}" r="3.6" fill="#ff7f9a" opacity=".45"/>`;

  // Shared gradients, injected once into the page (gradients inside hidden SVGs stop rendering in some browsers).
  const lin = (id, a, b) => `<linearGradient id="hu-${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
  const rad = (id, stops) => `<radialGradient id="hu-${id}" cx=".4" cy=".38" r=".62">${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a == null ? 1 : a}"/>`).join('')}</radialGradient>`;
  const DEFS = `<svg width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true" focusable="false"><defs>
    ${lin('st', '#b3bbc8', '#3d424d')}${lin('dk', '#5e6576', '#1c1f26')}${lin('sk', '#ffe3c6', '#dc9e76')}
    ${lin('tl', '#6be0cc', '#167062')}${lin('gd', '#fff2ad', '#d28c12')}${lin('rd', '#f46b5e', '#861a16')}
    ${lin('bl', '#7593ff', '#22309a')}${lin('mg', '#ff83ae', '#9c1246')}${lin('gc', '#62a06d', '#182f20')}
    ${lin('pu', '#a370dd', '#341853')}${lin('fr', '#97e684', '#357f30')}${lin('or', '#ffcd70', '#bf6a14')}
    ${lin('gb', '#cdf283', '#578f26')}${lin('wd', '#bf8550', '#552f14')}${lin('ey', '#ffffff', '#d8cdbf')}
    ${lin('bs', '#644287', '#12081c')}${lin('cr', '#ffb0d6', '#a8104a')}${lin('rk', '#9aa0aa', '#363a42')}
    ${rad('gy', [[0, '#fffbe2'], [0.55, '#ffe066'], [1, '#d99a00']])}
    ${rad('gg', [[0, '#d8ffc8', 0.95], [0.5, '#8fe07a', 0.45], [1, '#8fe07a', 0]])}
    ${rad('gbl', [[0, '#f0faff', 0.95], [0.55, '#8fd3ff', 0.6], [1, '#3f9bd0', 0.85]])}
    ${rad('gp', [[0, '#ffe0ef', 0.95], [0.5, '#ff4f9a', 0.5], [1, '#ff4f9a', 0]])}
    ${rad('iris', [[0, '#e2c8ff'], [0.6, '#9b5de5'], [1, '#4a1f7a']])}
  </defs></svg>`;
  if (typeof document !== 'undefined' && document.body && !document.getElementById('hu-defs')) {
    document.body.insertAdjacentHTML('afterbegin', DEFS.replace('<svg ', '<svg id="hu-defs" '));
  }

  const ART = {
    // 1. Knight Reaver: horned dark knight, tower shield up front, greatsword raised behind
    taunt: {
      rig: { kind: 'swing', pivot: [40, 64] },
      back: `<path d="M42 60 Q28 88 34 110 L84 110 Q88 86 76 60Z" fill="url(#hu-rd)" ${S}/>${rim('M44 66 Q35 88 38 106')}
        <rect x="46" y="94" width="12" height="16" rx="3" fill="url(#hu-dk)" ${S}/><rect x="62" y="94" width="12" height="16" rx="3" fill="url(#hu-dk)" ${S}/>`,
      base: `<path d="M38 66 Q59 54 80 66 L78 96 Q59 104 40 96Z" fill="url(#hu-dk)" ${S}/>
        <path d="M48 70 Q59 64 70 70 L68 88 Q59 92 50 88Z" fill="url(#hu-st)" ${S1}/><path d="M59 72 l4 6 l-4 8 l-4 -8Z" fill="#ff5a3c" ${S1}/>
        <rect x="40" y="88" width="38" height="6" rx="2" fill="url(#hu-gd)" ${S1}/>
        <ellipse cx="79" cy="66" rx="11" ry="8" fill="url(#hu-dk)" ${S}/>
        <path d="M42 28 Q22 22 22 3 Q32 16 46 20Z" fill="#efe6cf" ${S}/><path d="M76 28 Q96 22 96 3 Q86 16 72 20Z" fill="#d6ccb2" ${S}/>
        <path d="M59 13 Q51 5 59 1 Q62 7 66 12Z" fill="url(#hu-rd)" ${S1}/>
        <path d="M37 40 Q37 13 59 12 Q81 13 81 40 Q81 58 59 60 Q37 58 37 40Z" fill="url(#hu-dk)" ${S}/>
        <path d="M59 14 L59 31" stroke="url(#hu-st)" stroke-width="5" stroke-linecap="round"/>
        <ellipse cx="60" cy="40" rx="21" ry="8" fill="#ff5a3c" opacity=".22"/>
        <path d="M44 37 Q60 33 76 37 L75 43 Q60 40 45 43Z" fill="#ff5a3c" ${S1}/><path d="M48 38.5 Q60 36 72 38.5" stroke="#ffd7c4" stroke-width="1.5" fill="none"/>
        ${rim('M41 34 Q43 19 55 15')}
        <path d="M76 62 L106 62 L106 92 Q91 110 76 92Z" fill="url(#hu-rd)" ${S}/>
        <path d="M80 66 L102 66 L102 90 Q91 103 80 90Z" fill="none" stroke="url(#hu-gd)" stroke-width="3"/>
        <circle cx="91" cy="80" r="7" fill="#efe6cf" ${S1}/><circle cx="88.6" cy="79" r="1.8" fill="${O}"/><circle cx="93.4" cy="79" r="1.8" fill="${O}"/><path d="M88 84.5 h6" stroke="${O}" stroke-width="1.5"/>
        ${rim('M80 68 L80 88')}
        <ellipse cx="40" cy="66" rx="12" ry="9" fill="url(#hu-st)" ${S}/><path d="M33 60 l-7 -8 l11 3Z" fill="#efe6cf" ${S1}/>`,
      arm: `<path d="M35 57 L14 9 Q16 4 21 6 L42 54Z" fill="url(#hu-st)" ${S}/><path d="M37 52 L18 9" stroke="#ffffffaa" stroke-width="1.5"/>
        <path d="M27 59 L48 50" stroke="${O}" stroke-width="8" stroke-linecap="round"/><path d="M27 59 L48 50" stroke="url(#hu-gd)" stroke-width="4.5" stroke-linecap="round"/>
        <circle cx="40" cy="61" r="6.5" fill="url(#hu-st)" ${S}/>`,
    },

    // 2. Paladin Jay: cheerful winged-helm paladin with an enchanted hex shield
    warden: {
      rig: { kind: 'bash', pivot: [80, 74] },
      back: `${limb('M46 44 Q34 62 40 84', '#f07a2a', 7)}
        <rect x="48" y="96" width="11" height="14" rx="3" fill="#1f6f66" ${S}/><rect x="62" y="96" width="11" height="14" rx="3" fill="#185a53" ${S}/>`,
      base: `<path d="M40 66 Q60 56 80 66 Q84 88 78 100 Q60 106 42 100 Q36 88 40 66Z" fill="url(#hu-tl)" ${S}/>
        <path d="M54 70 L66 70 L64 100 L56 100Z" fill="#f6f1e3" ${S1}/><path d="M60 76 v14 M55 81 h10" stroke="url(#hu-gd)" stroke-width="3"/>
        <rect x="40" y="86" width="40" height="5" rx="2" fill="url(#hu-gd)" ${S1}/>${rim('M43 72 Q46 66 52 63')}
        <circle cx="40" cy="80" r="6" fill="url(#hu-tl)" ${S}/>
        <circle cx="60" cy="41" r="19" fill="url(#hu-sk)" ${S}/>
        <path d="M42 39 Q46 27 60 26 Q74 27 78 39 Q70 33 60 35 Q50 33 42 39Z" fill="#f07a2a" ${S1}/>
        <path d="M42 28 Q26 22 22 8 Q34 14 46 20Z" fill="#fff" ${S}/><path d="M78 28 Q94 22 98 8 Q86 14 74 20Z" fill="#ece6da" ${S}/>
        <path d="M40 35 Q60 5 80 35 Q60 27 40 35Z" fill="url(#hu-gd)" ${S}/><circle cx="60" cy="22" r="3.6" fill="#6be0cc" ${S1}/>
        ${rim('M46 30 Q50 22 57 19')}
        ${eye(53, 44, 4.8, '#1b8a7a')}${eye(67, 44, 4.8, '#1b8a7a')}${blush(47, 73, 50)}
        <path d="M56 52 Q60 56 64 52" stroke="#8a3b24" stroke-width="2" fill="none" stroke-linecap="round"/>`,
      arm: `<circle cx="80" cy="77" r="6" fill="url(#hu-tl)" ${S}/>
        <polygon points="111,74 101.5,90.5 82.5,90.5 73,74 82.5,57.5 101.5,57.5" fill="url(#hu-tl)" ${S}/>
        <polygon points="107,74 99.5,87 84.5,87 77,74 84.5,61 99.5,61" fill="none" stroke="url(#hu-gd)" stroke-width="2.5"/>
        <polygon points="102,74 97,82.7 87,82.7 82,74 87,65.3 97,65.3" fill="url(#hu-gbl)" ${S1}/>
        ${rim('M76 72 L83 60')}`,
    },

    // 3. Andy: a grumpy living anvil with a hammer bigger than his attitude
    anvil: {
      rig: { kind: 'swing', pivot: [82, 62] },
      back: `<rect x="44" y="92" width="11" height="18" rx="3" fill="url(#hu-rk)" ${S}/><rect x="66" y="92" width="11" height="18" rx="3" fill="url(#hu-rk)" ${S}/>
        <path d="M41 108 h16 M63 108 h16" stroke="${O}" stroke-width="5" stroke-linecap="round"/>`,
      base: `${limb('M42 68 Q33 72 31 81', 'url(#hu-rk)', 6)}
        <path d="M24 44 Q6 46 4 52 Q14 56 24 56Z" fill="url(#hu-rk)" ${S}/>
        <path d="M24 44 L96 44 L96 56 Q82 58 78 68 L78 82 L90 94 L30 94 L42 82 L42 68 Q38 58 24 56Z" fill="url(#hu-rk)" ${S}/>
        <path d="M8 47.5 L94 47.5" stroke="#ffffff80" stroke-width="2.5" stroke-linecap="round"/>
        <path d="M60 44 L96 44 L96 56 Q82 58 78 68 L78 82 L90 94 L60 94Z" fill="#000" opacity=".16"/>
        ${[[32, 51], [88, 51], [48, 89], [72, 89]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.2" fill="#d4d8de" ${S1}/>`).join('')}
        ${eye(51, 67, 6.5, '#33438a')}${eye(69, 67, 6.5, '#33438a')}
        <path d="M42 57 L58 62 M78 57 L62 62" stroke="${O}" stroke-width="4.5" stroke-linecap="round"/>
        <path d="M50 80 Q60 75 70 80 L68 83.5 Q60 79.5 52 83.5Z" fill="${O}"/><path d="M53.5 80.5 h13" stroke="#fff" stroke-width="2"/>
        <path d="M86 72 l-4 6 M34 61 l5 4" stroke="#0000004d" stroke-width="1.5"/>`,
      arm: `${limb('M80 64 Q90 60 92 50', 'url(#hu-rk)', 6)}${limb('M92 52 L100 14', 'url(#hu-wd)', 4)}
        <g transform="rotate(12 101 9)"><rect x="86" y="2" width="30" height="15" rx="3" fill="url(#hu-rd)" ${S}/><rect x="97" y="2" width="5" height="15" fill="url(#hu-gd)"/>
        <path d="M89 5 h24" stroke="#ffffff70" stroke-width="2"/></g>`,
    },

    // 4. Zora: a fencer with too much hat and exactly enough confidence
    duelist: {
      rig: { kind: 'thrust', pivot: [68, 68] },
      back: `<path d="M46 60 Q24 88 32 110 L64 104Z" fill="url(#hu-mg)" ${S}/>${rim('M44 66 Q31 86 35 104')}
        <rect x="50" y="94" width="8" height="16" rx="2" fill="#1f2a5a" ${S1}/><rect x="62" y="94" width="8" height="16" rx="2" fill="#18214a" ${S1}/>`,
      base: `<path d="M46 62 Q60 56 74 62 L76 98 L44 98Z" fill="url(#hu-bl)" ${S}/>
        <path d="M48 64 L72 92" stroke="url(#hu-gd)" stroke-width="4.5"/>
        <circle cx="54" cy="76" r="1.8" fill="url(#hu-gd)"/><circle cx="54" cy="84" r="1.8" fill="url(#hu-gd)"/>
        <path d="M49 60 Q60 67 71 60 Q60 71 49 60Z" fill="#fff" ${S1}/>
        <circle cx="60" cy="41" r="18" fill="url(#hu-sk)" ${S}/>
        <path d="M42 39 Q44 25 60 24 Q76 25 78 39 Q70 31 60 33 Q50 31 42 39Z" fill="#3b2216" ${S1}/>
        <path d="M70 18 Q94 0 108 6 Q92 12 74 24Z" fill="url(#hu-gd)" ${S1}/><path d="M74 22 Q92 8 106 6" stroke="#b97a0a" stroke-width="1.2" fill="none"/>
        <ellipse cx="60" cy="27" rx="26" ry="6" fill="#1b2452" ${S}/><path d="M45 27 Q60 3 75 27Z" fill="url(#hu-bl)" ${S}/>
        <path d="M46 24 Q60 21 74 24" stroke="url(#hu-gd)" stroke-width="3" fill="none"/>${rim('M48 22 Q52 12 58 9')}
        ${eye(53, 43, 4.5, '#a61e4d')}${eye(67, 43, 4.5, '#a61e4d')}${blush(47, 73, 49)}
        <path d="M55 52 Q61 55 67 50" stroke="#6b3a24" stroke-width="2" fill="none" stroke-linecap="round"/>`,
      arm: `${limb('M68 66 L80 72', 'url(#hu-bl)', 6)}
        <path d="M84 71 L118 56" stroke="${O}" stroke-width="4" stroke-linecap="round"/><path d="M84 71 L118 56" stroke="#f0f5fa" stroke-width="2" stroke-linecap="round"/>
        <path d="M79 65 Q89 64 87 75" stroke="url(#hu-gd)" stroke-width="3" fill="none"/>
        <circle cx="82" cy="72" r="4.2" fill="url(#hu-sk)" ${S1}/>`,
    },

    // 5. Bowflex: hooded ranger, glowing eyes, never says a word
    archer: {
      rig: { kind: 'shoot', pivot: [72, 64] },
      back: `<g transform="rotate(-20 35 61)"><rect x="30" y="42" width="11" height="36" rx="3" fill="url(#hu-wd)" ${S}/></g>
        <path d="M27 36 l-5 -8 l5 2 l2 -6 l3 8Z M34 34 l-3 -8 l4 2 l3 -5 l1 8Z" fill="#cfe7c4" ${S1}/>`,
      base: `<path d="M38 110 Q36 66 60 46 Q84 66 82 110 L74 104 L66 110 L58 104 L50 110 L44 104Z" fill="url(#hu-gc)" ${S}/>
        <path d="M44 76 L78 92" stroke="url(#hu-wd)" stroke-width="4"/>${rim('M42 96 Q41 72 54 56')}
        <path d="M60 12 Q72 3 82 10 Q73 12 67 18Z" fill="url(#hu-gc)" ${S1}/>
        <path d="M39 50 Q40 14 60 12 Q80 14 81 50 Q60 60 39 50Z" fill="url(#hu-gc)" ${S}/>
        <ellipse cx="61" cy="38" rx="14" ry="12" fill="#0b120d"/>
        <circle cx="55" cy="38" r="5.5" fill="#a6ff7a" opacity=".28"/><circle cx="67" cy="38" r="5.5" fill="#a6ff7a" opacity=".28"/>
        <circle cx="55" cy="38" r="2.6" fill="#dcffc4"/><circle cx="67" cy="38" r="2.6" fill="#dcffc4"/>
        <path d="M47 44 Q61 52 75 44 L74 50 Q61 56 48 50Z" fill="#283a2b" ${S1}/>${rim('M43 40 Q44 22 56 15')}
        ${limb('M72 66 L97 64', 'url(#hu-gc)', 5)}
        ${limb('M90 26 Q114 64 90 102', 'url(#hu-wd)', 4)}<path d="M90 26 L90 102" stroke="#e6efe3" stroke-width="1.2"/>
        <rect x="93" y="58" width="9" height="11" rx="2" fill="#7a4b24" ${S1}/>`,
      arm: `<path d="M72 64 L108 64" stroke="#e9d8b4" stroke-width="2.6"/><path d="M114 64 L105 59.5 L105 68.5Z" fill="#d4ddd4" ${S1}/>
        <path d="M74 64 l-5 -5 M74 64 l-5 5" stroke="#8fe07a" stroke-width="2.6" stroke-linecap="round"/>
        <circle cx="76" cy="64" r="4.5" fill="url(#hu-gc)" ${S1}/>`,
    },

    // 6. Guston: a floating eyeball in a wizard hat. Judges you constantly.
    hexer: {
      rig: { kind: 'cast', pivot: [80, 84] },
      back: `${limb('M46 86 Q40 98 46 106 Q50 112 44 116', 'url(#hu-pu)', 5)}${limb('M56 90 Q53 102 58 112', 'url(#hu-pu)', 5)}${limb('M66 90 Q70 102 64 114', 'url(#hu-pu)', 5)}`,
      base: `<circle cx="60" cy="66" r="27" fill="url(#hu-ey)" ${S}/>
        <path d="M37 60 Q44 62 46 68 M41 80 Q48 78 50 83 M82 78 Q78 75 75 79" stroke="#d94a5b" stroke-width="1.3" fill="none" opacity=".7"/>
        <circle cx="67" cy="67" r="12.5" fill="url(#hu-iris)" ${S1}/><circle cx="67" cy="67" r="9" fill="none" stroke="#e8d6ff" stroke-width="1" opacity=".6"/>
        <circle cx="68" cy="68" r="5.6" fill="#140a1f"/><circle cx="63" cy="62" r="3.2" fill="#fff"/><circle cx="72" cy="72" r="1.4" fill="#fff"/>
        <path d="M33 60 Q60 36 87 60 Q60 50 33 60Z" fill="url(#hu-pu)" ${S1}/>${rim('M38 72 Q38 52 52 44')}
        <ellipse cx="57" cy="42" rx="32" ry="7" fill="#2b1537" ${S}/>
        <path d="M36 42 Q50 12 86 2 Q70 20 78 42Z" fill="url(#hu-pu)" ${S}/>
        <path d="M39 36 Q58 31 77 36 L78 41 Q58 37 38 41Z" fill="url(#hu-gd)" ${S1}/>
        <path d="M57 22 l2 -5 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2Z" fill="url(#hu-gd)"/><path d="M68 14 a4 4 0 1 0 4 5 a3 3 0 1 1 -4 -5Z" fill="#fff3b0"/>
        ${rim('M42 36 Q50 20 62 12')}`,
      arm: `${limb('M80 84 Q94 88 98 76', 'url(#hu-pu)', 5)}${limb('M98 76 L108 56', 'url(#hu-wd)', 3)}
        <circle cx="108" cy="52" r="9" fill="url(#hu-gp)"/>
        <path d="M108 45 l2.4 4.8 l5.3 .8 l-3.8 3.7 l.9 5.3 l-4.8 -2.5 l-4.8 2.5 l.9 -5.3 l-3.8 -3.7 l5.3 -.8Z" fill="url(#hu-gd)" ${S1}/>`,
    },

    // 7. Kissamee: a frog monk who heals with pond magic and unshakeable calm
    healer: {
      rig: { kind: 'cast', pivot: [86, 84] },
      back: ``,
      base: `<path d="M38 110 Q36 72 60 64 Q84 72 82 110Z" fill="url(#hu-or)" ${S}/>${rim('M41 104 Q40 78 54 68')}
        <path d="M44 86 Q60 92 76 86" stroke="#6b4520" stroke-width="3.5" fill="none"/><path d="M58 90 q2 8 6 0Z" fill="url(#hu-fr)" ${S1}/>
        <circle cx="38" cy="88" r="5.5" fill="url(#hu-fr)" ${S}/>
        <ellipse cx="60" cy="49" rx="26" ry="18" fill="url(#hu-fr)" ${S}/>
        <ellipse cx="60" cy="57" rx="15" ry="7" fill="#d4f6c4" opacity=".7"/>
        <circle cx="46" cy="33" r="10.5" fill="url(#hu-fr)" ${S}/><circle cx="74" cy="33" r="10.5" fill="url(#hu-fr)" ${S}/>
        ${eye(46, 33, 7, '#4a2f10')}${eye(74, 33, 7, '#4a2f10')}
        <path d="M44 51 Q60 62 76 51" stroke="#245c22" stroke-width="2.6" fill="none" stroke-linecap="round"/>${blush(40, 80, 50)}
        <path d="M57 22 Q61 12 70 14 Q66 22 57 22Z" fill="#8fe07a" ${S1}/>${rim('M38 42 Q40 34 48 32')}`,
      arm: `<circle cx="100" cy="16" r="16" fill="url(#hu-gg)"/>
        ${limb('M88 108 L94 26', 'url(#hu-wd)', 4)}
        <path d="M94 28 Q112 16 106 2 Q90 10 94 28Z" fill="url(#hu-fr)" ${S1}/><path d="M94 28 Q102 16 106 2" stroke="#2e6f2a" stroke-width="1.4" fill="none"/>
        <circle cx="88" cy="84" r="5.5" fill="url(#hu-fr)" ${S}/>`,
    },

    // 8. Goober: a goblin with a war drum and zero volume control
    drummer: {
      rig: { kind: 'drum', pivot: [66, 80] },
      back: `<rect x="56" y="96" width="9" height="14" rx="2" fill="#4a2f1c" ${S1}/><rect x="68" y="96" width="9" height="14" rx="2" fill="#3c2616" ${S1}/>`,
      base: `<path d="M50 102 Q48 74 64 68 Q80 74 78 102Z" fill="url(#hu-wd)" ${S}/><path d="M57 72 L64 88 L71 72" stroke="#f3e6c5" stroke-width="2.5" fill="none"/>
        <path d="M48 48 L22 35 L48 59Z" fill="url(#hu-gb)" ${S}/><path d="M80 48 L106 35 L80 59Z" fill="url(#hu-gb)" ${S}/>
        <path d="M44 49 L30 41 L44 55Z M84 49 L98 41 L84 55Z" fill="#ff9fb0" opacity=".6"/>
        <path d="M53 38 L57 24 L62 35 L66 20 L70 35 L75 26 L76 40Z" fill="#f07a2a" ${S1}/>
        <ellipse cx="64" cy="51" rx="18" ry="16" fill="url(#hu-gb)" ${S}/>${rim('M50 46 Q52 39 59 36')}
        ${eye(57, 50, 5.2, '#a07800')}${eye(71, 50, 5.2, '#a07800')}
        <path d="M54 59 Q64 70 74 59Z" fill="#3a1a12" ${S1}/><path d="M57 59.6 l2 3 l2 -2.4 l2 2.6 l2 -2.6 l2 2.4 l2 -3 l2 2.6" stroke="#fff" stroke-width="1.6" fill="none"/>
        <ellipse cx="34" cy="100" rx="22" ry="7" fill="#7a1f17" ${S}/>
        <path d="M12 74 L12 100 Q34 108 56 100 L56 74Z" fill="url(#hu-rd)" ${S}/>
        <path d="M13 80 L21 96 L29 80 L37 96 L45 80 L53 96" stroke="url(#hu-gd)" stroke-width="2.4" fill="none"/>
        <ellipse cx="34" cy="74" rx="22" ry="7" fill="#f6ecd2" ${S}/><ellipse cx="29" cy="72.5" rx="11" ry="2.6" fill="#fff" opacity=".7"/>`,
      arm: `${limb('M66 80 Q58 72 52 66', 'url(#hu-gb)', 5)}${limb('M52 66 L40 44', '#efe1bd', 3.5)}
        <circle cx="39" cy="42" r="4.6" fill="#efe1bd" ${S1}/>`,
    },

    // Pals
    guard: `${shadow(36)}
      <circle cx="60" cy="72" r="44" fill="none" stroke="#8fd3ff" stroke-width="3" stroke-dasharray="6 6" opacity=".45"/>
      <ellipse cx="40" cy="98" rx="6" ry="4" fill="#7a5c44" ${S1}/><ellipse cx="80" cy="98" rx="6" ry="4" fill="#6a4f3a" ${S1}/>
      <path d="M28 96 Q60 38 92 96Z" fill="url(#hu-wd)" ${S}/>
      <path d="M38 96 Q60 50 82 96 M48 96 Q60 62 72 96" stroke="#00000040" stroke-width="3" fill="none"/>${rim('M36 82 Q46 62 58 56')}
      <ellipse cx="24" cy="90" rx="11" ry="8" fill="#c9a27e" ${S}/>${eye(21, 88, 3, '#3a2210')}<path d="M26 82 l2 -7 l3 6Z" fill="#a8825f" ${S1}/>`,
    spark: `${shadow(18, 0.2)}
      <g fill="none" stroke-linecap="round"><path d="M44 74 l-4 8 l6 6 l-4 10 M54 76 l3 9 l-4 7 l3 10 M66 76 l-3 9 l4 7 l-3 10 M76 74 l4 8 l-6 6 l4 10" stroke="${O}" stroke-width="5"/>
      <path d="M44 74 l-4 8 l6 6 l-4 10 M54 76 l3 9 l-4 7 l3 10 M66 76 l-3 9 l4 7 l-3 10 M76 74 l4 8 l-6 6 l4 10" stroke="#8fd3ff" stroke-width="3"/></g>
      <path d="M36 72 Q60 26 84 72 Q60 80 36 72Z" fill="url(#hu-gbl)" ${S}/>${rim('M44 62 Q50 46 60 42')}
      ${eye(53, 60, 3.5, '#123')}${eye(67, 60, 3.5, '#123')}<path d="M55 67 Q60 71 65 67" stroke="${O}" stroke-width="2" fill="none" stroke-linecap="round"/>
      <path d="M22 40 l8 4 l-4 4 l8 4 M98 34 l-8 4 l4 4 l-8 4" stroke="#ffe066" stroke-width="3" fill="none" stroke-linecap="round"/>`,

    // Boss: Riftlord Krylex. Faces left; the front claw is the swinging arm.
    rift: {
      rig: { kind: 'claw', pivot: [34, 70] },
      back: `<path d="M48 30 L40 4 L58 26Z" fill="url(#hu-cr)" ${S}/><path d="M70 30 L96 2 L88 36Z" fill="url(#hu-cr)" ${S}/>
        <path d="M90 60 L118 44 L100 74Z" fill="url(#hu-cr)" ${S}/><path d="M98 84 L118 78 L104 98Z" fill="url(#hu-cr)" ${S}/>`,
      base: `<path d="M14 112 Q8 56 62 20 Q116 56 110 112Z" fill="url(#hu-bs)" ${S}/>
        <path d="M62 22 L48 62 L16 110" stroke="#ffffff1c" stroke-width="2" fill="none"/><path d="M62 22 L78 64 L108 110" stroke="#0000004d" stroke-width="2" fill="none"/>
        ${rim('M20 96 Q22 60 56 28')}
        <path d="M64 26 L56 42 L68 52 L58 62" stroke="#ff4f9a" stroke-width="8" fill="none" opacity=".45"/>
        <path d="M64 26 L56 42 L68 52 L58 62" stroke="#ffd6e8" stroke-width="2.6" fill="none"/>
        <path d="M38 55 L53 60 L40 63Z" fill="url(#hu-cr)" ${S1}/><path d="M84 55 L69 60 L82 63Z" fill="url(#hu-cr)" ${S1}/>
        <ellipse cx="60" cy="70" rx="21" ry="14" fill="#0d0714"/>
        <ellipse cx="60" cy="70" rx="17.5" ry="11" fill="url(#hu-gy)" ${S1}/>
        <ellipse cx="57" cy="70" rx="3.6" ry="10" fill="#1a0f24"/><ellipse cx="53" cy="66" rx="4" ry="2" fill="#fff" opacity=".75"/>
        <path d="M34 92 Q60 114 86 92 Q60 101 34 92Z" fill="#2a0a1e" ${S}/>
        <ellipse cx="60" cy="99" rx="16" ry="4" fill="#ff4f9a" opacity=".55"/>
        <path d="M38 94 l4 6 l3 -5 l4 7 l3 -6 l4 7 l3 -6 l4 7 l3 -6 l4 7 l3 -5 l4 6" stroke="#f4efe6" stroke-width="2.3" fill="none" stroke-linejoin="round"/>`,
      arm: `<path d="M38 64 Q18 72 10 92 L19 95 Q25 81 40 76Z" fill="url(#hu-bs)" ${S}/>${rim('M34 67 Q20 74 14 88')}
        <path d="M10 92 L1 107 L13 98Z M15 95 L10 112 L19 99Z M19 95 L22 111 L23 97Z" fill="url(#hu-cr)" ${S1}/>`,
    },
  };

  const RIG = {};
  for (const k in ART) if (typeof ART[k] === 'object') RIG[k] = ART[k].rig;
  RIG.mage = { kind: 'cast', pivot: [60, 60] }; // painted-only hero: whole-body cast pose
  // Roster expansion: painted-only, eight-pose packs from the start (no SVG fallback drawing)
  RIG.wickett = { kind: 'cast', pivot: [60, 60] }; RIG.alice = { kind: 'cast', pivot: [60, 60] }; RIG.dockjaw = { kind: 'bash', pivot: [60, 60] };
  RIG.jakob = { kind: 'bash', pivot: [60, 60] }; RIG.sizzle = { kind: 'cast', pivot: [60, 60] };

  // Head-and-shoulders crops for portrait cards (x y w h in viewBox units)
  const FACE = { taunt: '28 0 62 62', warden: '28 6 62 62', anvil: '22 34 76 76', duelist: '28 4 64 64', archer: '30 6 60 60',
    hexer: '24 2 72 72', healer: '24 8 72 72', drummer: '28 14 70 70', guard: '6 40 100 66', spark: '26 26 68 68', rift: '18 20 86 86' };

  // Painted art (assets/art). Each hero points at a picture: <pic>.webp is the full-body fighter (560x760,
  // feet at the bottom), <pic>-face.webp the portrait crop. To give a hero a different picture, change pic here.
  // flip mirrors the fighter so it faces the other way in battle. The old SVG drawings above are only a fallback.
  // dist/heros-unite.html inlines the files into window.HU_PICS.
  // parts: moving layers cut by tools/rig.py (<pic>-base.webp is the picture without them). pivot is in the
  // picture's 560x760 pixels and matches assets/art/rig.json; move names the motion in ui.js (PART_MOVES).
  const arm = (pivot, move) => [{ part: 'arm', pivot, move }];
  // Eight-pose pack (assets/art/frames.json, cut by tools/poses.py): the attack plays these frames in order.
  // ms are the pack's suggested holds, used only as proportions: ui.js stretches the frames before the action
  // pose over the existing wind-up and the rest over the recovery, so hit timing never changes.
  // similar: frame swaps that may cross-fade when the blend option is on (from tools/pose_similarity.py).
  const eight = (action, similar) => ({ action, hurt: ['hurt', 120], similar: similar || [],
    attack: [['anticipation', 55], ['windup', 85], ['release', 50], [action, 65], ['followthrough', 75], ['settle', 75]] });
  const poseNames = P => P.poses ? P.poses.attack.map(f => f[0]).concat(P.poses.hurt ? [P.poses.hurt[0]] : []) : [];
  // Battle animation packs (assets/art/frames.json), bound by hero record id. This is Mike's explicit
  // name -> pack mapping; tests/art.test.js checks it against the hero names and frames.json.
  //   Knight Reaver -> stonekin-tank, Paladin Jay -> alien-tank, Andy -> bruiser, Zora -> riftkin-mage,
  //   Bowflex -> wild-elf-sharpshooter, Guston -> undead-disruptor, Kissamee -> plantfolk-healer,
  //   Goober -> goblin-drummer, Mishi -> mishi, Rift Lord (boss) -> rift-lord. Pals have no pack.
  const PACK = { taunt: 'stonekin-tank', warden: 'alien-tank', anvil: 'bruiser', duelist: 'riftkin-mage',
    archer: 'wild-elf-sharpshooter', hexer: 'undead-disruptor', healer: 'plantfolk-healer', drummer: 'goblin-drummer',
    mage: 'mishi', rift: 'rift-lord',
    // Roster expansion (Heros-Unite-Roster-Expansion/frames.json): bound by id, each pack named after its character
    wickett: 'wickett', dockjaw: 'dockjaw', alice: 'alice', jakob: 'jakob', sizzle: 'sizzle' };
  // each pack's action pose, as frames.json names it (actionPose)
  const PACK_ACTION = { 'stonekin-tank': 'strike', 'alien-tank': 'strike', bruiser: 'strike', 'riftkin-mage': 'cast',
    'wild-elf-sharpshooter': 'shot', 'undead-disruptor': 'cast', 'plantfolk-healer': 'cast', 'goblin-drummer': 'strike',
    mishi: 'cast', 'rift-lord': 'cast', wickett: 'cast', dockjaw: 'guard', alice: 'cast', jakob: 'pounce', sizzle: 'ward' };
  // pic: the sprite file prefix in assets/art (the portrait <pic>-face.webp comes from the same picture).
  // poses: the pack's frames are cut and in use. Heroes without poses yet still swing their cut-out weapon layer
  // (parts) until their pack's PNGs arrive.
  const packed = (id, similar) => eight(PACK_ACTION[PACK[id]], similar);
  const PIC = {
    taunt: { pic: 'stone', pack: PACK.taunt, poses: packed('taunt') },
    warden: { pic: 'fishman', pack: PACK.warden, parts: arm([340, 380], 'bash') },
    anvil: { pic: 'hammer', pack: PACK.anvil, parts: arm([300, 340], 'swing') },
    duelist: { pic: 'tiefling', pack: PACK.duelist, poses: packed('duelist') },
    archer: { pic: 'crossbow', pack: PACK.archer, parts: arm([250, 350], 'shoot') },
    hexer: { pic: 'oldwoman', pack: PACK.hexer, parts: arm([300, 250], 'raise') },
    healer: { pic: 'tree', pack: PACK.healer, parts: arm([350, 350], 'raise') },
    drummer: { pic: 'goblin', pack: PACK.drummer, poses: packed('drummer', ['anticipation>windup', 'windup>release', 'strike>followthrough', 'followthrough>settle']) },
    mage: { pic: 'mishi', pack: PACK.mage, poses: packed('mage', ['windup>release', 'cast>followthrough']) },
    guard: { pic: 'bear', motion: true }, spark: { pic: 'bunny', motion: true },
    // portrait: <pic>-portrait.webp, the painted portrait used in detail panels. pal: true plays only when its bond fires.
    wickett: { pic: 'wickett', pack: PACK.wickett, poses: packed('wickett'), portrait: true },
    dockjaw: { pic: 'dockjaw', pack: PACK.dockjaw, poses: packed('dockjaw'), portrait: true },
    alice: { pic: 'alice', pack: PACK.alice, poses: packed('alice'), portrait: true },
    jakob: { pic: 'jakob', pack: PACK.jakob, poses: packed('jakob'), portrait: true, pal: true },
    sizzle: { pic: 'sizzle', pack: PACK.sizzle, poses: packed('sizzle'), portrait: true, pal: true },
    rift: { pic: 'keys', flip: true, pack: PACK.rift, parts: arm([320, 240], 'keys') },
  };
  const picSrc = (id, face) => {
    const k = (PIC[id] ? PIC[id].pic : id) + (face === 'portrait' ? '-portrait' : face ? '-face' : '');
    return (root.HU_PICS && root.HU_PICS[k]) || 'assets/art/' + k + '.webp';
  };

  function svg(id, cls, face) {
    if (PIC[id]) {
      const P = PIC[id], img = (src, c, st) => `<img class="${c}" src="${src}" alt="" draggable="false" decoding="async"${st ? ` style="${st}"` : ''}>`;
      if (face) return `<span class="${cls || 'art'} pic pf">${img(picSrc(id, true), 'pimg')}</span>`;
      const file = k => (root.HU_PICS && root.HU_PICS[k]) || 'assets/art/' + k + '.webp';
      // pose frames (<pic>-windup.webp, -strike.webp, -hit.webp) sit stacked on top, hidden until ui.js flips to them
      const poses = poseNames(P).map(n => img(file(P.pic + '-' + n), `pose pz-${n}`)).join('');
      const motion = P.motion && (cls || '').split(' ').includes('palart') ? ` data-pal-motion="${id}"` : '';
      const wrap = (still, extra) => `<span class="${cls || 'art'} pic${extra || ''}${P.flip ? ' flip' : ''}"${motion}><span class="rw"><span class="still">${still}</span>${poses}</span></span>`;
      if (!P.parts) return wrap(img(picSrc(id), 'pimg'));
      const parts = P.parts.map(q => img(file(P.pic + '-' + q.part), `part p-${q.part}`, `transform-origin:${(q.pivot[0] / 5.6).toFixed(2)}% ${(q.pivot[1] / 7.6).toFixed(2)}%`)).join('');
      return wrap(img(file(P.pic + '-base'), 'pimg') + parts, ' rigged');
    }
    const a = ART[id];
    let inner = '';
    if (typeof a === 'string') inner = a;
    else if (a) {
      const [px, py] = a.rig.pivot;
      const big = id === 'rift';
      inner = (big ? `<ellipse cx="60" cy="113" rx="50" ry="6" fill="#000" opacity=".4"/>` : shadow()) + (a.back || '') + a.base +
        `<g class="arm" style="transform-box:view-box;transform-origin:${px}px ${py}px">${a.arm}</g>` + (a.over || '');
    }
    const vb = face ? FACE[id] || '0 0 120 120' : '0 0 120 120';
    return `<svg class="${cls || 'art'}" viewBox="${vb}" role="img" aria-hidden="true"${face ? '' : ' overflow="visible"'}>${inner}</svg>`;
  }

  const api = { ART, RIG, FACE, PIC, PACK, picSrc, svg, DEFS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HU_SPRITES = api;
})(typeof window !== 'undefined' ? window : globalThis);
