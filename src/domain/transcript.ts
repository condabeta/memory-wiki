import { z } from 'zod';

export const MessageSchema = z.object({
  role: z.string().min(1),
  content: z.string(),
});

/** Request body accepted by POST /transcripts. */
export const TranscriptInputSchema = z.object({
  title: z.string().max(300).optional(),
  messages: z.array(MessageSchema).min(1, 'transcript must contain at least one message'),
  metadata: z.record(z.unknown()).optional(),
});

export type TranscriptInputBody = z.infer<typeof TranscriptInputSchema>;

export type TranscriptStatus = 'pending' | 'processing' | 'completed' | 'failed';

export interface Transcript {
  id: string;
  title: string | null;
  messages: { role: string; content: string }[];
  metadata: Record<string, unknown>;
  status: TranscriptStatus;
  memoryPaths: string[];
  error: string | null;
  createdAt: Date;
  updatedAt: Date;
}
