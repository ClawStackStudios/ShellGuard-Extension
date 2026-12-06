import { apiClient } from './apiClient';
import { decryptShellField, type ShellFieldKey } from '../crypto/aesGcm';
import {
  createVaultListResponseSchema,
  EncryptedVaultCacheSchema,
  RawPearlSchema,
  RawNoteSchema,
  RawSshKeySchema,
  RawAttachmentSchema,
  type EncryptedVaultCache,
  type DecryptedVaultItem,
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
          createdAt: k.created_at || '',
          decryptionFailed,
        };
      })
  );

  const attachmentItems = cache.attachments
    .filter((a) => !a.deleted_at && !a.archived_at)
    .map((a): DecryptedVaultItem => ({
      id: a.id,
      kind: 'attachment',
      type: 'attachment',
      title: a.title || a.file_name || 'Encrypted File',
      username: a.file_name || a.mime_type || 'Encrypted Attachment',
      secret: '',
      totpSecret: '',
      url: '',
      uris: [],
      category: a.category && a.category.toLowerCase() !== 'attachment' ? a.category : '',
      tags: [],
      notes: '',
      customFields: '',
      fileName: a.file_name || undefined,
      fileSize: a.file_size ?? undefined,
      createdAt: a.created_at || '',
    }));

  return [...decryptedPearls, ...decryptedNotes, ...decryptedKeys, ...attachmentItems];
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
