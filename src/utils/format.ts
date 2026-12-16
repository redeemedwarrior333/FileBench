export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let val = bytes / 1024;
  let unitIdx = 0;
  while (val >= 1024 && unitIdx < units.length - 1) {
    val /= 1024;
    unitIdx++;
  }
  return `${val >= 100 ? val.toFixed(0) : val >= 10 ? val.toFixed(1) : val.toFixed(2)} ${units[unitIdx]}`;
}

export function formatDeltaPercent(original: number, processed: number): string {
  if (original <= 0) return '0%';
  const diff = ((processed - original) / original) * 100;
  if (Math.abs(diff) < 0.1) return '0.0%';
  return `${diff > 0 ? '+' : ''}${diff.toFixed(1)}%`;
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function triggerBytesDownload(
  bytes: Uint8Array,
  mimeType: string,
  fileName: string
): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  triggerBlobDownload(new Blob([copy], { type: mimeType }), fileName);
}

export function describeEntropy(entropy: number): string {
  if (entropy < 1.5) return 'Sparse / heavily padded';
  if (entropy < 4.5) return 'Structured text or code';
  if (entropy < 6.8) return 'Mixed binary or media';
  return 'High entropy (compressed or encrypted)';
}
