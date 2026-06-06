/**
 * Low-level object-storage abstraction.
 *
 * Everything above this layer (the memory file-tree) is implemented purely in
 * terms of these primitives, so the same code runs against S3/MinIO in
 * production and against an in-memory map in unit/e2e tests.
 */

export interface StorageObject {
  key: string;
  content: string;
  /** User-defined metadata persisted alongside the object. */
  metadata: Record<string, string>;
  /** Size in bytes of the UTF-8 content. */
  size: number;
  lastModified: Date;
}

/** Result of a delimited listing — mirrors S3 ListObjectsV2 semantics. */
export interface ListResult {
  /** "Files" directly under the prefix. */
  keys: { key: string; size: number; lastModified: Date }[];
  /** "Subdirectories" (common prefixes) directly under the prefix. */
  commonPrefixes: string[];
}

export interface Storage {
  put(key: string, content: string, metadata?: Record<string, string>): Promise<void>;
  get(key: string): Promise<StorageObject | null>;
  delete(key: string): Promise<void>;
  /** List objects under `prefix`. When `delimiter` is given, roll up sub-paths. */
  list(prefix: string, delimiter?: string): Promise<ListResult>;
  /** Flat list of every key under a prefix (no delimiter roll-up). */
  listAll(prefix: string): Promise<string[]>;
}
