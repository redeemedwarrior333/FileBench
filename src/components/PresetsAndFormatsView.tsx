import React from 'react';
import { ArrowRight } from 'lucide-react';
import type { PipelineConfig } from '../types/filebench';
import { DEFAULT_PIPELINE_CONFIG } from '../engine/pipeline';

interface PresetsViewProps {
  onApplyPreset: (config: PipelineConfig) => void;
}

interface PresetSpec {
  id: string;
  title: string;
  audience: string;
  description: string;
  stages: string;
  config: PipelineConfig;
}

const PRESETS: PresetSpec[] = [
  {
    id: 'web-ready',
    title: 'Web Image & Asset Optimizer',
    audience: 'For frontend builds & CMS uploads',
    description:
      'Repairs mismatched extensions and SVG viewBoxes, fits oversized images within 1600×1600 px, converts raster images to WebP at 82% quality, and minifies structured text.',
    stages: 'Fix On · Fit 1600px · WebP 82% + Minify',
    config: {
      ...DEFAULT_PIPELINE_CONFIG,
      enableFix: true,
      enableResize: true,
      enableCompress: true,
      resize: {
        ...DEFAULT_PIPELINE_CONFIG.resize,
        mode: 'fit',
        width: 1600,
        height: 1600,
        outputImageFormat: 'image/webp',
      },
      compress: {
        ...DEFAULT_PIPELINE_CONFIG.compress,
        strategy: 'auto',
        imageQuality: 82,
      },
    },
  },
  {
    id: 'data-repair',
    title: 'Strict Data & Config Repair',
    audience: 'For broken JSON, CSV, XML, SVG & logs',
    description:
      'Strips UTF-8 BOMs and null bytes, removes JSON comments and trailing commas, aligns jagged CSV rows, sanitizes SVG scripts, normalizes CRLF/LF, and keeps native extensions.',
    stages: 'Fix On · Keep Dimensions · Minify Native',
    config: {
      ...DEFAULT_PIPELINE_CONFIG,
      enableFix: true,
      enableResize: false,
      enableCompress: true,
      compress: {
        ...DEFAULT_PIPELINE_CONFIG.compress,
        strategy: 'minify-or-reencode',
      },
    },
  },
  {
    id: 'upload-cap',
    title: 'Email & Upload Size Cap (250 KB / 10 MB)',
    audience: 'For strict attachment & API payload limits',
    description:
      'Adaptively scales and compresses raster images to stay under 250 KB, compacts PDFs, and splits any oversized binary or archive into 10 MB parts.',
    stages: 'Fix On · Target 250 KB / 10 MB Split · Auto Compress',
    config: {
      ...DEFAULT_PIPELINE_CONFIG,
      enableFix: true,
      enableResize: true,
      enableCompress: true,
      resize: {
        ...DEFAULT_PIPELINE_CONFIG.resize,
        mode: 'target-bytes',
        targetMaxKb: 250,
        splitLargeFiles: true,
        splitChunkMb: 10,
      },
    },
  },
  {
    id: 'archive-bundle',
    title: 'Maximum Lossless Archive Bundle',
    audience: 'For backups, logs & arbitrary binaries',
    description:
      'Fixes filename and trailer issues without lossy image re-encoding, then packs the entire batch into a single level-9 DEFLATE ZIP archive.',
    stages: 'Fix On · Resize Off · ZIP Level 9 Bundle',
    config: {
      ...DEFAULT_PIPELINE_CONFIG,
      enableFix: true,
      enableResize: false,
      enableCompress: false,
      packageBatchAsZip: true,
      compress: {
        ...DEFAULT_PIPELINE_CONFIG.compress,
        zipLevel: 9,
      },
    },
  },
  {
    id: 'pdf-a4',
    title: 'PDF Standardize & Compact',
    audience: 'For multi-source document normalization',
    description:
      'Rebuilds missing %%EOF trailers, standardizes every PDF page to A4 portrait proportions, and compresses internal PDF object streams.',
    stages: 'Fix On · A4 Page Size · Object Stream Compact',
    config: {
      ...DEFAULT_PIPELINE_CONFIG,
      enableFix: true,
      enableResize: true,
      enableCompress: true,
      resize: {
        ...DEFAULT_PIPELINE_CONFIG.resize,
        mode: 'keep',
        pdfMode: 'a4',
      },
    },
  },
];

export const PresetsView: React.FC<PresetsViewProps> = ({ onApplyPreset }) => {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Batch Processing Presets</h2>
        <p className="text-sm text-slate-500 mt-1">
          Apply a pre-configured Fix, Resize, and Compress pipeline to the active batch queue.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
        {PRESETS.map((preset) => (
          <div
            key={preset.id}
            className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="space-y-1 max-w-2xl">
              <div className="text-xs text-slate-500">{preset.audience}</div>
              <h3 className="text-sm font-semibold text-slate-900">{preset.title}</h3>
              <p className="text-xs text-slate-600 leading-relaxed">{preset.description}</p>
              <div className="text-[11px] font-mono text-slate-500 pt-1">{preset.stages}</div>
            </div>
            <button
              type="button"
              onClick={() => onApplyPreset(preset.config)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
            >
              Apply Preset
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

interface FormatRow {
  category: string;
  extensions: string;
  analyze: string;
  fix: string;
  resize: string;
  compress: string;
}

const FORMAT_MATRIX: FormatRow[] = [
  {
    category: 'Raster Images',
    extensions: 'PNG, JPEG, WebP, GIF, BMP, ICO, AVIF',
    analyze: 'Magic bytes, IHDR/EOI check, dimensions, EXIF detection, SHA-256',
    fix: 'Extension correction, trailing EOF junk strip, clean container rebuild',
    resize: 'Fit, exact, cover crop, % scale, format conversion, target KB cap',
    compress: 'Lossy/lossless WebP, JPEG & PNG re-encoding',
  },
  {
    category: 'Vector Graphics',
    extensions: 'SVG',
    analyze: 'XML root, viewBox, width/height, embedded script/XSS audit',
    fix: 'Inject xmlns, compute missing viewBox, strip scripts & on* handlers',
    resize: 'Scale width/height cleanly while preserving viewBox',
    compress: 'Comment & whitespace XML minification or GZIP',
  },
  {
    category: 'PDF Documents',
    extensions: 'PDF',
    analyze: 'Header & %%EOF check, page count, page dimensions, catalog metadata',
    fix: 'Rebuild cross-reference table and %%EOF trailer',
    resize: 'Scale pages by % or standardize to A4 / US Letter',
    compress: 'PDF object-stream compaction via pdf-lib',
  },
  {
    category: 'Structured Data & Code',
    extensions: 'JSON, CSV, TSV, XML, HTML, CSS, JS, TS, MD, LOG, TXT',
    analyze: 'UTF-8/BOM detection, CRLF/LF audit, JSON parse, CSV column alignment',
    fix: 'Strip BOM & nulls, repair JSON comments/trailing commas, pad CSV rows',
    resize: 'Trim cleanly at line boundaries or split oversized logs',
    compress: 'Native minification (JSON/CSS/HTML/XML) or GZIP (.gz)',
  },
  {
    category: 'Archives & Office',
    extensions: 'ZIP, GZ, DOCX, XLSX, PPTX, EPUB, JAR, TAR, 7Z, RAR',
    analyze: 'Magic-byte subformat detection, ZIP central directory & entry table',
    fix: 'Extension mismatch correction & filename sanitization',
    resize: 'Split oversized archives into fixed MB transport parts',
    compress: 'Re-pack into DEFLATE ZIP bundle (levels 1–9)',
  },
  {
    category: 'Audio, Video & Fonts',
    extensions: 'MP3, WAV, FLAC, OGG, MP4, MOV, WebM, WOFF2, TTF, OTF',
    analyze: 'Container codec signature, duration, video resolution, entropy',
    fix: 'Extension mismatch correction & filename sanitization',
    resize: 'Chunk splitting for upload size limits',
    compress: 'Lossless GZIP or ZIP bundling',
  },
  {
    category: 'Any Binary / Unknown',
    extensions: 'DAT, BIN, EXE, ELF, WASM, SQLITE, or any extension',
    analyze: '256-byte header & 128-byte tail hex dump, entropy, byte histogram',
    fix: 'Strip trailing 0x00 zero-padding blocks, sanitize filename',
    resize: 'Deterministic binary chunk splitting (≤ X MB parts)',
    compress: 'DEFLATE / GZIP compression (levels 1–9)',
  },
];

export const FormatsView: React.FC = () => {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Supported File Matrix</h2>
        <p className="text-sm text-slate-500 mt-1">
          Every file dropped into FileBench is inspected at the byte level and routed to
          format-aware or universal binary engines.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-medium">
              <th className="py-3 px-4">Category</th>
              <th className="py-3 px-4">Extensions</th>
              <th className="py-3 px-4">Analyzer</th>
              <th className="py-3 px-4">Fixer</th>
              <th className="py-3 px-4">Resizer</th>
              <th className="py-3 px-4">Compressor</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-slate-700">
            {FORMAT_MATRIX.map((row) => (
              <tr key={row.category} className="align-top hover:bg-slate-50/70">
                <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                  {row.category}
                </td>
                <td className="py-3 px-4 font-mono text-[11px] text-slate-600">
                  {row.extensions}
                </td>
                <td className="py-3 px-4">{row.analyze}</td>
                <td className="py-3 px-4">{row.fix}</td>
                <td className="py-3 px-4">{row.resize}</td>
                <td className="py-3 px-4">{row.compress}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
