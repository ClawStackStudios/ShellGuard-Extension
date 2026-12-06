import { describe, it, expect } from 'vitest';
import { deriveShellCryptionKey } from '../../src/crypto/hkdf';
import { fallbackDeriveShellCryptionKeyRaw } from '../../src/crypto/webCryptoFallback';
import { encryptShellField, decryptShellField, OperationError } from '../../src/crypto/aesGcm';

describe('ShellCryption v1 Interoperability (Web/Server Parity)', () => {
  const masterKey = 'hu-0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const userUuid = '550e8400-e29b-41d4-a716-446655440000';

  it('derives identical ShellCryption v1 keys across WebCrypto and pure-TS fallback', async () => {
    const webCryptoKey = await deriveShellCryptionKey(masterKey, userUuid);
    const rawKey = fallbackDeriveShellCryptionKeyRaw(masterKey, userUuid);

    expect(webCryptoKey.extractable).toBe(false);

    const recordId = 'pearl-123';
    const plaintext = 'correct-horse-battery-staple';

    // Encrypt with WebCrypto, decrypt with pure-TS fallback
    const encrypted = await encryptShellField(plaintext, webCryptoKey, 'vault_pearls', recordId);
    const decryptedFallback = await decryptShellField(
      encrypted,
      { _rawKey: rawKey },
      'vault_pearls',
      recordId
    );
    expect(decryptedFallback).toBe(plaintext);

    // Encrypt with pure-TS fallback, decrypt with WebCrypto
    const encryptedFallback = await encryptShellField(
      plaintext,
      { _rawKey: rawKey },
      'vault_secure_notes',
      'note-456'
    );
    const decryptedWebCrypto = await decryptShellField(
      encryptedFallback,
      webCryptoKey,
      'vault_secure_notes',
      'note-456'
    );
    expect(decryptedWebCrypto).toBe(plaintext);
  });

  it('fails closed on table or recordId AAD mismatch', async () => {
    const key = await deriveShellCryptionKey(masterKey, userUuid);
    const encrypted = await encryptShellField('top-secret', key, 'vault_pearls', 'item-1');

    await expect(
      decryptShellField(encrypted, key, 'vault_pearls', 'item-2')
    ).rejects.toThrow(OperationError);

    await expect(
      decryptShellField(encrypted, key, 'vault_secure_notes', 'item-1')
    ).rejects.toThrow(OperationError);
  });

  it('fails closed on tampered ciphertext', async () => {
    const key = await deriveShellCryptionKey(masterKey, userUuid);
    const encrypted = await encryptShellField('top-secret', key, 'vault_ssh_keys', 'ssh-1');
    const parsed = JSON.parse(encrypted) as { ct: string; v: number; alg: string; iv: string; aad: string };
    parsed.ct = Buffer.from('tampered-ciphertext-bytes').toString('base64');

    await expect(
      decryptShellField(JSON.stringify(parsed), key, 'vault_ssh_keys', 'ssh-1')
    ).rejects.toThrow(OperationError);
  });

  it('preserves legacy unencrypted plaintext compatibility', async () => {
    const key = await deriveShellCryptionKey(masterKey, userUuid);
    expect(await decryptShellField('legacy-plaintext', key, 'vault_pearls', 'p-1')).toBe(
      'legacy-plaintext'
    );
    expect(await decryptShellField('', key, 'vault_pearls', 'p-1')).toBe('');
    expect(await decryptShellField('[]', key, 'vault_pearls', 'p-1')).toBe('[]');
  });
});
