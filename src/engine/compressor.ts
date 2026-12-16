import { gzipSync, zipSync } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import type { CompressOptions, FileAnalysis } from '../types/filebench';
import { decodeImageFromBytes, renderCanvasToBytes } from './canvasUtils';
import { replaceExtension } from './fixer';

export interface CompressResult {
  bytes: Uint8Array;
  fileName: string;
  mimeType: string;
  appliedTransforms: string[];
}

function minifyStructuredText(ext: string, input: string): string | null {
  if (ext === 'json') {
    try {
      return JSON.stringify(JSON.parse(input));
    } catch {
      return null;
    }
  }
  if (ext === 'svg' || ext === 'xml' || ext === 'html') {
    return input
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/>\s+</g, '><')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }
  if (ext === 'css') {
    return input
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\s*([{}:;,])\s*/g, '$1')
      .replace(/;}/g, '}')
      .trim();
  }
  return null;
}

export async function compressFile(
  bytes: Uint8Array,
  fileName: string,
  mimeType: string,
  analysis: FileAnalysis,
  options: CompressOptions
): Promise<CompressResult> {
  if (options.strategy === 'none') {
    return { bytes, fileName, mimeType, appliedTransforms: [] };
  }

  let currentBytes = bytes;
  let currentName = fileName;
  let currentMime = mimeType;
  const appliedTransforms: string[] = [];
  const level = Math.min(9, Math.max(1, Math.round(options.zipLevel))) as
    | 1
    | 2
    | 3
    | 4
    | 5
    | 6
    | 7
    | 8
    | 9;

  // Explicit GZIP wrap for any file
  if (options.strategy === 'gzip') {
    const gz = gzipSync(currentBytes, { level });
    if (!options.keepSmallerOnly || gz.length < currentBytes.length) {
      currentBytes = gz;
      currentName = `${currentName}.gz`;
      currentMime = 'application/gzip';
      appliedTransforms.push(`GZIP compressed (level ${level})`);
    }
    return { bytes: currentBytes, fileName: currentName, mimeType: currentMime, appliedTransforms };
  }

  // Explicit individual ZIP wrap for any file
  if (options.strategy === 'zip-individual') {
    const zipped = zipSync({ [currentName]: currentBytes }, { level });
    if (!options.keepSmallerOnly || zipped.length < currentBytes.length) {
      currentBytes = zipped;
      currentName = `${currentName}.zip`;
      currentMime = 'application/zip';
      appliedTransforms.push(`ZIP archived (level ${level})`);
    }
    return { bytes: currentBytes, fileName: currentName, mimeType: currentMime, appliedTransforms };
  }

  // Auto or Native Re-encode / Minify
  if (analysis.category === 'image') {
    try {
      const img = await decodeImageFromBytes(currentBytes, currentMime);
      const q = Math.min(1, Math.max(0.1, options.imageQuality / 100));
      const targetMime =
        currentMime === 'image/png' && options.imageQuality < 95
          ? 'image/webp'
          : currentMime === 'image/bmp'
          ? 'image/webp'
          : currentMime;

      const encoded = await renderCanvasToBytes(
        img,
        img.naturalWidth,
        img.naturalHeight,
        targetMime,
        q,
        'high'
      );

      if (!options.keepSmallerOnly || encoded.length < currentBytes.length) {
        currentBytes = encoded;
        if (targetMime !== currentMime) {
          const ext = targetMime === 'image/webp' ? 'webp' : 'jpg';
          currentName = replaceExtension(currentName, ext);
          currentMime = targetMime;
          appliedTransforms.push(`Re-encoded to ${ext.toUpperCase()} at ${options.imageQuality}% quality`);
        } else {
          appliedTransforms.push(`Compressed image at ${options.imageQuality}% quality`);
        }
      }
    } catch {
      // Fallback to lossless gzip if image couldn't decode in canvas
      if (options.strategy === 'auto') {
        const gz = gzipSync(currentBytes, { level });
        if (gz.length < currentBytes.length) {
          currentBytes = gz;
          currentName = `${currentName}.gz`;
          currentMime = 'application/gzip';
          appliedTransforms.push(`GZIP compressed (level ${level})`);
        }
      }
    }
    return { bytes: currentBytes, fileName: currentName, mimeType: currentMime, appliedTransforms };
  }

  if (analysis.detectedExtension === 'pdf' && options.compactPdfStreams) {
    try {
      const doc = await PDFDocument.load(currentBytes, { ignoreEncryption: true });
      const compacted = new Uint8Array(await doc.save({ useObjectStreams: true }));
      if (!options.keepSmallerOnly || compacted.length < currentBytes.length) {
        currentBytes = compacted;
        appliedTransforms.push('Compacted PDF object streams');
        return { bytes: currentBytes, fileName: currentName, mimeType: currentMime, appliedTransforms };
      }
    } catch {
      // Fall through to GZIP if auto
    }
  }

  if (analysis.isText && options.minifyTextFormats) {
    const text = new TextDecoder('utf-8', { fatal: false }).decode(currentBytes);
    const minified = minifyStructuredText(analysis.detectedExtension, text);
    if (minified && minified.length < text.length) {
      currentBytes = new TextEncoder().encode(minified);
      appliedTransforms.push(`Minified ${analysis.detectedExtension.toUpperCase()} payload`);
      return { bytes: currentBytes, fileName: currentName, mimeType: currentMime, appliedTransforms };
    }
  }

  // For any remaining file type (logs, CSV, binaries, WAV, SQLite, unknown .dat) in Auto mode -> GZIP
  if (options.strategy === 'auto') {
    const gz = gzipSync(currentBytes, { level });
    if (!options.keepSmallerOnly || gz.length < currentBytes.length) {
      currentBytes = gz;
      currentName = `${currentName}.gz`;
      currentMime = 'application/gzip';
      appliedTransforms.push(`GZIP compressed (level ${level})`);
    } else {
      appliedTransforms.push('Kept original (already maximally compressed)');
    }
  }

  return { bytes: currentBytes, fileName: currentName, mimeType: currentMime, appliedTransforms };
}
