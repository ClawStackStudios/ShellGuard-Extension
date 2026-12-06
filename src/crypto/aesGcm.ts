import { gcm } from '@noble/ciphers/aes.js';
import { CiphertextEnvelope, KeyNamespace, createAadBinding, AadBindingSchema } from './types';

export interface ShellKeyFallbackLike {
  _rawKey: Uint8Array;
}

export type ShellFieldKey = CryptoKey | ShellKeyFallbackLike;

interface ShellFieldEnvelope {
  v: number;
  alg: string;
  iv: string;
  ct: string;
  aad: string;
}

export class OperationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OperationError';
  }
}

/**
 * Converts a Uint8Array to a Base64 string.
 */
function arrayBufferToBase64(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Converts a Base64 string to a Uint8Array.
 */
function base64ToUint8Array(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

function base64ToArrayBuffer(base64: string): BufferSource {
  return base64ToUint8Array(base64) as unknown as BufferSource;
}

/**
 * Seals (encrypts) plaintext into a CiphertextEnvelope.
 * Generates fresh 96-bit CSPRNG IV and appends 128-bit auth tag.
 * Cryptographically binds recordUuid and namespace via AAD.
 */
export async function sealEnvelope(
  plaintext: string,
  key: CryptoKey,
  recordUuid: string,
  namespace: KeyNamespace,
  podId?: string
): Promise<CiphertextEnvelope> {
  const enc = new TextEncoder();
  const iv = crypto.getRandomValues(new Uint8Array(12)); // 96-bit CSPRNG IV
  const aadString = createAadBinding(recordUuid, namespace, podId);
  const aad = enc.encode(aadString);

  try {
    const ciphertextBuffer = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 },
      key,
      enc.encode(plaintext)
    );

    return {
      v: 1,
      alg: 'AES-GCM-256',
      iv: arrayBufferToBase64(iv),
      ct: arrayBufferToBase64(ciphertextBuffer),
      aad: aadString,
    };
  } catch (err: unknown) {
    throw new OperationError(`Encryption failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/**
 * Opens (decrypts) a CiphertextEnvelope.
 * Enforces strict AAD binding check. Mutating 1 bit of ciphertext, IV, or AAD will throw OperationError.
 */
export async function openEnvelope(
  envelope: CiphertextEnvelope,
  key: CryptoKey,
  expectedRecordUuid: string,
  expectedNamespace: KeyNamespace,
  expectedPodId?: string
): Promise<string> {
  if (envelope.v !== 1 || envelope.alg !== 'AES-GCM-256') {
    throw new OperationError('Unsupported envelope version or algorithm');
  }

  const expectedAad = createAadBinding(expectedRecordUuid, expectedNamespace, expectedPodId);
  if (envelope.aad !== expectedAad) {
    throw new OperationError(`AAD mismatch. Expected: ${expectedAad}, Got: ${envelope.aad}`);
  }

  const parseResult = AadBindingSchema.safeParse(envelope.aad);
  if (!parseResult.success) {
    throw new OperationError('Invalid AAD format in envelope');
  }

  const dec = new TextDecoder();
  const enc = new TextEncoder();

  let ivBuffer: BufferSource;
  let ctBuffer: BufferSource;

  try {
    ivBuffer = base64ToArrayBuffer(envelope.iv);
    ctBuffer = base64ToArrayBuffer(envelope.ct);
  } catch (err: unknown) {
    throw new OperationError(`Failed to decode Base64: ${err instanceof Error ? err.message : String(err)}`);
  }

  const aad = enc.encode(envelope.aad);

  try {
    const plaintextBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: ivBuffer, additionalData: aad, tagLength: 128 },
      key,
      ctBuffer as BufferSource
    );
    return dec.decode(plaintextBuffer);
  } catch {
    // SubtleCrypto throws OperationError on decryption/authentication failure.
    throw new OperationError('Decryption failed. The ciphertext, IV, or AAD may have been tampered with or the wrong key was used.');
  }
}

/**
 * Encrypts a single field using ShellGuard Web/Server `table:recordId` AAD format.
 */
export async function encryptShellField(
  plaintext: string,
  key: ShellFieldKey,
  table: string,
  recordId: string
): Promise<string> {
  const enc = new TextEncoder();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aadString = `${table}:${recordId}`;
  const aad = enc.encode(aadString);
  const ptBytes = enc.encode(plaintext);

  let ctBytes: Uint8Array;
  if ('_rawKey' in key && key._rawKey instanceof Uint8Array) {
    ctBytes = gcm(key._rawKey, iv, aad).encrypt(ptBytes);
  } else {
    const ctBuf = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 },
      key as CryptoKey,
      ptBytes
    );
    ctBytes = new Uint8Array(ctBuf);
  }

  const envelope: ShellFieldEnvelope = {
    v: 1,
    alg: 'AES-GCM-256',
    iv: arrayBufferToBase64(iv),
    ct: arrayBufferToBase64(ctBytes),
    aad: aadString,
  };

  return JSON.stringify(envelope);
}

/**
 * Decrypts a ShellGuard Web/Server field envelope bound to `${table}:${recordId}`.
 * Preserves legacy plaintext compatibility (non-JSON strings or non-envelope JSON
 * pass through unchanged), while failing closed (throwing OperationError) on any
 * AAD mismatch or AES-GCM authentication tag failure.
 */
export async function decryptShellField(
  encryptedJson: string,
  key: ShellFieldKey,
  table: string,
  recordId: string
): Promise<string> {
  if (!encryptedJson) {
    return '';
  }

  let parsed: Partial<ShellFieldEnvelope>;
  try {
    parsed = JSON.parse(encryptedJson) as Partial<ShellFieldEnvelope>;
  } catch (err) {
    if (err instanceof SyntaxError) {
      // Legacy unencrypted plaintext field
      return encryptedJson;
    }
    throw err;
  }

  if (!parsed || typeof parsed !== 'object' || !parsed.v || !parsed.alg || !parsed.iv || !parsed.ct) {
    // Plaintext value that happens to be valid JSON (e.g. "[]")
    return encryptedJson;
  }

  if (parsed.v !== 1) {
    throw new OperationError(`Unsupported ShellCryption envelope version: ${String(parsed.v)}`);
  }

  const expectedAad = `${table}:${recordId}`;
  if (parsed.aad !== expectedAad) {
    throw new OperationError(`AAD mismatch. Expected: ${expectedAad}, Got: ${String(parsed.aad)}`);
  }

  const enc = new TextEncoder();
  const dec = new TextDecoder();

  let ivBytes: Uint8Array;
  let ctBytes: Uint8Array;
  try {
    ivBytes = base64ToUint8Array(parsed.iv);
    ctBytes = base64ToUint8Array(parsed.ct);
  } catch (err: unknown) {
    throw new OperationError(`Failed to decode Base64: ${err instanceof Error ? err.message : String(err)}`);
  }

  const aadBytes = enc.encode(expectedAad);

  try {
    if ('_rawKey' in key && key._rawKey instanceof Uint8Array) {
      const pt = gcm(key._rawKey, ivBytes, aadBytes).decrypt(ctBytes);
      return dec.decode(pt);
    }

    const ptBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: ivBytes as BufferSource, additionalData: aadBytes, tagLength: 128 },
      key as CryptoKey,
      ctBytes as BufferSource
    );
    return dec.decode(ptBuf);
  } catch {
    throw new OperationError(
      'Decryption failed. The ciphertext, IV, or AAD may have been tampered with or the wrong key was used.'
    );
  }
}
