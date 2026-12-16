import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileCode2,
  Info,
  Play,
} from 'lucide-react';
import type { BatchFileItem } from '../types/filebench';
import {
  describeEntropy,
  formatBytes,
  formatDeltaPercent,
  triggerBytesDownload,
} from '../utils/format';

interface FileInspectorPanelProps {
  item: BatchFileItem | null;
  onProcessSingle: (id: string) => void;
  onDownloadSingle: (item: BatchFileItem) => void;
}

type InspectorTab = 'overview' | 'diagnostics' | 'hex';

export const FileInspectorPanel: React.FC<FileInspectorPanelProps> = ({
  item,
  onProcessSingle,
  onDownloadSingle,
}) => {
  const [tab, setTab] = useState<InspectorTab>('overview');
  const [previewMode, setPreviewMode] = useState<'after' | 'before'>('after');
  const [copiedSha, setCopiedSha] = useState(false);

  if (!item || !item.analysis) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-10 text-center text-sm text-slate-500">
        Select any file in the batch queue to inspect its magic-byte signature, diagnostics,
        visual or text diff, and hex byte dump.
      </div>
    );
  }

  const a = item.analysis;
  const out = item.output;

  const handleCopySha = async () => {
    try {
      await navigator.clipboard.writeText(a.sha256);
      setCopiedSha(true);
      window.setTimeout(() => setCopiedSha(false), 1800);
    } catch {
      // Clipboard blocked in some contexts
    }
  };

  const activePreviewUrl =
    previewMode === 'after' && out?.blobUrl ? out.blobUrl : item.originalUrl;

  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
      {/* Inspector Header */}
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-base font-semibold text-slate-900 truncate">
              {out ? out.fileName : item.originalFile.name}
            </h3>
          </div>
          <div className="mt-1 text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{a.detectedFormat}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{a.mimeType}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{formatBytes(a.byteSize)}</span>
            {out && (
              <>
                <span aria-hidden="true">→</span>
                <span className="font-mono tabular-nums font-medium text-slate-900">
                  {formatBytes(out.size)} ({formatDeltaPercent(a.byteSize, out.size)})
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onProcessSingle(item.id)}
            disabled={item.status === 'processing'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5 text-blue-600" />
            {out ? 'Re-process' : 'Process File'}
          </button>
          {out && (
            <button
              type="button"
              onClick={() => onDownloadSingle(item)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Download Output
            </button>
          )}
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="px-5 pt-2 border-b border-slate-200 flex items-center gap-6 text-xs font-medium">
        {(
          [
            ['overview', 'Overview & Preview'],
            ['diagnostics', `Diagnostics & Diff (${a.issues.length})`],
            ['hex', 'Hex & Byte Map'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`pb-2.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              tab === key
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="p-5">
        {tab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Metadata & Fingerprints */}
            <div className="lg:col-span-7 space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-4 pb-5 border-b border-slate-100">
                <div>
                  <div className="text-[11px] text-slate-500">True Format (Magic)</div>
                  <div className="mt-0.5 text-xs font-medium text-slate-900">
                    {a.detectedFormat}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Extension Status</div>
                  <div
                    className={`mt-0.5 text-xs font-medium ${
                      a.extensionMismatch ? 'text-amber-700' : 'text-slate-900'
                    }`}
                  >
                    {a.extensionMismatch
                      ? `.${a.declaredExtension} (expected .${a.detectedExtension})`
                      : `.${a.declaredExtension || a.detectedExtension} (Valid)`}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Payload Size</div>
                  <div className="mt-0.5 text-xs font-mono tabular-nums text-slate-900">
                    {a.byteSize.toLocaleString()} B
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Dimensions / Scope</div>
                  <div className="mt-0.5 text-xs font-mono tabular-nums text-slate-900">
                    {a.width && a.height ? `${a.width} × ${a.height} px` : a.summaryLine}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Encoding / EOL</div>
                  <div className="mt-0.5 text-xs text-slate-900">
                    {a.encoding}
                    {a.isText ? ` · ${a.lineEnding}` : ''}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500">Color / Details</div>
                  <div className="mt-0.5 text-xs text-slate-900">
                    {a.colorInfo ||
                      (a.mediaDuration !== undefined
                        ? `${a.mediaDuration}s media`
                        : a.pdfMetadata
                        ? `${a.pdfMetadata.pageCount} PDF pages`
                        : a.archiveEntries
                        ? `${a.archiveEntries.length} ZIP entries`
                        : 'Standard stream')}
                  </div>
                </div>
              </div>

              {/* SHA-256 & Shannon Entropy */}
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                    <span>SHA-256 Checksum</span>
                    <button
                      type="button"
                      onClick={handleCopySha}
                      className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900"
                    >
                      {copiedSha ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          Copy
                        </>
                      )}
                    </button>
                  </div>
                  <div className="font-mono text-[11px] text-slate-800 bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5 break-all">
                    {a.sha256}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <span className="text-slate-500">
                      Shannon Entropy:{' '}
                      <span className="text-slate-900 font-medium">
                        {describeEntropy(a.entropy)}
                      </span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-700 font-medium">
                      {a.entropy.toFixed(2)} / 8.00 bits/byte
                    </span>
                  </div>
                  <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-600 transition-all"
                      style={{ width: `${Math.min(100, (a.entropy / 8) * 100)}%` }}
                    />
                  </div>
                </div>

                {/* Byte Distribution Histogram */}
                <div>
                  <div className="text-[11px] text-slate-500 mb-1.5">
                    Byte Value Distribution (0x00 – 0xFF across 16 buckets)
                  </div>
                  <div className="h-14 flex items-end gap-1 bg-slate-50 border border-slate-200 rounded p-2">
                    {a.byteHistogram.map((pct, idx) => (
                      <div key={idx} className="flex-1 flex flex-col items-center h-full justify-end">
                        <div
                          className="w-full bg-slate-700 rounded-t-[1px]"
                          style={{ height: `${Math.max(4, pct)}%` }}
                          title={`0x${idx.toString(16).toUpperCase()}0-0x${idx
                            .toString(16)
                            .toUpperCase()}F: ${pct}% peak`}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* PDF / Archive Specific Details */}
              {a.pdfMetadata && (
                <div className="pt-2 border-t border-slate-100 text-xs space-y-1.5">
                  <div className="font-medium text-slate-900">PDF Document Structure</div>
                  <div className="text-slate-600">
                    Pages: <span className="font-mono tabular-nums">{a.pdfMetadata.pageCount}</span>
                    {a.pdfMetadata.title ? ` · Title: ${a.pdfMetadata.title}` : ''}
                    {a.pdfMetadata.creator ? ` · Creator: ${a.pdfMetadata.creator}` : ''}
                  </div>
                </div>
              )}

              {a.archiveEntries && a.archiveEntries.length > 0 && (
                <div className="pt-2 border-t border-slate-100">
                  <div className="text-xs font-medium text-slate-900 mb-2">
                    Archive Contents ({a.archiveEntries.length} entries shown)
                  </div>
                  <div className="max-h-40 overflow-y-auto border border-slate-200 rounded divide-y divide-slate-100 text-[11px]">
                    {a.archiveEntries.map((entry) => (
                      <div
                        key={entry.name}
                        className="px-2.5 py-1.5 flex items-center justify-between gap-4"
                      >
                        <span className="font-mono text-slate-700 truncate">{entry.name}</span>
                        <span className="font-mono tabular-nums text-slate-500 shrink-0">
                          {formatBytes(entry.uncompressedSize)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {out?.splitParts && out.splitParts.length > 0 && (
                <div className="pt-2 border-t border-slate-100">
                  <div className="text-xs font-medium text-slate-900 mb-2">
                    Generated Chunk Parts ({out.splitParts.length})
                  </div>
                  <div className="max-h-44 overflow-y-auto border border-slate-200 rounded divide-y divide-slate-100 text-xs">
                    {out.splitParts.map((part) => (
                      <div
                        key={part.name}
                        className="px-3 py-1.5 flex items-center justify-between gap-2"
                      >
                        <span className="font-mono text-slate-700 truncate">{part.name}</span>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-mono tabular-nums text-slate-500">
                            {formatBytes(part.size)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              triggerBytesDownload(part.bytes, 'application/octet-stream', part.name)
                            }
                            className="text-blue-600 hover:text-blue-800 font-medium"
                          >
                            Download
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Visual / Text Preview Pane */}
            <div className="lg:col-span-5">
              <div className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50">
                <div className="px-3 py-2 border-b border-slate-200 bg-white flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-700">Preview</span>
                  {out && (a.category === 'image' || a.category === 'vector') && (
                    <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded text-[11px]">
                      <button
                        type="button"
                        onClick={() => setPreviewMode('before')}
                        className={`px-2 py-0.5 rounded font-medium ${
                          previewMode === 'before'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600'
                        }`}
                      >
                        Original
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewMode('after')}
                        className={`px-2 py-0.5 rounded font-medium ${
                          previewMode === 'after'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600'
                        }`}
                      >
                        Processed
                      </button>
                    </div>
                  )}
                </div>

                <div className="p-4 flex items-center justify-center min-h-[240px]">
                  {(a.category === 'image' || a.category === 'vector') && activePreviewUrl ? (
                    <div className="text-center space-y-2 w-full">
                      <img
                        src={activePreviewUrl}
                        alt={item.originalFile.name}
                        referrerPolicy="no-referrer"
                        className="max-h-[260px] max-w-full mx-auto object-contain rounded border border-slate-200 bg-white"
                      />
                      <div className="text-[11px] font-mono tabular-nums text-slate-500">
                        {previewMode === 'after' && out?.width && out?.height
                          ? `${out.width} × ${out.height} px · ${formatBytes(out.size)}`
                          : a.width && a.height
                          ? `${a.width} × ${a.height} px · ${formatBytes(a.byteSize)}`
                          : formatBytes(a.byteSize)}
                      </div>
                    </div>
                  ) : a.category === 'audio' && item.originalUrl ? (
                    <audio controls src={item.originalUrl} className="w-full" />
                  ) : a.category === 'video' && item.originalUrl ? (
                    <video
                      controls
                      src={item.originalUrl}
                      className="max-h-[240px] w-full rounded bg-black"
                    />
                  ) : a.isText && a.textPreview ? (
                    <pre className="w-full max-h-[260px] overflow-auto text-[11px] font-mono text-slate-800 bg-white border border-slate-200 rounded p-3 whitespace-pre-wrap break-words">
                      {a.textPreview}
                    </pre>
                  ) : (
                    <div className="text-center space-y-2 py-6">
                      <FileCode2 className="w-8 h-8 text-slate-400 mx-auto" />
                      <div className="text-xs font-medium text-slate-700">{a.detectedFormat}</div>
                      <div className="text-[11px] text-slate-500">
                        Inspect raw bytes in the Hex &amp; Byte Map tab.
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'diagnostics' && (
          <div className="space-y-6">
            {/* Applied Fixes & Transforms */}
            {out && (out.appliedFixes.length > 0 || out.appliedTransforms.length > 0) && (
              <div className="border border-emerald-200 bg-emerald-50/50 rounded-lg p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  Applied Repairs &amp; Pipeline Transforms ({out.durationMs} ms)
                </div>
                <ul className="space-y-1 pl-6 list-disc text-xs text-emerald-900">
                  {out.appliedFixes.map((fix, i) => (
                    <li key={`f-${i}`}>{fix}</li>
                  ))}
                  {out.appliedTransforms.map((t, i) => (
                    <li key={`t-${i}`}>{t}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Detected Diagnostics */}
            <div>
              <h4 className="text-xs font-semibold text-slate-900 mb-3">
                Detected Diagnostics ({a.issues.length})
              </h4>
              {a.issues.length === 0 ? (
                <div className="border border-slate-200 rounded-lg p-4 text-xs text-slate-600 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  No structural errors, extension mismatches, or encoding issues detected.
                </div>
              ) : (
                <div className="border border-slate-200 rounded-lg divide-y divide-slate-200">
                  {a.issues.map((issue) => (
                    <div key={issue.id} className="p-3.5 flex items-start justify-between gap-4">
                      <div className="flex items-start gap-2.5">
                        {issue.severity === 'error' ? (
                          <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
                        ) : issue.severity === 'warning' ? (
                          <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
                        ) : (
                          <Info className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                        )}
                        <div>
                          <div className="text-xs font-medium text-slate-900">{issue.title}</div>
                          <div className="text-xs text-slate-500 mt-0.5">{issue.detail}</div>
                        </div>
                      </div>
                      <span className="text-[11px] font-mono text-slate-500 whitespace-nowrap shrink-0">
                        {issue.autoFixable ? issue.fixActionLabel || 'Auto-fixable' : 'Manual'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Text Before / After Diff Preview */}
            {out?.textDiffPreview && (
              <div>
                <h4 className="text-xs font-semibold text-slate-900 mb-2">
                  Before / After Content Diff
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-600">
                      Original Input
                    </div>
                    <pre className="p-3 text-[11px] font-mono text-slate-700 max-h-56 overflow-auto whitespace-pre-wrap break-words">
                      {out.textDiffPreview.before}
                    </pre>
                  </div>
                  <div className="border border-slate-200 rounded-lg overflow-hidden">
                    <div className="px-3 py-1.5 bg-emerald-50 border-b border-emerald-200 text-[11px] font-medium text-emerald-800">
                      Repaired Output
                    </div>
                    <pre className="p-3 text-[11px] font-mono text-slate-900 max-h-56 overflow-auto whitespace-pre-wrap break-words">
                      {out.textDiffPreview.after}
                    </pre>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'hex' && (
          <div className="space-y-5">
            <div>
              <div className="text-xs font-semibold text-slate-900 mb-2">
                Header Bytes (Offset 0x0000 – 0x{Math.min(256, a.byteSize).toString(16).padStart(4, '0')})
              </div>
              <div className="border border-slate-200 rounded-lg overflow-x-auto bg-slate-50">
                <table className="w-full text-[11px] font-mono">
                  <tbody className="divide-y divide-slate-200/70">
                    {a.hexHeaderRows.map((row) => (
                      <tr key={row.offset} className="hover:bg-white">
                        <td className="py-1 px-3 text-slate-400 select-none whitespace-nowrap">
                          {row.offset.toString(16).padStart(8, '0')}
                        </td>
                        <td className="py-1 px-3 text-slate-800 whitespace-nowrap">
                          {row.hex.slice(0, 8).join(' ')}{' '}
                          <span className="text-slate-300">|</span>{' '}
                          {row.hex.slice(8, 16).join(' ')}
                        </td>
                        <td className="py-1 px-3 text-blue-700 border-l border-slate-200 whitespace-pre">
                          {row.ascii}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {a.hexTailRows.length > 0 && (
              <div>
                <div className="text-xs font-semibold text-slate-900 mb-2">
                  Trailer / EOF Bytes (Last {a.hexTailRows.length * 16} bytes)
                </div>
                <div className="border border-slate-200 rounded-lg overflow-x-auto bg-slate-50">
                  <table className="w-full text-[11px] font-mono">
                    <tbody className="divide-y divide-slate-200/70">
                      {a.hexTailRows.map((row) => (
                        <tr key={row.offset} className="hover:bg-white">
                          <td className="py-1 px-3 text-slate-400 select-none whitespace-nowrap">
                            {row.offset.toString(16).padStart(8, '0')}
                          </td>
                          <td className="py-1 px-3 text-slate-800 whitespace-nowrap">
                            {row.hex.slice(0, 8).join(' ')}{' '}
                            <span className="text-slate-300">|</span>{' '}
                            {row.hex.slice(8, 16).join(' ')}
                          </td>
                          <td className="py-1 px-3 text-blue-700 border-l border-slate-200 whitespace-pre">
                            {row.ascii}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
