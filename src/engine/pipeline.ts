import { zipSync } from 'fflate';
import type { BatchFileItem, PipelineConfig, ProcessedOutput } from '../types/filebench';
import { compressFile } from './compressor';
import { fixFile } from './fixer';
import { resizeFile } from './resizer';

export const DEFAULT_PIPELINE_CONFIG: PipelineConfig = {
  enableFix: true,
  enableResize: false,
  enableCompress: true,
  fix: {
    fixExtensionMismatch: true,
    sanitizeFilename: true,
    repairImages: true,
    stripTrailingGarbage: true,
    repairJson: true,
    repairCsv: true,
    normalizeTextLineEndings: true,
    stripBomAndNulls: true,
    sanitizeSvg: true,
    rebuildPdf: true,
    stripTrailingZeroPadding: true,
  },
  resize: {
    mode: 'fit',
    width: 1600,
    height: 1600,
    scalePercent: 50,
    targetMaxKb: 250,
    smoothing: 'high',
    outputImageFormat: 'original',
    pdfMode: 'keep',
    pdfScalePercent: 80,
    textMaxLines: 0,
    splitLargeFiles: false,
    splitChunkMb: 10,
  },
  compress: {
    strategy: 'auto',
    imageQuality: 82,
    zipLevel: 6,
    keepSmallerOnly: true,
    minifyTextFormats: true,
    compactPdfStreams: true,
  },
  packageBatchAsZip: false,
};

export async function runPipelineForItem(
  item: BatchFileItem,
  config: PipelineConfig
): Promise<ProcessedOutput> {
  const start = performance.now();
  if (!item.analysis) {
    throw new Error('File analysis must complete before processing.');
  }

  let currentBytes = item.originalBytes;
  let currentName = item.originalFile.name;
  let currentMime = item.analysis.mimeType;
  let width = item.analysis.width;
  let height = item.analysis.height;
  const appliedFixes: string[] = [];
  const appliedTransforms: string[] = [];
  let textDiffPreview: { before: string; after: string } | undefined;
  let splitParts: ProcessedOutput['splitParts'];

  if (config.enableFix) {
    const fixed = await fixFile(currentBytes, currentName, item.analysis, config.fix);
    currentBytes = fixed.bytes;
    currentName = fixed.fileName;
    currentMime = fixed.mimeType;
    appliedFixes.push(...fixed.appliedFixes);
    textDiffPreview = fixed.textDiffPreview;
  }

  if (config.enableResize) {
    const resized = await resizeFile(
      currentBytes,
      currentName,
      currentMime,
      item.analysis,
      config.resize,
      config.compress.imageQuality
    );
    currentBytes = resized.bytes;
    currentName = resized.fileName;
    currentMime = resized.mimeType;
    if (resized.width) width = resized.width;
    if (resized.height) height = resized.height;
    appliedTransforms.push(...resized.appliedTransforms);
    splitParts = resized.splitParts;
  }

  if (config.enableCompress && !splitParts) {
    const compressed = await compressFile(
      currentBytes,
      currentName,
      currentMime,
      item.analysis,
      config.compress
    );
    currentBytes = compressed.bytes;
    currentName = compressed.fileName;
    currentMime = compressed.mimeType;
    appliedTransforms.push(...compressed.appliedTransforms);
  }

  const copy = new Uint8Array(currentBytes.byteLength);
  copy.set(currentBytes);
  const blobUrl = URL.createObjectURL(new Blob([copy], { type: currentMime }));

  return {
    fileName: currentName,
    mimeType: currentMime,
    bytes: currentBytes,
    size: currentBytes.length,
    blobUrl,
    width,
    height,
    appliedFixes,
    appliedTransforms,
    textDiffPreview,
    splitParts,
    durationMs: Math.max(1, Math.round(performance.now() - start)),
  };
}

export function buildBatchZipArchive(
  items: BatchFileItem[],
  level = 6
): { blob: Blob; fileName: string; fileCount: number } {
  const entries: Record<string, [Uint8Array, { mtime: Date }]> = {};
  const usedNames = new Set<string>();

  const uniqueName = (raw: string) => {
    let candidate = raw;
    let counter = 2;
    while (usedNames.has(candidate)) {
      const dot = raw.lastIndexOf('.');
      candidate = dot > 0 ? `${raw.slice(0, dot)}_${counter}${raw.slice(dot)}` : `${raw}_${counter}`;
      counter++;
    }
    usedNames.add(candidate);
    return candidate;
  };

  for (const item of items) {
    const mtime = new Date(item.manualModifiedAt ?? item.originalFile.lastModified);
    if (item.output?.splitParts && item.output.splitParts.length > 0) {
      for (const part of item.output.splitParts) {
        entries[uniqueName(part.name)] = [part.bytes, { mtime }];
      }
    } else if (item.output) {
      entries[uniqueName(item.output.fileName)] = [item.output.bytes, { mtime }];
    } else {
      entries[uniqueName(item.originalFile.name)] = [item.originalBytes, { mtime }];
    }
  }

  const zipLevel = Math.min(9, Math.max(0, Math.round(level))) as
    | 0
    | 1
    | 2
    | 3
    | 4
    | 5
    | 6
    | 7
    | 8
    | 9;

  const zipped = zipSync(entries as unknown as Record<string, Uint8Array>, {
    level: zipLevel,
  });
  const copy = new Uint8Array(zipped.byteLength);
  copy.set(zipped);

  return {
    blob: new Blob([copy], { type: 'application/zip' }),
    fileName: `filebench_batch_${new Date().toISOString().slice(0, 10)}.zip`,
    fileCount: Object.keys(entries).length,
  };
}

export async function generateSampleBatchFiles(): Promise<File[]> {
  // 1. Broken JSON with BOM, comments, trailing commas, unquoted key
  const brokenJson =
    '\uFEFF{\n  // Configuration exported with trailing commas\n  serviceName: "filebench-worker",\n  retries: 3,\n  endpoints: [\n    "https://api.example.com/v1",\n    "https://api.example.com/v2",\n  ],\n}\n';
  const jsonFile = new File([brokenJson], 'pipeline_config.json', { type: 'application/json' });

  // 2. Jagged CSV with BOM & mixed CRLF/LF
  const messyCsv =
    '\uFEFFid,region,bytes_processed,status\r\n101,us-west,482910,ok\n102,eu-central,920144\r\n103,ap-east,1048576,ok\n';
  const csvFile = new File([messyCsv], 'telemetry_export.csv', { type: 'text/csv' });

  // 3. SVG missing xmlns & viewBox + containing inline script
  const messySvg = `<svg width="640" height="360">
  <script>console.log("unsafe inline script");</script>
  <rect x="0" y="0" width="640" height="360" fill="#0f172a" rx="16"/>
  <circle cx="320" cy="180" r="96" fill="#2563eb" opacity="0.85"/>
  <rect x="190" y="156" width="260" height="48" rx="8" fill="#f8fafc"/>
</svg>`;
  const svgFile = new File([messySvg], 'diagram_banner.svg', { type: 'image/svg+xml' });

  // 4. Real 1400x900 PNG graphic
  const pngCanvas = document.createElement('canvas');
  pngCanvas.width = 1400;
  pngCanvas.height = 900;
  const ctx = pngCanvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 1400, 900);
    grad.addColorStop(0, '#0f172a');
    grad.addColorStop(1, '#1e3a8a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1400, 900);
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 2;
    for (let x = 0; x < 1400; x += 70) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 900);
      ctx.stroke();
    }
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(700, 450, 210, 0, Math.PI * 2);
    ctx.fill();
  }
  const pngBlob = await new Promise<Blob>((res) =>
    pngCanvas.toBlob((b) => res(b!), 'image/png')
  );
  const pngFile = new File([pngBlob], 'hero_render_1400px.png', { type: 'image/png' });

  // 5. JPEG mislabeled as .png with 48 trailing garbage bytes!
  const jpgCanvas = document.createElement('canvas');
  jpgCanvas.width = 960;
  jpgCanvas.height = 640;
  const jctx = jpgCanvas.getContext('2d');
  if (jctx) {
    jctx.fillStyle = '#1e293b';
    jctx.fillRect(0, 0, 960, 640);
    jctx.fillStyle = '#10b981';
    jctx.fillRect(140, 140, 680, 360);
  }
  const jpgBlob = await new Promise<Blob>((res) =>
    jpgCanvas.toBlob((b) => res(b!), 'image/jpeg', 0.92)
  );
  const jpgRaw = new Uint8Array(await jpgBlob.arrayBuffer());
  const jpgWithGarbage = new Uint8Array(jpgRaw.length + 48);
  jpgWithGarbage.set(jpgRaw);
  jpgWithGarbage.fill(0xaa, jpgRaw.length);
  const mismatchedFile = new File([jpgWithGarbage], 'product_photo_wrong_ext.png', {
    type: 'image/png',
  });

  // 6. Arbitrary binary .dat file with repeating pattern + trailing zero padding
  const binBytes = new Uint8Array(4096);
  for (let i = 0; i < 3840; i++) {
    binBytes[i] = (i * 13 + 7) & 0xff;
  }
  // Last 256 bytes stay 0x00 (zero-padding)
  const binFile = new File([binBytes], 'firmware_dump.dat', {
    type: 'application/octet-stream',
  });

  return [jsonFile, csvFile, svgFile, pngFile, mismatchedFile, binFile];
}
