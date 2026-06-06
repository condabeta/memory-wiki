import type { Storage, StorageObject, ListResult } from './storage';

/**
 * In-memory {@link Storage} implementation used by unit and e2e tests.
 * Faithfully reproduces S3's delimited-listing semantics so the file-tree
 * layer can be exercised without any external services.
 */
export class InMemoryStorage implements Storage {
  private readonly objects = new Map<string, StorageObject>();

  async put(key: string, content: string, metadata: Record<string, string> = {}): Promise<void> {
    this.objects.set(key, {
      key,
      content,
      metadata,
      size: Buffer.byteLength(content),
      lastModified: new Date(),
    });
  }

  async get(key: string): Promise<StorageObject | null> {
    const obj = this.objects.get(key);
    return obj ? { ...obj, metadata: { ...obj.metadata } } : null;
  }

  async delete(key: string): Promise<void> {
    this.objects.delete(key);
  }

  async list(prefix: string, delimiter?: string): Promise<ListResult> {
    const result: ListResult = { keys: [], commonPrefixes: [] };
    const seenPrefixes = new Set<string>();

    for (const obj of this.objects.values()) {
      if (!obj.key.startsWith(prefix)) continue;

      if (delimiter) {
        const rest = obj.key.slice(prefix.length);
        const idx = rest.indexOf(delimiter);
        if (idx !== -1) {
          const common = prefix + rest.slice(0, idx + delimiter.length);
          if (!seenPrefixes.has(common)) {
            seenPrefixes.add(common);
            result.commonPrefixes.push(common);
          }
          continue;
        }
      }
      result.keys.push({ key: obj.key, size: obj.size, lastModified: obj.lastModified });
    }

    result.keys.sort((a, b) => a.key.localeCompare(b.key));
    result.commonPrefixes.sort();
    return result;
  }

  async listAll(prefix: string): Promise<string[]> {
    return [...this.objects.keys()].filter((k) => k.startsWith(prefix)).sort();
  }
}
