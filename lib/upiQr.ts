/**
 * upiQr.ts
 * ------------------------------------------------------------------
 * Dependency-free, offline QR code generator + UPI payment-link builder.
 *
 *  - QR Code Model 2, byte mode, error-correction level M (15%), versions 1-40
 *  - Output is an inline SVG (vector) -> always sharp on screen, print & PDF
 *  - No network call, no npm package, no data leaves the browser
 *  - UPI link follows the NPCI deep-link format: upi://pay?pa=&pn=&am=&cu=&tn=
 */

/* ================================================================
 * 1. QR ENCODER
 * ================================================================ */

// Error-correction level M tables, indexed by version (index 0 unused).
const ECC_PER_BLOCK_M = [
  -1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28,
  28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28
];
const NUM_BLOCKS_M = [
  -1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26,
  28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49
];
const FORMAT_BITS_M = 0; // level M = 00

const getBit = (x: number, i: number): boolean => ((x >>> i) & 1) !== 0;

const numRawDataModules = (ver: number): number => {
  let result = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    const numAlign = Math.floor(ver / 7) + 2;
    result -= (25 * numAlign - 10) * numAlign - 55;
    if (ver >= 7) result -= 36;
  }
  return result;
};

const numDataCodewords = (ver: number): number =>
  Math.floor(numRawDataModules(ver) / 8) - ECC_PER_BLOCK_M[ver] * NUM_BLOCKS_M[ver];

/* ---------- Reed-Solomon over GF(2^8 / 0x11D) ---------- */

const rsMultiply = (x: number, y: number): number => {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
};

const rsDivisor = (degree: number): number[] => {
  const result: number[] = new Array(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < result.length; j++) {
      result[j] = rsMultiply(result[j], root);
      if (j + 1 < result.length) result[j] ^= result[j + 1];
    }
    root = rsMultiply(root, 0x02);
  }
  return result;
};

const rsRemainder = (data: number[], divisor: number[]): number[] => {
  const result: number[] = new Array(divisor.length).fill(0);
  for (const b of data) {
    const factor = b ^ (result.shift() as number);
    result.push(0);
    divisor.forEach((coef, i) => {
      result[i] ^= rsMultiply(coef, factor);
    });
  }
  return result;
};

const addEccAndInterleave = (data: number[], ver: number): number[] => {
  const numBlocks = NUM_BLOCKS_M[ver];
  const blockEccLen = ECC_PER_BLOCK_M[ver];
  const rawCodewords = Math.floor(numRawDataModules(ver) / 8);
  const numShortBlocks = numBlocks - (rawCodewords % numBlocks);
  const shortBlockLen = Math.floor(rawCodewords / numBlocks);

  const blocks: number[][] = [];
  const divisor = rsDivisor(blockEccLen);
  for (let i = 0, k = 0; i < numBlocks; i++) {
    const dat = data.slice(k, k + shortBlockLen - blockEccLen + (i < numShortBlocks ? 0 : 1));
    k += dat.length;
    const ecc = rsRemainder(dat, divisor);
    if (i < numShortBlocks) dat.push(0);
    blocks.push(dat.concat(ecc));
  }

  const result: number[] = [];
  for (let i = 0; i < blocks[0].length; i++) {
    blocks.forEach((block, j) => {
      if (i !== shortBlockLen - blockEccLen || j >= numShortBlocks) result.push(block[i]);
    });
  }
  return result;
};

/* ---------- Matrix construction ---------- */

const alignmentPositions = (ver: number, size: number): number[] => {
  if (ver === 1) return [];
  const numAlign = Math.floor(ver / 7) + 2;
  const step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (numAlign * 2 - 2)) * 2;
  const result = [6];
  for (let pos = size - 7; result.length < numAlign; pos -= step) result.splice(1, 0, pos);
  return result;
};

const penaltyScore = (m: boolean[][]): number => {
  const size = m.length;
  let penalty = 0;

  // Rule 1: runs of 5+ same-colour modules (rows & columns)
  for (let a = 0; a < size; a++) {
    for (const horizontal of [true, false]) {
      let run = 1;
      for (let b = 1; b < size; b++) {
        const prev = horizontal ? m[a][b - 1] : m[b - 1][a];
        const cur = horizontal ? m[a][b] : m[b][a];
        if (cur === prev) {
          run++;
          if (run === 5) penalty += 3;
          else if (run > 5) penalty += 1;
        } else run = 1;
      }
    }
  }

  // Rule 2: 2x2 blocks of same colour
  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      const c = m[y][x];
      if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) penalty += 3;
    }
  }

  // Rule 3: finder-like patterns 1:1:3:1:1 with 4 light modules on a side
  const pA = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
  const pB = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
  for (let a = 0; a < size; a++) {
    for (let b = 0; b + 11 <= size; b++) {
      for (const horizontal of [true, false]) {
        let matchA = true;
        let matchB = true;
        for (let k = 0; k < 11; k++) {
          const v = (horizontal ? m[a][b + k] : m[b + k][a]) ? 1 : 0;
          if (v !== pA[k]) matchA = false;
          if (v !== pB[k]) matchB = false;
        }
        if (matchA) penalty += 40;
        if (matchB) penalty += 40;
      }
    }
  }

  // Rule 4: dark / light balance
  let dark = 0;
  for (const row of m) for (const c of row) if (c) dark++;
  const total = size * size;
  const k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
  penalty += Math.max(0, k) * 10;

  return penalty;
};

/** Encode text (UTF-8, byte mode, ECC level M) into a QR module matrix. */
export const encodeQr = (text: string): boolean[][] => {
  const bytes = Array.from(new TextEncoder().encode(text));

  // 1. smallest version that fits
  let version = 0;
  for (let v = 1; v <= 40; v++) {
    const ccBits = v <= 9 ? 8 : 16;
    if (4 + ccBits + bytes.length * 8 <= numDataCodewords(v) * 8) {
      version = v;
      break;
    }
  }
  if (!version) throw new Error('QR: data too long');
  const ccBits = version <= 9 ? 8 : 16;

  // 2. data bit stream
  const bits: number[] = [];
  const push = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };
  push(0b0100, 4);
  push(bytes.length, ccBits);
  bytes.forEach((b) => push(b, 8));
  const capBits = numDataCodewords(version) * 8;
  push(0, Math.min(4, capBits - bits.length));
  push(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < capBits; pad ^= 0xec ^ 0x11) push(pad, 8);

  const dataCodewords: number[] = new Array(bits.length / 8).fill(0);
  bits.forEach((b, i) => {
    dataCodewords[i >>> 3] |= b << (7 - (i & 7));
  });
  const allCodewords = addEccAndInterleave(dataCodewords, version);

  // 3. function patterns
  const size = version * 4 + 17;
  const modules: boolean[][] = Array.from({ length: size }, () => new Array(size).fill(false));
  const isFunction: boolean[][] = Array.from({ length: size }, () => new Array(size).fill(false));
  const setFunction = (x: number, y: number, dark: boolean) => {
    modules[y][x] = dark;
    isFunction[y][x] = true;
  };

  for (let i = 0; i < size; i++) {
    setFunction(6, i, i % 2 === 0);
    setFunction(i, 6, i % 2 === 0);
  }
  const drawFinder = (cx: number, cy: number) => {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        const xx = cx + dx;
        const yy = cy + dy;
        if (xx >= 0 && xx < size && yy >= 0 && yy < size) setFunction(xx, yy, dist !== 2 && dist !== 4);
      }
    }
  };
  drawFinder(3, 3);
  drawFinder(size - 4, 3);
  drawFinder(3, size - 4);

  const align = alignmentPositions(version, size);
  const numAlign = align.length;
  for (let i = 0; i < numAlign; i++) {
    for (let j = 0; j < numAlign; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === numAlign - 1) || (i === numAlign - 1 && j === 0)) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          setFunction(align[i] + dx, align[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }

  const drawFormatBits = (mask: number) => {
    const data = (FORMAT_BITS_M << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const fmt = ((data << 10) | rem) ^ 0x5412;

    for (let i = 0; i <= 5; i++) setFunction(8, i, getBit(fmt, i));
    setFunction(8, 7, getBit(fmt, 6));
    setFunction(8, 8, getBit(fmt, 7));
    setFunction(7, 8, getBit(fmt, 8));
    for (let i = 9; i < 15; i++) setFunction(14 - i, 8, getBit(fmt, i));

    for (let i = 0; i < 8; i++) setFunction(size - 1 - i, 8, getBit(fmt, i));
    for (let i = 8; i < 15; i++) setFunction(8, size - 15 + i, getBit(fmt, i));
    setFunction(8, size - 8, true); // always-dark module
  };

  const drawVersion = () => {
    if (version < 7) return;
    let rem = version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const v = (version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const dark = getBit(v, i);
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFunction(a, b, dark);
      setFunction(b, a, dark);
    }
  };

  drawFormatBits(0); // reserve area, overwritten below
  drawVersion();

  // 4. place data codewords in zig-zag order
  let bitIdx = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!isFunction[y][x] && bitIdx < allCodewords.length * 8) {
          modules[y][x] = getBit(allCodewords[bitIdx >>> 3], 7 - (bitIdx & 7));
          bitIdx++;
        }
      }
    }
  }

  // 5. choose best mask
  const applyMask = (mask: number) => {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let invert: boolean;
        switch (mask) {
          case 0: invert = (x + y) % 2 === 0; break;
          case 1: invert = y % 2 === 0; break;
          case 2: invert = x % 3 === 0; break;
          case 3: invert = (x + y) % 3 === 0; break;
          case 4: invert = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; break;
          case 5: invert = ((x * y) % 2) + ((x * y) % 3) === 0; break;
          case 6: invert = (((x * y) % 2) + ((x * y) % 3)) % 2 === 0; break;
          default: invert = (((x + y) % 2) + ((x * y) % 3)) % 2 === 0; break;
        }
        if (!isFunction[y][x] && invert) modules[y][x] = !modules[y][x];
      }
    }
  };

  let bestMask = 0;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    applyMask(mask);
    drawFormatBits(mask);
    const score = penaltyScore(modules);
    if (score < bestScore) {
      bestScore = score;
      bestMask = mask;
    }
    applyMask(mask); // undo (XOR)
  }
  applyMask(bestMask);
  drawFormatBits(bestMask);
  return modules;
};

/** Render a module matrix as a crisp, print-safe inline SVG string. */
export const qrToSvg = (modules: boolean[][], border = 4, label = 'QR code'): string => {
  const size = modules.length;
  const dim = size + border * 2;
  let path = '';
  for (let y = 0; y < size; y++) {
    let x = 0;
    while (x < size) {
      if (!modules[y][x]) { x++; continue; }
      let len = 1;
      while (x + len < size && modules[y][x + len]) len++;
      path += `M${x + border},${y + border}h${len}v1h-${len}z`;
      x += len;
    }
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" ` +
    `shape-rendering="crispEdges" role="img" aria-label="${label}">` +
    `<rect width="${dim}" height="${dim}" fill="#ffffff"/>` +
    `<path d="${path}" fill="#000000"/></svg>`
  );
};

/* ================================================================
 * 2. UPI PAYMENT LINK
 * ================================================================ */

/** name@handle  (e.g. 9826259020@centralbank) */
const VPA_RE = /^[a-z0-9][a-z0-9._-]{1,255}@[a-z][a-z0-9]{1,63}$/i;

export const isValidUpiId = (upiId: string): boolean => VPA_RE.test((upiId || '').trim());

export interface UpiPaymentInput {
  upiId: string;
  payeeName: string;
  /** Rupees. If 0 / negative / invalid the amount is omitted so the payer types it. */
  amount?: number;
  /** Shown to the payer as the payment note, e.g. "Invoice 24". */
  note?: string;
}

/**
 * Build an NPCI-compliant UPI deep link.
 * Returns null when the UPI ID is missing or invalid.
 */
export const buildUpiUri = ({ upiId, payeeName, amount, note }: UpiPaymentInput): string | null => {
  const pa = (upiId || '').trim();
  if (!isValidUpiId(pa)) return null;

  // Payee name: printable chars only, single spaces, max 99
  const pn = (payeeName || '')
    .replace(/[^\p{L}\p{N} .&'()-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 99);

  // Note: conservative charset, max 50 chars (some apps reject longer / special chars)
  const tn = (note || '')
    .replace(/[^A-Za-z0-9 ./_-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 50);

  const amt = Number(amount);
  const am = Number.isFinite(amt) && amt > 0 ? (Math.round((amt + Number.EPSILON) * 100) / 100).toFixed(2) : '';

  const parts = [
    `pa=${pa}`, // '@' must stay unencoded for maximum app compatibility
    pn ? `pn=${encodeURIComponent(pn)}` : '',
    am ? `am=${am}` : '',
    'cu=INR',
    tn ? `tn=${encodeURIComponent(tn)}` : ''
  ].filter(Boolean);

  return `upi://pay?${parts.join('&')}`;
};

/** One-call helper: UPI details -> inline SVG QR (or '' when UPI ID is invalid). */
export const buildUpiQrSvg = (input: UpiPaymentInput): string => {
  const uri = buildUpiUri(input);
  if (!uri) return '';
  return qrToSvg(encodeQr(uri), 4, 'Scan to pay via UPI');
};
