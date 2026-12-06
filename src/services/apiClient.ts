import { validateTransport } from '../utils/transport';
import { ErrorResponseSchema } from '../types/auth';
import { destroySessionVault } from '../crypto/sessionVault';

const ORIGIN_STRIP_RULE_ID = 9001;
let activeOriginRuleFilter: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

/**
 * Registers an optional UI callback invoked when any API call receives HTTP 401.
 */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export class ApiError extends Error {
  status: number;
  suggestion?: string;
  details?: Array<{ path: string; message: string }>;

  constructor(
    status: number,
    message: string,
    suggestion?: string,
    details?: Array<{ path: string; message: string }>
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.suggestion = suggestion;
    this.details = details;
  }
}

/**
 * Resets the cached DNR rule filter (primarily for unit tests).
 */
export function resetOriginRuleCache(): void {
  activeOriginRuleFilter = null;
}

async function getVolatileSessionToken(): Promise<string | null> {
  if (typeof chrome === 'undefined' || typeof chrome.storage?.session?.get !== 'function') {
    return null;
  }
  try {
    const result = await chrome.storage.session.get('sg_session_token');
    const token = result?.sg_session_token;
    return typeof token === 'string' && token.length > 0 ? token : null;
  } catch {
    return null;
  }
}

/**
 * Registers a session-scoped MV3 Declarative Net Request rule that removes the
 * `Origin: chrome-extension://<id>` header strictly for extension-initiated
 * (non-tab: TAB_ID_NONE / -1) fetch requests to the configured ShellGuard API.
 *
 * Why: ShellGuard server production CORS rejects unknown `chrome-extension://`
 * origins and masks unhandled CORS errors as HTTP 500, while explicitly allowing
 * originless native clients (`if (!origin) return callback(null, true)`).
 * Scoping strictly to `tabIds: [-1]` guarantees zero impact on browser tabs.
 */
async function ensureExtensionOriginRule(targetUrl: string, pathPart: string): Promise<void> {
  if (
    typeof chrome === 'undefined' ||
    typeof chrome.declarativeNetRequest?.updateSessionRules !== 'function'
  ) {
    return;
  }

  let apiUrlFilter: string;
  try {
    // new URL() normalizes away default ports (:443 for https, :80 for http)
    // matching Chromium's internal network URL representation for DNR matching.
    const parsed = new URL(targetUrl);
    apiUrlFilter = `${parsed.origin}${pathPart}/api/`;
  } catch {
    return;
  }

  if (activeOriginRuleFilter === apiUrlFilter) {
    return;
  }

  const tabIdNone = chrome.tabs?.TAB_ID_NONE ?? -1;

  try {
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [ORIGIN_STRIP_RULE_ID],
      addRules: [
        {
          id: ORIGIN_STRIP_RULE_ID,
          priority: 1,
          action: {
            type: 'modifyHeaders' as chrome.declarativeNetRequest.RuleActionType,
            requestHeaders: [
              {
                header: 'Origin',
                operation: 'remove' as chrome.declarativeNetRequest.HeaderOperation,
              },
            ],
          },
          condition: {
            urlFilter: apiUrlFilter,
            resourceTypes: ['xmlhttprequest' as chrome.declarativeNetRequest.ResourceType],
            tabIds: [tabIdNone],
          },
        },
      ],
    });
    activeOriginRuleFilter = apiUrlFilter;
  } catch {
    // Fail open to regular fetch if DNR session rules are unavailable in this runtime
  }
}

export interface ApiRequestOptions extends RequestInit {
  skipAutoLockOn401?: boolean;
}

async function executeApiFetch(
  protocol: string,
  host: string,
  port: string,
  path: string,
  options: ApiRequestOptions
): Promise<Response> {
  const { skipAutoLockOn401, ...fetchOptions } = options;
  const strippedProtocol = protocol.trim().replace(/:\/\/$/, '').replace(/:$/, '');
  const normalizedProtocol = `${strippedProtocol}:`;

  // Cleanly join host, port, and path ensuring no double slashes except after protocol
  const baseHost = host
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '');
  const cleanPort = port.trim().replace(/^:/, '');
  const normalizedPort = cleanPort ? `:${cleanPort}` : '';
  const basePath = path.startsWith('/') ? path : `/${path}`;

  // Since host could contain paths (e.g. homelab.local/shellguard), we append port to host part before path
  let domainPart = baseHost;
  let pathPart = '';

  const slashIndex = baseHost.indexOf('/');
  if (slashIndex !== -1) {
    domainPart = baseHost.substring(0, slashIndex);
    pathPart = baseHost.substring(slashIndex);
  }

  // Avoid duplicating :port if the user already included a port in the host field
  const hostAlreadyHasPort = /:\d+$/.test(domainPart);
  const effectivePort = hostAlreadyHasPort ? '' : normalizedPort;
  const domainWithoutPort = hostAlreadyHasPort ? domainPart.replace(/:\d+$/, '') : domainPart;

  validateTransport(normalizedProtocol, domainWithoutPort);

  const url = `${normalizedProtocol}//${domainPart}${effectivePort}${pathPart}${basePath}`;

  await ensureExtensionOriginRule(url, pathPart);

  const sessionToken = await getVolatileSessionToken();
  const response = await fetch(url, {
    ...fetchOptions,
    headers: {
      'Content-Type': 'application/json',
      ...(sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {}),
      ...fetchOptions.headers,
    },
  });

  if (!response.ok) {
    if (response.status === 401 && !skipAutoLockOn401) {
      try {
        await destroySessionVault();
      } catch {
        // Proceed to throw ApiError even if IDB cleanup fails
      }
      unauthorizedHandler?.();
    }

    const errorBody = await response.text();
    try {
      const parsedJson: unknown = JSON.parse(errorBody);
      const parsedError = ErrorResponseSchema.safeParse(parsedJson);
      if (parsedError.success) {
        const { error, suggestion, details } = parsedError.data;
        const message = suggestion ? `${error} ${suggestion}` : error;
        throw new ApiError(response.status, message, suggestion, details);
      }
    } catch (parseErr) {
      if (parseErr instanceof ApiError) {
        throw parseErr;
      }
    }
    throw new ApiError(response.status, `API Error ${response.status}: ${errorBody}`);
  }

  return response;
}

export async function apiClient<T>(
  protocol: string,
  host: string,
  port: string,
  path: string,
  options: ApiRequestOptions
): Promise<T> {
  const response = await executeApiFetch(protocol, host, port, path, options);
  const json = await response.json();
  return json as T;
}

export async function apiClientText(
  protocol: string,
  host: string,
  port: string,
  path: string,
  options: ApiRequestOptions
): Promise<string> {
  const response = await executeApiFetch(protocol, host, port, path, options);
  return await response.text();
}
