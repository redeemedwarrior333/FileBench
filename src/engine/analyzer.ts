import { unzipSync } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import type {
  ArchiveEntrySummary,
  DiagnosticIssue,
  FileAnalysis,
  HexRow,
  PdfMetadataSummary,
} from '../types/filebench';
import {
  detectFileSignature,
  getExtension,
  isExtensionCompatible,
  isLikelyTextBuffer,
} from './magicBytes';

export async function computeSha256(bytes: Uint8Array): Promise<string> {
  try {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const hashBuffer = await crypto.subtle.digest('SHA-256', copy.buffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return 'unavailable';
  }
}

export function computeEntropyAndHistogram(bytes: Uint8Array): {
  entropy: number;
  histogram: number[];
} {
  const counts = new Uint32Array(256);
  const histogram = new Array<number>(16).fill(0);
  if (bytes.length === 0) return { entropy: 0, histogram };

  // Sample up to 2 MB for responsive entropy math on huge files
  const step = bytes.length > 2_000_000 ? Math.floor(bytes.length / 2_000_000) : 1;
  let total = 0;
  for (let i = 0; i < bytes.length; i += step) {
    const b = bytes[i];
    counts[b]++;
    histogram[b >> 4]++;
    total++;
  }

  let entropy = 0;
  for (let i = 0; i < 256; i++) {
    if (counts[i] === 0) continue;
    const p = counts[i] / total;
    entropy -= p * Math.log2(p);
  }

  const maxBucket = Math.max(...histogram, 1);
  const normalizedHist = histogram.map((v) => Math.round((v / maxBucket) * 100));

  return { entropy: Number(entropy.toFixed(2)), histogram: normalizedHist };
}

export function buildHexRows(bytes: Uint8Array, startOffset: number, length: number): HexRow[] {
  const rows: HexRow[] = [];
  const end = Math.min(bytes.length, startOffset + length);
  for (let offset = startOffset; offset < end; offset += 16) {
    const hex: string[] = [];
    let ascii = '';
    for (let i = 0; i < 16; i++) {
      if (offset + i < end) {
        const b = bytes[offset + i];
        hex.push(b.toString(16).padStart(2, '0'));
        ascii += b >= 32 && b <= 126 ? String.fromCharCode(b) : '.';
      } else {
        hex.push('  ');
      }
    }
    rows.push({ offset, hex, ascii });
  }
  return rows;
}

function findSequence(bytes: Uint8Array, seq: number[], fromEnd = false): number {
  if (!fromEnd) {
    outer: for (let i = 0; i <= bytes.length - seq.length; i++) {
      for (let j = 0; j < seq.length; j++) {
        if (bytes[i + j] !== seq[j]) continue outer;
      }
      return i;
    }
    return -1;
  }
  outerEnd: for (let i = bytes.length - seq.length; i >= 0; i--) {
    for (let j = 0; j < seq.length; j++) {
      if (bytes[i + j] !== seq[j]) continue outerEnd;
    }
    return i;
  }
  return -1;
}

function inspectPngHeader(bytes: Uint8Array): {
  width?: number;
  height?: number;
  colorInfo?: string;
  trailingBytes: number;
  hasIend: boolean;
} {
  let width: number | undefined;
  let height: number | undefined;
  let colorInfo: string | undefined;

  if (bytes.length >= 26 && bytes[12] === 0x49 && bytes[13] === 0x48 && bytes[14] === 0x44 && bytes[15] === 0x52) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    width = view.getUint32(16, false);
    height = view.getUint32(20, false);
    const bitDepth = bytes[24];
    const colorType = bytes[25];
    const colorNames: Record<number, string> = {
      0: 'Grayscale',
      2: 'RGB Truecolor',
      3: 'Indexed Palette',
      4: 'Grayscale + Alpha',
      6: 'RGBA Truecolor',
    };
    colorInfo = `${bitDepth}-bit ${colorNames[colorType] || `Type ${colorType}`}`;
  }

  // IEND chunk = 00 00 00 00 49 45 4E 44 AE 42 60 82
  const iendIdx = findSequence(bytes, [0x49, 0x45, 0x4e, 0x44], true);
  if (iendIdx === -1) {
    return { width, height, colorInfo, trailingBytes: 0, hasIend: false };
  }
  const expectedEnd = iendIdx + 8; // 'IEND' + 4-byte CRC
  const trailingBytes = Math.max(0, bytes.length - expectedEnd);
  return { width, height, colorInfo, trailingBytes, hasIend: true };
}

function inspectJpegStructure(bytes: Uint8Array): {
  hasEoi: boolean;
  trailingBytes: number;
  hasExif: boolean;
} {
  const eoiIdx = findSequence(bytes, [0xff, 0xd9], true);
  const hasExif = findSequence(bytes, [0x45, 0x78, 0x69, 0x66, 0x00, 0x00]) !== -1;
  if (eoiIdx === -1) {
    return { hasEoi: false, trailingBytes: 0, hasExif };
  }
  const trailingBytes = Math.max(0, bytes.length - (eoiIdx + 2));
  return { hasEoi: true, trailingBytes, hasExif };
}

async function probeImageDimensions(
  bytes: Uint8Array,
  mimeType: string
): Promise<{ width?: number; height?: number; decodeFailed: boolean }> {
  return new Promise((resolve) => {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    const timer = window.setTimeout(() => {
      URL.revokeObjectURL(url);
      resolve({ decodeFailed: true });
    }, 3000);

    img.onload = () => {
      window.clearTimeout(timer);
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      URL.revokeObjectURL(url);
      resolve({ width: w, height: h, decodeFailed: false });
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve({ decodeFailed: true });
    };
    img.src = url;
  });
}

async function probeMediaDuration(
  bytes: Uint8Array,
  mimeType: string,
  kind: 'audio' | 'video'
): Promise<{ duration?: number; width?: number; height?: number }> {
  return new Promise((resolve) => {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const el = document.createElement(kind);
    el.preload = 'metadata';

    const timer = window.setTimeout(() => {
      URL.revokeObjectURL(url);
      resolve({});
    }, 2500);

    el.onloadedmetadata = () => {
      window.clearTimeout(timer);
      const duration = Number.isFinite(el.duration) ? Number(el.duration.toFixed(2)) : undefined;
      const width = kind === 'video' ? (el as HTMLVideoElement).videoWidth || undefined : undefined;
      const height = kind === 'video' ? (el as HTMLVideoElement).videoHeight || undefined : undefined;
      URL.revokeObjectURL(url);
      resolve({ duration, width, height });
    };
    el.onerror = () => {
      window.clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve({});
    };
    el.src = url;
  });
}

export async function analyzeFile(file: File, bytes: Uint8Array): Promise<FileAnalysis> {
  const declaredExtension = getExtension(file.name);
  const sig = detectFileSignature(bytes, file.name, file.type);
  const extensionMismatch =
    sig.confidence === 'exact' &&
    declaredExtension !== '' &&
    !isExtensionCompatible(declaredExtension, sig.extension);

  const [sha256, { entropy, histogram }] = await Promise.all([
    computeSha256(bytes),
    Promise.resolve(computeEntropyAndHistogram(bytes)),
  ]);

  const textMeta = isLikelyTextBuffer(bytes);
  const issues: DiagnosticIssue[] = [];

  // Filename check
  if (/[*?:"<>|\\]/.test(file.name) || /\s{2,}/.test(file.name)) {
    issues.push({
      id: 'unsafe-filename',
      severity: 'warning',
      code: 'FILENAME_UNSAFE',
      title: 'Unsafe characters or extra spacing in filename',
      detail: 'Filename contains characters restricted by Windows/Unix filesystems or repeated spaces.',
      autoFixable: true,
      fixActionLabel: 'Sanitize filename',
    });
  }

  if (file.size === 0) {
    issues.push({
      id: 'empty-file',
      severity: 'error',
      code: 'EMPTY_PAYLOAD',
      title: 'Zero-byte empty file',
      detail: 'File contains 0 bytes of payload data.',
      autoFixable: false,
    });
  }

  if (extensionMismatch) {
    issues.push({
      id: 'ext-mismatch',
      severity: 'warning',
      code: 'EXTENSION_MISMATCH',
      title: `Extension mismatch (.${declaredExtension} vs ${sig.format})`,
      detail: `File signature identifies ${sig.format} (.${sig.extension}), but filename uses .${declaredExtension}.`,
      autoFixable: true,
      fixActionLabel: `Rename to .${sig.extension}`,
    });
  }

  let width: number | undefined;
  let height: number | undefined;
  let colorInfo: string | undefined;
  let mediaDuration: number | undefined;
  let pdfMetadata: PdfMetadataSummary | undefined;
  let archiveEntries: ArchiveEntrySummary[] | undefined;
  let textPreview: string | undefined;
  let lineEnding: FileAnalysis['lineEnding'] = 'N/A';
  let lineCount = 0;

  // Raster image inspection
  if (sig.category === 'image') {
    if (sig.extension === 'png') {
      const pngInfo = inspectPngHeader(bytes);
      width = pngInfo.width;
      height = pngInfo.height;
      colorInfo = pngInfo.colorInfo;
      if (!pngInfo.hasIend) {
        issues.push({
          id: 'png-no-iend',
          severity: 'error',
          code: 'PNG_TRUNCATED',
          title: 'Missing PNG IEND trailer chunk',
          detail: 'The PNG stream is missing its closing IEND marker and may fail to open in strict decoders.',
          autoFixable: true,
          fixActionLabel: 'Re-encode clean PNG',
        });
      }
      if (pngInfo.trailingBytes > 0) {
        issues.push({
          id: 'png-trailing',
          severity: 'warning',
          code: 'TRAILING_BYTES',
          title: `${pngInfo.trailingBytes} orphaned trailing bytes after IEND`,
          detail: 'Extra data appended past the end of the PNG stream wastes space and triggers parser warnings.',
          autoFixable: true,
          fixActionLabel: 'Strip trailing bytes',
        });
      }
    } else if (sig.extension === 'jpg') {
      const jpgInfo = inspectJpegStructure(bytes);
      if (!jpgInfo.hasEoi) {
        issues.push({
          id: 'jpg-no-eoi',
          severity: 'error',
          code: 'JPEG_TRUNCATED',
          title: 'Missing JPEG EOI (FF D9) marker',
          detail: 'JPEG file lacks its End-Of-Image marker.',
          autoFixable: true,
          fixActionLabel: 'Re-encode clean JPEG',
        });
      }
      if (jpgInfo.trailingBytes > 0) {
        issues.push({
          id: 'jpg-trailing',
          severity: 'warning',
          code: 'TRAILING_BYTES',
          title: `${jpgInfo.trailingBytes} orphaned trailing bytes after EOI`,
          detail: 'Unreferenced trailing bytes found after JPEG FF D9 end marker.',
          autoFixable: true,
          fixActionLabel: 'Strip trailing bytes',
        });
      }
      if (jpgInfo.hasExif) {
        issues.push({
          id: 'jpg-exif',
          severity: 'info',
          code: 'EMBEDDED_EXIF',
          title: 'Embedded EXIF metadata detected',
          detail: 'Contains camera/device EXIF metadata segment that can be stripped during re-encoding.',
          autoFixable: true,
          fixActionLabel: 'Strip EXIF metadata',
        });
      }
    }

    const decoded = await probeImageDimensions(bytes, sig.mimeType);
    if (decoded.width && decoded.height) {
      width = decoded.width;
      height = decoded.height;
    } else if (decoded.decodeFailed && sig.extension !== 'tiff' && sig.extension !== 'heic') {
      issues.push({
        id: 'image-decode-warn',
        severity: 'error',
        code: 'DECODE_ERROR',
        title: 'Browser image decoder could not render stream',
        detail: 'Stream may contain corrupt headers or an unsupported sub-codec.',
        autoFixable: false,
      });
    }
  }

  // Vector SVG inspection
  if (sig.category === 'vector') {
    const svgText = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    textPreview = svgText.slice(0, 6000);
    lineCount = svgText.split(/\r?\n/).length;
    lineEnding = svgText.includes('\r\n') ? (svgText.match(/(?<!\r)\n/) ? 'Mixed' : 'CRLF') : 'LF';

    const wMatch = svgText.match(/\bwidth\s*=\s*["']([\d.]+)/i);
    const hMatch = svgText.match(/\bheight\s*=\s*["']([\d.]+)/i);
    const vbMatch = svgText.match(/\bviewBox\s*=\s*["']([^"']+)["']/i);
    if (wMatch) width = Math.round(parseFloat(wMatch[1]));
    if (hMatch) height = Math.round(parseFloat(hMatch[1]));
    if ((!width || !height) && vbMatch) {
      const parts = vbMatch[1].trim().split(/[\s,]+/).map(Number);
      if (parts.length === 4 && parts.every(Number.isFinite)) {
        width = width || Math.round(parts[2]);
        height = height || Math.round(parts[3]);
      }
    }

    if (!/xmlns\s*=/.test(svgText)) {
      issues.push({
        id: 'svg-missing-xmlns',
        severity: 'warning',
        code: 'SVG_MISSING_XMLNS',
        title: 'Missing SVG XML namespace',
        detail: 'Root <svg> tag is missing xmlns="http://www.w3.org/2000/svg" and may fail standalone rendering.',
        autoFixable: true,
        fixActionLabel: 'Inject SVG xmlns',
      });
    }
    if (!vbMatch) {
      issues.push({
        id: 'svg-missing-viewbox',
        severity: 'warning',
        code: 'SVG_MISSING_VIEWBOX',
        title: 'Missing viewBox attribute',
        detail: 'Without viewBox, responsive scaling and resizing are restricted.',
        autoFixable: true,
        fixActionLabel: 'Compute & add viewBox',
      });
    }
    if (/<script[\s>]/i.test(svgText) || /\son[a-z]+\s*=/i.test(svgText)) {
      issues.push({
        id: 'svg-active-script',
        severity: 'error',
        code: 'SVG_UNSAFE_SCRIPT',
        title: 'Active script or inline event handler inside SVG',
        detail: 'Detected <script> or inline on* attribute inside SVG markup.',
        autoFixable: true,
        fixActionLabel: 'Strip scripts & handlers',
      });
    }
  }

  // PDF inspection
  if (sig.extension === 'pdf') {
    const tailText = new TextDecoder('latin1').decode(bytes.subarray(Math.max(0, bytes.length - 1024)));
    if (!tailText.includes('%%EOF')) {
      issues.push({
        id: 'pdf-missing-eof',
        severity: 'warning',
        code: 'PDF_MISSING_EOF',
        title: 'Missing %%EOF trailer marker',
        detail: 'PDF lacks a standard %%EOF terminator at the end of the file.',
        autoFixable: true,
        fixActionLabel: 'Rebuild PDF structure',
      });
    }
    try {
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const pages = doc.getPages();
      pdfMetadata = {
        title: doc.getTitle() || undefined,
        author: doc.getAuthor() || undefined,
        creator: doc.getCreator() || undefined,
        producer: doc.getProducer() || undefined,
        pageCount: pages.length,
        pageSizes: pages.slice(0, 10).map((p) => {
          const { width: pw, height: ph } = p.getSize();
          return { width: Math.round(pw), height: Math.round(ph) };
        }),
      };
      if (pages.length > 0) {
        const first = pages[0].getSize();
        width = Math.round(first.width);
        height = Math.round(first.height);
      }
    } catch {
      issues.push({
        id: 'pdf-parse-warn',
        severity: 'error',
        code: 'PDF_PARSE_ERROR',
        title: 'Corrupted PDF cross-reference table or encrypted stream',
        detail: 'PDF parser encountered structural errors reading the document catalog.',
        autoFixable: false,
      });
    }
  }

  // ZIP / OOXML inspection
  if (sig.extension === 'zip' || ['docx', 'xlsx', 'pptx', 'jar', 'epub'].includes(sig.extension)) {
    try {
      const entries = unzipSync(bytes);
      archiveEntries = Object.entries(entries)
        .slice(0, 50)
        .map(([name, data]) => ({
          name,
          compressedSize: data.length,
          uncompressedSize: data.length,
        }));
    } catch {
      issues.push({
        id: 'zip-corrupt',
        severity: 'error',
        code: 'ZIP_CENTRAL_DIR_ERROR',
        title: 'Archive central directory or CRC check failed',
        detail: 'Archive appears truncated or contains an unsupported compression method.',
        autoFixable: false,
      });
    }
  }

  // Audio / Video inspection
  if (sig.category === 'audio' || sig.category === 'video') {
    const probed = await probeMediaDuration(bytes, sig.mimeType, sig.category);
    mediaDuration = probed.duration;
    if (probed.width && probed.height) {
      width = probed.width;
      height = probed.height;
    }
  }

  // Text / JSON / CSV inspection
  if (textMeta.isText && sig.category !== 'vector') {
    const rawText = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    textPreview = rawText.slice(0, 8000);
    const lines = rawText.split(/\r\n|\n|\r/);
    lineCount = lines.length;

    const hasCrlf = rawText.includes('\r\n');
    const hasLf = /(^|[^\r])\n/.test(rawText);
    lineEnding = hasCrlf && hasLf ? 'Mixed' : hasCrlf ? 'CRLF' : 'LF';

    if (textMeta.hasBom) {
      issues.push({
        id: 'text-bom',
        severity: 'info',
        code: 'UTF8_BOM',
        title: `Byte Order Mark (${textMeta.encoding}) present`,
        detail: 'BOM prefix can break strict JSON, CSV, and Unix shell parsers.',
        autoFixable: true,
        fixActionLabel: 'Strip BOM',
      });
    }
    if (lineEnding === 'Mixed') {
      issues.push({
        id: 'mixed-eol',
        severity: 'warning',
        code: 'MIXED_LINE_ENDINGS',
        title: 'Inconsistent CRLF and LF line endings',
        detail: 'File mixes Windows CRLF and Unix LF line terminators.',
        autoFixable: true,
        fixActionLabel: 'Normalize to LF',
      });
    }
    if (textMeta.nullByteRatio > 0) {
      issues.push({
        id: 'text-null-bytes',
        severity: 'warning',
        code: 'NULL_BYTES_IN_TEXT',
        title: 'Null bytes detected inside text payload',
        detail: 'Stray 0x00 bytes can truncate strings in C-based parsers.',
        autoFixable: true,
        fixActionLabel: 'Strip null bytes',
      });
    }

    if (sig.extension === 'json') {
      const clean = rawText.replace(/^\uFEFF/, '');
      try {
        JSON.parse(clean);
      } catch (err) {
        issues.push({
          id: 'json-syntax-error',
          severity: 'error',
          code: 'JSON_SYNTAX_ERROR',
          title: 'Invalid JSON syntax',
          detail: err instanceof Error ? err.message : 'Failed to parse JSON payload.',
          autoFixable: true,
          fixActionLabel: 'Repair JSON syntax',
        });
      }
    }

    if (sig.extension === 'csv' || sig.extension === 'tsv') {
      const delim = sig.extension === 'tsv' ? '\t' : ',';
      const nonEmptyLines = lines.filter((l) => l.trim().length > 0);
      if (nonEmptyLines.length > 1) {
        const expectedCols = nonEmptyLines[0].split(delim).length;
        const badRows = nonEmptyLines.slice(1).filter((l) => l.split(delim).length !== expectedCols).length;
        if (badRows > 0) {
          issues.push({
            id: 'csv-jagged-rows',
            severity: 'warning',
            code: 'CSV_JAGGED_ROWS',
            title: `${badRows} row(s) do not match header column count (${expectedCols})`,
            detail: 'Inconsistent delimiter counts across rows can misalign spreadsheet imports.',
            autoFixable: true,
            fixActionLabel: 'Normalize row columns',
          });
        }
      }
    }
  }

  // Trailing null padding check for binary files
  if (!textMeta.isText && bytes.length >= 64) {
    let trailingZeros = 0;
    for (let i = bytes.length - 1; i >= 0 && bytes[i] === 0 && trailingZeros < 4096; i--) {
      trailingZeros++;
    }
    if (trailingZeros >= 64) {
      issues.push({
        id: 'binary-zero-padding',
        severity: 'info',
        code: 'TRAILING_ZERO_PADDING',
        title: `${trailingZeros} trailing zero-padding bytes at EOF`,
        detail: 'Binary ends with a contiguous block of 0x00 padding bytes.',
        autoFixable: true,
        fixActionLabel: 'Trim zero padding',
      });
    }
  }

  const hexHeaderRows = buildHexRows(bytes, 0, 256);
  const tailStart = bytes.length > 384 ? Math.max(256, bytes.length - 128) : bytes.length;
  const hexTailRows = tailStart < bytes.length ? buildHexRows(bytes, tailStart, 128) : [];

  let summaryLine = sig.format;
  if (width && height) {
    summaryLine = `${width} × ${height} px`;
  } else if (pdfMetadata) {
    summaryLine = `${pdfMetadata.pageCount} page${pdfMetadata.pageCount === 1 ? '' : 's'}`;
  } else if (archiveEntries) {
    summaryLine = `${archiveEntries.length} archived item${archiveEntries.length === 1 ? '' : 's'}`;
  } else if (mediaDuration !== undefined) {
    summaryLine = `${mediaDuration}s duration`;
  } else if (textMeta.isText) {
    summaryLine = `${lineCount.toLocaleString()} lines · ${lineEnding}`;
  } else {
    summaryLine = `Entropy ${entropy.toFixed(2)} b/B`;
  }

  return {
    detectedFormat: sig.format,
    detectedExtension: sig.extension,
    declaredExtension,
    extensionMismatch,
    mimeType: sig.mimeType,
    category: sig.category,
    byteSize: bytes.length,
    sha256,
    entropy,
    isText: textMeta.isText,
    encoding: textMeta.encoding,
    hasBom: textMeta.hasBom,
    lineEnding,
    lineCount,
    nullByteRatio: textMeta.nullByteRatio,
    width,
    height,
    colorInfo,
    mediaDuration,
    pdfMetadata,
    archiveEntries,
    textPreview,
    hexHeaderRows,
    hexTailRows,
    byteHistogram: histogram,
    issues,
    summaryLine,
  };
}
