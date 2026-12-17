import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { BatchFileItem } from '../types/filebench';

interface ManualFixDialogProps {
  item: BatchFileItem;
  onApply: (id: string, opts: { fileName: string; modifiedAt: number | null }) => void;
  onClose: () => void;
}

function toDatetimeLocalValue(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    d.getFullYear() +
    '-' +
    pad(d.getMonth() + 1) +
    '-' +
    pad(d.getDate()) +
    'T' +
    pad(d.getHours()) +
    ':' +
    pad(d.getMinutes())
  );
}

/**
 * Manual per-file fix: rename the file (for example correct a wrong
 * extension) and/or set its modified date. Applied files are re-analyzed.
 */
export const ManualFixDialog: React.FC<ManualFixDialogProps> = ({ item, onApply, onClose }) => {
  const [fileName, setFileName] = useState(item.originalFile.name);
  const [dateValue, setDateValue] = useState(() =>
    toDatetimeLocalValue(
      item.manualModifiedAt === undefined || item.manualModifiedAt === null
        ? item.originalFile.lastModified
        : item.manualModifiedAt
    )
  );
  const [useDate, setUseDate] = useState(item.manualModifiedAt !== undefined);
  const [touchedName, setTouchedName] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const trimmed = fileName.trim();
  const nameChanged = trimmed !== item.originalFile.name && trimmed.length > 0;
  const applyEnabled = nameChanged || (useDate && dateValue !== '');

  const detected = item.analysis;

  const handleApply = () => {
    if (!applyEnabled) return;
    let modifiedAt: number | null = null;
    if (useDate && dateValue) {
      const parsed = new Date(dateValue).getTime();
      modifiedAt = Number.isFinite(parsed) ? parsed : null;
    }
    onApply(item.id, { fileName: trimmed || item.originalFile.name, modifiedAt });
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white border border-slate-200 rounded-lg shadow-xl w-full max-w-md"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">Manual Fix</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors"
            aria-label="Close manual fix dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Rename / fix extension */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1" htmlFor="fb-name">
              File name &amp; extension
            </label>
            <input
              id="fb-name"
              type="text"
              value={fileName}
              onChange={(e) => {
                setFileName(e.target.value);
                setTouchedName(true);
              }}
              className="w-full rounded border border-slate-200 px-2.5 py-1.5 text-xs font-mono text-slate-900 focus:border-blue-500 focus:outline-none"
            />
            {detected && (
              <p className="text-[11px] text-slate-500 mt-1.5">
                Detected format:{' '}
                <span className="font-medium text-slate-700">{detected.detectedFormat}</span>
                {detected.extensionMismatch ? (
                  <span className="text-amber-700">
                    {' - current .'}
                    {detected.declaredExtension}
                    {' looks wrong, try .'}
                    {detected.detectedExtension}
                  </span>
                ) : (
                  ' - extension looks valid'
                )}
              </p>
            )}
            {touchedName && trimmed === '' && (
              <p className="text-[11px] text-red-600 mt-1">File name cannot be empty.</p>
            )}
          </div>

          {/* Modified date */}
          <div>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={useDate}
                onChange={(e) => setUseDate(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
              />
              <span>Set file modified date (used for ZIP exports)</span>
            </label>
            <input
              type="datetime-local"
              value={dateValue}
              disabled={!useDate}
              onChange={(e) => setDateValue(e.target.value)}
              className="mt-1.5 w-full rounded border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none disabled:bg-slate-50 disabled:text-slate-400"
            />
          </div>

          <p className="text-[11px] text-slate-500 leading-relaxed">
            Applying rebuilds the file entry with the new name and date, revokes any previous
            output, and re-runs the magic-byte analysis.
          </p>
        </div>

        <div className="px-5 py-3 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleApply}
            disabled={!applyEnabled}
            className="px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 disabled:text-slate-500 rounded-md transition-colors"
          >
            Apply Fix
          </button>
        </div>
      </div>
    </div>
  );
};
