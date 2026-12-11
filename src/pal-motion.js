// Presentation only: original Pal reactions animate the approved bear/bunny art.
// The events below already exist in the combat engine and still own the effects.
(function (root) {
  'use strict';
  const at = (offset, transform, easing = 'ease-in-out') => ({ offset, transform, easing });
  const pulse = (offset, opacity, transform) => ({ offset, opacity, transform });
  const MOTIONS = {
    guard: {
      ms: 830,
      body: [
        at(0, 'none'), at(.14, 'translateX(-2%) scale(1.08,.86) rotate(-4deg)', 'ease-out'),
        at(.34, 'translateX(6%) scale(1.07,1.05) rotate(2deg)', 'ease-out'),
        at(.54, 'translateX(4%) scale(1.04,1.01) rotate(1deg)'),
        at(.8, 'translateX(-1%) scale(1.03,.96)'), at(1, 'none'),
      ],
      fx: [
        pulse(0, 0, 'scale(.58)'), pulse(.20, .85, 'scale(.84)'), pulse(.43, 1, 'scale(1.03)'),
        pulse(.74, .64, 'scale(1.13)'), pulse(1, 0, 'scale(1.18)'),
      ],
      art: '<path class="pm-guard-glass" d="M50 18c11 9 27 13 33 14v22c0 15-12 27-33 39-21-12-33-24-33-39V32c6-1 22-5 33-14Z"/><path d="M50 24c11 8 21 11 27 12v17c0 13-8 23-27 35-19-12-27-22-27-35V36c6-1 16-4 27-12Z"/><path d="M37 54l9 9 17-18M12 83l-5 4M88 80l5 5"/>',
    },
    spark: {
      ms: 780,
      body: [
        at(0, 'none'), at(.12, 'translateX(-1%) scale(1.11,.87) rotate(-3deg)', 'ease-in'),
        at(.38, 'translate(4%,-21%) scale(.93,1.06) rotate(-6deg)', 'ease-out'),
        at(.53, 'translate(7%,-14%) scale(.98,1.02) rotate(5deg)', 'ease-in'),
        at(.69, 'translateX(4%) scale(1.12,.88) rotate(3deg)', 'ease-out'),
        at(.84, 'translate(1%,-4%) scale(.97,1.02)'), at(1, 'none'),
      ],
      fx: [
        pulse(0, 0, 'scale(.7) translateY(7%)'), pulse(.18, .28, 'scale(.83) translateY(2%)'),
        pulse(.43, 1, 'scale(1.08) translateY(-8%)'), pulse(.67, .67, 'scale(1.19) translateY(-3%)'),
        pulse(1, 0, 'scale(1.30) translateY(3%)'),
      ],
      art: '<path d="M20 28l-9 9 7 2-6 12M80 17l-8 11 8-1-3 10M89 44l-8 10 7 1-11 16M12 67c-4 9 2 14 18 17m61-18c6 7 3 14-14 18"/><path d="M20 84c17 8 44 8 62 0M29 20l3-4m37 69 4 4"/>',
    },
  };
  // Arena/Armies use their own renderer. For the shared battle renderer, animate
  // only Henry shielding and Sparks reacting to an actual Rift Ward opening.
  const of = id => Object.hasOwn(MOTIONS, id) ? MOTIONS[id] : null;
  function cueFor(id, ev) {
    if (!ev) return null;
    if (id === 'guard' && ev.type === 'pal' && !ev.bond && ev.target) return 'guard';
    if (id === 'spark' && ev.type === 'fx' && ev.fx === 'ward-up') return 'spark';
    return null;
  }
  const api = { of, cueFor };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HU_PAL_MOTION = api;
})(typeof window !== 'undefined' ? window : globalThis);
