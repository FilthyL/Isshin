// Generative brushwork, drawn as filled SVG shapes (no filters, so it stays
// cheap on slow phones). Every shape is seeded, so each thing you hold keeps
// its own brushstrokes.
//   ensō  the Zen circle painted in one movement; it closes as days pass
//   一    "one", written as a single horizontal stroke
//   seals hanko stamps: 誓 ("vow") to commit, 済 ("done") to finish, 放 to let go

function rng(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hash(s) {
  let h = 2166136261;
  for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const n1 = (v) => Math.round(v * 10) / 10;
// A smooth, seeded wobble along a stroke.
function wave(R) {
  const parts = [1, 2.3, 4.1].map((m) => [m * (2 + R() * 3), R() * 6.283, (0.5 + R()) / m]);
  return (x) => parts.reduce((s, [f, p, a]) => s + Math.sin(x * f + p) * a, 0) / 2;
}
const outline = (top, bottom) => 'M' + top.map(([x, y]) => `${n1(x)} ${n1(y)}`).join('L') + 'L' + bottom.reverse().map(([x, y]) => `${n1(x)} ${n1(y)}`).join('L') + 'Z';

const cache = new Map();
const memo = (key, make) => {
  if (!cache.has(key)) { if (cache.size > 200) cache.clear(); cache.set(key, make()); }
  return cache.get(key);
};

// Ensō on a 100×100 canvas. progress 0..1 sets how far the circle has
// travelled; even at 1 it keeps the traditional gap.
export function ensoPath(seed, progress = 1) {
  const p = Math.max(0, Math.min(1, progress));
  return memo(`e${seed}:${p.toFixed(3)}`, () => {
    const R = rng(seed), wob = wave(R), r = 38, W = 8.6, bristles = 11;
    const start = -128 + (R() - 0.5) * 24;
    const sweep = 22 + 310 * p;
    const steps = Math.max(14, Math.round(sweep / 2.6));
    let d = '';
    for (let b = 0; b < bristles; b++) {
      const across = b / (bristles - 1) - 0.5, dry = Math.abs(across) * 2;
      const end = 1 - dry * (0.1 + R() * 0.3) * (0.35 + 0.65 * p);
      const beg = R() * 0.04 * (0.3 + dry);
      const th = (W / bristles) * (1.35 + R() * 1.1);
      const wb = wave(R);
      const top = [], bottom = [];
      for (let k = 0; k <= steps; k++) {
        const f = beg + (end - beg) * (k / steps);
        const press = f < 0.05 ? 0.88 + 2.4 * f : 1 - 0.62 * smooth(0.5, 1, f);
        const a = ((start + sweep * f) * Math.PI) / 180;
        const rad = r + across * W * press + wob(f * 3) * 0.7 + wb(f * 7) * 0.25;
        const ramp = 0.2 + 0.8 * smooth(0, 0.03, (f - beg) / (end - beg)); // bristles land, they don't start square
        const t = th * press * ramp * (0.72 + 0.28 * (wb(f * 11 + 1) + 1) / 2);
        top.push([50 + (rad + t / 2) * Math.cos(a), 50 + (rad + t / 2) * Math.sin(a)]);
        bottom.push([50 + (rad - t / 2) * Math.cos(a), 50 + (rad - t / 2) * Math.sin(a)]);
      }
      d += outline(top, bottom);
    }
    return d;
  });
}

// 一 on a W×H canvas: pressed entry, a long body, a small press and lift.
export function ichiPath(seed, W = 1000, H = 100) {
  return memo(`i${seed}:${W}:${H}`, () => {
    const R = rng(seed), wob = wave(R), bristles = 13, steps = Math.round(Math.min(150, Math.max(40, W / 8))), body = H * 0.36;
    let d = '';
    for (let b = 0; b < bristles; b++) {
      const across = b / (bristles - 1) - 0.5, dry = Math.abs(across) * 2;
      const end = 1 - dry * (0.06 + R() * 0.3);
      const beg = dry * R() * 0.03;
      const th = (body / bristles) * (0.9 + R() * 1.1);
      const wb = wave(R);
      const top = [], bottom = [];
      for (let k = 0; k <= steps; k++) {
        const f = beg + (end - beg) * (k / steps);
        const press = (f < 0.05 ? 1.18 - 3.4 * f : 1) * (1 + 0.14 * smooth(0.82, 0.93, f) - 0.55 * smooth(0.93, 1, f)) * (0.94 + 0.06 * wob(f * 4));
        const x = H * 0.32 + (W - H * 0.64) * f;
        const yc = H / 2 + wob(f * 2.2) * H * 0.035 - (f - 0.5) * H * 0.07;
        const y = yc + across * body * press + wb(f * 9) * H * 0.008;
        const ramp = 0.2 + 0.8 * smooth(0, 0.02, (f - beg) / (end - beg));
        const t = th * press * ramp * (0.75 + 0.25 * (wb(f * 13) + 1) / 2);
        top.push([x, y - t / 2]);
        bottom.push([x, y + t / 2]);
      }
      d += outline(top, bottom);
    }
    return d;
  });
}

let sealN = 0;
// A hanko stamp: an uneven square (or circle) with the character knocked
// out of the ink, and a few unprinted specks. Returns SVG markup.
export function seal(char, seed, { round = false, inked = true, label = '' } = {}) {
  const R = rng(seed), id = `seal${++sealN}`, j = () => (R() - 0.5) * 2.4;
  const shape = round
    ? `M50 ${4 + j()}C${76 + j()} ${4 + j()} ${96 + j()} ${24 + j()} ${96 + j()} 50S${76 + j()} ${96 + j()} 50 ${96 + j()}S${4 + j()} ${76 + j()} ${4 + j()} 50S${24 + j()} ${4 + j()} 50 ${4 + j()}Z`
    : `M${5 + j()} ${6 + j()}L${95 + j()} ${5 + j()}L${94 + j()} ${95 + j()}L${6 + j()} ${94 + j()}Z`;
  const specks = Array.from({ length: 16 }, () => `<circle cx="${n1(8 + R() * 84)}" cy="${n1(8 + R() * 84)}" r="${n1(0.4 + R() * 1.7)}"/>`).join('');
  const glyph = `<text x="50" y="${round ? 66 : 70}" text-anchor="middle" font-size="${round ? 52 : 64}" font-weight="800" font-family="'Shippori Mincho B1','Hiragino Mincho ProN','Yu Mincho',serif">${char}</text>`;
  const a11y = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"';
  if (!inked) {
    return `<svg class="seal ring" viewBox="0 0 100 100" ${a11y}><path d="${shape}" fill="none" stroke="currentColor" stroke-width="5"/><g fill="currentColor">${glyph}</g></svg>`;
  }
  return `<svg class="seal" viewBox="0 0 100 100" ${a11y}><defs><mask id="${id}"><rect width="100" height="100" fill="#fff"/><g fill="#000">${glyph}${specks}</g></mask></defs><path d="${shape}" fill="currentColor" mask="url(#${id})"/></svg>`;
}

// The full ensō as an <svg> string.
export function enso(seed, progress, cls = 'enso') {
  return `<svg class="${cls}" viewBox="0 0 100 100" aria-hidden="true"><path d="${ensoPath(seed, progress)}" fill="currentColor"/></svg>`;
}
export function ichi(seed, W = 1000, H = 100, cls = 'ichi') {
  return `<svg class="${cls}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="${ichiPath(seed, W, H)}" fill="currentColor"/></svg>`;
}
