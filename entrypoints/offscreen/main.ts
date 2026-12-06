import { WatchdogMessageSchema } from '../../src/services/securityWatchdog';

export async function clearClipboardInOffscreen(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function') {
    try {
      await navigator.clipboard.writeText('');
      return true;
    } catch {
      // Fall through to execCommand fallback in unfocused offscreen DOM
    }
  }

  if (typeof document !== 'undefined' && typeof document.execCommand === 'function') {
    const textarea = document.createElement('textarea');
    textarea.value = ' ';
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    try {
      return document.execCommand('copy');
    } finally {
      textarea.remove();
    }
  }

  return false;
}

if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((rawMessage, _sender, sendResponse) => {
    const parsed = WatchdogMessageSchema.safeParse(rawMessage);
    if (!parsed.success || parsed.data.type !== 'SG_OFFSCREEN_CLEAR_CLIPBOARD') {
      return false;
    }

    void clearClipboardInOffscreen()
      .then((cleared) => sendResponse({ ok: cleared }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  });
}

console.log('[ShellGuard] Offscreen cryptographic enclave active (Zone 0)');
