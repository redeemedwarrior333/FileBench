import type { FileCategory } from '../types/filebench';

export interface SignatureMatch {
  format: string;
  extension: string;
  mimeType: string;
  category: FileCategory;
  confidence: 'exact' | 'heuristic';
}

function startsWithBytes(bytes: Uint8Array, sig: number[], offset = 0): boolean {
  if (bytes.length < offset + sig.length) return false;
  for (let i = 0; i < sig.length; i++) {
    if (bytes[offset + i] !== sig[i]) return false;
  }
  return true;
}

function startsWithAscii(bytes: Uint8Array, text: string, offset = 0): boolean {
  if (bytes.length < offset + text.length) return false;
  for (let i = 0; i < text.length; i++) {
    if (bytes[offset + i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

export function getExtension(filename: string): string {
  const base = filename.split('/').pop() || filename;
  const idx = base.lastIndexOf('.');
  if (idx <= 0 || idx === base.length - 1) return '';
  return base.slice(idx + 1).toLowerCase();
}

export function isLikelyTextBuffer(bytes: Uint8Array): {
  isText: boolean;
  hasBom: boolean;
  encoding: string;
  nullByteRatio: number;
} {
  if (bytes.length === 0) {
    return { isText: true, hasBom: false, encoding: 'UTF-8 (Empty)', nullByteRatio: 0 };
  }

  // UTF-8 BOM
  if (startsWithBytes(bytes, [0xef, 0xbb, 0xbf])) {
    return { isText: true, hasBom: true, encoding: 'UTF-8 with BOM', nullByteRatio: 0 };
  }
  // UTF-16 LE BOM
  if (startsWithBytes(bytes, [0xff, 0xfe])) {
    return { isText: true, hasBom: true, encoding: 'UTF-16 LE', nullByteRatio: 0 };
  }
  // UTF-16 BE BOM
  if (startsWithBytes(bytes, [0xfe, 0xff])) {
    return { isText: true, hasBom: true, encoding: 'UTF-16 BE', nullByteRatio: 0 };
  }

  const sampleLen = Math.min(bytes.length, 8192);
  let nullBytes = 0;
  let controlBytes = 0;

  for (let i = 0; i < sampleLen; i++) {
    const b = bytes[i];
    if (b === 0) {
      nullBytes++;
    } else if (b < 0x07 || (b > 0x0d && b < 0x20 && b !== 0x1b)) {
      controlBytes++;
    }
  }

  const nullByteRatio = nullBytes / sampleLen;
  const controlRatio = controlBytes / sampleLen;

  // Allow tiny accidental null byte count if mostly printable, otherwise binary
  if (nullByteRatio > 0.01 || controlRatio > 0.08) {
    return { isText: false, hasBom: false, encoding: 'Binary', nullByteRatio };
  }

  // Validate UTF-8 on sample
  let encoding = 'ASCII / UTF-8';
  try {
    const decoder = new TextDecoder('utf-8', { fatal: true });
    decoder.decode(bytes.subarray(0, sampleLen));
    const hasHighBit = bytes.subarray(0, sampleLen).some((b) => b >= 0x80);
    encoding = hasHighBit ? 'UTF-8' : 'ASCII / UTF-8';
  } catch {
    encoding = 'Latin-1 / Extended ASCII';
  }

  return { isText: true, hasBom: false, encoding, nullByteRatio };
}

function detectOpenXmlSubformat(bytes: Uint8Array, declaredExt: string): SignatureMatch | null {
  // Scan initial bytes for OOXML / JAR / EPUB markers inside ZIP local file headers
  const scanLen = Math.min(bytes.length, 4096);
  let text = '';
  for (let i = 0; i < scanLen; i++) {
    const b = bytes[i];
    text += b >= 32 && b < 127 ? String.fromCharCode(b) : ' ';
  }
  if (text.includes('word/')) {
    return {
      format: 'Word Document (DOCX)',
      extension: 'docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      category: 'document',
      confidence: 'exact',
    };
  }
  if (text.includes('xl/')) {
    return {
      format: 'Excel Workbook (XLSX)',
      extension: 'xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      category: 'document',
      confidence: 'exact',
    };
  }
  if (text.includes('ppt/')) {
    return {
      format: 'PowerPoint Presentation (PPTX)',
      extension: 'pptx',
      mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      category: 'document',
      confidence: 'exact',
    };
  }
  if (text.includes('mimetypeapplication/epub+zip')) {
    return {
      format: 'EPUB E-Book',
      extension: 'epub',
      mimeType: 'application/epub+zip',
      category: 'document',
      confidence: 'exact',
    };
  }
  if (declaredExt === 'jar' || text.includes('META-INF/MANIFEST.MF')) {
    return {
      format: 'Java Archive (JAR)',
      extension: 'jar',
      mimeType: 'application/java-archive',
      category: 'archive',
      confidence: 'exact',
    };
  }
  return null;
}

export function detectFileSignature(
  bytes: Uint8Array,
  filename: string,
  browserMime?: string
): SignatureMatch {
  const declaredExt = getExtension(filename);

  // Images
  if (startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { format: 'PNG Image', extension: 'png', mimeType: 'image/png', category: 'image', confidence: 'exact' };
  }
  if (startsWithBytes(bytes, [0xff, 0xd8, 0xff])) {
    return { format: 'JPEG Image', extension: 'jpg', mimeType: 'image/jpeg', category: 'image', confidence: 'exact' };
  }
  if (startsWithAscii(bytes, 'RIFF', 0) && startsWithAscii(bytes, 'WEBP', 8)) {
    return { format: 'WebP Image', extension: 'webp', mimeType: 'image/webp', category: 'image', confidence: 'exact' };
  }
  if (startsWithAscii(bytes, 'GIF87a') || startsWithAscii(bytes, 'GIF89a')) {
    return { format: 'GIF Image', extension: 'gif', mimeType: 'image/gif', category: 'image', confidence: 'exact' };
  }
  if (startsWithAscii(bytes, 'BM')) {
    return { format: 'BMP Bitmap Image', extension: 'bmp', mimeType: 'image/bmp', category: 'image', confidence: 'exact' };
  }
  if (startsWithBytes(bytes, [0x49, 0x49, 0x2a, 0x00]) || startsWithBytes(bytes, [0x4d, 0x4d, 0x00, 0x2a])) {
    return { format: 'TIFF Image', extension: 'tiff', mimeType: 'image/tiff', category: 'image', confidence: 'exact' };
  }
  if (startsWithBytes(bytes, [0x00, 0x00, 0x01, 0x00])) {
    return { format: 'ICO Icon', extension: 'ico', mimeType: 'image/x-icon', category: 'image', confidence: 'exact' };
  }

  // ISO BMFF (MP4 / MOV / AVIF / HEIC)
  if (startsWithAscii(bytes, 'ftyp', 4)) {
    const brand = String.fromCharCode(bytes[8] || 0, bytes[9] || 0, bytes[10] || 0, bytes[11] || 0);
    if (brand === 'avif' || brand === 'avis') {
      return { format: 'AVIF Image', extension: 'avif', mimeType: 'image/avif', category: 'image', confidence: 'exact' };
    }
    if (brand === 'heic' || brand === 'heix' || brand === 'mif1') {
      return { format: 'HEIC Image', extension: 'heic', mimeType: 'image/heic', category: 'image', confidence: 'exact' };
    }
    if (brand === 'M4A ') {
      return { format: 'M4A Audio', extension: 'm4a', mimeType: 'audio/mp4', category: 'audio', confidence: 'exact' };
    }
    if (brand === 'qt  ') {
      return { format: 'QuickTime Movie (MOV)', extension: 'mov', mimeType: 'video/quicktime', category: 'video', confidence: 'exact' };
    }
    return { format: 'MP4 Video', extension: 'mp4', mimeType: 'video/mp4', category: 'video', confidence: 'exact' };
  }

  // PDF
  if (startsWithAscii(bytes, '%PDF-')) {
    return { format: 'PDF Document', extension: 'pdf', mimeType: 'application/pdf', category: 'document', confidence: 'exact' };
  }

  // Archives
  if (
    startsWithBytes(bytes, [0x50, 0x4b, 0x03, 0x04]) ||
    startsWithBytes(bytes, [0x50, 0x4b, 0x05, 0x06]) ||
    startsWithBytes(bytes, [0x50, 0x4b, 0x07, 0x08])
  ) {
    const sub = detectOpenXmlSubformat(bytes, declaredExt);
    if (sub) return sub;
    return { format: 'ZIP Archive', extension: 'zip', mimeType: 'application/zip', category: 'archive', confidence: 'exact' };
  }
  if (startsWithBytes(bytes, [0x1f, 0x8b, 0x08])) {
    return { format: 'GZIP Compressed File', extension: 'gz', mimeType: 'application/gzip', category: 'archive', confidence: 'exact' };
  }
  if (startsWithBytes(bytes, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])) {
    return { format: '7-Zip Archive', extension: '7z', mimeType: 'application/x-7z-compressed', category: 'archive', confidence: 'exact' };
  }
  if (startsWithAscii(bytes, 'Rar!\x1a\x07')) {
    return { format: 'RAR Archive', extension: 'rar', mimeType: 'application/vnd.rar', category: 'archive', confidence: 'exact' };
  }
  if (startsWithAscii(bytes, 'BZh')) {
    return { format: 'BZip2 Archive', extension: 'bz2', mimeType: 'application/x-bzip2', category: 'archive', confidence: 'exact' };
  }
  if (startsWithBytes(bytes, [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00])) {
    return { format: 'XZ Compressed File', extension: 'xz', mimeType: 'application/x-xz', category: 'archive', confidence: 'exact' };
  }
  if (bytes.length > 265 && startsWithAscii(bytes, 'ustar', 257)) {
    return { format: 'TAR Tape Archive', extension: 'tar', mimeType: 'application/x-tar', category: 'archive', confidence: 'exact' };
  }

  // Audio / Video
  if (startsWithAscii(bytes, 'RIFF', 0) && startsWithAscii(bytes, 'WAVE', 8)) {
    return { format: 'WAV Audio', extension: 'wav', mimeType: 'audio/wav', category: 'audio', confidence: 'exact' };
  }
  if (startsWithAscii(bytes, 'RIFF', 0) && startsWithAscii(bytes, 'AVI ', 8)) {
    return { format: 'AVI Video', extension: 'avi', mimeType: 'video/x-msvideo', category: 'video', confidence: 'exact' };
  }
  if (startsWithAscii(bytes, 'ID3') || startsWithBytes(bytes, [0xff, 0xfb]) || startsWithBytes(bytes, [0xff, 0xf3])) {
    return { format: 'MP3 Audio', extension: 'mp3', mimeType: 'audio/mpeg', category: 'audio', confidence: 'exact' };
  }
  if (startsWithAscii(bytes, 'fLaC')) {
    return { format: 'FLAC Lossless Audio', extension: 'flac', mimeType: 'audio/flac', category: 'audio', confidence: 'exact' };
  }
  if (startsWithAscii(bytes, 'OggS')) {
    return { format: 'Ogg Media Container', extension: 'ogg', mimeType: 'audio/ogg', category: 'audio', confidence: 'exact' };
  }
  if (startsWithBytes(bytes, [0x1a, 0x45, 0xdf, 0xa3])) {
    if (declaredExt === 'mkv') {
      return { format: 'Matroska Video (MKV)', extension: 'mkv', mimeType: 'video/x-matroska', category: 'video', confidence: 'exact' };
    }
    return { format: 'WebM Media', extension: 'webm', mimeType: 'video/webm', category: 'video', confidence: 'exact' };
  }

  // Fonts
  if (startsWithAscii(bytes, 'wOFF')) {
    return { format: 'WOFF Web Font', extension: 'woff', mimeType: 'font/woff', category: 'font', confidence: 'exact' };
  }
  if (startsWithAscii(bytes, 'wOF2')) {
    return { format: 'WOFF2 Web Font', extension: 'woff2', mimeType: 'font/woff2', category: 'font', confidence: 'exact' };
  }
  if (startsWithBytes(bytes, [0x00, 0x01, 0x00, 0x00]) && declaredExt === 'ttf') {
    return { format: 'TrueType Font (TTF)', extension: 'ttf', mimeType: 'font/ttf', category: 'font', confidence: 'exact' };
  }
  if (startsWithAscii(bytes, 'OTTO')) {
    return { format: 'OpenType Font (OTF)', extension: 'otf', mimeType: 'font/otf', category: 'font', confidence: 'exact' };
  }

  // Databases & Executables
  if (startsWithAscii(bytes, 'SQLite format 3\0')) {
    return { format: 'SQLite 3 Database', extension: 'sqlite', mimeType: 'application/vnd.sqlite3', category: 'binary', confidence: 'exact' };
  }
  if (startsWithBytes(bytes, [0x7f, 0x45, 0x4c, 0x46])) {
    return { format: 'ELF Executable / Binary', extension: 'elf', mimeType: 'application/x-elf', category: 'binary', confidence: 'exact' };
  }
  if (startsWithBytes(bytes, [0x4d, 0x5a])) {
    return { format: 'Windows PE Executable / DLL', extension: declaredExt === 'dll' ? 'dll' : 'exe', mimeType: 'application/vnd.microsoft.portable-executable', category: 'binary', confidence: 'exact' };
  }
  if (startsWithBytes(bytes, [0x00, 0x61, 0x73, 0x6d])) {
    return { format: 'WebAssembly Module', extension: 'wasm', mimeType: 'application/wasm', category: 'binary', confidence: 'exact' };
  }

  // Text / Markup / Structured Text heuristics
  const textCheck = isLikelyTextBuffer(bytes);
  if (textCheck.isText) {
    const head = new TextDecoder('utf-8', { fatal: false })
      .decode(bytes.subarray(0, Math.min(bytes.length, 2048)))
      .replace(/^\uFEFF/, '')
      .trimStart();

    if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) {
      return { format: 'SVG Vector Graphic', extension: 'svg', mimeType: 'image/svg+xml', category: 'vector', confidence: 'exact' };
    }
    if (head.toLowerCase().startsWith('<!doctype html') || head.toLowerCase().startsWith('<html')) {
      return { format: 'HTML Document', extension: 'html', mimeType: 'text/html', category: 'text', confidence: 'exact' };
    }
    if (head.startsWith('<?xml')) {
      return { format: 'XML Document', extension: 'xml', mimeType: 'application/xml', category: 'text', confidence: 'exact' };
    }
    if (declaredExt === 'json' || head.startsWith('{') || head.startsWith('[')) {
      if (declaredExt === 'json' || declaredExt === '' || declaredExt === 'txt') {
        try {
          JSON.parse(head);
          return { format: 'JSON Data', extension: 'json', mimeType: 'application/json', category: 'text', confidence: 'heuristic' };
        } catch {
          if (declaredExt === 'json') {
            return { format: 'JSON Data', extension: 'json', mimeType: 'application/json', category: 'text', confidence: 'heuristic' };
          }
        }
      }
    }

    const extMap: Record<string, { format: string; mime: string; cat: FileCategory }> = {
      csv: { format: 'CSV Spreadsheet', mime: 'text/csv', cat: 'text' },
      tsv: { format: 'TSV Spreadsheet', mime: 'text/tab-separated-values', cat: 'text' },
      md: { format: 'Markdown Document', mime: 'text/markdown', cat: 'text' },
      markdown: { format: 'Markdown Document', mime: 'text/markdown', cat: 'text' },
      txt: { format: 'Plain Text', mime: 'text/plain', cat: 'text' },
      log: { format: 'Log File', mime: 'text/plain', cat: 'text' },
      css: { format: 'CSS Stylesheet', mime: 'text/css', cat: 'text' },
      js: { format: 'JavaScript Source', mime: 'application/javascript', cat: 'text' },
      mjs: { format: 'JavaScript Module', mime: 'application/javascript', cat: 'text' },
      ts: { format: 'TypeScript Source', mime: 'text/typescript', cat: 'text' },
      tsx: { format: 'TypeScript JSX', mime: 'text/typescript', cat: 'text' },
      jsx: { format: 'JavaScript JSX', mime: 'text/javascript', cat: 'text' },
      py: { format: 'Python Script', mime: 'text/x-python', cat: 'text' },
      yaml: { format: 'YAML Config', mime: 'application/yaml', cat: 'text' },
      yml: { format: 'YAML Config', mime: 'application/yaml', cat: 'text' },
      sql: { format: 'SQL Script', mime: 'application/sql', cat: 'text' },
      env: { format: 'Environment Config', mime: 'text/plain', cat: 'text' },
      svg: { format: 'SVG Vector Graphic', mime: 'image/svg+xml', cat: 'vector' },
    };

    if (declaredExt && extMap[declaredExt]) {
      const m = extMap[declaredExt];
      return { format: m.format, extension: declaredExt, mimeType: m.mime, category: m.cat, confidence: 'heuristic' };
    }

    return {
      format: 'Plain Text / UTF-8',
      extension: declaredExt || 'txt',
      mimeType: browserMime || 'text/plain',
      category: 'text',
      confidence: 'heuristic',
    };
  }

  return {
    format: declaredExt ? `${declaredExt.toUpperCase()} Binary` : 'Raw Binary Data',
    extension: declaredExt || 'bin',
    mimeType: browserMime || 'application/octet-stream',
    category: 'binary',
    confidence: 'heuristic',
  };
}

export function isExtensionCompatible(declaredExt: string, detectedExt: string): boolean {
  if (!declaredExt) return false;
  if (declaredExt === detectedExt) return true;
  const aliases: Record<string, string[]> = {
    jpg: ['jpeg', 'jpe', 'jfif'],
    tiff: ['tif'],
    html: ['htm'],
    yaml: ['yml'],
    zip: ['docx', 'xlsx', 'pptx', 'epub', 'jar', 'apk', 'odt', 'ods'],
    mp4: ['m4v'],
    ogg: ['oga', 'ogv'],
  };
  const list = aliases[detectedExt] || [];
  return list.includes(declaredExt);
}
