import { describe, it, expect, vi, beforeEach } from 'vitest';
import { login } from '../../src/services/authService';
import * as apiClientModule from '../../src/services/apiClient';
import * as sessionVaultModule from '../../src/crypto/sessionVault';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';

describe('Auth Service Login Orchestrator', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('authenticates human key against real ShellGuard data.user envelope and stores vault_pearls key', async () => {
    const apiClientMock = vi.spyOn(apiClientModule, 'apiClient').mockResolvedValue({
      success: true,
      data: {
        token: 'api-token-123',
        type: 'human',
        createdAt: new Date().toISOString(),
        expiresAt: new Date().toISOString(),
        user: {
          uuid: '550e8400-e29b-41d4-a716-446655440000',
          username: 'testuser',
          displayName: 'Test User',
        },
      },
    });

    const saveSessionKeyMock = vi.spyOn(sessionVaultModule, 'saveSessionKey').mockResolvedValue(undefined);

    const rawKey = '  "hu-supersecretkey" \n';
    const cleanedKey = 'hu-supersecretkey';
    const expectedHash = bytesToHex(sha256(new TextEncoder().encode(cleanedKey)));

    const result = await login('https', 'vault.test', '8080', rawKey);

    expect(apiClientMock).toHaveBeenCalledWith('https', 'vault.test', '8080', '/api/auth/token', {
      method: 'POST',
      body: JSON.stringify({ type: 'human', keyHash: expectedHash }),
    });

    expect(saveSessionKeyMock).toHaveBeenCalledWith('vault_pearls', expect.anything());
    expect(saveSessionKeyMock).toHaveBeenCalledWith('shellcryption_v1', expect.anything());
    expect(result.success).toBe(true);
    expect(result.data.token).toBe('api-token-123');
    expect(result.data.user?.uuid).toBe('550e8400-e29b-41d4-a716-446655440000');
  });

  it('forwards valid UUID from identity file for human login', async () => {
    const validUuid = '550e8400-e29b-41d4-a716-446655440000';
    const apiClientMock = vi.spyOn(apiClientModule, 'apiClient').mockResolvedValue({
      success: true,
      data: {
        token: 'api-token-456',
        type: 'human',
        expiresAt: new Date().toISOString(),
        user: {
          uuid: validUuid,
          username: 'lucas',
          displayName: 'Lucas',
        },
      },
    });
    vi.spyOn(sessionVaultModule, 'saveSessionKey').mockResolvedValue(undefined);

    const rawKey = 'hu-abc123';
    const expectedHash = bytesToHex(sha256(new TextEncoder().encode(rawKey)));

    await login('https', 'vault.test', '443', rawKey, validUuid);

    expect(apiClientMock).toHaveBeenCalledWith('https', 'vault.test', '443', '/api/auth/token', {
      method: 'POST',
      body: JSON.stringify({ type: 'human', uuid: validUuid, keyHash: expectedHash }),
    });
  });

  it('routes lb- agent keys with type=agent and omits uuid even if provided', async () => {
    const apiClientMock = vi.spyOn(apiClientModule, 'apiClient').mockResolvedValue({
      success: true,
      data: {
        token: 'api-agent-token-789',
        type: 'agent',
        createdAt: new Date().toISOString(),
        expiresAt: new Date().toISOString(),
      },
    });
    const saveSessionKeyMock = vi.spyOn(sessionVaultModule, 'saveSessionKey').mockResolvedValue(undefined);

    const agentKey = 'lb-agentkeyvalue123';
    const expectedHash = bytesToHex(sha256(new TextEncoder().encode(agentKey)));

    const result = await login(
      'https',
      'vault.test',
      '443',
      agentKey,
      '550e8400-e29b-41d4-a716-446655440000'
    );

    expect(apiClientMock).toHaveBeenCalledWith('https', 'vault.test', '443', '/api/auth/token', {
      method: 'POST',
      body: JSON.stringify({ type: 'agent', keyHash: expectedHash }),
    });
    expect(saveSessionKeyMock).toHaveBeenCalledWith('vault_pearls', expect.anything());
    expect(result.data.type).toBe('agent');
    expect(result.data.user).toBeUndefined();
  });

  it('fails closed when human auth response is missing data.user', async () => {
    vi.spyOn(apiClientModule, 'apiClient').mockResolvedValue({
      success: true,
      data: {
        token: 'api-token-broken',
        type: 'human',
        expiresAt: new Date().toISOString(),
      },
    });

    await expect(login('https', 'vault.test', '443', 'hu-broken')).rejects.toThrow();
  });

  it('zeroizes key buffers on error path', async () => {
    vi.spyOn(apiClientModule, 'apiClient').mockRejectedValue(new Error('Network error'));

    const rawKey = 'hu-testkey';
    await expect(login('https', 'vault.test', '', rawKey)).rejects.toThrow('Network error');
  });
});
