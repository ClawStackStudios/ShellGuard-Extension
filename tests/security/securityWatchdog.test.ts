import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import 'fake-indexeddb/auto';
import {
  AUTO_LOCK_ALARM,
  CLIPBOARD_CLEAR_ALARM,
  CLIPBOARD_CLEAR_DUE_KEY,
  DEFAULT_SECURITY_SETTINGS,
  SECURITY_SETTINGS_KEY,
  WatchdogMessageSchema,
  armInactivityAlarm,
  copySecretWithAutoClear,
  executeClipboardPurge,
  getSecuritySettings,
  lockVaultAndClearAlarms,
  saveSecuritySettings,
  scheduleClipboardPurge,
} from '../../src/services/securityWatchdog';
import { clearClipboardInOffscreen } from '../../entrypoints/offscreen/main';

describe('Security Watchdogs (#31 Auto-Lock & #32 Clipboard Auto-Clear)', () => {
  let localStore: Record<string, unknown>;
  let sessionStore: Record<string, unknown>;
  let alarmsCreate: ReturnType<typeof vi.fn>;
  let alarmsClear: ReturnType<typeof vi.fn>;
  let sendMessage: ReturnType<typeof vi.fn>;
  let hasDocument: ReturnType<typeof vi.fn>;
  let createDocument: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    localStore = {};
    sessionStore = {};
    alarmsCreate = vi.fn().mockResolvedValue(undefined);
    alarmsClear = vi.fn().mockResolvedValue(true);
    sendMessage = vi.fn().mockResolvedValue({ ok: true });
    hasDocument = vi.fn().mockResolvedValue(false);
    createDocument = vi.fn().mockResolvedValue(undefined);

    vi.stubGlobal('chrome', {
      storage: {
        local: {
          get: vi.fn(async (keys: string[]) => {
            const out: Record<string, unknown> = {};
            for (const k of keys) out[k] = localStore[k];
            return out;
          }),
          set: vi.fn(async (obj: Record<string, unknown>) => {
            Object.assign(localStore, obj);
          }),
        },
        session: {
          get: vi.fn(async (keys: string[]) => {
            const out: Record<string, unknown> = {};
            for (const k of keys) out[k] = sessionStore[k];
            return out;
          }),
          set: vi.fn(async (obj: Record<string, unknown>) => {
            Object.assign(sessionStore, obj);
          }),
          remove: vi.fn(async (keys: string[]) => {
            for (const k of keys) delete sessionStore[k];
          }),
          clear: vi.fn(async () => {
            sessionStore = {};
          }),
        },
      },
      alarms: {
        create: alarmsCreate,
        clear: alarmsClear,
      },
      runtime: {
        sendMessage,
      },
      offscreen: {
        Reason: { CLIPBOARD: 'CLIPBOARD' },
        hasDocument,
        createDocument,
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('returns default security settings when storage is empty and persists updates', async () => {
    const initial = await getSecuritySettings();
    expect(initial).toEqual(DEFAULT_SECURITY_SETTINGS);

    const updated = await saveSecuritySettings({
      autoLockMinutes: 5,
      lockOnPopupClose: true,
      clipboardClearSeconds: 60,
    });
    expect(updated).toEqual({
      autoLockMinutes: 5,
      lockOnPopupClose: true,
      clipboardClearSeconds: 60,
    });
    expect(localStore[SECURITY_SETTINGS_KEY]).toEqual(updated);
    expect(sendMessage).toHaveBeenCalledWith({ type: 'SG_PING_ACTIVITY' });
  });

  it('validates watchdog runtime messages with fail-closed Zod schema', () => {
    expect(WatchdogMessageSchema.safeParse({ type: 'SG_PING_ACTIVITY' }).success).toBe(true);
    expect(
      WatchdogMessageSchema.safeParse({ type: 'SG_SCHEDULE_CLIPBOARD_CLEAR', delaySeconds: 30 })
        .success
    ).toBe(true);
    expect(WatchdogMessageSchema.safeParse({ type: 'UNKNOWN_TYPE' }).success).toBe(false);
  });

  it('arms inactivity alarm for configured minutes and clears it when set to Never (0)', async () => {
    await saveSecuritySettings({ autoLockMinutes: 5 });
    await armInactivityAlarm();
    expect(alarmsCreate).toHaveBeenCalledWith(AUTO_LOCK_ALARM, { delayInMinutes: 5 });

    await saveSecuritySettings({ autoLockMinutes: 0 });
    await armInactivityAlarm();
    expect(alarmsClear).toHaveBeenCalledWith(AUTO_LOCK_ALARM);
  });

  it('zeros session vault, clears auto-lock alarm, and broadcasts SG_VAULT_LOCKED on lock', async () => {
    sessionStore['sg_session_token'] = 'secret-jwt';
    await lockVaultAndClearAlarms();

    expect(sessionStore['sg_session_token']).toBeUndefined();
    expect(alarmsClear).toHaveBeenCalledWith(AUTO_LOCK_ALARM);
    expect(sendMessage).toHaveBeenCalledWith({ type: 'SG_VAULT_LOCKED' });
  });

  it('copies secret to clipboard and notifies background to schedule auto-clear', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    await copySecretWithAutoClear('s3cr3t-pass');
    expect(writeText).toHaveBeenCalledWith('s3cr3t-pass');
    expect(sendMessage).toHaveBeenCalledWith({ type: 'SG_SCHEDULE_CLIPBOARD_CLEAR' });
  });

  it('schedules clipboard purge alarm & <30s timer, then creates offscreen doc to clear clipboard', async () => {
    vi.useFakeTimers();
    await saveSecuritySettings({ clipboardClearSeconds: 10 });

    await scheduleClipboardPurge();
    expect(typeof sessionStore[CLIPBOARD_CLEAR_DUE_KEY]).toBe('number');
    expect(alarmsCreate).toHaveBeenCalledWith(CLIPBOARD_CLEAR_ALARM, { delayInMinutes: 0.5 });

    await vi.advanceTimersByTimeAsync(10_000);
    expect(createDocument).toHaveBeenCalledWith({
      url: 'offscreen.html',
      reasons: ['CLIPBOARD'],
      justification: 'Auto-clear copied ShellGuard credential after configured timeout',
    });
    expect(sendMessage).toHaveBeenCalledWith({ type: 'SG_OFFSCREEN_CLEAR_CLIPBOARD' });
    expect(sessionStore[CLIPBOARD_CLEAR_DUE_KEY]).toBeUndefined();
  });

  it('cancels clipboard purge when disabled (0 seconds)', async () => {
    await saveSecuritySettings({ clipboardClearSeconds: 0 });
    await scheduleClipboardPurge();
    expect(alarmsClear).toHaveBeenCalledWith(CLIPBOARD_CLEAR_ALARM);
    expect(sessionStore[CLIPBOARD_CLEAR_DUE_KEY]).toBeUndefined();
  });

  it('clears clipboard inside offscreen document via navigator.clipboard.writeText("")', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    const ok = await clearClipboardInOffscreen();
    expect(ok).toBe(true);
    expect(writeText).toHaveBeenCalledWith('');
  });

  it('skips creating offscreen document if one already exists during executeClipboardPurge', async () => {
    hasDocument.mockResolvedValue(true);
    await executeClipboardPurge();
    expect(createDocument).not.toHaveBeenCalled();
    expect(sendMessage).toHaveBeenCalledWith({ type: 'SG_OFFSCREEN_CLEAR_CLIPBOARD' });
  });
});
