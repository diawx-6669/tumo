/** QR-код прямо в браузере: одноразовая ссылка не уходит сторонним сервисам. Байтовый режим, коррекция L, версии 1–6 (до 134 байт) */
const VERSIONS = [[26, 7, 1], [44, 10, 1], [70, 15, 1], [100, 20, 1], [134, 26, 1], [172, 18, 2]] as const; // всего слов, слов коррекции в блоке, блоков

const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x = (x << 1) ^ (x & 128 ? 0x11d : 0); }
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]!;
const mul = (a: number, b: number) => (a && b ? EXP[LOG[a]! + LOG[b]!]! : 0);

function correction(data: number[], n: number): number[] {
  let gen = [1];
  for (let i = 0; i < n; i++) gen = [...gen, 0].map((c, j) => c ^ mul(gen[j - 1] ?? 0, EXP[i]!));
  const rest = [...data, ...Array<number>(n).fill(0)];
  for (let i = 0; i < data.length; i++) { const f = rest[i]!; if (f) gen.forEach((g, j) => { rest[i + j]! ^= mul(g, f); }); }
  return rest.slice(data.length);
}

const MASKS: ((y: number, x: number) => boolean)[] = [
  (y, x) => (y + x) % 2 === 0, (y) => y % 2 === 0, (_, x) => x % 3 === 0, (y, x) => (y + x) % 3 === 0,
  (y, x) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0, (y, x) => ((y * x) % 2) + ((y * x) % 3) === 0,
  (y, x) => (((y * x) % 2) + ((y * x) % 3)) % 2 === 0, (y, x) => (((y + x) % 2) + ((y * x) % 3)) % 2 === 0,
];

/** Матрица без полей: true — тёмная клетка */
export function qr(text: string): boolean[][] {
  const bytes = [...new TextEncoder().encode(text)];
  const v = VERSIONS.findIndex(([total, ec, blocks]) => bytes.length + 2 <= total - ec * blocks);
  if (v < 0) throw new Error('Слишком длинная ссылка для QR');
  const [total, ec, blocks] = VERSIONS[v]!, room = total - ec * blocks, size = 21 + v * 4;

  /* данные: режим, длина, байты, хвост, заполнение */
  const bits = [0, 1, 0, 0, ...[bytes.length, ...bytes].flatMap((b) => Array.from({ length: 8 }, (_, i) => (b >> (7 - i)) & 1)), 0, 0, 0, 0];
  const words = Array.from({ length: bits.length / 8 }, (_, i) => bits.slice(i * 8, i * 8 + 8).reduce((a, b) => a * 2 + b, 0));
  for (let pad = 0xec; words.length < room; pad ^= 0xfd) words.push(pad);
  const per = room / blocks, parts = Array.from({ length: blocks }, (_, i) => words.slice(i * per, (i + 1) * per)), checks = parts.map((p) => correction(p, ec));
  const stream = [...Array.from({ length: per }, (_, i) => parts.map((p) => p[i]!)), ...Array.from({ length: ec }, (_, i) => checks.map((c) => c[i]!))].flat();

  /* служебные узоры */
  const grid: (boolean | null)[][] = Array.from({ length: size }, () => Array<boolean | null>(size).fill(null));
  const put = (y: number, x: number, on: boolean) => { if (y >= 0 && x >= 0 && y < size && x < size) grid[y]![x] = on; };
  for (const [cy, cx] of [[3, 3], [3, size - 4], [size - 4, 3]] as const) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const r = Math.max(Math.abs(dy), Math.abs(dx)); put(cy + dy, cx + dx, r !== 2 && r !== 4); }
  }
  if (v > 0) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) put(size - 7 + dy, size - 7 + dx, Math.max(Math.abs(dy), Math.abs(dx)) !== 1);
  for (let i = 8; i < size - 8; i++) { grid[6]![i] = i % 2 === 0; grid[i]![6] = i % 2 === 0; }
  const formatCells = Array.from({ length: 15 }, (_, i): [number, number][] => [
    i < 6 ? [i, 8] : i < 8 ? [i + 1, 8] : i === 8 ? [8, 7] : [8, 14 - i],
    i < 8 ? [8, size - 1 - i] : [size - 15 + i, 8],
  ]);
  for (const [y, x] of formatCells.flat()) grid[y]![x] = false;
  grid[size - 8]![8] = true;

  /* укладка змейкой */
  const free: [number, number][] = [];
  for (let right = size - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right--;
    for (let i = 0; i < size; i++) for (const x of [right, right - 1]) { const y = up ? size - 1 - i : i; if (grid[y]![x] === null) free.push([y, x]); }
  }
  const build = (mask: number): boolean[][] => {
    const m = grid.map((r) => r.map((c) => c === true));
    free.forEach(([y, x], i) => { m[y]![x] = (((stream[i >> 3] ?? 0) >> (7 - (i & 7))) & 1) === 1 !== MASKS[mask]!(y, x); });
    const data = (1 << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
    const format = ((data << 10) | rem) ^ 0x5412;
    formatCells.forEach((cells, i) => { for (const [y, x] of cells) m[y]![x] = ((format >> i) & 1) === 1; });
    return m;
  };
  /* маска с меньшим числом сплошных полос и квадратов 2×2 читается камерой лучше */
  const cost = (m: boolean[][]) => {
    let sum = 0;
    for (const lines of [m, m[0]!.map((_, x) => m.map((r) => r[x]!))]) for (const l of lines) {
      let run = 1;
      for (let i = 1; i <= size; i++) if (i < size && l[i] === l[i - 1]) run++; else { if (run >= 5) sum += run - 2; run = 1; }
    }
    for (let y = 1; y < size; y++) for (let x = 1; x < size; x++) if (m[y]![x] === m[y - 1]![x] && m[y]![x] === m[y]![x - 1] && m[y]![x] === m[y - 1]![x - 1]) sum += 3;
    return sum;
  };
  return MASKS.map((_, i) => build(i)).map((m) => ({ m, c: cost(m) })).sort((a, b) => a.c - b.c)[0]!.m;
}
