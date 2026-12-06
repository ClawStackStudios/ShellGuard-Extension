import React, { useState, useEffect, useCallback } from 'react';
import { getSessionKey, destroySessionVault } from '../../src/crypto/sessionVault';
import { getPinConfig, hasPinEnvelope, type PinConfig } from '../../src/crypto/pinVault';
import { setUnauthorizedHandler } from '../../src/services/apiClient';
import {
  POPUP_LIFECYCLE_PORT,
  WatchdogMessageSchema,
  pingVaultActivity,
} from '../../src/services/securityWatchdog';
import { LoginGateway } from './components/LoginGateway';
import { VaultDashboard, type SessionUserInfo } from './components/VaultDashboard';
import { LockScreen } from './components/LockScreen';

type AuthState = 'loading' | 'unlocked' | 'locked' | 'logged_out';

export default function App(): React.JSX.Element {
  const [authState, setAuthState] = useState<AuthState>('loading');
  const [sessionUser, setSessionUser] = useState<SessionUserInfo | null>(null);
  const [pinConfig, setPinConfig] = useState<PinConfig | null>(null);

  const checkAuth = useCallback(async () => {
    try {
      const shellKey = await getSessionKey('shellcryption_v1');
      let hasToken = true;

      if (typeof chrome !== 'undefined' && typeof chrome.storage?.session?.get === 'function') {
        const session = await chrome.storage.session.get(['sg_session_token', 'sg_session_user']);
        hasToken = Boolean(session?.sg_session_token);
        setSessionUser((session?.sg_session_user as SessionUserInfo | null) ?? null);
      }

      if (shellKey && hasToken) {
        setAuthState('unlocked');
        return;
      }

      const pinReady = await hasPinEnvelope();
      if (pinReady) {
        const config = await getPinConfig();
        setPinConfig(config);
        setAuthState('locked');
        return;
      }

      setAuthState('logged_out');
      setSessionUser(null);
    } catch {
      setAuthState('logged_out');
      setSessionUser(null);
    }
  }, []);

  useEffect(() => {
    void checkAuth();
  }, [checkAuth]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      void checkAuth();
    });
    return () => setUnauthorizedHandler(null);
  }, [checkAuth]);

  // Keep popup lifecycle port connected & ping inactivity watchdog while unlocked
  useEffect(() => {
    if (authState !== 'unlocked') return;

    let port: chrome.runtime.Port | null = null;
    if (typeof chrome !== 'undefined' && typeof chrome.runtime?.connect === 'function') {
      try {
        port = chrome.runtime.connect({ name: POPUP_LIFECYCLE_PORT });
      } catch {
        port = null;
      }
    }

    void pingVaultActivity();
    let lastPing = Date.now();
    const handleActivity = () => {
      const now = Date.now();
      if (now - lastPing >= 15_000) {
        lastPing = now;
        void pingVaultActivity();
      }
    };

    window.addEventListener('pointerdown', handleActivity, { passive: true });
    window.addEventListener('keydown', handleActivity, { passive: true });

    const handleRuntimeMessage = (rawMessage: unknown) => {
      const parsed = WatchdogMessageSchema.safeParse(rawMessage);
      if (parsed.success && parsed.data.type === 'SG_VAULT_LOCKED') {
        void checkAuth();
      }
    };

    if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage?.addListener) {
      chrome.runtime.onMessage.addListener(handleRuntimeMessage);
    }

    return () => {
      window.removeEventListener('pointerdown', handleActivity);
      window.removeEventListener('keydown', handleActivity);
      if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage?.removeListener) {
        chrome.runtime.onMessage.removeListener(handleRuntimeMessage);
      }
      port?.disconnect();
    };
  }, [authState, checkAuth]);

  if (authState === 'loading') {
    return (
      <div className="w-[384px] h-[560px] bg-[#0F1419] flex items-center justify-center">
        <span className="w-8 h-8 rounded-full bg-[#06B6D4] animate-pulse"></span>
      </div>
    );
  }

  if (authState === 'locked') {
    return (
      <LockScreen
        pinConfig={pinConfig}
        onUnlockSuccess={() => {
          void checkAuth();
        }}
        onFallbackToMaster={() => {
          void destroySessionVault().finally(() => {
            setSessionUser(null);
            setAuthState('logged_out');
          });
        }}
      />
    );
  }

  if (authState === 'logged_out') {
    return (
      <LoginGateway
        onSuccess={() => {
          void checkAuth();
        }}
      />
    );
  }

  return (
    <VaultDashboard
      sessionUser={sessionUser}
      onLock={() => {
        void checkAuth();
      }}
    />
  );
}
