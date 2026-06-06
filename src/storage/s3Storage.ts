import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
  HeadBucketCommand,
} from '@aws-sdk/client-s3';
import type { Readable } from 'node:stream';
import type { Storage, StorageObject, ListResult } from './storage';
import { config } from '../config';

async function streamToString(stream: Readable): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer));
  }
  return Buffer.concat(chunks).toString('utf-8');
}

/** S3 / MinIO-backed implementation of the {@link Storage} interface. */
export class S3Storage implements Storage {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(client?: S3Client, bucket?: string) {
    this.bucket = bucket ?? config.s3.bucket;
    this.client =
      client ??
      new S3Client({
        endpoint: config.s3.endpoint,
        region: config.s3.region,
        forcePathStyle: config.s3.forcePathStyle,
        // Only add CRC checksums when the API requires them. The SDK default
        // (WHEN_SUPPORTED) attaches CRC32 to every request, which some
        // S3-compatible stores (incl. older MinIO) reject and which pulls in a
        // dynamically-imported checksum module — avoid both.
        requestChecksumCalculation: 'WHEN_REQUIRED',
        responseChecksumValidation: 'WHEN_REQUIRED',
        credentials: {
          accessKeyId: config.s3.accessKeyId,
          secretAccessKey: config.s3.secretAccessKey,
        },
      });
  }

  /** Cheap readiness probe used by the worker/api on startup. */
  async ping(): Promise<void> {
    await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
  }

  async put(key: string, content: string, metadata: Record<string, string> = {}): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: content,
        ContentType: 'text/markdown; charset=utf-8',
        Metadata: metadata,
      }),
    );
  }

  async get(key: string): Promise<StorageObject | null> {
    try {
      const res = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      const content = res.Body ? await streamToString(res.Body as Readable) : '';
      return {
        key,
        content,
        metadata: res.Metadata ?? {},
        size: res.ContentLength ?? Buffer.byteLength(content),
        lastModified: res.LastModified ?? new Date(),
      };
    } catch (err: unknown) {
      if (isNotFound(err)) return null;
      throw err;
    }
  }

  async delete(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  async list(prefix: string, delimiter?: string): Promise<ListResult> {
    const result: ListResult = { keys: [], commonPrefixes: [] };
    let token: string | undefined;
    do {
      const res = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
          Delimiter: delimiter,
          ContinuationToken: token,
        }),
      );
      for (const obj of res.Contents ?? []) {
        if (!obj.Key) continue;
        result.keys.push({
          key: obj.Key,
          size: obj.Size ?? 0,
          lastModified: obj.LastModified ?? new Date(0),
        });
      }
      for (const cp of res.CommonPrefixes ?? []) {
        if (cp.Prefix) result.commonPrefixes.push(cp.Prefix);
      }
      token = res.IsTruncated ? res.NextContinuationToken : undefined;
    } while (token);
    return result;
  }

  async listAll(prefix: string): Promise<string[]> {
    const { keys } = await this.list(prefix);
    return keys.map((k) => k.key);
  }
}

function isNotFound(err: unknown): boolean {
  const e = err as { name?: string; $metadata?: { httpStatusCode?: number } };
  return e?.name === 'NoSuchKey' || e?.name === 'NotFound' || e?.$metadata?.httpStatusCode === 404;
}
