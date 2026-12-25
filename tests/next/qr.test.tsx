import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ParentQr } from '../../client/next';
import { isLocal, qrMatrix, qrPath } from '../../client/next/qr';

const url = `https://tumo-qadam.vercel.app/family#${'aB3_-'.repeat(8)}xyz`;
describe('QR для родителя', () => {
  it('размер растёт с длиной, слишком длинный текст честно не рисуется', () => {
    expect([1, 14, 15, 26, 62, 84, 180, 213].map((n) => qrMatrix('a'.repeat(n))!.length)).toEqual([21, 21, 25, 25, 33, 37, 53, 57]);
    expect(qrMatrix('a'.repeat(214))).toBeNull();
  });
  it('три угловых метки, полоса синхронизации и тёмный модуль на месте', () => {
    const m = qrMatrix(url)!, n = m.length;
    for (const [x, y] of [[0, 0], [n - 7, 0], [0, n - 7]] as const) expect(m.slice(y, y + 7).map((r) => r.slice(x, x + 7).map(Number).join(''))).toEqual(['1111111', '1000001', '1011101', '1011101', '1011101', '1000001', '1111111']);
    for (let i = 8; i < n - 8; i++) expect([m[6]![i], m[i]![6]]).toEqual([i % 2 === 0, i % 2 === 0]);
    expect(m[n - 8]![8]).toBe(true);
    expect(qrMatrix(url)).toEqual(m);
  });
  it('localhost узнаём, опубликованный адрес нет', () => {
    for (const u of ['http://localhost:5173/family#x', 'http://127.0.0.1:4173/family#x', 'http://[::1]:80/']) expect(isLocal(u)).toBe(true);
    for (const u of [url, 'http://192.168.0.5:5173/', 'не адрес', 'https://localhost.example.com/']) expect(isLocal(u)).toBe(false);
  });
  it('токена в разметке нет, предупреждение только на localhost', () => {
    for (const lang of ['ru', 'kk'] as const) {
      const out = renderToStaticMarkup(<ParentQr url={url} language={lang} />), local = renderToStaticMarkup(<ParentQr url="http://localhost:5173/family#abc" language={lang} />);
      expect(out).not.toContain('aB3_');
      expect(out).toContain(qrPath(qrMatrix(url)!));
      expect(out).not.toContain('note--wait');
      expect(local).toContain('note--wait');
    }
  });
});
