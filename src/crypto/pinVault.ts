import { z } from 'zod';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { deriveDomainKey, deriveMasterPRK, deriveShellCryptionKey } from './hkdf';
import { getSessionKey, saveSessionKey } from './sessionVault';
import { zeroizeBuffer } from './zeroizer';

export const PIN_PBKDF2_ITERATIONS = 600_000;
export const MAX_PIN_ATTEMPTS = 3;

const SESSION_PIN_ENVELOPE_KEY = 'sg_pin_envelope';
const LOCAL_PIN_ENVELOPE_KEY = 'sg_pin_envelope_persistent';
const LOCAL_PIN_CONFIG_KEY = 'sg_pin_config';
const LOCAL_PIN_ATTEMPTS_KEY = 'sg_pin_attempts';

export const PinConfigSchema = z.object({
  enabled: z.boolean(),
  requireMasterOnRestart: z.boolean(),
  requireClawKeyWithPin: z.boolean().default(false),
  userUuid: z.string(),
  username: z.string(),
  displayName: z.string(),
});

export type PinConfig = z.infer<typeof PinConfigSchema>;

const PinWrappedEnvelopeSchema = z.object({
  v: z.literal(1),
  alg: z.literal('PBKDF2-SHA256+AES-GCM-256'),
  iter: z.number().int().min(100_000),
  salt: z.string().base64(),
  iv: z.string().base64(),
  ct: z.string().base64(),
  aad: z.string(),
});

type PinWrappedEnvelope = z.infer<typeof PinWrappedEnvelopeSchema>;

const PinPlaintextPayloadSchema = z.object({
  rawKey: z.string().min(1),
  userUuid: z.string(),
  token: z.string(),
  tokenType: z.enum(['human', 'agent']),
  expiresAt: z.string().nullable(),
  user: z
    .object({
      uuid: z.string(),
      username: z.string(),
      displayName: z.string(),
    })
    .nullable(),
});

export class InvalidPinError extends Error {
  remainingAttempts: number;
  constructor(remainingAttempts: number, customPrefix?: string) {
    super(
      `${customPrefix || 'Incorrect PIN.'} ${remainingAttempts} attempt${remainingAttempts === 1 ? '' : 's'} remaining.`
    );
    this.name = 'InvalidPinError';
    this.remainingAttempts = remainingAttempts;
  }
}

export class PinLockoutError extends Error {
  constructor(
    message = 'Maximum unlock attempts exceeded. PIN unlock cleared — please sign in with your Master ClawKey.'
  ) {
    super(message);
    this.name = 'PinLockoutError';
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function sanitizeClawKeyInput(raw: string): string {
  return raw.trim().replace(/^["']|["']$/g, '').replace(/[\s\r\n]+/g, '');
}

export function sanitizePin(pin: string): string {
  const cleaned = pin.trim();
  if (!/^\d{6}$/.test(cleaned)) {
    throw new Error('PIN must be exactly 6 digits.');
  }
  return cleaned;
}

async function derivePinWrappingKey(
  pin: string,
  salt: Uint8Array,
  iterations: number,
  usage: KeyUsage[]
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const pinBytes = enc.encode(pin);
  try {
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      pinBytes as BufferSource,
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );
    return await crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: salt as BufferSource,
        iterations,
        hash: 'SHA-256',
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      usage
    );
  } finally {
    zeroizeBuffer(pinBytes);
  }
}

async function getActivePinEnvelope(): Promise<{
  envelope: PinWrappedEnvelope;
  source: 'session' | 'local';
} | null> {
  if (typeof chrome !== 'undefined' && typeof chrome.storage?.session?.get === 'function') {
    const sess = await chrome.storage.session.get(SESSION_PIN_ENVELOPE_KEY);
    const parsed = PinWrappedEnvelopeSchema.safeParse(sess?.[SESSION_PIN_ENVELOPE_KEY]);
    if (parsed.success) {
      return { envelope: parsed.data, source: 'session' };
    }
  }

  if (typeof chrome !== 'undefined' && typeof chrome.storage?.local?.get === 'function') {
    const loc = await chrome.storage.local.get(LOCAL_PIN_ENVELOPE_KEY);
    const parsed = PinWrappedEnvelopeSchema.safeParse(loc?.[LOCAL_PIN_ENVELOPE_KEY]);
    if (parsed.success) {
      return { envelope: parsed.data, source: 'local' };
    }
  }

  return null;
}

export async function getPinConfig(): Promise<PinConfig | null> {
  if (typeof chrome === 'undefined' || typeof chrome.storage?.local?.get !== 'function') {
    return null;
  }
  try {
    const loc = await chrome.storage.local.get(LOCAL_PIN_CONFIG_KEY);
    const parsed = PinConfigSchema.safeParse(loc?.[LOCAL_PIN_CONFIG_KEY]);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function hasPinEnvelope(): Promise<boolean> {
  const found = await getActivePinEnvelope();
  return Boolean(found);
}

export async function clearPinVault(): Promise<void> {
  if (typeof chrome !== 'undefined' && typeof chrome.storage?.session?.remove === 'function') {
    await chrome.storage.session.remove(SESSION_PIN_ENVELOPE_KEY);
  }
  if (typeof chrome !== 'undefined' && typeof chrome.storage?.local?.remove === 'function') {
    await chrome.storage.local.remove([
      LOCAL_PIN_ENVELOPE_KEY,
      LOCAL_PIN_CONFIG_KEY,
      LOCAL_PIN_ATTEMPTS_KEY,
    ]);
  }
}

async function storePinEnvelope(
  envelope: PinWrappedEnvelope,
  config: PinConfig
): Promise<void> {
  if (typeof chrome === 'undefined') {
    throw new Error('Chrome extension storage APIs are unavailable.');
  }

  if (config.requireMasterOnRestart) {
    if (typeof chrome.storage?.session?.set === 'function') {
      await chrome.storage.session.set({ [SESSION_PIN_ENVELOPE_KEY]: envelope });
    }
    if (typeof chrome.storage?.local?.remove === 'function') {
      await chrome.storage.local.remove(LOCAL_PIN_ENVELOPE_KEY);
    }
  } else {
    if (typeof chrome.storage?.local?.set === 'function') {
      await chrome.storage.local.set({ [LOCAL_PIN_ENVELOPE_KEY]: envelope });
    }
    if (typeof chrome.storage?.session?.remove === 'function') {
      await chrome.storage.session.remove(SESSION_PIN_ENVELOPE_KEY);
    }
  }

  if (typeof chrome.storage?.local?.set === 'function') {
    await chrome.storage.local.set({
      [LOCAL_PIN_CONFIG_KEY]: config,
      [LOCAL_PIN_ATTEMPTS_KEY]: 0,
    });
  }
}

export interface WrapPinParams {
  pin: string;
  rawClawKey: string;
  userUuid: string;
  token: string;
  tokenType: 'human' | 'agent';
  expiresAt: string | null;
  user: { uuid: string; username: string; displayName: string } | null;
  requireMasterOnRestart: boolean;
  requireClawKeyWithPin?: boolean;
}

export async function wrapSessionWithPin(params: WrapPinParams): Promise<PinConfig> {
  const validPin = sanitizePin(params.pin);
  const cleanedKey = sanitizeClawKeyInput(params.rawClawKey);
  if (!cleanedKey) {
    throw new Error('Active session key is required to enable PIN lock.');
  }

  const enc = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aadString = `pin_wrap:${params.userUuid}`;
  const aadBytes = enc.encode(aadString);

  const payloadJson = JSON.stringify({
    rawKey: cleanedKey,
    userUuid: params.userUuid,
    token: params.token,
    tokenType: params.tokenType,
    expiresAt: params.expiresAt,
    user: params.user,
  });
  const payloadBytes = enc.encode(payloadJson);

  try {
    const wrappingKey = await derivePinWrappingKey(
      validPin,
      salt,
      PIN_PBKDF2_ITERATIONS,
      ['encrypt']
    );
    const ctBuffer = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: aadBytes, tagLength: 128 },
      wrappingKey,
      payloadBytes
    );

    const envelope: PinWrappedEnvelope = {
      v: 1,
      alg: 'PBKDF2-SHA256+AES-GCM-256',
      iter: PIN_PBKDF2_ITERATIONS,
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
      ct: bytesToBase64(new Uint8Array(ctBuffer)),
      aad: aadString,
    };

    const config: PinConfig = {
      enabled: true,
      requireMasterOnRestart: params.requireMasterOnRestart,
      requireClawKeyWithPin: Boolean(params.requireClawKeyWithPin),
      userUuid: params.userUuid,
      username: params.user?.username || 'Agent',
      displayName: params.user?.displayName || params.user?.username || 'ShellGuard',
    };

    await storePinEnvelope(envelope, config);
    return config;
  } finally {
    zeroizeBuffer(payloadBytes);
  }
}

/**
 * Wraps the currently unlocked session with a 6-digit PIN using the ephemeral
 * `session_wrap_key` from IndexedDB — no Master ClawKey re-entry required.
 */
export async function wrapCurrentSessionWithPin(params: {
  pin: string;
  requireMasterOnRestart: boolean;
  requireClawKeyWithPin: boolean;
}): Promise<PinConfig> {
  if (typeof chrome === 'undefined' || typeof chrome.storage?.session?.get !== 'function') {
    throw new Error('Chrome session storage is unavailable.');
  }

  const wrapKey = await getSessionKey('session_wrap_key');
  const sess = await chrome.storage.session.get([
    'sg_session_token',
    'sg_session_type',
    'sg_session_expires_at',
    'sg_session_user',
    'sg_session_key_hash',
    'sg_session_secret_envelope',
  ]);

  const secretEnv = sess?.sg_session_secret_envelope as { iv?: string; ct?: string } | undefined;
  if (!wrapKey || !secretEnv?.iv || !secretEnv?.ct) {
    throw new Error('Session wrapping key unavailable. Please sign in again to enable PIN.');
  }

  const iv = base64ToBytes(secretEnv.iv);
  const ct = base64ToBytes(secretEnv.ct);
  const ptBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource, tagLength: 128 },
    wrapKey,
    ct as BufferSource
  );
  const ptBytes = new Uint8Array(ptBuf);
  const dec = new TextDecoder();

  try {
    const rawClawKey = dec.decode(ptBytes);
    const userObj =
      (sess?.sg_session_user as { uuid: string; username: string; displayName: string } | null) ??
      null;
    const userUuid = userObj?.uuid || (sess?.sg_session_key_hash as string) || 'session-user';

    return await wrapSessionWithPin({
      pin: params.pin,
      rawClawKey,
      userUuid,
      token: (sess?.sg_session_token as string) || '',
      tokenType: (sess?.sg_session_type as 'human' | 'agent') || 'human',
      expiresAt: (sess?.sg_session_expires_at as string | null) ?? null,
      user: userObj,
      requireMasterOnRestart: params.requireMasterOnRestart,
      requireClawKeyWithPin: params.requireClawKeyWithPin,
    });
  } finally {
    zeroizeBuffer(ptBytes);
  }
}

async function decryptPinEnvelopePayload(
  pin: string,
  found: { envelope: PinWrappedEnvelope; source: 'session' | 'local' }
) {
  const validPin = sanitizePin(pin);
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  const salt = base64ToBytes(found.envelope.salt);
  const iv = base64ToBytes(found.envelope.iv);
  const ct = base64ToBytes(found.envelope.ct);
  const aadBytes = enc.encode(found.envelope.aad);

  const wrappingKey = await derivePinWrappingKey(
    validPin,
    salt,
    found.envelope.iter,
    ['decrypt']
  );

  const ptBuf = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource, additionalData: aadBytes, tagLength: 128 },
    wrappingKey,
    ct as BufferSource
  );
  const ptBytes = new Uint8Array(ptBuf);
  try {
    const parsedJson: unknown = JSON.parse(dec.decode(ptBytes));
    return PinPlaintextPayloadSchema.parse(parsedJson);
  } finally {
    zeroizeBuffer(ptBytes);
  }
}

async function recordPinStrike(customPrefix?: string): Promise<never> {
  let attempts = 1;
  if (typeof chrome !== 'undefined' && typeof chrome.storage?.local?.get === 'function') {
    const loc = await chrome.storage.local.get(LOCAL_PIN_ATTEMPTS_KEY);
    const prev = typeof loc?.[LOCAL_PIN_ATTEMPTS_KEY] === 'number' ? loc[LOCAL_PIN_ATTEMPTS_KEY] : 0;
    attempts = prev + 1;
  }

  if (attempts >= MAX_PIN_ATTEMPTS) {
    await clearPinVault();
    throw new PinLockoutError();
  }

  if (typeof chrome !== 'undefined' && typeof chrome.storage?.local?.set === 'function') {
    await chrome.storage.local.set({ [LOCAL_PIN_ATTEMPTS_KEY]: attempts });
  }

  throw new InvalidPinError(MAX_PIN_ATTEMPTS - attempts, customPrefix);
}

export async function unwrapSessionWithPin(
  pin: string,
  providedClawKey?: string
): Promise<void> {
  const found = await getActivePinEnvelope();
  if (!found) {
    throw new PinLockoutError('No active PIN session envelope found.');
  }

  const config = await getPinConfig();

  const payload = await decryptPinEnvelopePayload(pin, found).catch(async () => {
    return await recordPinStrike('Incorrect PIN.');
  });

  // Optional 2FA: require Master ClawKey alongside 6-digit PIN when enabled
  if (config?.requireClawKeyWithPin) {
    const cleanedProvided = sanitizeClawKeyInput(providedClawKey || '');
    if (!cleanedProvided) {
      throw new Error('Master ClawKey is required alongside your PIN to unlock.');
    }

    const enc = new TextEncoder();
    const providedBytes = enc.encode(cleanedProvided);
    const expectedBytes = enc.encode(payload.rawKey);
    let providedHash = '';
    let expectedHash = '';
    try {
      providedHash = bytesToHex(sha256(providedBytes));
      expectedHash = bytesToHex(sha256(expectedBytes));
    } finally {
      zeroizeBuffer(providedBytes);
      zeroizeBuffer(expectedBytes);
    }

    if (providedHash !== expectedHash) {
      await recordPinStrike('Master ClawKey does not match.');
    }
  }

  const enc = new TextEncoder();
  const rawKeyBytes = enc.encode(payload.rawKey);

  try {
    const keyHash = bytesToHex(sha256(rawKeyBytes));
    const baseKey = await deriveMasterPRK(rawKeyBytes, payload.userUuid);
    const pearlsKey = await deriveDomainKey(baseKey, payload.userUuid, 'vault_pearls');
    const shellKey = await deriveShellCryptionKey(rawKeyBytes, payload.userUuid);

    await saveSessionKey('vault_pearls', pearlsKey);
    await saveSessionKey('shellcryption_v1', shellKey);

    let sessionSecretEnvelope: { iv: string; ct: string } | null = null;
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
      sessionSecretEnvelope = {
        iv: bytesToBase64(iv),
        ct: bytesToBase64(new Uint8Array(ctBuf)),
      };
    }

    if (typeof chrome !== 'undefined' && typeof chrome.storage?.session?.set === 'function') {
      await chrome.storage.session.set({
        sg_session_token: payload.token,
        sg_session_type: payload.tokenType,
        sg_session_expires_at: payload.expiresAt,
        sg_session_user: payload.user,
        sg_session_key_hash: keyHash,
        ...(sessionSecretEnvelope ? { sg_session_secret_envelope: sessionSecretEnvelope } : {}),
      });
    }
  } finally {
    zeroizeBuffer(rawKeyBytes);
  }

  if (typeof chrome !== 'undefined' && typeof chrome.storage?.local?.set === 'function') {
    await chrome.storage.local.set({ [LOCAL_PIN_ATTEMPTS_KEY]: 0 });
  }
}

export async function migratePinSettings(
  pin: string,
  updates: { requireMasterOnRestart?: boolean; requireClawKeyWithPin?: boolean }
): Promise<PinConfig> {
  const found = await getActivePinEnvelope();
  const existingConfig = await getPinConfig();
  if (!found || !existingConfig) {
    throw new PinLockoutError('No active PIN configuration found.');
  }

  try {
    await decryptPinEnvelopePayload(pin, found);
  } catch {
    await recordPinStrike('Incorrect PIN.');
  }

  const nextConfig: PinConfig = {
    ...existingConfig,
    ...(updates.requireMasterOnRestart !== undefined
      ? { requireMasterOnRestart: updates.requireMasterOnRestart }
      : {}),
    ...(updates.requireClawKeyWithPin !== undefined
      ? { requireClawKeyWithPin: updates.requireClawKeyWithPin }
      : {}),
  };
  await storePinEnvelope(found.envelope, nextConfig);
  return nextConfig;
}

export async function migratePinRestartSetting(
  pin: string,
  requireMasterOnRestart: boolean
): Promise<PinConfig> {
  return migratePinSettings(pin, { requireMasterOnRestart });
}
