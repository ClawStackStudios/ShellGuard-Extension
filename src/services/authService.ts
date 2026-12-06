import { z } from 'zod';
import { apiClient } from './apiClient';
import {
  AuthTokenRequestSchema,
  AuthTokenResponseSchema,
  type AuthTokenResponse,
  type AuthTokenRequest,
} from '../types/auth';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { deriveMasterPRK, deriveDomainKey, deriveShellCryptionKey } from '../crypto/hkdf';
import { saveSessionKey } from '../crypto/sessionVault';
import { zeroizeBuffer } from '../crypto/zeroizer';

const UuidSchema = z.string().uuid();

function sanitizeClawKey(raw: string): string {
  let cleaned = raw.trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned.replace(/[\s\r\n]+/g, '');
}

export async function login(
  protocol: string,
  host: string,
  port: string,
  rawKey: string,
  uuid?: string
): Promise<AuthTokenResponse> {
  const cleanedKey = sanitizeClawKey(rawKey);
  if (!cleanedKey) {
    throw new Error('No identity key provided.');
  }

  const isAgentKey = cleanedKey.startsWith('lb-');
  const enc = new TextEncoder();
  const keyBytes = enc.encode(cleanedKey);

  let keyHash: string;
  try {
    const hashBytes = sha256(keyBytes);
    keyHash = bytesToHex(hashBytes);
  } finally {
    // Zeroize keyBytes after hashing
    zeroizeBuffer(keyBytes);
  }

  // Only forward uuid when it is a valid UUID and we are using human flow
  // (Agent Phase-17 keyHash lookups require omitting uuid on the server)
  const trimmedUuid = uuid?.trim();
  const validUuid =
    !isAgentKey && trimmedUuid && UuidSchema.safeParse(trimmedUuid).success
      ? trimmedUuid
      : undefined;

  const payload: AuthTokenRequest = AuthTokenRequestSchema.parse({
    type: isAgentKey ? 'agent' : 'human',
    keyHash,
    ...(validUuid ? { uuid: validUuid } : {}),
  });

  const response = await apiClient<unknown>(protocol, host, port, '/api/auth/token', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

  const parsedResponse = AuthTokenResponseSchema.parse(response);

  // Derive non-extractable keys using WebCrypto (salt is user.uuid on human flow)
  const saltUuid = parsedResponse.data.user?.uuid || validUuid || keyHash;

  const rawKeyBytes = enc.encode(cleanedKey);
  let sessionSecretEnvelope: { iv: string; ct: string } | null = null;
  try {
    const baseKey = await deriveMasterPRK(rawKeyBytes, saltUuid);
    const pearlsKey = await deriveDomainKey(baseKey, saltUuid, 'vault_pearls');
    const shellKey = await deriveShellCryptionKey(rawKeyBytes, saltUuid);

    // Store strictly non-extractable keys in IndexedDB session vault
    await saveSessionKey('vault_pearls', pearlsKey);
    await saveSessionKey('shellcryption_v1', shellKey);

    // Create an ephemeral non-extractable wrapping key so PIN setup works without re-entering ClawKey
    if (typeof crypto?.subtle?.generateKey === 'function') {
      const wrapKey = await crypto.subtle.generateKey(
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
      );
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ctBuf = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv, tagLength: 128 },
        wrapKey,
        rawKeyBytes
      );
      await saveSessionKey('session_wrap_key', wrapKey);
      const toB64 = (bytes: Uint8Array) => {
        let bin = '';
        for (let i = 0; i < bytes.byteLength; i++) bin += String.fromCharCode(bytes[i]);
        return btoa(bin);
      };
      sessionSecretEnvelope = {
        iv: toB64(iv),
        ct: toB64(new Uint8Array(ctBuf)),
      };
    }
  } finally {
    zeroizeBuffer(rawKeyBytes);
  }

  // Persist volatile Bearer session token and user metadata strictly in chrome.storage.session
  if (typeof chrome !== 'undefined' && chrome.storage?.session?.set) {
    await chrome.storage.session.set({
      sg_session_token: parsedResponse.data.token,
      sg_session_type: parsedResponse.data.type,
      sg_session_expires_at: parsedResponse.data.expiresAt ?? null,
      sg_session_user: parsedResponse.data.user ?? null,
      sg_session_key_hash: keyHash,
      ...(sessionSecretEnvelope ? { sg_session_secret_envelope: sessionSecretEnvelope } : {}),
    });
  }

  return parsedResponse;
}
