import { z } from 'zod';

const TagValueSchema = z.union([
  z.string(),
  z.array(
    z.union([
      z.string(),
      z.object({
        name: z.string(),
        color: z.string().optional(),
      }),
    ])
  ),
]);

export const RawPearlSchema = z.object({
  id: z.string(),
  title: z.string(),
  secret: z.string(),
  username: z.string().nullable().optional(),
  url: z.string().nullable().optional(),
  uris: z.string().nullable().optional(),
  type: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  tags: TagValueSchema.nullable().optional(),
  notes: z.string().nullable().optional(),
  totp_secret: z.string().nullable().optional(),
  password_history: z.string().nullable().optional(),
  attachments: z.string().nullable().optional(),
  custom_fields: z.string().nullable().optional(),
  created_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
  deleted_at: z.string().nullable().optional(),
  archived_at: z.string().nullable().optional(),
});

export type RawPearl = z.infer<typeof RawPearlSchema>;

export const RawNoteSchema = z.object({
  id: z.string(),
  title: z.string(),
  content: z.string(),
  category: z.string().nullable().optional(),
  tags: TagValueSchema.nullable().optional(),
  custom_fields: z.string().nullable().optional(),
  attachments: z.string().nullable().optional(),
  created_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
  deleted_at: z.string().nullable().optional(),
  archived_at: z.string().nullable().optional(),
});

export type RawNote = z.infer<typeof RawNoteSchema>;

export const RawSshKeySchema = z.object({
  id: z.string(),
  title: z.string(),
  key_value: z.string(),
  username: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  tags: TagValueSchema.nullable().optional(),
  custom_fields: z.string().nullable().optional(),
  attachments: z.string().nullable().optional(),
  created_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
  deleted_at: z.string().nullable().optional(),
  archived_at: z.string().nullable().optional(),
});

export type RawSshKey = z.infer<typeof RawSshKeySchema>;

export const RawAttachmentSchema = z.object({
  id: z.string(),
  title: z.string().nullable().optional(),
  file_name: z.string().nullable().optional(),
  mime_type: z.string().nullable().optional(),
  file_size: z.number().nullable().optional(),
  size_bytes: z.number().nullable().optional(),
  parent_id: z.string().nullable().optional(),
  parent_type: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  created_at: z.string().nullable().optional(),
  deleted_at: z.string().nullable().optional(),
  archived_at: z.string().nullable().optional(),
});

export type RawAttachment = z.infer<typeof RawAttachmentSchema>;

export function createVaultListResponseSchema<T extends z.ZodTypeAny>(itemSchema: T) {
  return z.object({
    success: z.literal(true),
    data: z.array(itemSchema),
  });
}

export const EncryptedVaultCacheSchema = z.object({
  lastSyncedAt: z.string(),
  pearls: z.array(RawPearlSchema),
  notes: z.array(RawNoteSchema),
  keys: z.array(RawSshKeySchema),
  attachments: z.array(RawAttachmentSchema),
});

export type EncryptedVaultCache = z.infer<typeof EncryptedVaultCacheSchema>;

export type VaultItemKind = 'login' | 'note' | 'key' | 'attachment';

export interface LinkedAttachmentRef {
  id: string;
  fileName: string;
  mimeType?: string;
  fileSize?: number;
}

export interface DecryptedVaultItem {
  id: string;
  kind: VaultItemKind;
  type: string;
  title: string;
  username: string;
  secret: string;
  totpSecret: string;
  url: string;
  uris: string[];
  category: string;
  tags: string[];
  notes: string;
  customFields: string;
  linkedAttachments: LinkedAttachmentRef[];
  rawAttachmentsJson?: string;
  fileName?: string;
  fileSize?: number;
  mimeType?: string;
  createdAt: string;
  decryptionFailed?: boolean;
}
