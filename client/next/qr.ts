/* QR-код своими силами: адрес секретный, поэтому он не уходит ни в чужой сервис, ни в хранилище.
   Байтовый режим, коррекция M (до 15% повреждений), версии 1–10: хватает на 213 байт */
const ECC = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5];

/** Сколько модулей остаётся под данные, без служебных узоров */
const rawBits = (v: number) => {
  let n = (16 * v + 128) * v + 64;
  if (v >= 2) { const a = Math.floor(v / 7) + 2; n -= (25 * a - 10) * a - 55; if (v >= 7) n -= 36; }
  return n;
};
const dataBytes = (v: number) => Math.floor(rawBits(v) / 8) - ECC[v - 1]! * BLOCKS[v - 1]!;

const mul = (x: number, y: number) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z & 255; };
const divisor = (degree: number) => {
  const r: number[] = Array(degree).fill(0); r[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) { for (let j = 0; j < degree; j++) { r[j] = mul(r[j]!, root); if (j + 1 < degree) r[j]! ^= r[j + 1]!; } root = mul(root, 2); }
  return r;
};
const remainder = (data: number[], div: number[]) => {
  const r: number[] = div.map(() => 0);
  for (const b of data) { const f = b ^ r.shift()!; r.push(0); div.forEach((c, i) => { r[i]! ^= mul(c, f); }); }
  return r;
};

const codewords = (bytes: Uint8Array, v: number) => {
  const bits: number[] = [], put = (x: number, n: number) => { for (let i = n - 1; i >= 0; i--) bits.push((x >>> i) & 1); };
  const cap = dataBytes(v) * 8;
  put(4, 4); put(bytes.length, v < 10 ? 8 : 16); bytes.forEach((b) => put(b, 8));
  put(0, Math.min(4, cap - bits.length)); put(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < cap; pad ^= 0xec ^ 0x11) put(pad, 8);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((s, b) => s * 2 + b, 0));

  const n = BLOCKS[v - 1]!, ecc = ECC[v - 1]!, all = Math.floor(rawBits(v) / 8), short = n - (all % n), len = Math.floor(all / n), div = divisor(ecc);
  const blocks: number[][] = [];
  for (let i = 0, k = 0; i < n; i++) { const d = data.slice(k, k + len - ecc + (i < short ? 0 : 1)); k += d.length; const e = remainder(d, div); if (i < short) d.push(-1); blocks.push([...d, ...e]); }
  const out: number[] = [];
  for (let i = 0; i < blocks[0]!.length; i++) for (const b of blocks) if (b[i]! >= 0) out.push(b[i]!);
  return out;
};

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0, (_, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

const penalty = (m: boolean[][]) => {
  const n = m.length;
  let p = 0, dark = 0;
  for (const turn of [false, true]) for (let y = 0; y < n; y++) {
    let line = '', run = 0, prev: boolean | null = null;
    for (let x = 0; x < n; x++) {
      const c = turn ? m[x]![y]! : m[y]![x]!;
      line += c ? '1' : '0';
      if (c === prev) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else { prev = c; run = 1; }
    }
    for (let x = 0; x + 11 <= n; x++) { const s = line.slice(x, x + 11); if (s === '10111010000' || s === '00001011101') p += 40; }
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (m[y]![x]) dark++;
    if (x && y && m[y]![x] === m[y - 1]![x] && m[y]![x] === m[y]![x - 1] && m[y]![x] === m[y - 1]![x - 1]) p += 3;
  }
  return p + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
};

/** Матрица модулей без полей: true это тёмный. null, если текст не помещается */
export function qrMatrix(text: string): boolean[][] | null {
  const bytes = new TextEncoder().encode(text);
  let v = 1;
  while (v <= 10 && 4 + (v < 10 ? 8 : 16) + bytes.length * 8 > dataBytes(v) * 8) v++;
  if (v > 10) return null;
  const n = v * 4 + 17;
  const m: boolean[][] = Array.from({ length: n }, () => Array(n).fill(false)), fixed: boolean[][] = Array.from({ length: n }, () => Array(n).fill(false));
  const set = (x: number, y: number, on: boolean) => { if (x < 0 || y < 0 || x >= n || y >= n) return; m[y]![x] = on; fixed[y]![x] = true; };

  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]] as const) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const r = Math.max(Math.abs(dx), Math.abs(dy)); set(cx + dx, cy + dy, r !== 2 && r !== 4); }
  if (v > 1) {
    const count = Math.floor(v / 7) + 2, step = Math.ceil((v * 4 + 4) / (count * 2 - 2)) * 2, at = [6];
    for (let p = n - 7; at.length < count; p -= step) at.splice(1, 0, p);
    at.forEach((x, i) => at.forEach((y, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === count - 1) || (i === count - 1 && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }));
  }
  if (v >= 7) {
    let rem = v;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const bits = (v << 12) | rem;
    for (let i = 0; i < 18; i++) { const on = ((bits >>> i) & 1) === 1, a = n - 11 + (i % 3), b = Math.floor(i / 3); set(a, b, on); set(b, a, on); }
  }
  const format = (mask: number) => {
    let rem = mask; // код уровня M: 00
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((mask << 10) | rem) ^ 0x5412, bit = (i: number) => ((bits >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i));
    set(8, n - 8, true);
  };
  format(0);

  const words = codewords(bytes, v);
  let i = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let k = 0; k < n; k++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = ((right + 1) & 2) === 0 ? n - 1 - k : k;
      if (!fixed[y]![x] && i < words.length * 8) { m[y]![x] = ((words[i >>> 3]! >>> (7 - (i & 7))) & 1) === 1; i++; }
    }
  }
  const flip = (mask: number) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fixed[y]![x] && MASKS[mask]!(x, y)) m[y]![x] = !m[y]![x]; };
  let best = 0, least = Infinity;
  for (let k = 0; k < 8; k++) { flip(k); format(k); const p = penalty(m); if (p < least) { least = p; best = k; } flip(k); }
  flip(best); format(best);
  return m;
}

/** Тёмные модули одной линией для SVG */
export const qrPath = (m: boolean[][], quiet = 4) => m.map((row, y) => row.map((on, x) => (on ? `M${x + quiet} ${y + quiet}h1v1h-1z` : '')).join('')).join('');
/** С другого телефона такой адрес не откроется */
export const isLocal = (url: string) => { try { const h = new URL(url).hostname; return h === 'localhost' || h.endsWith('.localhost') || h === '[::1]' || h === '0.0.0.0' || /^127\./.test(h); } catch { return false; } };
