import React, { useState, useEffect, useCallback } from 'react';
import { getSessionKey, destroySessionVault } from '../../src/crypto/sessionVault';
import { getPinConfig, hasPinEnvelope, type PinConfig } from '../../src/crypto/pinVault';
import { setUnauthorizedHandler } from '../../src/services/apiClient';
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
