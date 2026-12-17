successfully downloaded text file (SHA: f85ab31028b65bf32bbb115cf6ca9eb66557a450)import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileUp,
  FolderArchive,
  Pencil,
  Play,
  Search,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { BatchFileItem, FileCategory } from '../types/filebench';
import { formatBytes, formatDeltaPercent } from '../utils/format';

interface BatchQueueTableProps {
  items: BatchFileItem[];
  selectedItemId: string | null;
  onSelectInspect: (id: string) => void;
  onToggleChecked: (id: string) => void;
  onToggleAllChecked: (checked: boolean) => void;
  onProcessSingle: (id: string) => void;
  onDownloadSingle: (item: BatchFileItem) => void;
  onRemoveSingle: (id: string) => void;
  onClearAll: () => void;
  onDownloadAllZip: () => void;
  onTriggerFilePicker: () => void;
  onLoadSampleBatch: () => void;
  onManualFix: (id: string) => void;
  isLoadingSamples: boolean;
}

type CategoryFilter = 'all' | 'media' | 'docs-text' | 'archives-bin' | 'issues';

export const BatchQueueTable: React.FC<BatchQueueTableProps> = ({
  items,
  selectedItemId,
  onSelectInspect,
  onToggleChecked,
  onToggleAllChecked,
  onProcessSingle,
  onDownloadSingle,
  onRemoveSingle,
  onClearAll,
  onDownloadAllZip,
  onTriggerFilePicker,
  onLoadSampleBatch,
  onManualFix,
  isLoadingSamples,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<CategoryFilter>('all');

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (q) {
        const nameMatch = item.originalFile.name.toLowerCase().includes(q);
        const fmtMatch = item.analysis?.detectedFormat.toLowerCase().includes(q);
        if (!nameMatch && !fmtMatch) return false;
      }
      if (filter === 'all') return true;
      const cat: FileCategory | undefined = item.analysis?.category;
      if (filter === 'media') {
        return cat === 'image' || cat === 'vector' || cat === 'audio' || cat === 'video';
      }
      if (filter === 'docs-text') {
        return cat === 'document' || cat === 'text';
      }
      if (filter === 'archives-bin') {
        return cat === 'archive' || cat === 'binary' || cat === 'font';
      }
      if (filter === 'issues') {
        return (item.analysis?.issues.length || 0) > 0;
      }
      return true;
    });
  }, [items, search, filter]);

  const allVisibleChecked =
    filteredItems.length > 0 && filteredItems.every((item) => item.selected);

  const stats = useMemo(() => {
    let totalIn = 0;
    let totalOut = 0;
    let processedCount = 0;
    let totalIssues = 0;
    let fixedCount = 0;

    for (const item of items) {
      totalIn += item.originalBytes.length;
      if (item.analysis) {
        totalIssues += item.analysis.issues.length;
      }
      if (item.output) {
        processedCount++;
        totalOut += item.output.size;
        fixedCount += item.output.appliedFixes.length;
      } else {
        totalOut += item.originalBytes.length;
      }
    }

    return {
      totalIn,
      totalOut,
      processedCount,
      totalIssues,
      fixedCount,
      savedBytes: Math.max(0, totalIn - totalOut),
    };
  }, [items]);

  if (items.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-10 text-center flex flex-col items-center justify-center min-h-[420px]">
        <div className="w-12 h-12 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-600 mb-4">
          <FileUp className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-semibold text-slate-900">
          Drop any files or folders to analyze, fix, resize, and compress
        </h2>
        <p className="text-sm text-slate-500 max-w-lg mt-2 leading-relaxed">
          Supports images, SVGs, PDFs, JSON, CSV, source code, ZIP archives, audio, video, and raw
          binary files. Everything runs locally in your browser with zero file uploads.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onTriggerFilePicker}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors whitespace-nowrap"
          >
            <FileUp className="w-4 h-4" />
            Choose Files
          </button>
          <button
            type="button"
            disabled={isLoadingSamples}
            onClick={onLoadSampleBatch}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4 text-blue-600" />
            {isLoadingSamples ? 'Generating Samples...' : 'Load Sample Batch (6 Formats)'}
          </button>
        </div>

        <div className="mt-8 pt-6 border-t border-slate-100 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-slate-500">
          <span>Magic-byte signature check</span>
          <span aria-hidden="true">·</span>
          <span>Structural repair &amp; JSON/CSV/SVG fix</span>
          <span aria-hidden="true">·</span>
          <span>Dimension, PDF &amp; chunk resizer</span>
          <span aria-hidden="true">·</span>
          <span>Native &amp; GZIP/ZIP batch compressor</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Batch KPI Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-lg grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-slate-200">
        <div className="px-4 py-3">
          <div className="text-xs text-slate-500">Batch Queue</div>
          <div className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">
            {items.length} file{items.length === 1 ? '' : 's'}
          </div>
          <div className="text-xs text-slate-500 tabular-nums mt-0.5">
            {stats.processedCount} processed
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-xs text-slate-500">Input Volume</div>
          <div className="mt-1 text-lg font-semibold text-slate-900 font-mono tabular-nums">
            {formatBytes(stats.totalIn)}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Original payload</div>
        </div>
        <div className="px-4 py-3">
          <div className="text-xs text-slate-500">Output Volume</div>
          <div className="mt-1 text-lg font-semibold text-slate-900 font-mono tabular-nums">
            {formatBytes(stats.totalOut)}
          </div>
          <div className="text-xs text-emerald-700 font-mono tabular-nums mt-0.5">
            {stats.processedCount > 0
              ? `${formatDeltaPercent(stats.totalIn, stats.totalOut)} (${formatBytes(
                  stats.savedBytes
                )} saved)`
              : 'Pending run'}
          </div>
        </div>
        <div className="px-4 py-3">
          <div className="text-xs text-slate-500">Diagnostics</div>
          <div className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">
            {stats.totalIssues} detected
          </div>
          <div className="text-xs text-slate-500 tabular-nums mt-0.5">
            {stats.fixedCount} repair{stats.fixedCount === 1 ? '' : 's'} applied
          </div>
        </div>
      </div>

      {/* Queue Controls & Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by name or format..."
                className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md w-52 focus:bg-white focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
              {(
                [
                  ['all', 'All'],
                  ['media', 'Media'],
                  ['docs-text', 'Docs & Text'],
                  ['archives-bin', 'Archives & Bin'],
                  ['issues', 'With Issues'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    filter === key
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onDownloadAllZip}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <FolderArchive className="w-3.5 h-3.5 text-slate-500" />
              Export All (.zip)
            </button>
            <button
              type="button"
              onClick={onClearAll}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          </div>
        </div>

        {/* High-Density Queue Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-2.5 pl-4 pr-2 w-8">
                  <input
                    type="checkbox"
                    aria-label="Select all visible files"
                    checked={allVisibleChecked}
                    onChange={(e) => onToggleAllChecked(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                  />
                </th>
                <th className="py-2.5 px-3">File &amp; Detected Signature</th>
                <th className="py-2.5 px-3">Properties</th>
                <th className="py-2.5 px-3">Diagnostics</th>
                <th className="py-2.5 px-3 text-right">Original</th>
                <th className="py-2.5 px-3 text-right">Output</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 pl-3 pr-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    No files match the current filter.
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const isActive = item.id === selectedItemId;
                  const a = item.analysis;
                  const out = item.output;
                  const issueCount = a?.issues.length || 0;
                  const hasError = a?.issues.some((i) => i.severity === 'error');

                  return (
                    <tr
                      key={item.id}
                      onClick={() => onSelectInspect(item.id)}
                      className={`h-11 cursor-pointer transition-colors ${
                        isActive ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td
                        className="py-2 pl-4 pr-2"
                        onClick={(e) => {
                          e.stopPropagation();
                        }}
                      >
                        <input
                          type="checkbox"
                          aria-label={`Select ${item.originalFile.name}`}
                          checked={item.selected}
                          onChange={() => onToggleChecked(item.id)}
                          className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                        />
                      </td>

                      <td className="py-2 px-3 max-w-[260px]">
                        <div className="font-medium text-slate-900 truncate">
                          {out ? out.fileName : item.originalFile.name}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          {a ? (
                            <>
                              <span>{a.detectedFormat}</span>
                              <span aria-hidden="true"> · </span>
                              <span className="font-mono">.{a.detectedExtension}</span>
                              {a.extensionMismatch && (
                                <>
                                  <span aria-hidden="true"> · </span>
                                  <span className="text-amber-700 font-medium">
                                    Mismatch (.{a.declaredExtension})
                                  </span>
                                </>
                              )}
                            </>
                          ) : (
                            'Inspecting signature...'
                          )}
                        </div>
                      </td>

                      <td className="py-2 px-3 text-slate-600 tabular-nums whitespace-nowrap">
                        {out?.width && out?.height
                          ? `${out.width} × ${out.height} px`
                          : a?.summaryLine || '—'}
                      </td>

                      <td className="py-2 px-3 whitespace-nowrap">
                        {!a ? (
                          <span className="text-slate-400">Scanning</span>
                        ) : issueCount === 0 ? (
                          <span className="text-slate-600">Clean</span>
                        ) : (
                          <span
                            className={`inline-flex items-center gap-1 font-medium ${
                              hasError ? 'text-red-700' : 'text-amber-700'
                            }`}
                          >
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span className="tabular-nums">
                              {issueCount} issue{issueCount === 1 ? '' : 's'}
                            </span>
                          </span>
                        )}
                      </td>

                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatBytes(item.originalBytes.length)}
                      </td>

                      <td className="py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {out ? (
                          <div>
                            <span className="text-slate-900 font-medium">
                              {out.splitParts
                                ? `${out.splitParts.length} parts`
                                : formatBytes(out.size)}
                            </span>
                            <span
                              className={`ml-1.5 text-[11px] ${
                                out.size <= item.originalBytes.length
                                  ? 'text-emerald-700'
                                  : 'text-slate-500'
                              }`}
                            >
                              {formatDeltaPercent(item.originalBytes.length, out.size)}
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      <td className="py-2 px-3 whitespace-nowrap">
                        {item.status === 'analyzing' && (
                          <span className="text-slate-500">Analyzing...</span>
                        )}
                        {item.status === 'ready' && (
                          <span className="text-slate-600">Ready</span>
                        )}
                        {item.status === 'processing' && (
                          <span className="text-blue-700 font-medium">Processing...</span>
                        )}
                        {item.status === 'done' && (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            Done
                          </span>
                        )}
                        {item.status === 'error' && (
                          <span className="inline-flex items-center gap-1 text-red-700 font-medium">
                            <XCircle className="w-3.5 h-3.5 shrink-0" />
                            Error
                          </span>
                        )}
                      </td>

                      <td
                        className="py-2 pl-3 pr-4 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            title="Process this file"
                            onClick={() => onProcessSingle(item.id)}
                            disabled={item.status === 'analyzing' || item.status === 'processing'}
                            className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors disabled:opacity-40"
                          >
                            <Play className="w-3.5 h-3.5" />
                          </button>
                          {out && (
                            <button
                              type="button"
                              title="Download processed file"
                              onClick={() => onDownloadSingle(item)}
                              className="p-1.5 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded transition-colors"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            title="Manual fix: rename / set date"
                            onClick={() => onManualFix(item.id)}
                            className="p-1.5 text-slate-500 hover:text-amber-600 hover:bg-amber-50 rounded transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Remove from queue"
                            onClick={() => onRemoveSingle(item.id)}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
