// QR Model 2, version 6, level L, byte mode. A setup contains ASCII only.
// Two blocks of 68 data and 18 parity codewords, then seven remainder bits.
function product(a: number, b: number) {
  let result = 0;
  for (; b; b >>= 1) {
    if (b & 1) result ^= a;
    a = (a << 1) ^ (a & 128 ? 0x11d : 0);
  }
  return result;
}
function parity(data: number[]) {
  let poly = [1],
    root = 1;
  for (let i = 0; i < 18; i++) {
    const next = [...poly, 0];
    poly.forEach((v, k) => {
      next[k + 1] = next[k + 1]! ^ product(v, root);
    });
    poly = next;
    root = product(root, 2);
  }
  const block = [...data, ...Array<number>(18).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const lead = block[i]!;
    poly.forEach((v, k) => {
      block[i + k] = block[i + k]! ^ product(v, lead);
    });
  }
  return block.slice(data.length);
}
export function inviteMatrix(text: string) {
  const bytes = new TextEncoder().encode(text);
  if (bytes.length > 134) throw Error('Setup too long');
  const data = [0x40 | (bytes.length >> 4)];
  let carry = bytes.length << 4;
  for (const byte of bytes) {
    data.push((carry & 255) | (byte >> 4));
    carry = byte << 4;
  }
  data.push(carry & 255);
  for (let i = 0; data.length < 136; i++) data.push(i % 2 ? 17 : 236);
  const a = data.slice(0, 68),
    b = data.slice(68);
  const right = [...b, ...parity(b)];
  const stream = [...a, ...parity(a)].flatMap((v, i) => [v, right[i]!]);
  const n = 41;
  const cells = Array.from({ length: n }, () => Array<number>(n).fill(-1));
  const set = (x: number, y: number, value: boolean) => {
    if (cells[y] && x >= 0 && x < n) cells[y]![x] = Number(value);
  };
  for (const [cx, cy] of [
    [3, 3],
    [37, 3],
    [3, 37],
    [34, 34],
  ] as const) {
    const align = cx === 34;
    const radius = align ? 2 : 4;
    for (let y = -radius; y <= radius; y++)
      for (let x = -radius; x <= radius; x++) {
        const r = Math.max(Math.abs(x), Math.abs(y));
        set(cx + x, cy + y, align ? r !== 1 : r !== 2 && r !== 4);
      }
  }
  for (let i = 8; i < 33; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  // L / mask 0, both copies of the format strip.
  for (let i = 0; i < 15; i++) {
    const bit = !!(0x77c4 & (1 << i));
    set(8, i < 6 ? i : i < 8 ? i + 1 : n - 15 + i, bit);
    set(i < 8 ? n - 1 - i : i === 8 ? 7 : 14 - i, 8, bit);
  }
  set(8, 33, true);
  let cursor = 0,
    up = true;
  for (let x = n - 1; x > 0; x -= 2) {
    if (x === 6) x--;
    for (let j = 0; j < n; j++) {
      const y = up ? n - 1 - j : j;
      for (const col of [x, x - 1]) {
        if (cells[y]![col] !== -1) continue;
        const bit = ((stream[cursor >> 3] ?? 0) >> (7 - (cursor % 8))) & 1;
        set(col, y, bit === (col + y) % 2);
        cursor++;
      }
    }
    up = !up;
  }
  return cells;
}
export function setupQr(text: string, en: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 294;
  canvas.style.cssText = 'display:block;max-width:100%;height:auto;margin:8px auto';
  canvas.setAttribute('aria-label', en ? 'Setup QR code' : '参加情報QRコード');
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, 294, 294);
  ctx.fillStyle = 'black';
  inviteMatrix(text).forEach((row, y) =>
    row.forEach((v, x) => {
      if (v) ctx.fillRect((x + 4) * 6, (y + 4) * 6, 6, 6);
    }),
  );
  return canvas;
}
