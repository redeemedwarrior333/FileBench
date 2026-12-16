import { PDFDocument } from 'pdf-lib';
import type { FileAnalysis, FixOptions } from '../types/filebench';
import { decodeImageFromBytes, renderCanvasToBytes } from './canvasUtils';

export interface FixResult {
  bytes: Uint8Array;
  fileName: string;
  mimeType: string;
  appliedFixes: string[];
  textDiffPreview?: { before: string; after: string };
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

export function sanitizeFilenameStr(name: string): string {
  const cleaned = name
    .replace(/[*?:"<>|\\\/]+/g, '_')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned || 'repaired_file';
}

export function replaceExtension(filename: string, newExt: string): string {
  const dot = filename.lastIndexOf('.');
  if (dot <= 0) return `${filename}.${newExt}`;
  return `${filename.slice(0, dot)}.${newExt}`;
}

function repairLooseJson(input: string): { output: string; repaired: boolean; notes: string[] } {
  const notes: string[] = [];
  let text = input;

  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
    notes.push('Stripped UTF-8 BOM');
  }

  // Strip // line comments and /* */ block comments outside strings
  let out = '';
  let inString = false;
  let quoteChar = '"';
  let escaped = false;
  let strippedComments = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inString) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === quoteChar) {
        inString = false;
      }
      continue;
    }

    if (ch === '"' || ch === "'") {
      inString = true;
      quoteChar = ch;
      out += ch;
      continue;
    }

    if (ch === '/' && next === '/') {
      strippedComments = true;
      while (i < text.length && text[i] !== '\n') i++;
      out += '\n';
      continue;
    }

    if (ch === '/' && next === '*') {
      strippedComments = true;
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i++;
      i++;
      continue;
    }

    out += ch;
  }

  if (strippedComments) notes.push('Removed JS-style comments');

  // Remove trailing commas before } or ]
  const withoutTrailing = out.replace(/,\s*([}\]])/g, '$1');
  if (withoutTrailing !== out) {
    out = withoutTrailing;
    notes.push('Removed trailing commas');
  }

  // Convert unquoted object keys (simple identifiers) -> "key":
  const quotedKeys = out.replace(/([{,]\s*)([a-zA-Z_$][a-zA-Z0-9_$]*)(\s*:)/g, '$1"$2"$3');
  if (quotedKeys !== out) {
    out = quotedKeys;
    notes.push('Quoted unquoted object keys');
  }

  // Convert single-quoted string tokens when safe
  const doubleQuoted = out.replace(/'([^'\\]*(?:\\.[^'\\]*)*)'/g, (_, inner) => {
    const safeInner = inner.replace(/"/g, '\\"');
    return `"${safeInner}"`;
  });
  if (doubleQuoted !== out) {
    out = doubleQuoted;
    notes.push('Converted single quotes to JSON double quotes');
  }

  // Balance unclosed { and [
  const stack: string[] = [];
  let inStr = false;
  let esc = false;
  for (let i = 0; i < out.length; i++) {
    const c = out[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '{') stack.push('}');
    else if (c === '[') stack.push(']');
    else if ((c === '}' || c === ']') && stack[stack.length - 1] === c) stack.pop();
  }
  if (stack.length > 0) {
    out = out.trimEnd() + stack.reverse().join('');
    notes.push(`Closed ${stack.length} unclosed delimiter(s)`);
  }

  try {
    const parsed = JSON.parse(out);
    const formatted = JSON.stringify(parsed, null, 2) + '\n';
    return { output: formatted, repaired: notes.length > 0 || formatted !== input, notes };
  } catch {
    return { output: out, repaired: notes.length > 0, notes };
  }
}

function repairCsvText(input: string, delimiter: string): { output: string; notes: string[] } {
  const notes: string[] = [];
  let text = input;
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
    notes.push('Stripped UTF-8 BOM');
  }
  if (text.includes('\r\n')) {
    text = text.replace(/\r\n/g, '\n');
    notes.push('Normalized CRLF line endings to LF');
  }

  const lines = text.split('\n').filter((l, idx, arr) => !(idx === arr.length - 1 && l === ''));
  if (lines.length === 0) return { output: text, notes };

  const headerCols = lines[0].split(delimiter).length;
  let paddedRows = 0;
  const fixedLines = lines.map((line, i) => {
    if (i === 0) return line;
    const cols = line.split(delimiter);
    if (cols.length < headerCols) {
      paddedRows++;
      return [...cols, ...new Array(headerCols - cols.length).fill('')].join(delimiter);
    }
    return line;
  });

  if (paddedRows > 0) {
    notes.push(`Padded ${paddedRows} short row(s) to ${headerCols} columns`);
  }

  return { output: fixedLines.join('\n') + '\n', notes };
}

function repairSvgText(input: string): { output: string; notes: string[] } {
  const notes: string[] = [];
  let svg = input.replace(/^\uFEFF/, '');

  // Strip <script> tags
  const noScripts = svg.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
  if (noScripts !== svg) {
    svg = noScripts;
    notes.push('Removed embedded <script> tags');
  }

  // Strip inline on* handlers
  const noHandlers = svg.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  if (noHandlers !== svg) {
    svg = noHandlers;
    notes.push('Removed inline event handler attributes');
  }

  // Ensure xmlns
  if (!/xmlns\s*=\s*["']http:\/\/www\.w3\.org\/2000\/svg["']/i.test(svg)) {
    svg = svg.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
    notes.push('Added missing SVG xmlns attribute');
  }

  // Ensure viewBox if width & height exist
  if (!/\bviewBox\s*=/i.test(svg)) {
    const wMatch = svg.match(/\bwidth\s*=\s*["']([\d.]+)/i);
    const hMatch = svg.match(/\bheight\s*=\s*["']([\d.]+)/i);
    const w = wMatch ? parseFloat(wMatch[1]) : 512;
    const h = hMatch ? parseFloat(hMatch[1]) : 512;
    svg = svg.replace(/<svg\b/i, `<svg viewBox="0 0 ${w} ${h}"`);
    notes.push(`Added viewBox="0 0 ${w} ${h}"`);
  }

  return { output: svg, notes };
}

export async function fixFile(
  bytes: Uint8Array,
  fileName: string,
  analysis: FileAnalysis,
  options: FixOptions
): Promise<FixResult> {
  let currentBytes = bytes;
  let currentName = fileName;
  let currentMime = analysis.mimeType;
  const appliedFixes: string[] = [];
  let textDiffPreview: { before: string; after: string } | undefined;

  if (options.sanitizeFilename) {
    const sanitized = sanitizeFilenameStr(currentName);
    if (sanitized !== currentName) {
      currentName = sanitized;
      appliedFixes.push('Sanitized filename characters');
    }
  }

  if (options.fixExtensionMismatch && analysis.extensionMismatch) {
    currentName = replaceExtension(currentName, analysis.detectedExtension);
    appliedFixes.push(`Corrected file extension to .${analysis.detectedExtension}`);
  }

  // Raster image fixes
  if (analysis.category === 'image') {
    if (options.stripTrailingGarbage) {
      if (analysis.detectedExtension === 'png') {
        const iendIdx = findSequence(currentBytes, [0x49, 0x45, 0x4e, 0x44], true);
        if (iendIdx !== -1 && iendIdx + 8 < currentBytes.length) {
          const trimmed = currentBytes.length - (iendIdx + 8);
          currentBytes = currentBytes.slice(0, iendIdx + 8);
          appliedFixes.push(`Stripped ${trimmed} trailing bytes past PNG IEND`);
        }
      } else if (analysis.detectedExtension === 'jpg') {
        const eoiIdx = findSequence(currentBytes, [0xff, 0xd9], true);
        if (eoiIdx !== -1 && eoiIdx + 2 < currentBytes.length) {
          const trimmed = currentBytes.length - (eoiIdx + 2);
          currentBytes = currentBytes.slice(0, eoiIdx + 2);
          appliedFixes.push(`Stripped ${trimmed} trailing bytes past JPEG EOI`);
        }
      }
    }

    const needsImageRebuild =
      options.repairImages &&
      analysis.issues.some((i) =>
        ['PNG_TRUNCATED', 'JPEG_TRUNCATED', 'EMBEDDED_EXIF'].includes(i.code)
      );

    if (needsImageRebuild) {
      try {
        const img = await decodeImageFromBytes(currentBytes, analysis.mimeType);
        const targetMime =
          analysis.detectedExtension === 'png'
            ? 'image/png'
            : analysis.detectedExtension === 'webp'
            ? 'image/webp'
            : 'image/jpeg';
        currentBytes = await renderCanvasToBytes(
          img,
          img.naturalWidth,
          img.naturalHeight,
          targetMime,
          0.92,
          'high'
        );
        currentMime = targetMime;
        appliedFixes.push('Re-encoded clean image container & stripped EXIF');
      } catch {
        // Leave bytes intact if browser could not decode
      }
    }
  }

  // SVG vector fixes
  if (analysis.category === 'vector' && options.sanitizeSvg) {
    const before = new TextDecoder('utf-8', { fatal: false }).decode(currentBytes);
    const repaired = repairSvgText(before);
    if (repaired.notes.length > 0) {
      currentBytes = new TextEncoder().encode(repaired.output);
      appliedFixes.push(...repaired.notes);
      textDiffPreview = {
        before: before.slice(0, 2000),
        after: repaired.output.slice(0, 2000),
      };
    }
  }

  // Text / JSON / CSV fixes
  if (analysis.isText && analysis.category !== 'vector') {
    const before = new TextDecoder('utf-8', { fatal: false }).decode(currentBytes);
    let working = before;

    if (options.stripBomAndNulls) {
      if (working.charCodeAt(0) === 0xfeff) {
        working = working.slice(1);
        appliedFixes.push('Stripped UTF-8 BOM');
      }
      if (working.includes('\0')) {
        working = working.replace(/\0/g, '');
        appliedFixes.push('Removed stray null bytes');
      }
    }

    if (analysis.detectedExtension === 'json' && options.repairJson) {
      const res = repairLooseJson(working);
      if (res.repaired) {
        working = res.output;
        appliedFixes.push(...res.notes);
      }
    } else if (
      (analysis.detectedExtension === 'csv' || analysis.detectedExtension === 'tsv') &&
      options.repairCsv
    ) {
      const delim = analysis.detectedExtension === 'tsv' ? '\t' : ',';
      const res = repairCsvText(working, delim);
      if (res.notes.length > 0) {
        working = res.output;
        appliedFixes.push(...res.notes);
      }
    } else if (options.normalizeTextLineEndings) {
      if (working.includes('\r\n') || working.includes('\r')) {
        working = working.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
        appliedFixes.push('Normalized line endings to LF');
      }
    }

    if (working !== before) {
      currentBytes = new TextEncoder().encode(working);
      textDiffPreview = {
        before: before.slice(0, 2000),
        after: working.slice(0, 2000),
      };
    }
  }

  // PDF structural rebuild
  if (analysis.detectedExtension === 'pdf' && options.rebuildPdf) {
    const hasPdfIssue = analysis.issues.some((i) => i.code === 'PDF_MISSING_EOF');
    if (hasPdfIssue) {
      try {
        const doc = await PDFDocument.load(currentBytes, { ignoreEncryption: true });
        const rebuilt = await doc.save({ useObjectStreams: true });
        currentBytes = new Uint8Array(rebuilt);
        appliedFixes.push('Rebuilt PDF cross-reference table & %%EOF trailer');
      } catch {
        // Ignore if encrypted/unrecoverable
      }
    }
  }

  // Binary zero-padding strip
  if (!analysis.isText && options.stripTrailingZeroPadding) {
    let end = currentBytes.length;
    while (end > 0 && currentBytes[end - 1] === 0) {
      end--;
    }
    const stripped = currentBytes.length - end;
    if (stripped >= 64) {
      currentBytes = currentBytes.slice(0, end);
      appliedFixes.push(`Trimmed ${stripped} trailing 0x00 padding bytes`);
    }
  }

  return {
    bytes: currentBytes,
    fileName: currentName,
    mimeType: currentMime,
    appliedFixes,
    textDiffPreview,
  };
}
