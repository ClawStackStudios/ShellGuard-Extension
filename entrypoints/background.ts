import { destroySessionVault } from '../src/crypto/sessionVault';
import { getPinConfig } from '../src/crypto/pinVault';

export default defineBackground(() => {
  console.log('[ShellGuard] Background service worker initialized (Zone 0)');

  // Enforce "Require Master ClawKey on Browser Restart" on cold browser boot
  if (typeof chrome !== 'undefined' && chrome.runtime?.onStartup) {
    chrome.runtime.onStartup.addListener(() => {
      void (async () => {
        try {
          const pinConfig = await getPinConfig();
          if (!pinConfig || pinConfig.requireMasterOnRestart) {
            await destroySessionVault();
          } else {
            // Even when persistent PIN is enabled, flush active IDB CryptoKeys on startup
            // so the popup boots into the Locked PIN pad rather than skipping unlock.
            await destroySessionVault();
          }
        } catch {
          // Best-effort startup zeroization
        }
      })();
    });
  }

  // Listen for keyboard command triggers (Ctrl+Shift+L, Ctrl+Shift+9)
  if (typeof chrome !== 'undefined' && chrome.commands) {
    chrome.commands.onCommand.addListener((command) => {
      console.log(`[ShellGuard] Shortcut executed: ${command}`);
    });
  }
});
