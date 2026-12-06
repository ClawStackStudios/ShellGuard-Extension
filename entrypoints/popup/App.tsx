import React, { useState, useEffect, useCallback } from 'react';
import { getSessionKey } from '../../src/crypto/sessionVault';
import { setUnauthorizedHandler } from '../../src/services/apiClient';
import { LoginGateway } from './components/LoginGateway';
import { VaultDashboard, type SessionUserInfo } from './components/VaultDashboard';

export default function App(): React.JSX.Element {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [sessionUser, setSessionUser] = useState<SessionUserInfo | null>(null);

  const checkAuth = useCallback(async () => {
    try {
      const shellKey = await getSessionKey('shellcryption_v1');
      if (!shellKey) {
        setIsAuthenticated(false);
        setSessionUser(null);
        return;
      }

      if (typeof chrome !== 'undefined' && typeof chrome.storage?.session?.get === 'function') {
        const session = await chrome.storage.session.get(['sg_session_token', 'sg_session_user']);
        if (!session?.sg_session_token) {
          setIsAuthenticated(false);
          setSessionUser(null);
          return;
        }
        setSessionUser((session.sg_session_user as SessionUserInfo | null) ?? null);
      }

      setIsAuthenticated(true);
    } catch {
      setIsAuthenticated(false);
      setSessionUser(null);
    }
  }, []);

  useEffect(() => {
    void checkAuth();
  }, [checkAuth]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setIsAuthenticated(false);
      setSessionUser(null);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  if (isAuthenticated === null) {
    return (
      <div className="w-[390px] h-[600px] bg-[#0F1419] flex items-center justify-center">
        <span className="w-8 h-8 rounded-full bg-[#06B6D4] animate-pulse"></span>
      </div>
    );
  }

  if (!isAuthenticated) {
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
        setIsAuthenticated(false);
        setSessionUser(null);
      }}
    />
  );
}
