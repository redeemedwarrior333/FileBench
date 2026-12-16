import { PDFDocument } from 'pdf-lib';
import type { FileAnalysis, ResizeOptions, SplitPart } from '../types/filebench';
import { decodeImageFromBytes, renderCanvasToBytes } from './canvasUtils';
import { replaceExtension } from './fixer';

export interface ResizeResult {
  bytes: Uint8Array;
  fileName: string;
  mimeType: string;
  width?: number;
  height?: number;
  appliedTransforms: string[];
  splitParts?: SplitPart[];
}

function getOutputImageMime(
  currentMime: string,
  pref: ResizeOptions['outputImageFormat']
): { mime: string; ext?: string } {
  if (pref !== 'original') {
    const ext = pref === 'image/webp' ? 'webp' : pref === 'image/jpeg' ? 'jpg' : 'png';
    return { mime: pref, ext };
  }
  if (currentMime === 'image/png' || currentMime === 'image/jpeg' || currentMime === 'image/webp') {
    return { mime: currentMime };
  }
  return { mime: 'image/png', ext: 'png' };
}

function resizeSvgDimensions(
  svgText: string,
  options: ResizeOptions,
  origWidth?: number,
  origHeight?: number
): { text: string; width: number; height: number } | null {
  const baseW = origWidth || 512;
  const baseH = origHeight || 512;
  let nextW = baseW;
  let nextH = baseH;

  if (options.mode === 'scale') {
    const f = Math.max(0.05, options.scalePercent / 100);
    nextW = Math.max(1, Math.round(baseW * f));
    nextH = Math.max(1, Math.round(baseH * f));
  } else if (options.mode === 'fit') {
    const ratio = Math.min(options.width / baseW, options.height / baseH);
    nextW = Math.max(1, Math.round(baseW * ratio));
    nextH = Math.max(1, Math.round(baseH * ratio));
  } else if (options.mode === 'exact' || options.mode === 'cover') {
    nextW = Math.max(1, options.width);
    nextH = Math.max(1, options.height);
  } else {
    return null;
  }

  let updated = svgText;
  if (!/\bviewBox\s*=/i.test(updated)) {
    updated = updated.replace(/<svg\b/i, `<svg viewBox="0 0 ${baseW} ${baseH}"`);
  }
  if (/\bwidth\s*=\s*["'][^"']*["']/i.test(updated)) {
    updated = updated.replace(/\bwidth\s*=\s*["'][^"']*["']/i, `width="${nextW}"`);
  } else {
    updated = updated.replace(/<svg\b/i, `<svg width="${nextW}"`);
  }
  if (/\bheight\s*=\s*["'][^"']*["']/i.test(updated)) {
    updated = updated.replace(/\bheight\s*=\s*["'][^"']*["']/i, `height="${nextH}"`);
  } else {
    updated = updated.replace(/<svg\b/i, `<svg height="${nextH}"`);
  }

  return { text: updated, width: nextW, height: nextH };
}

export async function resizeFile(
  bytes: Uint8Array,
  fileName: string,
  mimeType: string,
  analysis: FileAnalysis,
  options: ResizeOptions,
  imageQuality: number
): Promise<ResizeResult> {
  let currentBytes = bytes;
  let currentName = fileName;
  let currentMime = mimeType;
  let width = analysis.width;
  let height = analysis.height;
  const appliedTransforms: string[] = [];
  let splitParts: SplitPart[] | undefined;

  // 1. Raster Images
  if (analysis.category === 'image') {
    try {
      const img = await decodeImageFromBytes(currentBytes, currentMime);
      const srcW = img.naturalWidth;
      const srcH = img.naturalHeight;
      const target = getOutputImageMime(currentMime, options.outputImageFormat);
      const qualityRatio = Math.min(1, Math.max(0.1, imageQuality / 100));

      if (options.mode === 'target-bytes') {
        const maxBytes = Math.max(5, options.targetMaxKb) * 1024;
        const formatMime =
          options.outputImageFormat !== 'original'
            ? target.mime
            : currentMime === 'image/png'
            ? 'image/webp'
            : target.mime;
        const formatExt =
          formatMime === 'image/webp' ? 'webp' : formatMime === 'image/jpeg' ? 'jpg' : 'png';

        let scale = 1.0;
        let q = 0.86;
        let bestBytes = await renderCanvasToBytes(img, srcW, srcH, formatMime, q, options.smoothing);
        let bestW = srcW;
        let bestH = srcH;

        for (let iter = 0; iter < 8 && bestBytes.length > maxBytes; iter++) {
          if (q > 0.42 && formatMime !== 'image/png') {
            q = Math.max(0.35, q - 0.16);
          } else {
            scale = scale * 0.78;
          }
          bestW = Math.max(16, Math.round(srcW * scale));
          bestH = Math.max(16, Math.round(srcH * scale));
          bestBytes = await renderCanvasToBytes(
            img,
            bestW,
            bestH,
            formatMime,
            q,
            options.smoothing
          );
        }

        currentBytes = bestBytes;
        width = bestW;
        height = bestH;
        currentMime = formatMime;
        currentName = replaceExtension(currentName, formatExt);
        appliedTransforms.push(
          `Resized to ${bestW}×${bestH} (${Math.round(bestBytes.length / 1024)} KB target)`
        );
      } else if (options.mode !== 'keep' || options.outputImageFormat !== 'original') {
        let dstW = srcW;
        let dstH = srcH;
        let cropCover = false;

        if (options.mode === 'scale') {
          const factor = Math.max(0.05, options.scalePercent / 100);
          dstW = Math.max(1, Math.round(srcW * factor));
          dstH = Math.max(1, Math.round(srcH * factor));
        } else if (options.mode === 'fit') {
          const ratio = Math.min(options.width / srcW, options.height / srcH);
          dstW = Math.max(1, Math.round(srcW * ratio));
          dstH = Math.max(1, Math.round(srcH * ratio));
        } else if (options.mode === 'exact') {
          dstW = Math.max(1, options.width);
          dstH = Math.max(1, options.height);
        } else if (options.mode === 'cover') {
          dstW = Math.max(1, options.width);
          dstH = Math.max(1, options.height);
          cropCover = true;
        }

        currentBytes = await renderCanvasToBytes(
          img,
          dstW,
          dstH,
          target.mime,
          qualityRatio,
          options.smoothing,
          cropCover
        );
        width = dstW;
        height = dstH;
        currentMime = target.mime;
        if (target.ext) {
          currentName = replaceExtension(currentName, target.ext);
        }
        if (options.mode !== 'keep') {
          appliedTransforms.push(`Resized ${srcW}×${srcH} → ${dstW}×${dstH} px`);
        }
        if (options.outputImageFormat !== 'original') {
          appliedTransforms.push(`Converted format to ${target.ext?.toUpperCase()}`);
        }
      }
    } catch {
      // Leave image untouched if non-browser-decodable (e.g. TIFF/HEIC)
    }
  }

  // 2. Vector SVG resizing
  if (analysis.category === 'vector' && options.mode !== 'keep') {
    const svgText = new TextDecoder('utf-8', { fatal: false }).decode(currentBytes);
    const resized = resizeSvgDimensions(svgText, options, analysis.width, analysis.height);
    if (resized) {
      currentBytes = new TextEncoder().encode(resized.text);
      width = resized.width;
      height = resized.height;
      appliedTransforms.push(`Scaled SVG canvas to ${resized.width}×${resized.height}`);
    }
  }

  // 3. PDF page resizing
  if (analysis.detectedExtension === 'pdf' && options.pdfMode !== 'keep') {
    try {
      const doc = await PDFDocument.load(currentBytes, { ignoreEncryption: true });
      const pages = doc.getPages();
      for (const page of pages) {
        const { width: pw, height: ph } = page.getSize();
        if (options.pdfMode === 'scale') {
          const f = Math.max(0.1, options.pdfScalePercent / 100);
          page.scale(f, f);
          page.setSize(pw * f, ph * f);
        } else {
          const targetW = options.pdfMode === 'a4' ? 595.28 : 612;
          const targetH = options.pdfMode === 'a4' ? 841.89 : 792;
          const scaleFactor = Math.min(targetW / pw, targetH / ph);
          page.scale(scaleFactor, scaleFactor);
          page.setSize(targetW, targetH);
        }
      }
      const saved = await doc.save({ useObjectStreams: true });
      currentBytes = new Uint8Array(saved);
      if (pages.length > 0) {
        const s = pages[0].getSize();
        width = Math.round(s.width);
        height = Math.round(s.height);
      }
      appliedTransforms.push(
        options.pdfMode === 'scale'
          ? `Scaled ${pages.length} PDF page(s) by ${options.pdfScalePercent}%`
          : `Normalized ${pages.length} PDF page(s) to ${options.pdfMode.toUpperCase()}`
      );
    } catch {
      // Skip if PDF is locked
    }
  }

  // 4. Text / Log line budget cap
  if (analysis.isText && analysis.category !== 'vector' && options.textMaxLines > 0) {
    const text = new TextDecoder('utf-8', { fatal: false }).decode(currentBytes);
    const lines = text.split('\n');
    if (lines.length > options.textMaxLines) {
      const sliced = lines.slice(0, options.textMaxLines).join('\n') + '\n';
      currentBytes = new TextEncoder().encode(sliced);
      appliedTransforms.push(`Trimmed text to ${options.textMaxLines.toLocaleString()} lines`);
    }
  }

  // 5. Universal Target-Byte Cap / File Splitter for ANY file type
  if (options.splitLargeFiles && options.splitChunkMb > 0) {
    const chunkBytes = Math.max(64 * 1024, Math.round(options.splitChunkMb * 1024 * 1024));
    if (currentBytes.length > chunkBytes) {
      const parts: SplitPart[] = [];
      const totalParts = Math.ceil(currentBytes.length / chunkBytes);
      for (let i = 0; i < totalParts; i++) {
        const slice = currentBytes.slice(i * chunkBytes, (i + 1) * chunkBytes);
        const partNum = String(i + 1).padStart(3, '0');
        parts.push({
          name: `${currentName}.part${partNum}`,
          bytes: slice,
          size: slice.length,
        });
      }
      splitParts = parts;
      appliedTransforms.push(
        `Split into ${parts.length} parts (≤ ${options.splitChunkMb} MB each)`
      );
    }
  }

  return {
    bytes: currentBytes,
    fileName: currentName,
    mimeType: currentMime,
    width,
    height,
    appliedTransforms,
    splitParts,
  };
}
