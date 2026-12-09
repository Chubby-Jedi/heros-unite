// Heros Unite placeholder portraits: hand-drawn SVG, light from the upper left.
// Each entry is the inside of a 120x120 viewBox. Swap any of these for real art later.
(function (root) {
  'use strict';
  const shadow = (rx = 34, op = 0.35) => `<ellipse cx="60" cy="112" rx="${rx}" ry="5" fill="#000" opacity="${op}"/>`;
  const shade = d => `<path d="${d}" fill="#000" opacity=".2"/>`;

  const ART = {
    taunt: `${shadow()}
      <rect x="42" y="88" width="14" height="22" rx="3" fill="#2b2e35"/><rect x="64" y="88" width="14" height="22" rx="3" fill="#22252b"/>
      <path d="M30 54 Q60 40 90 54 L86 94 Q60 102 34 94Z" fill="#4b505c"/>${shade('M60 44 Q76 46 90 54 L86 94 Q74 99 60 100Z')}
      <path d="M36 60 Q46 52 58 49" stroke="#8d95a6" stroke-width="2.5" fill="none" stroke-linecap="round"/>
      <ellipse cx="88" cy="56" rx="12" ry="9" fill="#3d414b"/><rect x="36" y="80" width="48" height="6" fill="#2a1c18"/>
      <path d="M44 30 Q60 12 76 30 L76 48 Q60 54 44 48Z" fill="#3a3e48"/>${shade('M60 17 Q72 21 76 30 L76 48 Q68 52 60 53Z')}
      <rect x="47" y="34" width="26" height="4" rx="2" fill="#ff5a3c"/><rect x="47" y="34" width="26" height="4" rx="2" fill="#ffb199" opacity=".5"/>
      <path d="M45 30 Q28 24 30 6 Q36 20 50 25Z" fill="#d9d2bd"/><path d="M75 30 Q92 24 90 6 Q84 20 70 25Z" fill="#b3ac97"/>
      <path d="M60 14 Q56 4 62 0 Q64 8 66 14Z" fill="#a8262a"/>
      <rect x="12" y="54" width="34" height="52" rx="6" fill="#6b3a2e" stroke="#2a1c18" stroke-width="3"/>
      <rect x="16" y="58" width="9" height="44" rx="3" fill="#fff" opacity=".1"/>
      <circle cx="29" cy="80" r="8" fill="#c9b48a"/><circle cx="27" cy="78" r="3" fill="#fff" opacity=".45"/>`,

    warden: `${shadow()}
      <rect x="46" y="90" width="11" height="20" rx="3" fill="#1f6f66"/><rect x="63" y="90" width="11" height="20" rx="3" fill="#185a53"/>
      <path d="M47 44 Q38 62 44 76" stroke="#e8590c" stroke-width="7" fill="none" stroke-linecap="round"/>
      <path d="M36 58 Q60 46 84 58 Q88 82 82 98 Q60 104 38 98 Q32 82 36 58Z" fill="#2f9e8f"/>${shade('M60 50 Q76 52 84 58 Q88 82 82 98 Q72 102 60 102Z')}
      <path d="M40 62 Q50 54 60 52" stroke="#9fe3d8" stroke-width="2.5" fill="none" stroke-linecap="round"/>
      <rect x="37" y="78" width="46" height="6" fill="#ffc845"/><circle cx="60" cy="81" r="4" fill="#fff3c4"/>
      <circle cx="60" cy="40" r="14" fill="#f0c39a"/>${shade('M60 26 A14 14 0 0 1 60 54 A9 14 0 0 0 60 26Z')}
      <path d="M45 38 Q60 14 75 38 Q60 33 45 38Z" fill="#ffc845"/><path d="M58 22 L60 10 L62 22Z" fill="#ffc845"/>
      <circle cx="55" cy="42" r="1.9" fill="#2a1a12"/><circle cx="65" cy="42" r="1.9" fill="#2a1a12"/>
      <path d="M55 48 Q60 51 65 48" stroke="#8a4b2e" stroke-width="1.8" fill="none" stroke-linecap="round"/>
      <circle cx="51" cy="46" r="3" fill="#ff8fa3" opacity=".45"/><circle cx="69" cy="46" r="3" fill="#ff8fa3" opacity=".45"/>
      <polygon points="116,72 104,92.8 80,92.8 68,72 80,51.2 104,51.2" fill="#8fd3ff" opacity=".35" stroke="#c5ebff" stroke-width="3"/>
      <polygon points="104,72 98,82.4 86,82.4 80,72 86,61.6 98,61.6" fill="none" stroke="#c5ebff" stroke-width="2" opacity=".7"/>`,

    anvil: `${shadow(38)}
      <rect x="44" y="92" width="11" height="18" rx="3" fill="#3b3f46"/><rect x="66" y="92" width="11" height="18" rx="3" fill="#30343a"/>
      <path d="M22 46 L96 46 L96 56 Q82 58 78 68 L78 82 L90 94 L30 94 L42 82 L42 68 Q38 58 22 56Z" fill="#6f7680"/>
      <path d="M22 46 Q6 48 4 54 Q14 57 22 56Z" fill="#6f7680"/>
      <rect x="6" y="46" width="90" height="4" fill="#fff" opacity=".22"/>
      ${shade('M62 46 L96 46 L96 56 Q82 58 78 68 L78 82 L90 94 L62 94Z')}
      <ellipse cx="51" cy="66" rx="6" ry="7" fill="#fff"/><ellipse cx="69" cy="66" rx="6" ry="7" fill="#fff"/>
      <circle cx="52" cy="67" r="3" fill="#111"/><circle cx="70" cy="67" r="3" fill="#111"/>
      <path d="M43 57 L57 61 M77 57 L63 61" stroke="#2a2d33" stroke-width="3" stroke-linecap="round"/>
      <path d="M52 80 Q60 76 68 80" stroke="#2a2d33" stroke-width="2.5" fill="none" stroke-linecap="round"/>
      <path d="M80 62 Q92 58 98 46" stroke="#5b6169" stroke-width="7" fill="none" stroke-linecap="round"/>
      <path d="M98 50 L110 18" stroke="#7a5230" stroke-width="5" stroke-linecap="round"/>
      <rect x="96" y="6" width="24" height="13" rx="2" fill="#b5602f" transform="rotate(20 108 12)"/>
      <rect x="97" y="7" width="22" height="3" fill="#fff" opacity=".25" transform="rotate(20 108 12)"/>`,

    duelist: `${shadow(30)}
      <path d="M46 48 Q24 80 32 108 L62 102Z" fill="#d6336c"/><path d="M46 48 Q34 78 40 104 L50 102Z" fill="#fff" opacity=".12"/>
      <rect x="50" y="92" width="7" height="18" rx="2" fill="#1f2a5a"/><rect x="62" y="92" width="7" height="18" rx="2" fill="#18214a"/>
      <path d="M48 50 Q60 44 72 50 L74 96 L46 96Z" fill="#3b5bdb"/>${shade('M60 46 Q68 46 72 50 L74 96 L60 96Z')}
      <path d="M50 52 L70 88" stroke="#ffc845" stroke-width="4"/>
      <circle cx="56" cy="62" r="1.8" fill="#ffc845"/><circle cx="56" cy="72" r="1.8" fill="#ffc845"/>
      <path d="M70 56 Q76 62 80 66" stroke="#3b5bdb" stroke-width="7" stroke-linecap="round"/>
      <path d="M80 66 L116 38" stroke="#e9eef5" stroke-width="2.5" stroke-linecap="round"/><circle cx="80" cy="66" r="4.5" fill="#ffc845"/>
      <circle cx="60" cy="36" r="11" fill="#e9b48f"/>${shade('M60 25 A11 11 0 0 1 60 47 A7 11 0 0 0 60 25Z')}
      <path d="M49 34 Q50 24 60 24 Q70 24 71 34 Q64 29 49 34Z" fill="#2b1a12"/>
      <ellipse cx="60" cy="25" rx="20" ry="4" fill="#1f2a5a"/><path d="M49 25 Q60 8 71 25Z" fill="#1f2a5a"/>
      <path d="M66 18 Q88 2 98 8 Q84 13 70 23Z" fill="#ffc845"/>
      <circle cx="56" cy="37" r="1.6" fill="#111"/><circle cx="64" cy="37" r="1.6" fill="#111"/>
      <path d="M55 42 Q60 44 66 41" stroke="#6b3a24" stroke-width="1.8" fill="none" stroke-linecap="round"/>`,

    archer: `${shadow(30)}
      <rect x="30" y="36" width="9" height="30" rx="2" fill="#5a3a22" transform="rotate(-20 34 50)"/>
      <path d="M28 30 l-4 -8 l4 2 l2 -6 l2 8Z" fill="#c9d6c4"/>
      <path d="M38 110 Q36 62 60 42 Q84 62 82 110 L74 104 L66 110 L58 104 L50 110 L44 104Z" fill="#2f4a35"/>
      ${shade('M60 42 Q84 62 82 110 L74 104 L66 110 L62 106 L62 44Z')}
      <path d="M44 70 Q48 56 58 48" stroke="#4f7357" stroke-width="2.5" fill="none" stroke-linecap="round"/>
      <path d="M43 50 Q44 18 60 15 Q76 18 77 50 Q60 58 43 50Z" fill="#233a29"/>${shade('M60 15 Q76 18 77 50 Q68 54 60 54Z')}
      <ellipse cx="60" cy="38" rx="11" ry="10" fill="#0b120d"/>
      <circle cx="55" cy="38" r="5" fill="#a6ff7a" opacity=".25"/><circle cx="65" cy="38" r="5" fill="#a6ff7a" opacity=".25"/>
      <circle cx="55" cy="38" r="2.2" fill="#c8ff9e"/><circle cx="65" cy="38" r="2.2" fill="#c8ff9e"/>
      <path d="M74 64 Q82 62 90 62" stroke="#233a29" stroke-width="7" stroke-linecap="round"/>
      <path d="M90 24 Q112 62 90 100" stroke="#6b4423" stroke-width="5" fill="none" stroke-linecap="round"/>
      <path d="M90 24 L90 100" stroke="#cfd8cf" stroke-width="1.3"/>`,

    hexer: `${shadow(18, 0.2)}
      <g stroke="#7b3fa0" stroke-width="5" fill="none" stroke-linecap="round">
        <path d="M46 84 Q40 96 46 104 Q50 110 44 114"/><path d="M55 89 Q52 100 58 108"/>
        <path d="M65 89 Q70 100 64 110"/><path d="M74 84 Q82 94 76 104 Q72 110 78 113"/></g>
      <circle cx="60" cy="66" r="26" fill="#f4efe6"/>
      <path d="M40 58 Q46 60 48 66 M44 78 Q50 76 52 80 M80 74 Q76 72 74 76" stroke="#d94a5b" stroke-width="1.2" fill="none" opacity=".6"/>
      <path d="M60 40 A26 26 0 0 1 60 92 A18 26 0 0 0 60 40Z" fill="#000" opacity=".12"/>
      <circle cx="66" cy="66" r="11" fill="#9b5de5"/><circle cx="66" cy="66" r="5" fill="#140a1f"/><circle cx="62" cy="62" r="3" fill="#fff"/>
      <ellipse cx="56" cy="42" rx="31" ry="6" fill="#3b2153"/>
      <path d="M36 42 Q50 12 82 0 Q68 20 78 42Z" fill="#4b2a6b"/><path d="M60 14 Q74 8 82 0 Q68 20 72 40 L66 40Z" fill="#000" opacity=".2"/>
      <path d="M40 36 Q58 32 77 36 L78 41 Q58 37 39 41Z" fill="#ffc845"/>
      <path d="M58 22 l2 -5 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2Z" fill="#ffc845"/>
      <path d="M96 56 l1.5 -4 l1.5 4 l4 1.5 l-4 1.5 l-1.5 4 l-1.5 -4 l-4 -1.5Z" fill="#c9a8ff"/>
      <path d="M20 74 l1.5 -4 l1.5 4 l4 1.5 l-4 1.5 l-1.5 4 l-1.5 -4 l-4 -1.5Z" fill="#c9a8ff"/>`,

    healer: `${shadow(32)}
      <path d="M92 110 L92 30" stroke="#7a5230" stroke-width="4.5" stroke-linecap="round"/>
      <circle cx="96" cy="20" r="13" fill="#8fe07a" opacity=".25"/>
      <path d="M92 32 Q110 18 104 4 Q88 12 92 32Z" fill="#8fe07a"/><path d="M92 32 Q100 18 104 4" stroke="#4f9a40" stroke-width="1.5" fill="none"/>
      <path d="M38 110 Q36 70 60 60 Q84 70 82 110Z" fill="#e9a23b"/>${shade('M60 60 Q84 70 82 110 L60 110Z')}
      <path d="M44 84 Q60 90 76 84" stroke="#7a5230" stroke-width="3.5" fill="none"/>
      <circle cx="86" cy="76" r="6" fill="#5fb85a"/>
      <ellipse cx="60" cy="48" rx="24" ry="16" fill="#5fb85a"/>${shade('M60 32 Q84 34 84 48 Q82 62 60 64Z')}
      <ellipse cx="60" cy="54" rx="13" ry="6" fill="#a7e39a" opacity=".6"/>
      <circle cx="47" cy="34" r="9" fill="#5fb85a"/><circle cx="73" cy="34" r="9" fill="#52a34e"/>
      <circle cx="47" cy="33" r="6" fill="#fff"/><circle cx="73" cy="33" r="6" fill="#fff"/>
      <circle cx="48" cy="34" r="3" fill="#111"/><circle cx="74" cy="34" r="3" fill="#111"/>
      <path d="M45 50 Q60 60 75 50" stroke="#2d5e2a" stroke-width="2.5" fill="none" stroke-linecap="round"/>
      <circle cx="41" cy="48" r="3.5" fill="#ff8fa3" opacity=".5"/><circle cx="79" cy="48" r="3.5" fill="#ff8fa3" opacity=".5"/>`,

    drummer: `${shadow(40)}
      <rect x="58" y="94" width="8" height="16" rx="2" fill="#5a3a22"/><rect x="70" y="94" width="8" height="16" rx="2" fill="#4a2f1c"/>
      <path d="M50 100 Q48 72 64 66 Q80 72 78 100Z" fill="#8a5a3a"/>${shade('M64 66 Q80 72 78 100 L64 100Z')}
      <path d="M57 70 L64 86 L71 70" stroke="#f2e6c9" stroke-width="2.5" fill="none"/>
      <path d="M57 40 Q62 26 66 38 Q70 24 74 40" fill="#e8590c"/>
      <path d="M51 50 L28 38 L50 58Z" fill="#9fcf5c"/><path d="M77 50 L102 38 L78 58Z" fill="#8dbd4c"/>
      <ellipse cx="64" cy="52" rx="15" ry="13" fill="#9fcf5c"/>${shade('M64 39 Q79 41 79 52 Q78 64 64 65Z')}
      <circle cx="58" cy="49" r="3.5" fill="#ffe066"/><circle cx="70" cy="49" r="3.5" fill="#ffe066"/>
      <circle cx="58.5" cy="49.5" r="1.6" fill="#111"/><circle cx="70.5" cy="49.5" r="1.6" fill="#111"/>
      <path d="M55 57 Q64 64 73 57Z" fill="#3a1a12"/><path d="M58 57.6 l2 3 l2 -2.4 l2 2.6 l2 -2.6 l2 2.4 l2 -3Z" fill="#fff"/>
      <ellipse cx="36" cy="100" rx="22" ry="7" fill="#8f2a20"/>
      <rect x="14" y="70" width="44" height="30" fill="#c0392b"/>${shade('M42 70 L58 70 L58 100 L42 100Z')}
      <path d="M14 76 L22 94 L30 76 L38 94 L46 76 L54 94" stroke="#ffc845" stroke-width="2" fill="none"/>
      <ellipse cx="36" cy="70" rx="22" ry="7" fill="#f2e6c9"/><ellipse cx="32" cy="69" rx="12" ry="3" fill="#fff" opacity=".5"/>
      <path d="M72 76 L44 62" stroke="#e9d8b4" stroke-width="4" stroke-linecap="round"/><circle cx="43" cy="61" r="4" fill="#e9d8b4"/>`,

    guard: `${shadow(36)}
      <circle cx="60" cy="72" r="44" fill="none" stroke="#8fd3ff" stroke-width="3" stroke-dasharray="6 6" opacity=".45"/>
      <ellipse cx="40" cy="98" rx="6" ry="4" fill="#7a5c44"/><ellipse cx="80" cy="98" rx="6" ry="4" fill="#6a4f3a"/>
      <path d="M28 96 Q60 38 92 96Z" fill="#b08968"/>${shade('M60 52 Q80 64 92 96 L60 96Z')}
      <path d="M38 96 Q60 50 82 96 M48 96 Q60 62 72 96" stroke="#8c6a4f" stroke-width="3" fill="none"/>
      <path d="M36 80 Q46 62 58 56" stroke="#d6b896" stroke-width="2.5" fill="none" stroke-linecap="round"/>
      <ellipse cx="24" cy="90" rx="11" ry="8" fill="#c9a27e"/><circle cx="21" cy="88" r="2" fill="#111"/>
      <path d="M26 82 l2 -7 l3 6Z" fill="#a8825f"/><circle cx="14" cy="91" r="2" fill="#7a5c44"/>`,

    spark: `${shadow(18, 0.2)}
      <g stroke="#8fd3ff" stroke-width="3" fill="none" stroke-linecap="round">
        <path d="M44 74 l-4 8 l6 6 l-4 10"/><path d="M54 76 l3 9 l-4 7 l3 10"/><path d="M66 76 l-3 9 l4 7 l-3 10"/><path d="M76 74 l4 8 l-6 6 l4 10"/></g>
      <path d="M36 72 Q60 26 84 72 Q60 80 36 72Z" fill="#8fd3ff"/><path d="M60 38 Q80 46 84 72 Q72 77 60 78Z" fill="#000" opacity=".12"/>
      <path d="M44 62 Q50 46 60 42" stroke="#e6f7ff" stroke-width="3" fill="none" stroke-linecap="round"/>
      <circle cx="53" cy="60" r="2.4" fill="#123"/><circle cx="67" cy="60" r="2.4" fill="#123"/>
      <path d="M55 66 Q60 70 65 66" stroke="#123" stroke-width="2" fill="none" stroke-linecap="round"/>
      <path d="M22 40 l8 4 l-4 4 l8 4" stroke="#ffe066" stroke-width="3" fill="none" stroke-linecap="round"/>
      <path d="M98 34 l-8 4 l4 4 l-8 4" stroke="#ffe066" stroke-width="3" fill="none" stroke-linecap="round"/>`,

    rift: `<ellipse cx="60" cy="113" rx="50" ry="6" fill="#000" opacity=".4"/>
      <path d="M30 50 L20 16 L42 42Z" fill="#ff4f9a"/><path d="M86 44 L102 10 L92 46Z" fill="#ff4f9a"/><path d="M55 22 L60 0 L67 22Z" fill="#c2255c"/>
      <path d="M10 112 Q6 56 60 18 Q114 56 110 112Z" fill="#2b1d3a"/>${shade('M60 18 Q114 56 110 112 L60 112Z')}
      <path d="M18 78 L2 66 L20 94Z" fill="#c2255c"/><path d="M102 76 L118 62 L100 94Z" fill="#c2255c"/>
      <path d="M22 70 Q30 44 56 26" stroke="#5d4478" stroke-width="3" fill="none" stroke-linecap="round"/>
      <path d="M60 28 L53 42 L64 50 L55 58" stroke="#ff4f9a" stroke-width="6" fill="none" opacity=".35"/>
      <path d="M60 28 L53 42 L64 50 L55 58" stroke="#ffb3d1" stroke-width="2.5" fill="none"/>
      <ellipse cx="60" cy="66" rx="17" ry="11" fill="#ffe066"/><ellipse cx="60" cy="66" rx="3.5" ry="10" fill="#1a0f24"/>
      <ellipse cx="54" cy="62" rx="4" ry="2" fill="#fff" opacity=".6"/>
      <path d="M32 88 Q60 108 88 88 Q60 96 32 88Z" fill="#0d0714"/>
      <path d="M38 90 l4 6 l3 -5 l4 7 l3 -6 l4 7 l3 -6 l4 7 l3 -6 l4 7 l3 -5 l4 6" stroke="#f4efe6" stroke-width="2.2" fill="none" stroke-linejoin="round"/>`,
  };

  function svg(id, cls) {
    return `<svg class="${cls || 'art'}" viewBox="0 0 120 120" role="img" aria-hidden="true">${ART[id] || ''}</svg>`;
  }

  const api = { ART, svg };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HU_SPRITES = api;
})(typeof window !== 'undefined' ? window : globalThis);
