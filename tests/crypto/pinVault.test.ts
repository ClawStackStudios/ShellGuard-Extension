import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  wrapSessionWithPin,
  unwrapSessionWithPin,
  migratePinRestartSetting,
  hasPinEnvelope,
  getPinConfig,
  clearPinVault,
  InvalidPinError,
  PinLockoutError,
} from '../../src/crypto/pinVault';
import * as sessionVaultModule from '../../src/crypto/sessionVault';

function createMockChromeStorage() {
  const sessionStore: Record<string, unknown> = {};
  const localStore: Record<string, unknown> = {};

  const makeArea = (backing: Record<string, unknown>) => ({
    get: vi.fn(async (keys?: string | string[]) => {
      if (!keys) return { ...backing };
      const list = Array.isArray(keys) ? keys : [keys];
      const out: Record<string, unknown> = {};
      for (const k of list) {
        if (k in backing) out[k] = backing[k];
      }
      return out;
    }),
    set: vi.fn(async (items: Record<string, unknown>) => {
      Object.assign(backing, items);
    }),
    remove: vi.fn(async (keys: string | string[]) => {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const k of list) {
        delete backing[k];
      }
    }),
  });

  return {
    sessionStore,
    localStore,
    chromeMock: {
      storage: {
        session: makeArea(sessionStore),
        local: makeArea(localStore),
      },
    },
  };
}

describe('PIN Key-Wrapping Enclave (pinVault)', () => {
  const sampleKey = 'hu-0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const userUuid = '550e8400-e29b-41d4-a716-446655440000';

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('wraps into session storage when requireMasterOnRestart=true and unwraps into IDB', async () => {
    const { sessionStore, localStore, chromeMock } = createMockChromeStorage();
    (globalThis as unknown as { chrome: unknown }).chrome = chromeMock;
    const saveKeySpy = vi.spyOn(sessionVaultModule, 'saveSessionKey').mockResolvedValue(undefined);

    await wrapSessionWithPin({
      pin: '135790',
      rawClawKey: sampleKey,
      userUuid,
      token: 'api-token-abc',
      tokenType: 'human',
      expiresAt: null,
      user: { uuid: userUuid, username: 'lucas', displayName: 'Lucas' },
      requireMasterOnRestart: true,
    });

    expect(sessionStore.sg_pin_envelope).toBeDefined();
    expect(localStore.sg_pin_envelope_persistent).toBeUndefined();
    expect(await hasPinEnvelope()).toBe(true);

    // Clear active session token to simulate locked state
    delete sessionStore.sg_session_token;

    await unwrapSessionWithPin('135790');
    expect(saveKeySpy).toHaveBeenCalledWith('vault_pearls', expect.anything());
    expect(saveKeySpy).toHaveBeenCalledWith('shellcryption_v1', expect.anything());
    expect(sessionStore.sg_session_token).toBe('api-token-abc');
  });

  it('migrates envelope between session and local storage when Require Master on Restart is toggled', async () => {
    const { sessionStore, localStore, chromeMock } = createMockChromeStorage();
    (globalThis as unknown as { chrome: unknown }).chrome = chromeMock;

    await wrapSessionWithPin({
      pin: '246810',
      rawClawKey: sampleKey,
      userUuid,
      token: 'api-token-xyz',
      tokenType: 'human',
      expiresAt: null,
      user: { uuid: userUuid, username: 'lucas', displayName: 'Lucas' },
      requireMasterOnRestart: true,
    });

    const migrated = await migratePinRestartSetting('246810', false);
    expect(migrated.requireMasterOnRestart).toBe(false);
    expect(localStore.sg_pin_envelope_persistent).toBeDefined();
    expect(sessionStore.sg_pin_envelope).toBeUndefined();

    // Ensure no plaintext hu- key is stored anywhere in localStore
    expect(JSON.stringify(localStore)).not.toContain(sampleKey);
  });

  it('triggers 3-strike kill switch and wipes all PIN envelopes on 3rd wrong PIN', async () => {
    const { chromeMock } = createMockChromeStorage();
    (globalThis as unknown as { chrome: unknown }).chrome = chromeMock;

    await wrapSessionWithPin({
      pin: '999888',
      rawClawKey: sampleKey,
      userUuid,
      token: 'api-token-lockout',
      tokenType: 'human',
      expiresAt: null,
      user: { uuid: userUuid, username: 'lucas', displayName: 'Lucas' },
      requireMasterOnRestart: false,
    });

    await expect(unwrapSessionWithPin('000001')).rejects.toBeInstanceOf(InvalidPinError);
    await expect(unwrapSessionWithPin('000002')).rejects.toBeInstanceOf(InvalidPinError);
    await expect(unwrapSessionWithPin('000003')).rejects.toBeInstanceOf(PinLockoutError);

    expect(await hasPinEnvelope()).toBe(false);
    expect(await getPinConfig()).toBeNull();

    await clearPinVault();
  });

  it('enforces Master ClawKey + PIN on unlock when requireClawKeyWithPin=true', async () => {
    const { chromeMock } = createMockChromeStorage();
    (globalThis as unknown as { chrome: unknown }).chrome = chromeMock;
    vi.spyOn(sessionVaultModule, 'saveSessionKey').mockResolvedValue(undefined);

    await wrapSessionWithPin({
      pin: '555444',
      rawClawKey: sampleKey,
      userUuid,
      token: 'api-token-2fa',
      tokenType: 'human',
      expiresAt: null,
      user: { uuid: userUuid, username: 'lucas', displayName: 'Lucas' },
      requireMasterOnRestart: false,
      requireClawKeyWithPin: true,
    });

    // Missing ClawKey throws without burning strikes
    await expect(unwrapSessionWithPin('555444')).rejects.toThrow(/Master ClawKey is required/);

    // Wrong ClawKey fails with InvalidPinError
    await expect(unwrapSessionWithPin('555444', 'hu-wrongkey')).rejects.toBeInstanceOf(
      InvalidPinError
    );

    // Correct ClawKey + PIN succeeds
    await expect(unwrapSessionWithPin('555444', sampleKey)).resolves.toBeUndefined();
  });
});
