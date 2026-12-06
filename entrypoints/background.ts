import { getPinConfig } from '../src/crypto/pinVault';
import {
  AUTO_LOCK_ALARM,
  CLIPBOARD_CLEAR_ALARM,
  POPUP_LIFECYCLE_PORT,
  WatchdogMessageSchema,
  armInactivityAlarm,
  executeClipboardPurge,
  getSecuritySettings,
  lockVaultAndClearAlarms,
  scheduleClipboardPurge,
} from '../src/services/securityWatchdog';

let activePopupPorts = 0;

export default defineBackground(() => {
  console.log('[ShellGuard] Background service worker initialized (Zone 0)');

  // Enforce cold-boot session zeroization
  if (typeof chrome !== 'undefined' && chrome.runtime?.onStartup) {
    chrome.runtime.onStartup.addListener(() => {
      void (async () => {
        try {
          await getPinConfig();
          await lockVaultAndClearAlarms();
        } catch {
          // Best-effort startup zeroization
        }
      })();
    });
  }

  // Track popup lifecycle for optional "Lock on Popup Close"
  if (typeof chrome !== 'undefined' && chrome.runtime?.onConnect) {
    chrome.runtime.onConnect.addListener((port) => {
      if (port.name !== POPUP_LIFECYCLE_PORT) return;
      activePopupPorts += 1;
      void armInactivityAlarm();

      port.onDisconnect.addListener(() => {
        activePopupPorts = Math.max(0, activePopupPorts - 1);
        if (activePopupPorts === 0) {
          void (async () => {
            const settings = await getSecuritySettings();
            if (settings.lockOnPopupClose) {
              await lockVaultAndClearAlarms();
            }
          })();
        }
      });
    });
  }

  // Zod-validated runtime message bus for security watchdogs
  if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((rawMessage, _sender, sendResponse) => {
      const parsed = WatchdogMessageSchema.safeParse(rawMessage);
      if (!parsed.success) {
        return false;
      }

      const msg = parsed.data;
      if (msg.type === 'SG_PING_ACTIVITY') {
        void armInactivityAlarm()
          .then(() => sendResponse({ ok: true }))
          .catch(() => sendResponse({ ok: false }));
        return true;
      }

      if (msg.type === 'SG_SCHEDULE_CLIPBOARD_CLEAR') {
        void scheduleClipboardPurge(msg.delaySeconds)
          .then(() => sendResponse({ ok: true }))
          .catch(() => sendResponse({ ok: false }));
        return true;
      }

      if (msg.type === 'SG_LOCK_VAULT_NOW') {
        void lockVaultAndClearAlarms()
          .then(() => sendResponse({ ok: true }))
          .catch(() => sendResponse({ ok: false }));
        return true;
      }

      return false;
    });
  }

  // Alarm handlers for inactivity auto-lock & clipboard purge
  if (typeof chrome !== 'undefined' && chrome.alarms?.onAlarm) {
    chrome.alarms.onAlarm.addListener((alarm) => {
      if (alarm.name === AUTO_LOCK_ALARM) {
        void lockVaultAndClearAlarms();
      } else if (alarm.name === CLIPBOARD_CLEAR_ALARM) {
        void executeClipboardPurge();
      }
    });
  }

  // Listen for keyboard command triggers (Ctrl+Shift+L, Ctrl+Shift+9)
  if (typeof chrome !== 'undefined' && chrome.commands) {
    chrome.commands.onCommand.addListener((command) => {
      console.log(`[ShellGuard] Shortcut executed: ${command}`);
    });
  }
});
