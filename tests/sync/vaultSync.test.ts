import { describe, it, expect, vi, beforeEach } from 'vitest';
import { deriveShellCryptionKey } from '../../src/crypto/hkdf';
import { encryptShellField } from '../../src/crypto/aesGcm';
import {
  syncVaultFromServer,
  loadCachedVault,
  matchItemsToUrl,
  downloadAndDecryptAttachment,
  updateVaultItemOnServer,
} from '../../src/services/vaultSyncService';
import * as apiClientModule from '../../src/services/apiClient';

describe('Real-Server Vault Sync Service', () => {
  const masterKey = 'hu-0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const userUuid = '550e8400-e29b-41d4-a716-446655440000';

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('fetches all 4 ShellGuard endpoints, caches ciphertext-only envelopes, and decrypts in RAM', async () => {
    const shellKey = await deriveShellCryptionKey(masterKey, userUuid);

    const encPassword = await encryptShellField('s3cr3t-pass', shellKey, 'vault_pearls', 'p-1');
    const encTotp = await encryptShellField('JBSWY3DPEHPK3PXP', shellKey, 'vault_pearls_totp', 'p-1');
    const encNote = await encryptShellField('private-note-body', shellKey, 'vault_secure_notes', 'n-1');
    const encKey = await encryptShellField('ssh-ed25519 AAAA...', shellKey, 'vault_ssh_keys', 'k-1');

    const localSetMock = vi.fn().mockResolvedValue(undefined);
    (globalThis as unknown as { chrome: unknown }).chrome = {
      storage: {
        local: {
          set: localSetMock,
          get: vi.fn().mockResolvedValue({}),
          remove: vi.fn().mockResolvedValue(undefined),
        },
      },
    };

    const apiMock = vi
      .spyOn(apiClientModule, 'apiClient')
      .mockImplementation(async (_proto, _host, _port, path) => {
        if (path === '/api/vault') {
          return {
            success: true,
            data: [
              {
                id: 'p-1',
                title: 'GitHub',
                username: 'lucas',
                secret: encPassword,
                totp_secret: encTotp,
                url: 'https://github.com/login',
                type: 'password',
                tags: '["dev","git"]',
              },
              {
                id: 'p-deleted',
                title: 'Deleted Item',
                secret: encPassword,
                deleted_at: '2026-01-01T00:00:00Z',
              },
            ],
          };
        }
        if (path === '/api/notes') {
          return {
            success: true,
            data: [{ id: 'n-1', title: 'Recovery Codes', content: encNote }],
          };
        }
        if (path === '/api/keys') {
          return {
            success: true,
            data: [{ id: 'k-1', title: 'Homelab SSH', username: 'root', key_value: encKey }],
          };
        }
        if (path === '/api/attachments') {
          return {
            success: true,
            data: [{ id: 'a-1', title: 'Backup Key', file_name: 'backup.enc', file_size: 2048 }],
          };
        }
        throw new Error(`Unexpected path: ${path}`);
      });

    const result = await syncVaultFromServer(shellKey, {
      protocol: 'https://',
      host: 'vault.example.com',
      port: '443',
    });

    expect(apiMock).toHaveBeenCalledTimes(4);
    expect(result.items).toHaveLength(4);
    expect(result.items.find((i) => i.id === 'p-deleted')).toBeUndefined();

    const pearl = result.items.find((i) => i.id === 'p-1');
    expect(pearl?.secret).toBe('s3cr3t-pass');
    expect(pearl?.totpSecret).toBe('JBSWY3DPEHPK3PXP');
    expect(pearl?.tags).toEqual(['dev', 'git']);

    expect(result.items.find((i) => i.id === 'n-1')?.secret).toBe('private-note-body');
    expect(result.items.find((i) => i.id === 'k-1')?.secret).toBe('ssh-ed25519 AAAA...');
    expect(result.items.find((i) => i.id === 'a-1')?.kind).toBe('attachment');

    // Verify Rule 1: only ciphertext was written to chrome.storage.local
    expect(localSetMock).toHaveBeenCalledTimes(1);
    const cachedSerialized = JSON.stringify(localSetMock.mock.calls[0][0]);
    expect(cachedSerialized).not.toContain('s3cr3t-pass');
    expect(cachedSerialized).not.toContain('private-note-body');
    expect(cachedSerialized).not.toContain('ssh-ed25519 AAAA');
  });

  it('matches active tab domain against item URIs', () => {
    const items = [
      {
        id: '1',
        kind: 'login' as const,
        type: 'password',
        title: 'GitHub',
        username: 'lucas',
        secret: 'x',
        totpSecret: '',
        url: 'https://github.com/login',
        uris: ['https://github.com/login'],
        category: '',
        tags: [],
        notes: '',
        customFields: '',
        linkedAttachments: [],
        createdAt: '',
      },
      {
        id: '2',
        kind: 'login' as const,
        type: 'password',
        title: 'Proxmox',
        username: 'root',
        secret: 'y',
        totpSecret: '',
        url: 'https://192.168.1.50:8006',
        uris: ['https://192.168.1.50:8006'],
        category: '',
        tags: [],
        notes: '',
        customFields: '',
        linkedAttachments: [],
        createdAt: '',
      },
    ];

    const res = matchItemsToUrl(items, 'https://gist.github.com/lucas');
    expect(res.activeDomain).toBe('gist.github.com');
    expect(res.matching.map((i) => i.id)).toEqual(['1']);
    expect(res.other.map((i) => i.id)).toEqual(['2']);
  });

  it('loads and decrypts cached ciphertext vault offline without hitting server', async () => {
    const shellKey = await deriveShellCryptionKey(masterKey, userUuid);
    const encSecret = await encryptShellField('offline-cached-secret', shellKey, 'vault_pearls', 'p-off');

    (globalThis as unknown as { chrome: unknown }).chrome = {
      storage: {
        local: {
          get: vi.fn().mockResolvedValue({
            sg_vault_cache: {
              lastSyncedAt: '2026-12-06T09:00:00Z',
              pearls: [{ id: 'p-off', title: 'Offline Entry', secret: encSecret }],
              notes: [],
              keys: [],
              attachments: [],
            },
          }),
        },
      },
    };

    const cached = await loadCachedVault(shellKey);
    expect(cached).not.toBeNull();
    expect(cached?.items).toHaveLength(1);
    expect(cached?.items[0].secret).toBe('offline-cached-secret');
  });

  it('downloads and decrypts attachment envelope client-side with vault_secure_attachments AAD', async () => {
    const shellKey = await deriveShellCryptionKey(masterKey, userUuid);
    const attEnvelope = await encryptShellField(
      'data:text/plain;base64,SGVsbG8=',
      shellKey,
      'vault_secure_attachments',
      'att-123'
    );

    vi.spyOn(apiClientModule, 'apiClientText').mockResolvedValue(attEnvelope);

    const decrypted = await downloadAndDecryptAttachment('att-123', shellKey, {
      protocol: 'https://',
      host: 'vault.example.com',
      port: '443',
    });
    expect(decrypted).toBe('data:text/plain;base64,SGVsbG8=');
  });

  it('encrypts updated secret and dispatches PUT /api/vault/:id on edit save', async () => {
    const shellKey = await deriveShellCryptionKey(masterKey, userUuid);
    const apiSpy = vi.spyOn(apiClientModule, 'apiClient').mockResolvedValue({ success: true });

    await updateVaultItemOnServer(
      {
        id: 'p-edit',
        kind: 'login',
        type: 'password',
        title: 'Old Title',
        username: 'old',
        secret: 'old-pass',
        totpSecret: '',
        url: 'https://old.test',
        uris: ['https://old.test'],
        category: '',
        tags: ['infra'],
        notes: '',
        customFields: '',
        linkedAttachments: [],
        rawAttachmentsJson: '[]',
        createdAt: '',
      },
      {
        title: 'New Title',
        username: 'newuser',
        secret: 'new-pass',
        url: 'https://new.test',
        notes: 'updated note',
        totpSecret: '',
        category: 'Infra',
      },
      shellKey,
      { protocol: 'https://', host: 'vault.example.com', port: '443' }
    );

    expect(apiSpy).toHaveBeenCalledWith(
      'https://',
      'vault.example.com',
      '443',
      '/api/vault/p-edit',
      expect.objectContaining({ method: 'PUT' })
    );
    const sentBody = JSON.parse(String(apiSpy.mock.calls[0][4].body));
    expect(sentBody.title).toBe('New Title');
    expect(sentBody.secret).not.toContain('new-pass');
    expect(JSON.parse(sentBody.secret).aad).toBe('vault_pearls:p-edit');
  });
});
