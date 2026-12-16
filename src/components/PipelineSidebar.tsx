import React from 'react';
import { Archive, Minimize2, Play, RotateCcw, Scaling, Wrench } from 'lucide-react';
import type {
  CompressOptions,
  CompressionStrategy,
  OutputImageFormat,
  PdfResizeMode,
  PipelineConfig,
  ResizeMode,
} from '../types/filebench';
import { DEFAULT_PIPELINE_CONFIG } from '../engine/pipeline';

interface PipelineSidebarProps {
  config: PipelineConfig;
  onChange: (next: PipelineConfig) => void;
  onRunBatch: () => void;
  isProcessing: boolean;
  fileCount: number;
  selectedCount: number;
}

export const PipelineSidebar: React.FC<PipelineSidebarProps> = ({
  config,
  onChange,
  onRunBatch,
  isProcessing,
  fileCount,
  selectedCount,
}) => {
  const updateFix = <K extends keyof PipelineConfig['fix']>(
    key: K,
    value: PipelineConfig['fix'][K]
  ) => {
    onChange({ ...config, fix: { ...config.fix, [key]: value } });
  };

  const updateResize = <K extends keyof PipelineConfig['resize']>(
    key: K,
    value: PipelineConfig['resize'][K]
  ) => {
    onChange({ ...config, resize: { ...config.resize, [key]: value } });
  };

  const updateCompress = <K extends keyof CompressOptions>(
    key: K,
    value: CompressOptions[K]
  ) => {
    onChange({ ...config, compress: { ...config.compress, [key]: value } });
  };

  const runLabel =
    selectedCount > 0 && selectedCount < fileCount
      ? `Process Selected (${selectedCount})`
      : fileCount > 0
      ? `Process Batch (${fileCount})`
      : 'Process Batch';

  return (
    <aside className="w-full lg:w-[296px] shrink-0 bg-white border border-slate-200 rounded-lg divide-y divide-slate-200 flex flex-col">
      <div className="p-4 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Processing Pipeline</h2>
          <p className="text-xs text-slate-500 mt-0.5">Configure batch stages in order</p>
        </div>
        <button
          type="button"
          onClick={() => onChange(DEFAULT_PIPELINE_CONFIG)}
          title="Reset pipeline defaults"
          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset
        </button>
      </div>

      {/* Stage 1: Fixer */}
      <div className="p-4 space-y-3">
        <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
          <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Wrench className="w-4 h-4 text-slate-500" />
            01. Fix &amp; Repair
          </span>
          <input
            type="checkbox"
            checked={config.enableFix}
            onChange={(e) => onChange({ ...config, enableFix: e.target.checked })}
            className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          />
        </label>

        {config.enableFix && (
          <div className="space-y-2 pl-6 text-xs text-slate-700">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.fix.fixExtensionMismatch}
                onChange={(e) => updateFix('fixExtensionMismatch', e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
              />
              <span>Correct mismatched extensions</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.fix.repairImages}
                onChange={(e) => updateFix('repairImages', e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
              />
              <span>Rebuild broken image streams</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.fix.stripTrailingGarbage}
                onChange={(e) => updateFix('stripTrailingGarbage', e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
              />
              <span>Strip trailing EOF/EOI junk</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.fix.repairJson}
                onChange={(e) => updateFix('repairJson', e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
              />
              <span>Repair JSON comments &amp; commas</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.fix.repairCsv}
                onChange={(e) => updateFix('repairCsv', e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
              />
              <span>Align jagged CSV/TSV columns</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.fix.sanitizeSvg}
                onChange={(e) => updateFix('sanitizeSvg', e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
              />
              <span>Sanitize SVG scripts &amp; viewBox</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.fix.stripBomAndNulls}
                onChange={(e) => updateFix('stripBomAndNulls', e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
              />
              <span>Strip BOM, nulls &amp; mixed EOL</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.fix.rebuildPdf}
                onChange={(e) => updateFix('rebuildPdf', e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
              />
              <span>Rebuild broken PDF trailers</span>
            </label>
          </div>
        )}
      </div>

      {/* Stage 2: Resizer */}
      <div className="p-4 space-y-3">
        <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
          <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Scaling className="w-4 h-4 text-slate-500" />
            02. Resize &amp; Scale
          </span>
          <input
            type="checkbox"
            checked={config.enableResize}
            onChange={(e) => onChange({ ...config, enableResize: e.target.checked })}
            className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          />
        </label>

        {config.enableResize && (
          <div className="space-y-3 pl-6 text-xs">
            <div>
              <label className="block text-slate-600 font-medium mb-1">
                Image &amp; SVG Resize Mode
              </label>
              <select
                value={config.resize.mode}
                onChange={(e) => updateResize('mode', e.target.value as ResizeMode)}
                className="w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
              >
                <option value="fit">Fit within max bounds</option>
                <option value="exact">Exact width × height</option>
                <option value="cover">Cover &amp; center crop</option>
                <option value="scale">Scale by percentage</option>
                <option value="target-bytes">Target max file size (KB)</option>
                <option value="keep">Keep original dimensions</option>
              </select>
            </div>

            {(config.resize.mode === 'fit' ||
              config.resize.mode === 'exact' ||
              config.resize.mode === 'cover') && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-500 mb-1">Width (px)</label>
                  <input
                    type="number"
                    min={16}
                    max={12000}
                    value={config.resize.width}
                    onChange={(e) => updateResize('width', Number(e.target.value) || 800)}
                    className="w-full rounded border border-slate-200 px-2 py-1 font-mono tabular-nums text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 mb-1">Height (px)</label>
                  <input
                    type="number"
                    min={16}
                    max={12000}
                    value={config.resize.height}
                    onChange={(e) => updateResize('height', Number(e.target.value) || 800)}
                    className="w-full rounded border border-slate-200 px-2 py-1 font-mono tabular-nums text-slate-900"
                  />
                </div>
              </div>
            )}

            {config.resize.mode === 'scale' && (
              <div>
                <div className="flex justify-between text-slate-600 mb-1">
                  <span>Scale factor</span>
                  <span className="font-mono tabular-nums font-medium">
                    {config.resize.scalePercent}%
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={200}
                  step={5}
                  value={config.resize.scalePercent}
                  onChange={(e) => updateResize('scalePercent', Number(e.target.value))}
                  className="w-full accent-blue-600"
                />
              </div>
            )}

            {config.resize.mode === 'target-bytes' && (
              <div>
                <label className="block text-slate-500 mb-1">Max size per image (KB)</label>
                <input
                  type="number"
                  min={10}
                  max={25000}
                  value={config.resize.targetMaxKb}
                  onChange={(e) => updateResize('targetMaxKb', Number(e.target.value) || 250)}
                  className="w-full rounded border border-slate-200 px-2 py-1 font-mono tabular-nums text-slate-900"
                />
              </div>
            )}

            <div>
              <label className="block text-slate-600 font-medium mb-1">Output Image Format</label>
              <select
                value={config.resize.outputImageFormat}
                onChange={(e) =>
                  updateResize('outputImageFormat', e.target.value as OutputImageFormat)
                }
                className="w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              >
                <option value="original">Keep original format</option>
                <option value="image/webp">Convert to WebP</option>
                <option value="image/jpeg">Convert to JPEG</option>
                <option value="image/png">Convert to PNG</option>
              </select>
            </div>

            <div>
              <label className="block text-slate-600 font-medium mb-1">PDF Page Sizing</label>
              <select
                value={config.resize.pdfMode}
                onChange={(e) => updateResize('pdfMode', e.target.value as PdfResizeMode)}
                className="w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              >
                <option value="keep">Keep original PDF page sizes</option>
                <option value="a4">Standardize to A4 (595×842 pt)</option>
                <option value="letter">Standardize to US Letter (612×792 pt)</option>
                <option value="scale">Scale PDF pages by %</option>
              </select>
              {config.resize.pdfMode === 'scale' && (
                <div className="mt-2 flex items-center gap-2">
                  <span className="text-slate-500">Scale %</span>
                  <input
                    type="number"
                    min={10}
                    max={200}
                    value={config.resize.pdfScalePercent}
                    onChange={(e) => updateResize('pdfScalePercent', Number(e.target.value) || 80)}
                    className="w-20 rounded border border-slate-200 px-2 py-1 font-mono tabular-nums"
                  />
                </div>
              )}
            </div>

            <div className="pt-1 border-t border-slate-100 space-y-2">
              <label className="flex items-center gap-2 cursor-pointer text-slate-700">
                <input
                  type="checkbox"
                  checked={config.resize.splitLargeFiles}
                  onChange={(e) => updateResize('splitLargeFiles', e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                />
                <span>Split any oversized file into chunks</span>
              </label>
              {config.resize.splitLargeFiles && (
                <div className="flex items-center gap-2 pl-5">
                  <span className="text-slate-500">Max chunk (MB)</span>
                  <input
                    type="number"
                    min={0.1}
                    max={500}
                    step={0.5}
                    value={config.resize.splitChunkMb}
                    onChange={(e) => updateResize('splitChunkMb', Number(e.target.value) || 10)}
                    className="w-20 rounded border border-slate-200 px-2 py-1 font-mono tabular-nums"
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Stage 3: Compressor */}
      <div className="p-4 space-y-3">
        <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
          <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Minimize2 className="w-4 h-4 text-slate-500" />
            03. Compress
          </span>
          <input
            type="checkbox"
            checked={config.enableCompress}
            onChange={(e) => onChange({ ...config, enableCompress: e.target.checked })}
            className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          />
        </label>

        {config.enableCompress && (
          <div className="space-y-3 pl-6 text-xs">
            <div>
              <label className="block text-slate-600 font-medium mb-1">
                Compression Strategy
              </label>
              <select
                value={config.compress.strategy}
                onChange={(e) =>
                  updateCompress('strategy', e.target.value as CompressionStrategy)
                }
                className="w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900"
              >
                <option value="auto">Auto (native re-encode, minify, or GZIP)</option>
                <option value="minify-or-reencode">Native only (keep file extensions)</option>
                <option value="gzip">Force GZIP (.gz) for all files</option>
                <option value="zip-individual">Wrap each file in .zip</option>
              </select>
            </div>

            <div>
              <div className="flex justify-between text-slate-600 mb-1">
                <span>Image quality</span>
                <span className="font-mono tabular-nums font-medium">
                  {config.compress.imageQuality}%
                </span>
              </div>
              <input
                type="range"
                min={15}
                max={98}
                value={config.compress.imageQuality}
                onChange={(e) => updateCompress('imageQuality', Number(e.target.value))}
                className="w-full accent-blue-600"
              />
            </div>

            <div>
              <div className="flex justify-between text-slate-600 mb-1">
                <span>DEFLATE / GZIP level</span>
                <span className="font-mono tabular-nums font-medium">
                  Level {config.compress.zipLevel}
                </span>
              </div>
              <input
                type="range"
                min={1}
                max={9}
                value={config.compress.zipLevel}
                onChange={(e) => updateCompress('zipLevel', Number(e.target.value))}
                className="w-full accent-blue-600"
              />
            </div>

            <label className="flex items-center gap-2 cursor-pointer text-slate-700">
              <input
                type="checkbox"
                checked={config.compress.keepSmallerOnly}
                onChange={(e) => updateCompress('keepSmallerOnly', e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
              />
              <span>Skip if compressed output is larger</span>
            </label>
          </div>
        )}
      </div>

      {/* Output & Action */}
      <div className="p-4 space-y-3 bg-slate-50/70 rounded-b-lg">
        <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <Archive className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <input
            type="checkbox"
            checked={config.packageBatchAsZip}
            onChange={(e) => onChange({ ...config, packageBatchAsZip: e.target.checked })}
            className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
          />
          <span>Bundle output into single ZIP archive</span>
        </label>

        <button
          type="button"
          disabled={fileCount === 0 || isProcessing}
          onClick={onRunBatch}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:text-slate-500 rounded-md transition-colors whitespace-nowrap"
        >
          <Play className="w-4 h-4 fill-current" />
          {isProcessing ? 'Processing Batch...' : runLabel}
        </button>
      </div>
    </aside>
  );
};
