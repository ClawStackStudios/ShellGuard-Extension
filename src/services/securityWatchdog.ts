import { z } from 'zod';
import { destroySessionVault } from '../crypto/sessionVault';

export const SECURITY_SETTINGS_KEY = 'sg_security_settings';
export const AUTO_LOCK_ALARM = 'sg_auto_lock_watchdog';
export const CLIPBOARD_CLEAR_ALARM = 'sg_clipboard_clear_watchdog';
export const CLIPBOARD_CLEAR_DUE_KEY = 'sg_clipboard_clear_due_at';
export const POPUP_LIFECYCLE_PORT = 'sg_popup_lifecycle';

export const SecuritySettingsSchema = z.object({
  autoLockMinutes: z
    .union([z.literal(0), z.literal(1), z.literal(5), z.literal(15), z.literal(60)])
    .default(15),
  lockOnPopupClose: z.boolean().default(false),
  clipboardClearSeconds: z
    .union([z.literal(0), z.literal(10), z.literal(30), z.literal(60), z.literal(120)])
    .default(30),
});

export type SecuritySettings = z.infer<typeof SecuritySettingsSchema>;

export const DEFAULT_SECURITY_SETTINGS: SecuritySettings = {
  autoLockMinutes: 15,
  lockOnPopupClose: false,
  clipboardClearSeconds: 30,
};

export const WatchdogMessageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('SG_PING_ACTIVITY') }),
  z.object({
    type: z.literal('SG_SCHEDULE_CLIPBOARD_CLEAR'),
    delaySeconds: z.number().int().min(0).max(600).optional(),
  }),
  z.object({ type: z.literal('SG_LOCK_VAULT_NOW') }),
  z.object({ type: z.literal('SG_OFFSCREEN_CLEAR_CLIPBOARD') }),
  z.object({ type: z.literal('SG_VAULT_LOCKED') }),
]);

export type WatchdogMessage = z.infer<typeof WatchdogMessageSchema>;

export async function getSecuritySettings(): Promise<SecuritySettings> {
  if (typeof chrome === 'undefined' || !chrome.storage?.local?.get) {
    return DEFAULT_SECURITY_SETTINGS;
  }
  const stored = await chrome.storage.local.get([SECURITY_SETTINGS_KEY]);
  const parsed = SecuritySettingsSchema.safeParse(stored?.[SECURITY_SETTINGS_KEY]);
  return parsed.success ? parsed.data : DEFAULT_SECURITY_SETTINGS;
}

export async function saveSecuritySettings(
  updates: Partial<SecuritySettings>
): Promise<SecuritySettings> {
  const current = await getSecuritySettings();
  const next = SecuritySettingsSchema.parse({ ...current, ...updates });

  if (typeof chrome !== 'undefined' && chrome.storage?.local?.set) {
    await chrome.storage.local.set({ [SECURITY_SETTINGS_KEY]: next });
  }

  // Re-arm inactivity timer immediately when timeout settings change
  await pingVaultActivity();
  return next;
}

export async function pingVaultActivity(): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
    return;
  }
  try {
    await chrome.runtime.sendMessage({ type: 'SG_PING_ACTIVITY' } satisfies WatchdogMessage);
  } catch {
    // Background worker may be waking up or running in unit tests
  }
}

export async function scheduleClipboardAutoClear(delaySeconds?: number): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
    return;
  }
  try {
    await chrome.runtime.sendMessage({
      type: 'SG_SCHEDULE_CLIPBOARD_CLEAR',
      ...(typeof delaySeconds === 'number' ? { delaySeconds } : {}),
    } satisfies WatchdogMessage);
  } catch {
    // Best-effort background notification
  }
}

export async function copySecretWithAutoClear(text: string): Promise<void> {
  if (!text) return;
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
  }
  await scheduleClipboardAutoClear();
}

export async function requestVaultLockNow(): Promise<void> {
  await destroySessionVault();
  if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
    try {
      await chrome.runtime.sendMessage({ type: 'SG_LOCK_VAULT_NOW' } satisfies WatchdogMessage);
    } catch {
      // Ignore if background is not listening
    }
  }
}

let clipboardTimeoutId: ReturnType<typeof setTimeout> | null = null;

export async function lockVaultAndClearAlarms(): Promise<void> {
  await destroySessionVault();
  if (typeof chrome !== 'undefined' && chrome.alarms?.clear) {
    await chrome.alarms.clear(AUTO_LOCK_ALARM);
  }
  if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
    try {
      await chrome.runtime.sendMessage({ type: 'SG_VAULT_LOCKED' } satisfies WatchdogMessage);
    } catch {
      // No active popup listener to notify
    }
  }
}

export async function armInactivityAlarm(): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.alarms) return;
  const settings = await getSecuritySettings();
  if (settings.autoLockMinutes > 0) {
    await chrome.alarms.create(AUTO_LOCK_ALARM, {
      delayInMinutes: settings.autoLockMinutes,
    });
  } else {
    await chrome.alarms.clear(AUTO_LOCK_ALARM);
  }
}

async function ensureOffscreenDocument(): Promise<void> {
  if (typeof chrome === 'undefined' || !chrome.offscreen) return;
  const hasDoc =
    typeof chrome.offscreen.hasDocument === 'function'
      ? await chrome.offscreen.hasDocument()
      : false;
  if (!hasDoc) {
    await chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: [chrome.offscreen.Reason.CLIPBOARD],
      justification: 'Auto-clear copied ShellGuard credential after configured timeout',
    });
  }
}

export async function executeClipboardPurge(): Promise<void> {
  if (clipboardTimeoutId !== null) {
    clearTimeout(clipboardTimeoutId);
    clipboardTimeoutId = null;
  }

  if (typeof chrome !== 'undefined' && chrome.alarms?.clear) {
    await chrome.alarms.clear(CLIPBOARD_CLEAR_ALARM);
  }
  if (typeof chrome !== 'undefined' && chrome.storage?.session?.remove) {
    await chrome.storage.session.remove([CLIPBOARD_CLEAR_DUE_KEY]);
  }

  if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
    try {
      await ensureOffscreenDocument();
      await chrome.runtime.sendMessage({
        type: 'SG_OFFSCREEN_CLEAR_CLIPBOARD',
      } satisfies WatchdogMessage);
    } catch {
      // Best-effort offscreen clipboard clear
    }
  }
}

export async function scheduleClipboardPurge(overrideDelaySeconds?: number): Promise<void> {
  if (clipboardTimeoutId !== null) {
    clearTimeout(clipboardTimeoutId);
    clipboardTimeoutId = null;
  }

  const settings = await getSecuritySettings();
  const delaySeconds =
    typeof overrideDelaySeconds === 'number' ? overrideDelaySeconds : settings.clipboardClearSeconds;

  if (delaySeconds <= 0) {
    if (typeof chrome !== 'undefined' && chrome.alarms?.clear) {
      await chrome.alarms.clear(CLIPBOARD_CLEAR_ALARM);
    }
    if (typeof chrome !== 'undefined' && chrome.storage?.session?.remove) {
      await chrome.storage.session.remove([CLIPBOARD_CLEAR_DUE_KEY]);
    }
    return;
  }

  const dueAt = Date.now() + delaySeconds * 1000;
  if (typeof chrome !== 'undefined' && chrome.storage?.session?.set) {
    await chrome.storage.session.set({ [CLIPBOARD_CLEAR_DUE_KEY]: dueAt });
  }

  if (typeof chrome !== 'undefined' && chrome.alarms?.create) {
    await chrome.alarms.create(CLIPBOARD_CLEAR_ALARM, {
      delayInMinutes: Math.max(delaySeconds / 60, 0.5),
    });
  }

  if (delaySeconds < 30) {
    clipboardTimeoutId = setTimeout(() => {
      void executeClipboardPurge();
    }, delaySeconds * 1000);
  }
}
