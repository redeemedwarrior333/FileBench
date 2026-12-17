export type FileCategory =
  | 'image'
  | 'vector'
  | 'document'
  | 'text'
  | 'archive'
  | 'audio'
  | 'video'
  | 'font'
  | 'binary';

export type IssueSeverity = 'error' | 'warning' | 'info';

export interface DiagnosticIssue {
  id: string;
  severity: IssueSeverity;
  code: string;
  title: string;
  detail: string;
  autoFixable: boolean;
  fixActionLabel?: string;
}

export interface HexRow {
  offset: number;
  hex: string[];
  ascii: string;
}

export interface ArchiveEntrySummary {
  name: string;
  compressedSize: number;
  uncompressedSize: number;
}

export interface PdfMetadataSummary {
  title?: string;
  author?: string;
  creator?: string;
  producer?: string;
  pageCount: number;
  pageSizes: { width: number; height: number }[];
}

export interface FileAnalysis {
  detectedFormat: string;
  detectedExtension: string;
  declaredExtension: string;
  extensionMismatch: boolean;
  mimeType: string;
  category: FileCategory;
  byteSize: number;
  sha256: string;
  entropy: number;
  isText: boolean;
  encoding: string;
  hasBom: boolean;
  lineEnding: 'LF' | 'CRLF' | 'Mixed' | 'N/A';
  lineCount: number;
  nullByteRatio: number;
  width?: number;
  height?: number;
  colorInfo?: string;
  mediaDuration?: number;
  pdfMetadata?: PdfMetadataSummary;
  archiveEntries?: ArchiveEntrySummary[];
  textPreview?: string;
  hexHeaderRows: HexRow[];
  hexTailRows: HexRow[];
  byteHistogram: number[];
  issues: DiagnosticIssue[];
  summaryLine: string;
}

export interface FixOptions {
  fixExtensionMismatch: boolean;
  sanitizeFilename: boolean;
  repairImages: boolean;
  stripTrailingGarbage: boolean;
  repairJson: boolean;
  repairCsv: boolean;
  normalizeTextLineEndings: boolean;
  stripBomAndNulls: boolean;
  sanitizeSvg: boolean;
  rebuildPdf: boolean;
  stripTrailingZeroPadding: boolean;
}

export type ResizeMode = 'keep' | 'fit' | 'exact' | 'cover' | 'scale' | 'target-bytes';
export type PdfResizeMode = 'keep' | 'scale' | 'a4' | 'letter';
export type OutputImageFormat = 'original' | 'image/webp' | 'image/jpeg' | 'image/png';

export interface ResizeOptions {
  mode: ResizeMode;
  width: number;
  height: number;
  scalePercent: number;
  targetMaxKb: number;
  smoothing: 'high' | 'medium' | 'pixelated';
  outputImageFormat: OutputImageFormat;
  pdfMode: PdfResizeMode;
  pdfScalePercent: number;
  textMaxLines: number;
  splitLargeFiles: boolean;
  splitChunkMb: number;
}

export type CompressionStrategy = 'auto' | 'minify-or-reencode' | 'gzip' | 'zip-individual' | 'none';

export interface CompressOptions {
  strategy: CompressionStrategy;
  imageQuality: number; // 10 - 100
  zipLevel: number; // 1 - 9
  keepSmallerOnly: boolean;
  minifyTextFormats: boolean;
  compactPdfStreams: boolean;
}

export interface PipelineConfig {
  enableFix: boolean;
  enableResize: boolean;
  enableCompress: boolean;
  fix: FixOptions;
  resize: ResizeOptions;
  compress: CompressOptions;
  packageBatchAsZip: boolean;
}

export interface SplitPart {
  name: string;
  bytes: Uint8Array;
  size: number;
}

export interface ProcessedOutput {
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
  size: number;
  blobUrl: string;
  width?: number;
  height?: number;
  appliedFixes: string[];
  appliedTransforms: string[];
  textDiffPreview?: {
    before: string;
    after: string;
  };
  splitParts?: SplitPart[];
  durationMs: number;
}

export type BatchStatus = 'analyzing' | 'ready' | 'processing' | 'done' | 'error';

export interface BatchFileItem {
  id: string;
  originalFile: File;
  originalBytes: Uint8Array;
  originalUrl?: string;
  analysis?: FileAnalysis;
  output?: ProcessedOutput;
  status: BatchStatus;
  errorMessage?: string;
  selected: boolean;
  /** Manually chosen modified date (epoch ms) applied on ZIP export. */
  manualModifiedAt?: number;
}
