import { apiClient, apiClientText } from './apiClient';
import { decryptShellField, encryptShellField, type ShellFieldKey } from '../crypto/aesGcm';
import {
  createVaultListResponseSchema,
  EncryptedVaultCacheSchema,
  RawPearlSchema,
  RawNoteSchema,
  RawSshKeySchema,
  RawAttachmentSchema,
  type EncryptedVaultCache,
  type DecryptedVaultItem,
  type LinkedAttachmentRef,
} from '../types/vault';

const VAULT_CACHE_STORAGE_KEY = 'sg_vault_cache';

const PearlsResponseSchema = createVaultListResponseSchema(RawPearlSchema);
const NotesResponseSchema = createVaultListResponseSchema(RawNoteSchema);
const KeysResponseSchema = createVaultListResponseSchema(RawSshKeySchema);
const AttachmentsResponseSchema = createVaultListResponseSchema(RawAttachmentSchema);

export interface ServerEndpointConfig {
  protocol: string;
  host: string;
  port: string;
}

export function getSavedEndpointConfig(): ServerEndpointConfig {
  if (typeof localStorage === 'undefined') {
    return { protocol: 'https://', host: '', port: '' };
  }
  return {
    protocol: localStorage.getItem('sg_protocol') || 'https://',
    host: localStorage.getItem('sg_host') || '',
    port: localStorage.getItem('sg_port') || '',
  };
}

function parseTags(raw: unknown): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw
      .map((entry) => {
        if (typeof entry === 'string') return entry;
        if (entry && typeof entry === 'object' && 'name' in entry && typeof entry.name === 'string') {
          return entry.name;
        }
        return '';
      })
      .filter(Boolean);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        return parseTags(JSON.parse(trimmed));
      } catch {
        // Fallback to comma-separated
      }
    }
    return trimmed
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
  }
  return [];
}

function parseUris(rawUris: string | null | undefined, primaryUrl: string | null | undefined): string[] {
  const collected: string[] = [];
  if (primaryUrl && primaryUrl.trim()) {
    collected.push(primaryUrl.trim());
  }
  if (rawUris && rawUris.trim()) {
    try {
      const parsed: unknown = JSON.parse(rawUris);
      if (Array.isArray(parsed)) {
        for (const entry of parsed) {
          if (typeof entry === 'string' && entry.trim()) {
            collected.push(entry.trim());
          } else if (entry && typeof entry === 'object' && 'uri' in entry && typeof entry.uri === 'string' && entry.uri.trim()) {
            collected.push(entry.uri.trim());
          }
        }
      }
    } catch {
      // Ignore malformed URIs JSON
    }
  }
  return Array.from(new Set(collected));
}

async function saveCiphertextCache(cache: EncryptedVaultCache): Promise<void> {
  if (typeof chrome !== 'undefined' && typeof chrome.storage?.local?.set === 'function') {
    await chrome.storage.local.set({ [VAULT_CACHE_STORAGE_KEY]: cache });
  }
}

async function readCiphertextCache(): Promise<EncryptedVaultCache | null> {
  if (typeof chrome === 'undefined' || typeof chrome.storage?.local?.get !== 'function') {
    return null;
  }
  try {
    const stored = await chrome.storage.local.get(VAULT_CACHE_STORAGE_KEY);
    const parsed = EncryptedVaultCacheSchema.safeParse(stored?.[VAULT_CACHE_STORAGE_KEY]);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function clearVaultCache(): Promise<void> {
  if (typeof chrome !== 'undefined' && typeof chrome.storage?.local?.remove === 'function') {
    await chrome.storage.local.remove(VAULT_CACHE_STORAGE_KEY);
  }
}

function resolveLinkedAttachments(
  itemId: string,
  rawAttachments: string | null | undefined,
  allAttachments: EncryptedVaultCache['attachments']
): LinkedAttachmentRef[] {
  const byId = new Map<string, LinkedAttachmentRef>();

  // 1. Match attachments explicitly linked via parent_id
  for (const att of allAttachments) {
    if (att.deleted_at || att.archived_at) continue;
    if (att.parent_id === itemId) {
      byId.set(att.id, {
        id: att.id,
        fileName: att.file_name || att.title || 'Encrypted File',
        mimeType: att.mime_type || undefined,
        fileSize: att.size_bytes ?? att.file_size ?? undefined,
      });
    }
  }

  // 2. Match attachments referenced inside item.attachments JSON array
  if (rawAttachments && rawAttachments.trim()) {
    try {
      const parsed: unknown = JSON.parse(rawAttachments);
      if (Array.isArray(parsed)) {
        for (const entry of parsed) {
          if (typeof entry === 'string' && entry.trim()) {
            const meta = allAttachments.find((a) => a.id === entry && !a.deleted_at && !a.archived_at);
            if (meta && !byId.has(meta.id)) {
              byId.set(meta.id, {
                id: meta.id,
                fileName: meta.file_name || meta.title || 'Encrypted File',
                mimeType: meta.mime_type || undefined,
                fileSize: meta.size_bytes ?? meta.file_size ?? undefined,
              });
            } else if (!byId.has(entry)) {
              byId.set(entry, { id: entry, fileName: entry });
            }
          } else if (entry && typeof entry === 'object' && 'id' in entry && typeof entry.id === 'string') {
            const obj = entry as { id: string; file_name?: string; fileName?: string; mime_type?: string; file_size?: number; size_bytes?: number };
            const meta = allAttachments.find((a) => a.id === obj.id);
            if (!byId.has(obj.id)) {
              byId.set(obj.id, {
                id: obj.id,
                fileName: obj.file_name || obj.fileName || meta?.file_name || meta?.title || 'Encrypted File',
                mimeType: obj.mime_type || meta?.mime_type || undefined,
                fileSize: obj.size_bytes ?? obj.file_size ?? meta?.size_bytes ?? meta?.file_size ?? undefined,
              });
            }
          }
        }
      }
    } catch {
      // Ignore malformed attachments JSON
    }
  }

  return Array.from(byId.values());
}

/**
 * Decrypts cached server ciphertext envelopes strictly in volatile memory.
 * Excludes soft-deleted or archived items from the active dashboard view.
 */
export async function decryptVaultCache(
  cache: EncryptedVaultCache,
  shellKey: ShellFieldKey
): Promise<DecryptedVaultItem[]> {
  const decryptedPearls = await Promise.all(
    cache.pearls
      .filter((p) => !p.deleted_at && !p.archived_at)
      .map(async (p): Promise<DecryptedVaultItem> => {
        let secret = '';
        let totpSecret = '';
        let customFields = '';
        let decryptionFailed = false;

        try {
          secret = await decryptShellField(p.secret, shellKey, 'vault_pearls', p.id);
        } catch {
          secret = '⚠️ [Decryption Failed]';
          decryptionFailed = true;
        }

        if (p.totp_secret) {
          try {
            totpSecret = await decryptShellField(p.totp_secret, shellKey, 'vault_pearls_totp', p.id);
          } catch {
            totpSecret = '';
          }
        }

        if (p.custom_fields) {
          try {
            customFields = await decryptShellField(p.custom_fields, shellKey, 'vault_pearls_custom', p.id);
          } catch {
            customFields = '';
          }
        }

        return {
          id: p.id,
          kind: 'login',
          type: p.type || 'password',
          title: p.title,
          username: p.username || '',
          secret,
          totpSecret,
          url: p.url || '',
          uris: parseUris(p.uris, p.url),
          category: p.category || '',
          tags: parseTags(p.tags),
          notes: p.notes || '',
          customFields,
          linkedAttachments: resolveLinkedAttachments(p.id, p.attachments, cache.attachments),
          rawAttachmentsJson: p.attachments || '[]',
          createdAt: p.created_at || '',
          decryptionFailed,
        };
      })
  );

  const decryptedNotes = await Promise.all(
    cache.notes
      .filter((n) => !n.deleted_at && !n.archived_at)
      .map(async (n): Promise<DecryptedVaultItem> => {
        let content = '';
        let customFields = '';
        let decryptionFailed = false;

        try {
          content = await decryptShellField(n.content, shellKey, 'vault_secure_notes', n.id);
        } catch {
          content = '⚠️ [Decryption Failed]';
          decryptionFailed = true;
        }

        if (n.custom_fields) {
          try {
            customFields = await decryptShellField(n.custom_fields, shellKey, 'vault_secure_notes_custom', n.id);
          } catch {
            customFields = '';
          }
        }

        return {
          id: n.id,
          kind: 'note',
          type: 'note',
          title: n.title,
          username: n.category || 'Secure Note',
          secret: content,
          totpSecret: '',
          url: '',
          uris: [],
          category: n.category || '',
          tags: parseTags(n.tags),
          notes: content,
          customFields,
          linkedAttachments: resolveLinkedAttachments(n.id, n.attachments, cache.attachments),
          rawAttachmentsJson: n.attachments || '[]',
          createdAt: n.created_at || '',
          decryptionFailed,
        };
      })
  );

  const decryptedKeys = await Promise.all(
    cache.keys
      .filter((k) => !k.deleted_at && !k.archived_at)
      .map(async (k): Promise<DecryptedVaultItem> => {
        let keyValue = '';
        let customFields = '';
        let decryptionFailed = false;

        try {
          keyValue = await decryptShellField(k.key_value, shellKey, 'vault_ssh_keys', k.id);
        } catch {
          keyValue = '⚠️ [Decryption Failed]';
          decryptionFailed = true;
        }

        if (k.custom_fields) {
          try {
            customFields = await decryptShellField(k.custom_fields, shellKey, 'vault_ssh_keys_custom', k.id);
          } catch {
            customFields = '';
          }
        }

        return {
          id: k.id,
          kind: 'key',
          type: 'key',
          title: k.title,
          username: k.username || 'SSH Key',
          secret: keyValue,
          totpSecret: '',
          url: '',
          uris: [],
          category: k.category || '',
          tags: parseTags(k.tags),
          notes: '',
          customFields,
          linkedAttachments: resolveLinkedAttachments(k.id, k.attachments, cache.attachments),
          rawAttachmentsJson: k.attachments || '[]',
          createdAt: k.created_at || '',
          decryptionFailed,
        };
      })
  );

  const attachmentItems = cache.attachments
    .filter((a) => !a.deleted_at && !a.archived_at)
    .map((a): DecryptedVaultItem => {
      const size = a.size_bytes ?? a.file_size ?? undefined;
      const name = a.file_name || a.title || 'Encrypted File';
      return {
        id: a.id,
        kind: 'attachment',
        type: 'attachment',
        title: a.title || name,
        username: a.file_name || a.mime_type || 'Encrypted Attachment',
        secret: '',
        totpSecret: '',
        url: '',
        uris: [],
        category: a.category && a.category.toLowerCase() !== 'attachment' ? a.category : '',
        tags: [],
        notes: '',
        customFields: '',
        linkedAttachments: [
          {
            id: a.id,
            fileName: name,
            mimeType: a.mime_type || undefined,
            fileSize: size,
          },
        ],
        fileName: a.file_name || undefined,
        fileSize: size,
        mimeType: a.mime_type || undefined,
        createdAt: a.created_at || '',
      };
    });

  return [...decryptedPearls, ...decryptedNotes, ...decryptedKeys, ...attachmentItems];
}

export async function downloadAndDecryptAttachment(
  attId: string,
  shellKey: ShellFieldKey,
  endpoint: ServerEndpointConfig = getSavedEndpointConfig()
): Promise<string> {
  if (!endpoint.host.trim()) {
    throw new Error('No ShellGuard server host configured.');
  }
  const envelope = await apiClientText(
    endpoint.protocol,
    endpoint.host,
    endpoint.port,
    `/api/attachments/${encodeURIComponent(attId)}/file`,
    { method: 'GET', skipAutoLockOn401: true }
  );
  return await decryptShellField(envelope, shellKey, 'vault_secure_attachments', attId);
}

export interface UpdateVaultItemPayload {
  title: string;
  username: string;
  secret: string;
  url: string;
  notes: string;
  totpSecret: string;
  category: string;
}

export async function updateVaultItemOnServer(
  item: DecryptedVaultItem,
  updates: UpdateVaultItemPayload,
  shellKey: ShellFieldKey,
  endpoint: ServerEndpointConfig = getSavedEndpointConfig()
): Promise<void> {
  if (!endpoint.host.trim()) {
    throw new Error('No ShellGuard server host configured.');
  }

  const trimmedTitle = updates.title.trim();
  if (!trimmedTitle) {
    throw new Error('Title is required.');
  }

  if (item.kind === 'note') {
    const encryptedContent = await encryptShellField(
      updates.secret || updates.notes,
      shellKey,
      'vault_secure_notes',
      item.id
    );
    await apiClient(
      endpoint.protocol,
      endpoint.host,
      endpoint.port,
      `/api/notes/${encodeURIComponent(item.id)}`,
      {
        method: 'PUT',
        skipAutoLockOn401: true,
        body: JSON.stringify({
          title: trimmedTitle,
          content: encryptedContent,
          category: updates.category.trim(),
          tags: item.tags,
          attachments: item.rawAttachmentsJson || '[]',
        }),
      }
    );
    return;
  }

  if (item.kind === 'key') {
    const encryptedKey = await encryptShellField(
      updates.secret,
      shellKey,
      'vault_ssh_keys',
      item.id
    );
    await apiClient(
      endpoint.protocol,
      endpoint.host,
      endpoint.port,
      `/api/keys/${encodeURIComponent(item.id)}`,
      {
        method: 'PUT',
        skipAutoLockOn401: true,
        body: JSON.stringify({
          title: trimmedTitle,
          key_value: encryptedKey,
          username: updates.username.trim(),
          category: updates.category.trim(),
          tags: item.tags,
          attachments: item.rawAttachmentsJson || '[]',
        }),
      }
    );
    return;
  }

  if (item.kind === 'login') {
    const encryptedSecret = await encryptShellField(
      updates.secret,
      shellKey,
      'vault_pearls',
      item.id
    );
    const encryptedTotp = updates.totpSecret.trim()
      ? await encryptShellField(updates.totpSecret.trim(), shellKey, 'vault_pearls_totp', item.id)
      : '';

    await apiClient(
      endpoint.protocol,
      endpoint.host,
      endpoint.port,
      `/api/vault/${encodeURIComponent(item.id)}`,
      {
        method: 'PUT',
        skipAutoLockOn401: true,
        body: JSON.stringify({
          title: trimmedTitle,
          secret: encryptedSecret,
          username: updates.username.trim(),
          url: updates.url.trim(),
          type: item.type || 'password',
          category: updates.category.trim(),
          tags: item.tags,
          notes: updates.notes,
          totp_secret: encryptedTotp,
          attachments: item.rawAttachmentsJson || '[]',
        }),
      }
    );
  }
}

export async function loadCachedVault(
  shellKey: ShellFieldKey
): Promise<{ items: DecryptedVaultItem[]; lastSyncedAt: string } | null> {
  const cache = await readCiphertextCache();
  if (!cache) return null;
  const items = await decryptVaultCache(cache, shellKey);
  return { items, lastSyncedAt: cache.lastSyncedAt };
}

/**
 * Fetches all 4 ShellGuard vault domains in parallel, caches ciphertext envelopes
 * to chrome.storage.local (zero plaintext on disk), and returns decrypted items in RAM.
 */
export async function syncVaultFromServer(
  shellKey: ShellFieldKey,
  endpoint: ServerEndpointConfig = getSavedEndpointConfig()
): Promise<{ items: DecryptedVaultItem[]; lastSyncedAt: string }> {
  if (!endpoint.host.trim()) {
    throw new Error('No ShellGuard server host configured.');
  }

  const [rawPearls, rawNotes, rawKeys, rawAttachments] = await Promise.all([
    apiClient<unknown>(endpoint.protocol, endpoint.host, endpoint.port, '/api/vault', { method: 'GET', skipAutoLockOn401: true }),
    apiClient<unknown>(endpoint.protocol, endpoint.host, endpoint.port, '/api/notes', { method: 'GET', skipAutoLockOn401: true }),
    apiClient<unknown>(endpoint.protocol, endpoint.host, endpoint.port, '/api/keys', { method: 'GET', skipAutoLockOn401: true }),
    apiClient<unknown>(endpoint.protocol, endpoint.host, endpoint.port, '/api/attachments', { method: 'GET', skipAutoLockOn401: true }),
  ]);

  const cache: EncryptedVaultCache = {
    lastSyncedAt: new Date().toISOString(),
    pearls: PearlsResponseSchema.parse(rawPearls).data,
    notes: NotesResponseSchema.parse(rawNotes).data,
    keys: KeysResponseSchema.parse(rawKeys).data,
    attachments: AttachmentsResponseSchema.parse(rawAttachments).data,
  };

  await saveCiphertextCache(cache);
  const items = await decryptVaultCache(cache, shellKey);
  return { items, lastSyncedAt: cache.lastSyncedAt };
}

function extractHostname(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    return new URL(withScheme).hostname.toLowerCase();
  } catch {
    return null;
  }
}

function getBaseDomain(hostname: string): string {
  // Preserve IPv4/IPv6/localhost as-is
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) || hostname === 'localhost' || hostname.includes(':')) {
    return hostname;
  }
  const parts = hostname.split('.').filter(Boolean);
  if (parts.length <= 2) return hostname;
  return parts.slice(-2).join('.');
}

export function matchItemsToUrl(
  items: DecryptedVaultItem[],
  tabUrl: string | undefined
): { activeDomain: string | null; matching: DecryptedVaultItem[]; other: DecryptedVaultItem[] } {
  if (!tabUrl || (!tabUrl.startsWith('http://') && !tabUrl.startsWith('https://'))) {
    return { activeDomain: null, matching: [], other: items };
  }

  const activeHost = extractHostname(tabUrl);
  if (!activeHost) {
    return { activeDomain: null, matching: [], other: items };
  }
  const activeBase = getBaseDomain(activeHost);

  const matching: DecryptedVaultItem[] = [];
  const other: DecryptedVaultItem[] = [];

  for (const item of items) {
    const isMatch = item.uris.some((uri) => {
      const itemHost = extractHostname(uri);
      if (!itemHost) return false;
      return itemHost === activeHost || getBaseDomain(itemHost) === activeBase;
    });

    if (isMatch) {
      matching.push(item);
    } else {
      other.push(item);
    }
  }

  return { activeDomain: activeHost, matching, other };
}
