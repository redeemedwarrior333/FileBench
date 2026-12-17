import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FolderUp, Plus, X } from 'lucide-react';
import { analyzeFile } from './engine/analyzer';
import {
  buildBatchZipArchive,
  DEFAULT_PIPELINE_CONFIG,
  generateSampleBatchFiles,
  runPipelineForItem,
} from './engine/pipeline';
import { BatchQueueTable } from './components/BatchQueueTable';
import { FileInspectorPanel } from './components/FileInspectorPanel';
import { ManualFixDialog } from './components/ManualFixDialog';
import { PipelineSidebar } from './components/PipelineSidebar';
import { FormatsView, PresetsView } from './components/PresetsAndFormatsView';
import type { BatchFileItem, PipelineConfig } from './types/filebench';
import { triggerBlobDownload, triggerBytesDownload } from './utils/format';

type ActiveSection = 'queue' | 'inspector' | 'presets' | 'formats';

// Fallback ID generator: crypto.randomUUID is unavailable on some Android
// WebViews, which used to crash file ingestion with a TypeError.
const makeId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    try {
      return crypto.randomUUID();
    } catch {
      // fall through to the manual generator
    }
  }
  return (
    'fb-' +
    Date.now().toString(36) +
    '-' +
    Math.random().toString(36).slice(2, 10) +
    '-' +
    Math.random().toString(36).slice(2, 6)
  );
};

export default function App() {
  const [section, setSection] = useState<ActiveSection>('queue');
  const [items, setItems] = useState<BatchFileItem[]>([]);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [config, setConfig] = useState<PipelineConfig>(DEFAULT_PIPELINE_CONFIG);
  const [isProcessingBatch, setIsProcessingBatch] = useState(false);
  const [isLoadingSamples, setIsLoadingSamples] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [manualFixId, setManualFixId] = useState<string | null>(null);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const itemsRef = useRef<BatchFileItem[]>([]);
  itemsRef.current = items;

  // Surface any runtime error on-screen. In the Android APK there is no
  // devtools console, so without this a crash looks like "buttons do nothing".
  useEffect(() => {
    const handleError = (message: string) => {
      setRuntimeError((prev) => prev || message);
    };
    const onWindowError = (e: ErrorEvent) => {
      handleError(e.message || 'Unknown script error');
    };
    const onRejection = (e: PromiseRejectionEvent) => {
      const reason = e.reason;
      handleError(
        reason instanceof Error
          ? reason.message
          : String(reason === undefined || reason === null ? 'Unhandled promise rejection' : reason)
      );
    };
    window.addEventListener('error', onWindowError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onWindowError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);

  useEffect(() => {
    return () => {
      for (const item of itemsRef.current) {
        if (item.originalUrl) URL.revokeObjectURL(item.originalUrl);
        if (item.output?.blobUrl) URL.revokeObjectURL(item.output.blobUrl);
      }
    };
  }, []);

  const ingestFiles = useCallback(async (fileList: File[]) => {
    if (fileList.length === 0) return;

    const staged: BatchFileItem[] = await Promise.all(
      fileList.map(async (file) => {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        const originalUrl = URL.createObjectURL(file);
        return {
          id: makeId(),
          originalFile: file,
          originalBytes: bytes,
          originalUrl,
          status: 'analyzing' as const,
          selected: true,
        };
      })
    );

    setItems((prev) => [...prev, ...staged]);
    setSelectedItemId((prev) => prev || staged[0]?.id || null);

    // Analyze each ingested file asynchronously and update queue live
    await Promise.all(
      staged.map(async (entry) => {
        try {
          const analysis = await analyzeFile(entry.originalFile, entry.originalBytes);
          setItems((prev) =>
            prev.map((it) =>
              it.id === entry.id ? { ...it, analysis, status: 'ready' } : it
            )
          );
        } catch (err) {
          setItems((prev) =>
            prev.map((it) =>
              it.id === entry.id
                ? {
                    ...it,
                    status: 'error',
                    errorMessage: err instanceof Error ? err.message : 'Analysis failed',
                  }
                : it
            )
          );
        }
      })
    );
  }, []);

  const handleLoadSamples = async () => {
    setIsLoadingSamples(true);
    try {
      const sampleFiles = await generateSampleBatchFiles();
      await ingestFiles(sampleFiles);
    } finally {
      setIsLoadingSamples(false);
    }
  };

  const processItemById = useCallback(
    async (id: string, activeConfig: PipelineConfig) => {
      const target = itemsRef.current.find((i) => i.id === id);
      if (!target || !target.analysis) return;

      setItems((prev) =>
        prev.map((it) => (it.id === id ? { ...it, status: 'processing', errorMessage: undefined } : it))
      );

      try {
        const output = await runPipelineForItem(target, activeConfig);
        setItems((prev) =>
          prev.map((it) => {
            if (it.id !== id) return it;
            if (it.output?.blobUrl) URL.revokeObjectURL(it.output.blobUrl);
            return { ...it, output, status: 'done' };
          })
        );
      } catch (err) {
        setItems((prev) =>
          prev.map((it) =>
            it.id === id
              ? {
                  ...it,
                  status: 'error',
                  errorMessage: err instanceof Error ? err.message : 'Processing failed',
                }
              : it
          )
        );
      }
    },
    []
  );

  const handleRunBatch = async () => {
    const current = itemsRef.current;
    const selected = current.filter((it) => it.selected && it.analysis);
    const targets = selected.length > 0 ? selected : current.filter((it) => it.analysis);
    if (targets.length === 0) return;

    setIsProcessingBatch(true);
    try {
      for (const item of targets) {
        await processItemById(item.id, config);
      }
      if (config.packageBatchAsZip) {
        const latest = itemsRef.current.filter((it) =>
          targets.some((t) => t.id === it.id)
        );
        const archive = buildBatchZipArchive(latest, config.compress.zipLevel);
        triggerBlobDownload(archive.blob, archive.fileName);
      }
    } finally {
      setIsProcessingBatch(false);
    }
  };

  const handleDownloadSingle = (item: BatchFileItem) => {
    if (!item.output) return;
    if (item.output.splitParts && item.output.splitParts.length > 0) {
      const zip = buildBatchZipArchive([item], config.compress.zipLevel);
      triggerBlobDownload(zip.blob, `${item.output.fileName}_parts.zip`);
      return;
    }
    triggerBytesDownload(item.output.bytes, item.output.mimeType, item.output.fileName);
  };

  const handleDownloadAllZip = () => {
    const current = itemsRef.current;
    if (current.length === 0) return;
    const archive = buildBatchZipArchive(current, config.compress.zipLevel);
    triggerBlobDownload(archive.blob, archive.fileName);
  };

  const handleRemoveSingle = (id: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target?.originalUrl) URL.revokeObjectURL(target.originalUrl);
      if (target?.output?.blobUrl) URL.revokeObjectURL(target.output.blobUrl);
      const next = prev.filter((i) => i.id !== id);
      if (selectedItemId === id) {
        setSelectedItemId(next[0]?.id || null);
      }
      return next;
    });
  };

  const handleClearAll = () => {
    for (const item of itemsRef.current) {
      if (item.originalUrl) URL.revokeObjectURL(item.originalUrl);
      if (item.output?.blobUrl) URL.revokeObjectURL(item.output.blobUrl);
    }
    setItems([]);
    setSelectedItemId(null);
    setManualFixId(null);
  };

  // Manual fix: rename the file (e.g. correct a wrong extension) and/or set
  // its modified date. The File is rebuilt with the new name/date and the
  // magic-byte analysis is re-run so extension checks stay accurate.
  const handleApplyManualFix = async (
    id: string,
    opts: { fileName: string; modifiedAt: number | null }
  ) => {
    const target = itemsRef.current.find((i) => i.id === id);
    if (!target) return;

    const renamed = new File([target.originalBytes], opts.fileName, {
      type: target.originalFile.type,
      lastModified: opts.modifiedAt === null ? target.originalFile.lastModified : opts.modifiedAt,
    });

    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id) return it;
        if (it.output && it.output.blobUrl) URL.revokeObjectURL(it.output.blobUrl);
        return {
          ...it,
          originalFile: renamed,
          manualModifiedAt: opts.modifiedAt === null ? undefined : opts.modifiedAt,
          analysis: undefined,
          output: undefined,
          status: 'analyzing' as const,
          errorMessage: undefined,
        };
      })
    );
    setManualFixId(null);

    try {
      const analysis = await analyzeFile(renamed, target.originalBytes);
      setItems((prev) =>
        prev.map((it) => (it.id === id ? { ...it, analysis, status: 'ready' as const } : it))
      );
    } catch (err) {
      setItems((prev) =>
        prev.map((it) =>
          it.id === id
            ? {
                ...it,
                status: 'error' as const,
                errorMessage: err instanceof Error ? err.message : 'Analysis failed',
              }
            : it
        )
      );
    }
  };

  const selectedItem = useMemo(
    () => items.find((i) => i.id === selectedItemId) || items[0] || null,
    [items, selectedItemId]
  );

  const manualFixItem = useMemo(
    () => items.find((i) => i.id === manualFixId) || null,
    [items, manualFixId]
  );

  const selectedCount = useMemo(() => items.filter((i) => i.selected).length, [items]);

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = Array.from(e.dataTransfer.files);
    if (dropped.length > 0) {
      await ingestFiles(dropped);
      setSection('queue');
    }
  };

  return (
    <div
      className="min-h-screen bg-slate-50 text-slate-900 flex flex-col"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDragging(false);
      }}
      onDrop={handleDrop}
    >
      {/* On-screen runtime error reporter (visible in the APK too) */}
      {runtimeError && (
        <div className="fixed bottom-3 left-3 right-3 z-50 max-w-3xl mx-auto bg-red-600 text-white text-xs rounded-lg px-4 py-3 shadow-lg flex items-start gap-3">
          <div className="flex-1 break-words">
            <span className="font-semibold">Runtime error: </span>
            {runtimeError}
          </div>
          <button
            type="button"
            onClick={() => setRuntimeError(null)}
            className="shrink-0 p-1 hover:bg-red-500 rounded"
            aria-label="Dismiss error"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Hidden File & Folder Inputs.
          NOTE: deliberately NOT display:none. Some Android WebViews refuse to
          open the file picker for inputs hidden with display:none, which made
          the Add Files button appear dead in the APK. They are moved off-screen
          with the .fb-offscreen-input class instead. */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="fb-offscreen-input"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          void ingestFiles(files);
          e.target.value = '';
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        webkitdirectory=""
        className="fb-offscreen-input"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          void ingestFiles(files);
          e.target.value = '';
        }}
      />

      {/* Strict 3-Zone Top Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1440px] mx-auto px-6 h-14 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setSection('queue')}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            FileBench
          </button>

          <nav className="flex items-center gap-6 text-sm font-medium">
            {(
              [
                ['queue', 'Queue'],
                ['inspector', 'Inspector'],
                ['presets', 'Presets'],
                ['formats', 'Formats'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSection(key)}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  section === key
                    ? 'border-blue-600 text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Files
            </button>
          </div>
        </div>
      </header>

      {/* Drag Overlay */}
      {isDragging && (
        <div className="fixed inset-0 z-40 bg-blue-600/10 border-2 border-dashed border-blue-600 flex items-center justify-center pointer-events-none">
          <div className="bg-white border border-slate-200 rounded-lg px-6 py-4 shadow-sm text-sm font-semibold text-slate-900">
            Drop files anywhere to add them to the batch queue
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-6">
        {section === 'presets' ? (
          <PresetsView
            onApplyPreset={(nextConfig) => {
              setConfig(nextConfig);
              setSection('queue');
            }}
          />
        ) : section === 'formats' ? (
          <FormatsView />
        ) : (
          <div className="flex flex-col lg:flex-row gap-6 items-start">
            <PipelineSidebar
              config={config}
              onChange={setConfig}
              onRunBatch={handleRunBatch}
              isProcessing={isProcessingBatch}
              fileCount={items.length}
              selectedCount={selectedCount}
            />

            <div className="flex-1 min-w-0 w-full space-y-5">
              {/* Secondary Workspace Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-lg font-semibold text-slate-900">
                    {section === 'inspector' ? 'Deep File Inspector' : 'Batch Workspace'}
                  </h1>
                  <p className="text-xs text-slate-500">
                    Magic-byte diagnostics, structural repair, dimension or byte-budget resizing,
                    and adaptive compression
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => folderInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
                  >
                    <FolderUp className="w-3.5 h-3.5 text-slate-500" />
                    Add Folder
                  </button>
                  {items.length > 0 && (
                    <button
                      type="button"
                      onClick={handleLoadSamples}
                      disabled={isLoadingSamples}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
                    >
                      Load Samples
                    </button>
                  )}
                </div>
              </div>

              {section === 'queue' && (
                <>
                  <BatchQueueTable
                    items={items}
                    selectedItemId={selectedItem?.id || null}
                    onSelectInspect={(id) => setSelectedItemId(id)}
                    onToggleChecked={(id) =>
                      setItems((prev) =>
                        prev.map((it) => (it.id === id ? { ...it, selected: !it.selected } : it))
                      )
                    }
                    onToggleAllChecked={(checked) =>
                      setItems((prev) => prev.map((it) => ({ ...it, selected: checked })))
                    }
                    onProcessSingle={(id) => void processItemById(id, config)}
                    onDownloadSingle={handleDownloadSingle}
                    onRemoveSingle={handleRemoveSingle}
                    onClearAll={handleClearAll}
                    onDownloadAllZip={handleDownloadAllZip}
                    onTriggerFilePicker={() => fileInputRef.current?.click()}
                    onLoadSampleBatch={handleLoadSamples}
                    onManualFix={(id) => setManualFixId(id)}
                    isLoadingSamples={isLoadingSamples}
                  />

                  {selectedItem && (
                    <FileInspectorPanel
                      item={selectedItem}
                      onProcessSingle={(id) => void processItemById(id, config)}
                      onDownloadSingle={handleDownloadSingle}
                    />
                  )}
                </>
              )}

              {section === 'inspector' && (
                <FileInspectorPanel
                  item={selectedItem}
                  onProcessSingle={(id) => void processItemById(id, config)}
                  onDownloadSingle={handleDownloadSingle}
                />
              )}
            </div>
          </div>
        )}
      </main>

      {/* Manual Fix Dialog (rename / fix date) */}
      {manualFixItem && (
        <ManualFixDialog
          item={manualFixItem}
          onApply={handleApplyManualFix}
          onClose={() => setManualFixId(null)}
        />
      )}
    </div>
  );
}
