/**
 * QR Code mínimo (modo byte, correção M, versões 1–10), sem dependência.
 * Usado no pareamento da apresentação: o link com código nunca sai para
 * serviço externo. Retorna a matriz de módulos (true = módulo escuro),
 * sem a margem silenciosa — quem renderiza adiciona a margem.
 */

// [codewords de correção por bloco, blocos grupo 1, dados/bloco g1, blocos grupo 2, dados/bloco g2]
const ECC_M: [number, number, number, number, number][] = [
  [10, 1, 16, 0, 0],
  [16, 1, 28, 0, 0],
  [26, 1, 44, 0, 0],
  [18, 2, 32, 0, 0],
  [24, 2, 43, 0, 0],
  [16, 4, 27, 0, 0],
  [18, 4, 31, 0, 0],
  [22, 2, 38, 2, 39],
  [22, 3, 36, 2, 37],
  [26, 4, 43, 1, 44],
];
const ALIGNMENT: number[][] = [
  [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
  [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50],
];
const REMAINDER_BITS = [0, 7, 7, 7, 7, 7, 0, 0, 0, 0];

// GF(256) com polinômio primitivo 0x11d.
const EXP = new Array<number>(512).fill(0);
const LOG = new Array<number>(256).fill(0);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x; LOG[x] = i;
  x <<= 1; if (x & 0x100) x ^= 0x11d;
}
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]!;
const gfMul = (a: number, b: number) => (a && b ? EXP[LOG[a]! + LOG[b]!]! : 0);

function reedSolomon(data: number[], eccLength: number): number[] {
  // Polinômio gerador ∏(x − α^i), coeficientes em ordem decrescente.
  let generator = [1];
  for (let i = 0; i < eccLength; i++) {
    const next = new Array<number>(generator.length + 1).fill(0);
    for (let j = 0; j < generator.length; j++) {
      next[j] = (next[j] ?? 0) ^ gfMul(generator[j]!, EXP[i]!);
      next[j + 1] = (next[j + 1] ?? 0) ^ generator[j]!;
    }
    generator = next;
  }
  const remainder = new Array<number>(eccLength).fill(0);
  for (const byte of data) {
    const factor = byte ^ remainder.shift()!;
    remainder.push(0);
    for (let i = 0; i < eccLength; i++) remainder[i] = (remainder[i] ?? 0) ^ gfMul(generator[eccLength - 1 - i]!, factor);
  }
  return remainder;
}

function dataCodewords(bytes: Uint8Array, version: number): number[] {
  const [, g1Blocks, g1Size, g2Blocks, g2Size] = ECC_M[version - 1]!;
  const capacity = g1Blocks * g1Size + g2Blocks * g2Size;
  const bits: number[] = [];
  const push = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  push(0b0100, 4); // modo byte
  push(bytes.length, version >= 10 ? 16 : 8);
  for (const byte of bytes) push(byte, 8);
  push(0, Math.min(4, capacity * 8 - bits.length)); // terminador
  while (bits.length % 8) bits.push(0);
  const codewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j]!;
    codewords.push(byte);
  }
  for (let pad = 0xec; codewords.length < capacity; pad ^= 0xec ^ 0x11) codewords.push(pad);
  return codewords;
}

function interleaved(bytes: Uint8Array, version: number): number[] {
  const [eccLength, g1Blocks, g1Size, g2Blocks, g2Size] = ECC_M[version - 1]!;
  const data = dataCodewords(bytes, version);
  const blocks: { data: number[]; ecc: number[] }[] = [];
  let offset = 0;
  for (const [count, size] of [[g1Blocks, g1Size], [g2Blocks, g2Size]] as const) {
    for (let i = 0; i < count; i++) {
      const block = data.slice(offset, offset + size);
      offset += size;
      blocks.push({ data: block, ecc: reedSolomon(block, eccLength) });
    }
  }
  const result: number[] = [];
  const maxData = Math.max(g1Size, g2Size);
  for (let i = 0; i < maxData; i++) for (const block of blocks) if (i < block.data.length) result.push(block.data[i]!);
  for (let i = 0; i < eccLength; i++) for (const block of blocks) result.push(block.ecc[i]!);
  return result;
}

function formatBits(mask: number): number {
  // Nível M = 00; BCH(15,5) com gerador 0x537 e máscara 0x5412.
  const data = mask;
  let remainder = data;
  for (let i = 0; i < 10; i++) remainder = (remainder << 1) ^ (((remainder >>> 9) & 1) * 0x537);
  return (((data << 10) | remainder) ^ 0x5412) & 0x7fff;
}

function versionBits(version: number): number {
  let remainder = version;
  for (let i = 0; i < 12; i++) remainder = (remainder << 1) ^ (((remainder >>> 11) & 1) * 0x1f25);
  return (version << 12) | remainder;
}

const MASKS: ((row: number, col: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

function buildMatrix(version: number, codewords: number[], mask: number): boolean[][] {
  const size = version * 4 + 17;
  const modules: (boolean | null)[][] = Array.from({ length: size }, () => new Array<boolean | null>(size).fill(null));
  const set = (row: number, col: number, dark: boolean) => {
    if (row >= 0 && row < size && col >= 0 && col < size) modules[row]![col] = dark;
  };
  const finder = (top: number, left: number) => {
    for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
      const dark = (r >= 0 && r <= 6 && (c === 0 || c === 6)) || (c >= 0 && c <= 6 && (r === 0 || r === 6)) || (r >= 2 && r <= 4 && c >= 2 && c <= 4);
      set(top + r, left + c, dark);
    }
  };
  finder(0, 0); finder(0, size - 7); finder(size - 7, 0);
  for (let i = 8; i < size - 8; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  const centers = ALIGNMENT[version - 1]!;
  for (const row of centers) for (const col of centers) {
    if ((row === 6 && col === 6) || (row === 6 && col === size - 7) || (row === size - 7 && col === 6)) continue;
    for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) {
      set(row + r, col + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
    }
  }
  // Reserva formato (preenchido ao final) e módulo escuro fixo.
  for (let i = 0; i <= 8; i++) { if (modules[8]![i] === null) modules[8]![i] = false; if (modules[i]![8] === null) modules[i]![8] = false; }
  for (let i = 0; i < 8; i++) { modules[8]![size - 1 - i] = false; modules[size - 1 - i]![8] = false; }
  modules[size - 8]![8] = true;
  if (version >= 7) {
    const bits = versionBits(version);
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) === 1;
      modules[Math.floor(i / 3)]![size - 11 + (i % 3)] = dark;
      modules[size - 11 + (i % 3)]![Math.floor(i / 3)] = dark;
    }
  }
  // Dados em zigue-zague a partir do canto inferior direito.
  const bits: number[] = [];
  for (const byte of codewords) for (let i = 7; i >= 0; i--) bits.push((byte >>> i) & 1);
  for (let i = 0; i < REMAINDER_BITS[version - 1]!; i++) bits.push(0);
  let bitIndex = 0;
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col = 5;
    for (let step = 0; step < size; step++) {
      const row = upward ? size - 1 - step : step;
      for (const c of [col, col - 1]) {
        if (modules[row]![c] !== null) continue;
        let dark = bitIndex < bits.length ? bits[bitIndex++] === 1 : false;
        if (MASKS[mask]!(row, c)) dark = !dark;
        modules[row]![c] = dark;
      }
    }
    upward = !upward;
  }
  // Informação de formato nas duas cópias.
  const format = formatBits(mask);
  const bit = (i: number) => ((format >>> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) modules[i]![8] = bit(i);
  modules[7]![8] = bit(6);
  modules[8]![8] = bit(7);
  modules[8]![7] = bit(8);
  for (let i = 9; i < 15; i++) modules[8]![14 - i] = bit(i);
  for (let i = 0; i < 8; i++) modules[8]![size - 1 - i] = bit(i);
  for (let i = 8; i < 15; i++) modules[size - 15 + i]![8] = bit(i);
  modules[size - 8]![8] = true;
  return modules.map((row) => row.map((cell) => cell === true));
}

function penalty(modules: boolean[][]): number {
  const size = modules.length;
  let score = 0;
  const lines: boolean[][] = [...modules];
  for (let c = 0; c < size; c++) lines.push(modules.map((row) => row[c]!));
  for (const line of lines) {
    let run = 1;
    for (let i = 1; i <= size; i++) {
      if (i < size && line[i] === line[i - 1]) run++;
      else { if (run >= 5) score += run - 2; run = 1; }
    }
    const text = line.map((cell) => (cell ? "1" : "0")).join("");
    for (const pattern of ["10111010000", "00001011101"]) {
      let at = text.indexOf(pattern);
      while (at !== -1) { score += 40; at = text.indexOf(pattern, at + 1); }
    }
  }
  for (let r = 0; r < size - 1; r++) for (let c = 0; c < size - 1; c++) {
    const cell = modules[r]![c];
    if (cell === modules[r]![c + 1] && cell === modules[r + 1]![c] && cell === modules[r + 1]![c + 1]) score += 3;
  }
  const dark = modules.flat().filter(Boolean).length;
  const percent = (dark * 100) / (size * size);
  score += Math.floor(Math.abs(percent - 50) / 5) * 10;
  return score;
}

/** Matriz do QR para o texto (UTF-8). Lança se passar da versão 10-M. */
export function qrMatrix(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  for (let version = 1; version <= 10; version++) {
    const [, g1Blocks, g1Size, g2Blocks, g2Size] = ECC_M[version - 1]!;
    const capacity = g1Blocks * g1Size + g2Blocks * g2Size;
    const headerBits = 4 + (version >= 10 ? 16 : 8);
    if (headerBits + bytes.length * 8 > capacity * 8) continue;
    const codewords = interleaved(bytes, version);
    let best: boolean[][] | null = null;
    let bestScore = Infinity;
    for (let mask = 0; mask < 8; mask++) {
      const candidate = buildMatrix(version, codewords, mask);
      const score = penalty(candidate);
      if (score < bestScore) { bestScore = score; best = candidate; }
    }
    return best!;
  }
  throw new Error("Texto longo demais para o QR de pareamento.");
}
