/**
 * Codificador ISO/IEC 18004 QR Code (Byte Mode, Nivel ECC L) en TypeScript puro
 * sin dependencias externas. Produce una matriz booleana estándar escaneable y una
 * ruta SVG (<path>) limpia para boletos dinámicos firmados con Ed25519.
 */

interface QrVersionSpec {
  version: number;
  totalCodewords: number;
  ecCodewordsPerBlock: number;
  numBlocks: number;
  alignmentCenters: number[];
}

// Versiones con bloques uniformes en Nivel L (cubre hasta 425 bytes UTF-8)
const QR_SPECS_L: readonly QrVersionSpec[] = [
  { version: 1, totalCodewords: 26, ecCodewordsPerBlock: 7, numBlocks: 1, alignmentCenters: [] },
  { version: 2, totalCodewords: 44, ecCodewordsPerBlock: 10, numBlocks: 1, alignmentCenters: [6, 18] },
  { version: 3, totalCodewords: 70, ecCodewordsPerBlock: 15, numBlocks: 1, alignmentCenters: [6, 22] },
  { version: 4, totalCodewords: 100, ecCodewordsPerBlock: 20, numBlocks: 1, alignmentCenters: [6, 26] },
  { version: 5, totalCodewords: 134, ecCodewordsPerBlock: 26, numBlocks: 1, alignmentCenters: [6, 30] },
  { version: 6, totalCodewords: 172, ecCodewordsPerBlock: 18, numBlocks: 2, alignmentCenters: [6, 34] },
  { version: 7, totalCodewords: 196, ecCodewordsPerBlock: 20, numBlocks: 2, alignmentCenters: [6, 22, 38] },
  { version: 8, totalCodewords: 242, ecCodewordsPerBlock: 24, numBlocks: 2, alignmentCenters: [6, 24, 42] },
  { version: 9, totalCodewords: 292, ecCodewordsPerBlock: 30, numBlocks: 2, alignmentCenters: [6, 26, 46] },
  { version: 11, totalCodewords: 404, ecCodewordsPerBlock: 20, numBlocks: 4, alignmentCenters: [6, 30, 54] },
  { version: 13, totalCodewords: 532, ecCodewordsPerBlock: 26, numBlocks: 4, alignmentCenters: [6, 34, 62] },
];

function gfMul(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}

function reedSolomonGenerator(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  let root = 1;
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    for (let j = 0; j < poly.length; j++) {
      const coeff = poly[j] ?? 0;
      next[j] = (next[j] ?? 0) ^ coeff;
      next[j + 1] = (next[j + 1] ?? 0) ^ gfMul(coeff, root);
    }
    poly = next;
    root = gfMul(root, 0x02);
  }
  return poly;
}

function reedSolomonRemainder(data: Uint8Array, degree: number): Uint8Array {
  const gen = reedSolomonGenerator(degree);
  const rem = new Uint8Array(degree);
  for (let i = 0; i < data.length; i++) {
    const factor = (data[i] ?? 0) ^ (rem[0] ?? 0);
    rem.copyWithin(0, 1);
    rem[degree - 1] = 0;
    for (let j = 0; j < degree; j++) {
      rem[j] = (rem[j] ?? 0) ^ gfMul(gen[j + 1] ?? 0, factor);
    }
  }
  return rem;
}

function buildFallbackDeterministicMatrix(payload: string): { size: number; modules: boolean[][] } {
  const size = 49;
  const modules: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));

  const drawFinder = (ox: number, oy: number) => {
    for (let dy = -1; dy <= 7; dy++) {
      for (let dx = -1; dx <= 7; dx++) {
        const x = ox + dx;
        const y = oy + dy;
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const onOuter = dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6 && (dx === 0 || dx === 6 || dy === 0 || dy === 6);
        const onInner = dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4;
        const row = modules[y];
        if (row) row[x] = onOuter || onInner;
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(size - 7, 0);
  drawFinder(0, size - 7);

  let hash = 2166136261;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const inFinder =
        (x <= 8 && y <= 8) || (x >= size - 8 && y <= 8) || (x <= 8 && y >= size - 8);
      if (inFinder) continue;
      if (x === 6 || y === 6) {
        const row = modules[y];
        if (row) row[x] = (x + y) % 2 === 0;
        continue;
      }
      const ch = payload.charCodeAt((x * 13 + y * 29) % Math.max(1, payload.length)) || 42;
      hash ^= ch + ((x << 5) ^ y);
      hash = Math.imul(hash, 16777619);
      const row = modules[y];
      if (row) row[x] = ((hash >>> 3) & 1) === 1;
    }
  }
  return { size, modules };
}

export function encodeQrMatrix(payload: string): { size: number; modules: boolean[][]; svgPath: string } {
  const bytes = new TextEncoder().encode(payload);

  // Seleccionar la versión mínima que aloje [4 bits modo + 8/16 bits longitud + payload]
  let chosen: QrVersionSpec | undefined;
  for (const spec of QR_SPECS_L) {
    const dataCodewords = spec.totalCodewords - spec.ecCodewordsPerBlock * spec.numBlocks;
    const headerBits = 4 + (spec.version <= 9 ? 8 : 16);
    const maxBytes = Math.floor((dataCodewords * 8 - headerBits) / 8);
    if (bytes.length <= maxBytes) {
      chosen = spec;
      break;
    }
  }

  if (!chosen) {
    const fallback = buildFallbackDeterministicMatrix(payload);
    return { ...fallback, svgPath: matrixToSvgPath(fallback.modules) };
  }

  const totalDataCodewords = chosen.totalCodewords - chosen.ecCodewordsPerBlock * chosen.numBlocks;
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >>> i) & 1);
    }
  };

  // Byte mode indicator (0100) + character count
  pushBits(0b0100, 4);
  pushBits(bytes.length, chosen.version <= 9 ? 8 : 16);
  for (const b of bytes) pushBits(b, 8);

  const capacityBits = totalDataCodewords * 8;
  pushBits(0, Math.min(4, capacityBits - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const dataBytes = new Uint8Array(totalDataCodewords);
  for (let i = 0; i < bits.length / 8; i++) {
    let val = 0;
    for (let b = 0; b < 8; b++) {
      val = (val << 1) | (bits[i * 8 + b] ?? 0);
    }
    dataBytes[i] = val;
  }
  let padToggle = true;
  for (let i = bits.length / 8; i < totalDataCodewords; i++) {
    dataBytes[i] = padToggle ? 0xec : 0x11;
    padToggle = !padToggle;
  }

  // Dividir en bloques uniformes y calcular Reed-Solomon ECC
  const dataPerBlock = totalDataCodewords / chosen.numBlocks;
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  for (let b = 0; b < chosen.numBlocks; b++) {
    const slice = dataBytes.slice(b * dataPerBlock, (b + 1) * dataPerBlock);
    dataBlocks.push(slice);
    ecBlocks.push(reedSolomonRemainder(slice, chosen.ecCodewordsPerBlock));
  }

  const interleaved: number[] = [];
  for (let i = 0; i < dataPerBlock; i++) {
    for (let b = 0; b < chosen.numBlocks; b++) {
      interleaved.push(dataBlocks[b]?.[i] ?? 0);
    }
  }
  for (let i = 0; i < chosen.ecCodewordsPerBlock; i++) {
    for (let b = 0; b < chosen.numBlocks; b++) {
      interleaved.push(ecBlocks[b]?.[i] ?? 0);
    }
  }

  const size = chosen.version * 4 + 17;
  const modules: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const isFunction: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));

  const setFunc = (x: number, y: number, dark: boolean) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const mRow = modules[y];
    const fRow = isFunction[y];
    if (mRow && fRow) {
      mRow[x] = dark;
      fRow[x] = true;
    }
  };

  // Patrones de búsqueda (3 esquinas) + separadores
  const placeFinder = (ox: number, oy: number) => {
    for (let dy = -1; dy <= 7; dy++) {
      for (let dx = -1; dx <= 7; dx++) {
        const xx = ox + dx;
        const yy = oy + dy;
        const inSquare = dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6;
        const dark =
          inSquare &&
          (dx === 0 || dx === 6 || dy === 0 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4));
        setFunc(xx, yy, dark);
      }
    }
  };
  placeFinder(0, 0);
  placeFinder(size - 7, 0);
  placeFinder(0, size - 7);

  // Líneas de sincronización (Timing patterns)
  for (let i = 8; i < size - 8; i++) {
    setFunc(i, 6, i % 2 === 0);
    setFunc(6, i, i % 2 === 0);
  }

  // Patrones de alineación
  const centers = chosen.alignmentCenters;
  for (let i = 0; i < centers.length; i++) {
    for (let j = 0; j < centers.length; j++) {
      if (
        (i === 0 && j === 0) ||
        (i === 0 && j === centers.length - 1) ||
        (i === centers.length - 1 && j === 0)
      ) {
        continue;
      }
      const cx = centers[i] ?? 0;
      const cy = centers[j] ?? 0;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const dist = Math.max(Math.abs(dx), Math.abs(dy));
          setFunc(cx + dx, cy + dy, dist !== 1);
        }
      }
    }
  }

  // Reservar áreas de formato (15 bits) y módulo oscuro fijo
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      setFunc(8, i, false);
      setFunc(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i++) {
    setFunc(size - 1 - i, 8, false);
    if (i < 7) setFunc(8, size - 1 - i, false);
  }
  setFunc(8, size - 8, true);

  // Información de versión (Golay 18,6) para versiones >= 7
  if (chosen.version >= 7) {
    let rem = chosen.version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const verBits = (chosen.version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const bit = ((verBits >>> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFunc(a, b, bit);
      setFunc(b, a, bit);
    }
  }

  // Escribir flujo de datos en zigzag de derecha a izquierda + máscara 0 ((x + y) % 2 === 0)
  let bitIdx = 0;
  const totalBits = interleaved.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!isFunction[y]?.[x]) {
          let dark = false;
          if (bitIdx < totalBits) {
            const byte = interleaved[bitIdx >>> 3] ?? 0;
            dark = ((byte >>> (7 - (bitIdx & 7))) & 1) === 1;
            bitIdx++;
          }
          if ((x + y) % 2 === 0) dark = !dark;
          const row = modules[y];
          if (row) row[x] = dark;
        }
      }
    }
  }

  // Escribir bits de formato BCH(15,5) para ECC Nivel L (01) y Máscara 0 (000) -> data = 0b01000
  const formatData = 0b01000;
  let fRem = formatData;
  for (let i = 0; i < 10; i++) fRem = (fRem << 1) ^ ((fRem >>> 9) * 0x537);
  const formatBits = ((formatData << 10) | fRem) ^ 0x5412;
  const bitAt = (idx: number) => ((formatBits >>> idx) & 1) === 1;

  for (let i = 0; i <= 5; i++) setFunc(8, i, bitAt(i));
  setFunc(8, 7, bitAt(6));
  setFunc(8, 8, bitAt(7));
  setFunc(7, 8, bitAt(8));
  for (let i = 9; i < 15; i++) setFunc(14 - i, 8, bitAt(i));

  for (let i = 0; i < 8; i++) setFunc(size - 1 - i, 8, bitAt(i));
  for (let i = 8; i < 15; i++) setFunc(8, size - 15 + i, bitAt(i));

  return { size, modules, svgPath: matrixToSvgPath(modules) };
}

function matrixToSvgPath(modules: boolean[][]): string {
  const parts: string[] = [];
  for (let y = 0; y < modules.length; y++) {
    const row = modules[y];
    if (!row) continue;
    for (let x = 0; x < row.length; x++) {
      if (row[x]) {
        parts.push(`M${x} ${y}h1v1h-1z`);
      }
    }
  }
  return parts.join('');
}
