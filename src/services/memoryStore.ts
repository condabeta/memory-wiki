import type { Storage } from '../storage/storage';
import {
  type Memory,
  type Frontmatter,
  parseMemory,
  serializeMemory,
  pathToKey,
  keyToPath,
  normalizePath,
  TREE_PREFIX,
} from '../domain/memory';
import { NotFound, BadRequest } from '../lib/errors';

export interface LsEntry {
  name: string;
  path: string;
  type: 'dir' | 'file';
  size?: number;
  title?: string;
  summary?: string;
  updatedAt?: string;
}

export interface GrepMatch {
  path: string;
  lineNumber: number;
  line: string;
}

export interface GrepOptions {
  ignoreCase?: boolean;
  /** Restrict the search to a sub-path of the tree. */
  path?: string;
  maxResults?: number;
}

/**
 * A navigable, unix-like file tree of memories backed by object storage.
 *
 * Exposes the three operations the API mirrors — `ls`, `cat`, `grep` — plus the
 * `read`/`upsert`/`delete` primitives the memory generator uses to apply LLM
 * output. All paths are logical (relative to the tree root); the mapping to
 * object keys lives in `domain/memory`.
 */
export class MemoryStore {
  constructor(private readonly storage: Storage) {}

  /** List the immediate children (dirs + files) of a directory path. */
  async ls(dirPath = ''): Promise<LsEntry[]> {
    const logical = normalizePath(dirPath);
    // Ensure a trailing slash so prefix listing returns children, not siblings.
    const prefix = logical === '' ? TREE_PREFIX : `${TREE_PREFIX}${logical.replace(/\/$/, '')}/`;
    const { keys, commonPrefixes } = await this.storage.list(prefix, '/');

    const dirs: LsEntry[] = commonPrefixes.map((cp) => {
      const path = keyToPath(cp).replace(/\/$/, '');
      return { name: basename(path), path, type: 'dir' };
    });

    const files: LsEntry[] = [];
    for (const k of keys) {
      const obj = await this.storage.get(k.key);
      const path = keyToPath(k.key);
      const entry: LsEntry = { name: basename(path), path, type: 'file', size: k.size };
      if (obj) {
        try {
          const mem = parseMemory(path, obj.content);
          entry.title = mem.frontmatter.title;
          entry.summary = mem.frontmatter.summary;
          entry.updatedAt = mem.frontmatter.updated_at;
        } catch {
          /* tolerate non-conforming files in listings */
        }
      }
      files.push(entry);
    }

    if (dirs.length === 0 && files.length === 0 && logical !== '') {
      throw NotFound(`No such directory: /${logical}`);
    }
    return [...dirs.sort(byName), ...files.sort(byName)];
  }

  /** Read and parse a single memory file. Throws 404 if missing. */
  async cat(filePath: string): Promise<Memory> {
    const path = normalizePath(filePath);
    if (path === '' || path.endsWith('/')) throw BadRequest(`Not a file: /${path}`);
    const obj = await this.storage.get(pathToKey(path));
    if (!obj) throw NotFound(`No such file: /${path}`);
    return parseMemory(path, obj.content);
  }

  /** Like `cat` but returns null instead of throwing when absent. */
  async read(filePath: string): Promise<Memory | null> {
    const obj = await this.storage.get(pathToKey(normalizePath(filePath)));
    if (!obj) return null;
    return parseMemory(normalizePath(filePath), obj.content);
  }

  /** Search line-by-line across the tree for a regex pattern. */
  async grep(pattern: string, opts: GrepOptions = {}): Promise<GrepMatch[]> {
    let regex: RegExp;
    try {
      regex = new RegExp(pattern, opts.ignoreCase ? 'i' : '');
    } catch (err) {
      throw BadRequest(`Invalid regular expression: ${(err as Error).message}`);
    }

    const sub = opts.path ? normalizePath(opts.path).replace(/\/$/, '') : '';
    const prefix = sub ? `${TREE_PREFIX}${sub}/` : TREE_PREFIX;
    const max = opts.maxResults ?? 200;

    const keys = await this.storage.listAll(prefix);
    const matches: GrepMatch[] = [];

    for (const key of keys.sort()) {
      const obj = await this.storage.get(key);
      if (!obj) continue;
      const path = keyToPath(key);
      const lines = obj.content.split('\n');
      for (let i = 0; i < lines.length; i++) {
        if (regex.test(lines[i])) {
          matches.push({ path, lineNumber: i + 1, line: lines[i] });
          if (matches.length >= max) return matches;
        }
      }
    }
    return matches;
  }

  /** All memory files in the tree, parsed. Used for retrieval/context. */
  async listAllMemories(): Promise<Memory[]> {
    const keys = await this.storage.listAll(TREE_PREFIX);
    const out: Memory[] = [];
    for (const key of keys) {
      const obj = await this.storage.get(key);
      if (!obj) continue;
      try {
        out.push(parseMemory(keyToPath(key), obj.content));
      } catch {
        /* skip malformed */
      }
    }
    return out;
  }

  /** Create or overwrite a memory file with fully-formed frontmatter + body. */
  async write(path: string, frontmatter: Frontmatter, body: string): Promise<void> {
    const logical = normalizePath(path);
    // S3 user-metadata must be ASCII; the canonical metadata lives in the
    // frontmatter — these are just convenience headers, so sanitize freely.
    await this.storage.put(pathToKey(logical), serializeMemory(frontmatter, body), {
      title: asciiSafe(frontmatter.title).slice(0, 256),
      category: frontmatter.category,
      version: String(frontmatter.version),
    });
  }

  async delete(path: string): Promise<void> {
    await this.storage.delete(pathToKey(normalizePath(path)));
  }
}

function asciiSafe(s: string): string {
  // Replace any non-printable-ASCII char so it is safe as an S3 metadata value.
  return s.replace(/[^\x20-\x7E]/g, '?');
}

function basename(path: string): string {
  const parts = path.replace(/\/$/, '').split('/');
  return parts[parts.length - 1] ?? path;
}

function byName(a: LsEntry, b: LsEntry): number {
  return a.name.localeCompare(b.name);
}
