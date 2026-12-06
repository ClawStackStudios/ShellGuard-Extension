import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { apiClient, ApiError, resetOriginRuleCache } from '../../src/services/apiClient';

describe('apiClient', () => {
  const originalChrome = globalThis.chrome;

  beforeEach(() => {
    resetOriginRuleCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    (globalThis as unknown as { chrome: typeof chrome }).chrome = originalChrome;
  });

  it('correctly formats URL with subpath in host', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ success: true }),
    });
    global.fetch = fetchMock;

    await apiClient('http', '192.168.1.100/shellguard', '8080', '/api/auth/token', {});

    expect(fetchMock).toHaveBeenCalledWith(
      'http://192.168.1.100:8080/shellguard/api/auth/token',
      expect.anything()
    );
  });

  it('correctly formats URL without subpath', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ success: true }),
    });
    global.fetch = fetchMock;

    await apiClient('https', 'vault.example.com', '443', '/api/auth/token', {});

    expect(fetchMock).toHaveBeenCalledWith(
      'https://vault.example.com:443/api/auth/token',
      expect.anything()
    );
  });

  it('registers scoped MV3 DNR session rule removing Origin header with normalized default port', async () => {
    const updateSessionRules = vi.fn().mockResolvedValue(undefined);
    (globalThis as unknown as { chrome: unknown }).chrome = {
      tabs: { TAB_ID_NONE: -1 },
      declarativeNetRequest: { updateSessionRules },
    };

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ success: true }),
    });
    global.fetch = fetchMock;

    await apiClient('https', 'vault.example.com', '443', '/api/auth/token', { method: 'POST' });

    expect(updateSessionRules).toHaveBeenCalledWith({
      removeRuleIds: [9001],
      addRules: [
        expect.objectContaining({
          id: 9001,
          action: {
            type: 'modifyHeaders',
            requestHeaders: [{ header: 'Origin', operation: 'remove' }],
          },
          condition: {
            urlFilter: 'https://vault.example.com/api/',
            resourceTypes: ['xmlhttprequest'],
            tabIds: [-1],
          },
        }),
      ],
    });
  });

  it('parses structured ShellGuard JSON error responses cleanly into ApiError', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      text: () =>
        Promise.resolve(
          JSON.stringify({
            success: false,
            error: 'Identity not registered on this node',
            suggestion: 'Hatch an identity first.',
          })
        ),
    });
    global.fetch = fetchMock;

    await expect(
      apiClient('https', 'vault.example.com', '443', '/api/auth/token', { method: 'POST' })
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 404,
      message: 'Identity not registered on this node Hatch an identity first.',
    });

    try {
      await apiClient('https', 'vault.example.com', '443', '/api/auth/token', { method: 'POST' });
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
    }
  });

  it('injects Authorization Bearer token from chrome.storage.session', async () => {
    (globalThis as unknown as { chrome: unknown }).chrome = {
      storage: {
        session: {
          get: vi.fn().mockResolvedValue({ sg_session_token: 'api-live-token-xyz' }),
        },
      },
    };

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ success: true, data: [] }),
    });
    global.fetch = fetchMock;

    await apiClient('https', 'vault.example.com', '443', '/api/vault', { method: 'GET' });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://vault.example.com:443/api/vault',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer api-live-token-xyz',
        }),
      })
    );
  });

  it('triggers fail-closed session cleanup and unauthorized handler on HTTP 401', async () => {
    const removeMock = vi.fn().mockResolvedValue(undefined);
    (globalThis as unknown as { chrome: unknown }).chrome = {
      storage: {
        session: {
          get: vi.fn().mockResolvedValue({ sg_session_token: 'expired-token' }),
          remove: removeMock,
        },
      },
    };

    const { setUnauthorizedHandler } = await import('../../src/services/apiClient');
    const onUnauth = vi.fn();
    setUnauthorizedHandler(onUnauth);

    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      text: () => Promise.resolve(JSON.stringify({ success: false, error: 'Invalid token' })),
    });

    await expect(
      apiClient('https', 'vault.example.com', '443', '/api/vault', { method: 'GET' })
    ).rejects.toMatchObject({ status: 401 });

    expect(removeMock).toHaveBeenCalled();
    expect(onUnauth).toHaveBeenCalledTimes(1);
    setUnauthorizedHandler(null);
  });
});
