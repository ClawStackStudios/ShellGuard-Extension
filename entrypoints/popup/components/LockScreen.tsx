import React, { useState, useEffect, useCallback } from 'react';
import { Shield, Lock, Delete, ArrowRight, Fingerprint, KeyRound, Upload } from 'lucide-react';
import {
  unwrapSessionWithPin,
  PinLockoutError,
  InvalidPinError,
  type PinConfig,
} from '../../../src/crypto/pinVault';

interface LockScreenProps {
  pinConfig: PinConfig | null;
  onUnlockSuccess: () => void;
  onFallbackToMaster: () => void;
}

const KEYPAD_DIGITS = [
  { digit: '1', sub: '' },
  { digit: '2', sub: 'ABC' },
  { digit: '3', sub: 'DEF' },
  { digit: '4', sub: 'GHI' },
  { digit: '5', sub: 'JKL' },
  { digit: '6', sub: 'MNO' },
  { digit: '7', sub: 'PQRS' },
  { digit: '8', sub: 'TUV' },
  { digit: '9', sub: 'WXYZ' },
] as const;

function getInitials(config: PinConfig | null): string {
  const source = (config?.displayName || config?.username || 'SG').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function LockScreen({
  pinConfig,
  onUnlockSuccess,
  onFallbackToMaster,
}: LockScreenProps): React.JSX.Element {
  const [pin, setPin] = useState('');
  const [clawKey, setClawKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isUnlocking, setIsUnlocking] = useState(false);

  const requiresClawKey = Boolean(pinConfig?.requireClawKeyWithPin);

  const attemptUnlock = useCallback(
    async (candidatePin: string, candidateClawKey: string) => {
      if (candidatePin.length !== 6 || isUnlocking) return;
      if (requiresClawKey && !candidateClawKey.trim()) {
        setError('Enter your Master ClawKey first, then enter your 6-digit PIN.');
        setPin('');
        return;
      }

      setIsUnlocking(true);
      setError(null);
      try {
        await unwrapSessionWithPin(candidatePin, requiresClawKey ? candidateClawKey : undefined);
        setPin('');
        setClawKey('');
        onUnlockSuccess();
      } catch (err: unknown) {
        setPin('');
        if (err instanceof PinLockoutError) {
          onFallbackToMaster();
          return;
        }
        if (err instanceof InvalidPinError || err instanceof Error) {
          setError(err.message);
        } else {
          setError('Failed to unlock vault.');
        }
      } finally {
        setIsUnlocking(false);
      }
    },
    [isUnlocking, onFallbackToMaster, onUnlockSuccess, requiresClawKey]
  );

  const handleDigit = useCallback(
    (digit: string) => {
      if (isUnlocking) return;
      setError(null);
      setPin((prev) => {
        if (prev.length >= 6) return prev;
        const next = prev + digit;
        if (next.length === 6) {
          void attemptUnlock(next, clawKey);
        }
        return next;
      });
    },
    [attemptUnlock, clawKey, isUnlocking]
  );

  const handleBackspace = useCallback(() => {
    if (isUnlocking) return;
    setError(null);
    setPin((prev) => prev.slice(0, -1));
  }, [isUnlocking]);

  const handleIdentityFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const json = JSON.parse(String(ev.target?.result || '')) as Record<string, unknown>;
        const extracted = json.token || json.key || json.secret || json.identityKey;
        if (typeof extracted === 'string' && extracted.trim()) {
          setClawKey(extracted.trim());
          setError(null);
        } else {
          setError('Identity file missing access key.');
        }
      } catch {
        setError('Failed to parse identity file.');
      }
    };
    reader.readAsText(file);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      if (/^\d$/.test(e.key)) {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleDigit, handleBackspace]);

  return (
    <div className="w-[384px] h-[560px] bg-carapace-floor text-slate-100 flex flex-col font-sans select-none antialiased">
      {/* Top Bar */}
      <header className="px-4 py-3 flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <div className="w-7 h-7 rounded-lg bg-carapace-surface border border-claw/40 flex items-center justify-center text-claw">
            <Shield className="w-4 h-4" />
          </div>
          <span className="font-heading font-semibold text-sm tracking-tight text-white">
            ShellGuard
          </span>
        </div>

        <span className="text-[10px] font-mono px-2 py-0.5 rounded-badge bg-reef-emerald/10 text-reef-emerald border border-reef-emerald/30 tracking-wider uppercase">
          • VAULT ENCRYPTED
        </span>

        <div
          title={pinConfig?.username || 'Locked'}
          className="w-7 h-7 rounded-full bg-carapace-surface border border-carapace-border flex items-center justify-center font-mono text-[10px] font-bold text-slate-300"
        >
          {getInitials(pinConfig)}
        </div>
      </header>

      {/* Center Lock Emblem + Optional ClawKey + Dots + Keypad */}
      <main className="flex-1 flex flex-col items-center justify-between px-6 pt-2 pb-3">
        <div className="flex flex-col items-center text-center space-y-1.5">
          <div className="w-11 h-11 rounded-2xl bg-carapace-surface border border-claw/40 flex items-center justify-center shadow-[0_0_20px_-4px_rgba(6,182,212,0.35)]">
            <Lock className="w-5 h-5 text-claw" />
          </div>
          <h1 className="font-heading text-lg font-bold text-white tracking-tight">
            Vault Locked
          </h1>
          <p className="text-[11px] text-slate-400 max-w-[260px] leading-relaxed">
            {requiresClawKey
              ? 'Session memory zeroized. Provide Master ClawKey and 6-digit PIN.'
              : 'Session memory zeroized. Enter 6-digit PIN to unlock local cache.'}
          </p>
        </div>

        {/* Optional 2FA Master ClawKey Field */}
        {requiresClawKey && (
          <div className="w-full max-w-[260px] flex items-center gap-1.5">
            <div className="relative flex-1">
              <KeyRound className="w-3.5 h-3.5 absolute left-2.5 top-2 text-slate-400" />
              <input
                type="password"
                value={clawKey}
                onChange={(e) => {
                  setClawKey(e.target.value);
                  setError(null);
                }}
                placeholder="Master ClawKey (hu-... / lb-...)"
                className="w-full bg-carapace-surface border border-carapace-border rounded-row pl-8 pr-2.5 py-1.5 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-claw"
              />
            </div>
            <label
              title="Upload identity .json"
              className="p-1.5 rounded-row bg-carapace-surface border border-carapace-border hover:border-claw text-slate-300 cursor-pointer shrink-0"
            >
              <input
                type="file"
                accept=".json"
                onChange={handleIdentityFile}
                className="sr-only"
              />
              <Upload className="w-3.5 h-3.5" />
            </label>
          </div>
        )}

        {/* 6-Digit Indicator Dots */}
        <div className="flex flex-col items-center gap-1.5">
          <div className="flex items-center gap-3.5" aria-label={`PIN digits entered: ${pin.length} of 6`}>
            {Array.from({ length: 6 }).map((_, idx) => {
              const filled = idx < pin.length;
              return (
                <div
                  key={idx}
                  className={`w-3.5 h-3.5 rounded-full border transition-all duration-150 ${
                    filled
                      ? 'bg-claw border-claw shadow-[0_0_10px_rgba(6,182,212,0.75)] scale-110'
                      : 'bg-transparent border-carapace-border'
                  }`}
                />
              );
            })}
          </div>
          {error && (
            <p className="text-[11px] font-mono text-red-400 text-center">{error}</p>
          )}
          {isUnlocking && (
            <p className="text-[11px] font-mono text-claw text-center animate-pulse">
              Deriving enclave key...
            </p>
          )}
        </div>

        {/* 3x4 Tactile Keypad */}
        <div className="grid grid-cols-3 gap-2 w-full max-w-[260px]">
          {KEYPAD_DIGITS.map((item) => (
            <button
              key={item.digit}
              type="button"
              disabled={isUnlocking}
              onClick={() => handleDigit(item.digit)}
              className="h-11 rounded-xl bg-carapace-surface border border-carapace-border hover:border-claw/60 hover:bg-carapace-focus active:scale-95 transition-all flex flex-col items-center justify-center disabled:opacity-50"
            >
              <span className="font-heading text-base font-bold text-white leading-none">
                {item.digit}
              </span>
              {item.sub && (
                <span className="text-[8px] font-mono text-slate-500 tracking-widest mt-0.5">
                  {item.sub}
                </span>
              )}
            </button>
          ))}

          {/* Bottom-left biometric placeholder / PIN indicator */}
          <div
            title="WebAuthn Biometrics (Stage 06)"
            className="h-11 rounded-xl bg-carapace-surface/40 border border-carapace-border/50 flex items-center justify-center text-slate-600"
          >
            <Fingerprint className="w-5 h-5" />
          </div>

          <button
            type="button"
            disabled={isUnlocking}
            onClick={() => handleDigit('0')}
            className="h-11 rounded-xl bg-carapace-surface border border-carapace-border hover:border-claw/60 hover:bg-carapace-focus active:scale-95 transition-all flex flex-col items-center justify-center disabled:opacity-50"
          >
            <span className="font-heading text-base font-bold text-white leading-none">0</span>
            <span className="text-[8px] font-mono text-slate-500 mt-0.5">+</span>
          </button>

          <button
            type="button"
            disabled={isUnlocking || pin.length === 0}
            onClick={handleBackspace}
            aria-label="Backspace"
            className="h-11 rounded-xl bg-carapace-surface border border-carapace-border hover:border-lobster/60 hover:bg-carapace-focus active:scale-95 transition-all flex items-center justify-center text-slate-300 disabled:opacity-40"
          >
            <Delete className="w-4 h-4" />
          </button>
        </div>

        {/* Escape Hatch */}
        <button
          type="button"
          onClick={onFallbackToMaster}
          className="text-xs font-mono text-claw hover:text-white transition-colors flex items-center gap-1"
        >
          <span>Unlock with Master ClawKey</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </main>

      {/* Footer */}
      <footer className="px-4 py-2 border-t border-carapace-border bg-carapace-surface/70 text-center">
        <p className="text-[9px] font-mono text-slate-500 tracking-wider uppercase">
          🔒 ZEROIZED MEMORY ACTIVE • AES-256-GCM SESSION KEY FLUSHED
        </p>
      </footer>
    </div>
  );
}
