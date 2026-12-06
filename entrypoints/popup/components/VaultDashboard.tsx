import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Shield,
  KeyRound,
  Settings,
  Search,
  Copy,
  Eye,
  EyeOff,
  RefreshCw,
  ExternalLink,
  Lock,
  FileText,
  Terminal,
  Paperclip,
  Send,
  LogOut,
  AlertTriangle,
  Check,
  ChevronRight,
} from 'lucide-react';
import { getSessionKey, destroySessionVault } from '../../../src/crypto/sessionVault';
import {
  getPinConfig,
  wrapCurrentSessionWithPin,
  clearPinVault,
  migratePinSettings,
  type PinConfig,
} from '../../../src/crypto/pinVault';
import type { ShellFieldKey } from '../../../src/crypto/aesGcm';
import { ApiError } from '../../../src/services/apiClient';
import {
  loadCachedVault,
  syncVaultFromServer,
  clearVaultCache,
  matchItemsToUrl,
  getSavedEndpointConfig,
} from '../../../src/services/vaultSyncService';
import {
  DEFAULT_SECURITY_SETTINGS,
  copySecretWithAutoClear,
  getSecuritySettings,
  saveSecuritySettings,
  type SecuritySettings,
} from '../../../src/services/securityWatchdog';
import type { DecryptedVaultItem } from '../../../src/types/vault';
import { ItemDetailView } from './ItemDetailView';

export interface SessionUserInfo {
  uuid: string;
  username: string;
  displayName: string;
}

interface VaultDashboardProps {
  sessionUser: SessionUserInfo | null;
  onLock: () => void;
}

type ActiveTab = 'vault' | 'generator' | 'send' | 'settings';
type KindFilter = 'all' | 'login' | 'note' | 'key' | 'attachment';

const GENERATOR_CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_=+';

function generateCsprngPassword(length = 20): string {
  const randomValues = new Uint32Array(length);
  crypto.getRandomValues(randomValues);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += GENERATOR_CHARSET[randomValues[i] % GENERATOR_CHARSET.length];
  }
  return out;
}

function getUserInitials(user: SessionUserInfo | null): string {
  const source = (user?.displayName || user?.username || 'SG').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function VaultDashboard({ sessionUser, onLock }: VaultDashboardProps): React.JSX.Element {
  const [activeTab, setActiveTab] = useState<ActiveTab>('vault');
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [items, setItems] = useState<DecryptedVaultItem[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<'syncing' | 'synced' | 'error'>('syncing');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [activeTabUrl, setActiveTabUrl] = useState<string | undefined>(undefined);
  const [revealedItemIds, setRevealedItemIds] = useState<Record<string, boolean>>({});
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [generatedPassword, setGeneratedPassword] = useState<string>(() => generateCsprngPassword(20));

  // PIN & Restart Security Settings State
  const [pinConfig, setPinConfig] = useState<PinConfig | null>(null);
  const [showPinSetup, setShowPinSetup] = useState(false);
  const [setupPin, setSetupPin] = useState('');
  const [setupPinConfirm, setSetupPinConfirm] = useState('');
  const [setupRequireClawKeyWithPin, setSetupRequireClawKeyWithPin] = useState(false);
  const [setupRequireMaster, setSetupRequireMaster] = useState(true);
  const [pendingPinUpdates, setPendingPinUpdates] = useState<{
    requireMasterOnRestart?: boolean;
    requireClawKeyWithPin?: boolean;
  } | null>(null);
  const [migratePinInput, setMigratePinInput] = useState('');
  const [pinSettingsError, setPinSettingsError] = useState<string | null>(null);
  const [pinSettingsNotice, setPinSettingsNotice] = useState<string | null>(null);
  const [isSavingPin, setIsSavingPin] = useState(false);
  const [securitySettings, setSecuritySettings] = useState<SecuritySettings>(
    DEFAULT_SECURITY_SETTINGS
  );

  const endpoint = useMemo(() => getSavedEndpointConfig(), []);

  useEffect(() => {
    void getPinConfig().then((cfg) => setPinConfig(cfg));
    void getSecuritySettings().then((sec) => setSecuritySettings(sec));
  }, []);

  const performSync = useCallback(async () => {
    setSyncStatus('syncing');
    setSyncError(null);
    setSessionExpired(false);
    try {
      const shellKey = (await getSessionKey('shellcryption_v1')) as ShellFieldKey | null;
      if (!shellKey) {
        onLock();
        return;
      }

      // Render cached ciphertext immediately if available (<16ms)
      const cached = await loadCachedVault(shellKey);
      if (cached) {
        setItems(cached.items);
        setLastSyncedAt(cached.lastSyncedAt);
      }

      const fresh = await syncVaultFromServer(shellKey);
      setItems(fresh.items);
      setLastSyncedAt(fresh.lastSyncedAt);
      setSyncStatus('synced');
    } catch (err: unknown) {
      setSyncStatus('error');
      if (err instanceof ApiError && err.status === 401) {
        setSessionExpired(true);
        setSyncError('Server session expired — cached vault remains readable offline.');
      } else {
        setSyncError(
          err instanceof Error
            ? `Offline (${err.message}) — showing cached vault.`
            : 'Server unreachable — showing cached vault.'
        );
      }
    }
  }, [onLock]);

  useEffect(() => {
    void performSync();
  }, [performSync]);

  useEffect(() => {
    if (typeof chrome !== 'undefined' && typeof chrome.tabs?.query === 'function') {
      chrome.tabs
        .query({ active: true, currentWindow: true })
        .then((tabs) => {
          setActiveTabUrl(tabs[0]?.url);
        })
        .catch(() => {
          setActiveTabUrl(undefined);
        });
    }
  }, []);

  const handleCopy = (text: string, id: string) => {
    if (!text) return;
    void copySecretWithAutoClear(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
  };

  const toggleReveal = (id: string) => {
    setRevealedItemIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleLock = async () => {
    setItems([]);
    setRevealedItemIds({});
    await destroySessionVault();
    onLock();
  };

  const handleFullLogout = async () => {
    setItems([]);
    setRevealedItemIds({});
    await destroySessionVault();
    await clearVaultCache();
    await clearPinVault();
    onLock();
  };

  const handleEnablePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinSettingsError(null);
    setPinSettingsNotice(null);

    if (!/^\d{6}$/.test(setupPin)) {
      setPinSettingsError('PIN must be exactly 6 digits.');
      return;
    }
    if (setupPin !== setupPinConfirm) {
      setPinSettingsError('PINs do not match.');
      return;
    }

    setIsSavingPin(true);
    try {
      const cfg = await wrapCurrentSessionWithPin({
        pin: setupPin,
        requireMasterOnRestart: setupRequireMaster,
        requireClawKeyWithPin: setupRequireClawKeyWithPin,
      });
      setPinConfig(cfg);
      setSetupPin('');
      setSetupPinConfirm('');
      setShowPinSetup(false);
      setPinSettingsNotice('6-digit PIN unlock enabled.');
    } catch (err: unknown) {
      setPinSettingsError(err instanceof Error ? err.message : 'Failed to enable PIN.');
    } finally {
      setIsSavingPin(false);
    }
  };

  const handleTogglePin = async () => {
    setPinSettingsError(null);
    setPinSettingsNotice(null);
    if (pinConfig?.enabled) {
      await clearPinVault();
      setPinConfig(null);
      setShowPinSetup(false);
      setPendingPinUpdates(null);
      setPinSettingsNotice('PIN unlock disabled.');
    } else {
      setShowPinSetup((prev) => !prev);
    }
  };

  const handleConfirmMigrateSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingPinUpdates) return;
    setPinSettingsError(null);
    setPinSettingsNotice(null);
    setIsSavingPin(true);
    try {
      const updated = await migratePinSettings(migratePinInput, pendingPinUpdates);
      setPinConfig(updated);
      setPendingPinUpdates(null);
      setMigratePinInput('');
      setPinSettingsNotice('PIN unlock preferences updated.');
    } catch (err: unknown) {
      setMigratePinInput('');
      setPinSettingsError(err instanceof Error ? err.message : 'Failed to update setting.');
    } finally {
      setIsSavingPin(false);
    }
  };

  const handlePopout = () => {
    if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
      const url = chrome.runtime.getURL('popup.html');
      if (chrome.windows?.create) {
        void chrome.windows.create({ url, type: 'popup', width: 406, height: 632 });
      } else {
        window.open(url, '_blank');
      }
    }
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (kindFilter !== 'all' && item.kind !== kindFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.username.toLowerCase().includes(q) ||
        item.url.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [items, kindFilter, searchQuery]);

  const { activeDomain, matching, other } = useMemo(
    () => matchItemsToUrl(filteredItems, activeTabUrl),
    [filteredItems, activeTabUrl]
  );

  const renderItemIcon = (item: DecryptedVaultItem) => {
    if (item.kind === 'note') {
      return <FileText className="w-3.5 h-3.5 text-claw" />;
    }
    if (item.kind === 'key') {
      return <Terminal className="w-3.5 h-3.5 text-[#F59E0B]" />;
    }
    if (item.kind === 'attachment') {
      return <Paperclip className="w-3.5 h-3.5 text-slate-300" />;
    }
    return (
      <span className="font-mono text-xs font-bold text-claw">
        {(item.title[0] || '?').toUpperCase()}
      </span>
    );
  };

  const selectedItem = useMemo(
    () => (selectedItemId ? items.find((i) => i.id === selectedItemId) ?? null : null),
    [items, selectedItemId]
  );

  if (selectedItem) {
    return (
      <ItemDetailView
        item={selectedItem}
        isOffline={syncStatus === 'error'}
        onBack={() => setSelectedItemId(null)}
        onSaved={performSync}
      />
    );
  }

  const renderItemCard = (item: DecryptedVaultItem) => {
    const isRevealed = Boolean(revealedItemIds[item.id]);

    return (
      <div
        key={item.id}
        className="bg-carapace-surface border border-carapace-border rounded-carapace p-2.5 space-y-2 hover:border-claw/50 transition-colors"
      >
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setSelectedItemId(item.id)}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
          >
            <div className="w-7 h-7 rounded bg-slate-800/90 border border-slate-700 flex items-center justify-center shrink-0">
              {renderItemIcon(item)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <h4 className="font-heading font-medium text-xs text-white truncate">
                  {item.title}
                </h4>
                {item.linkedAttachments.length > 0 && (
                  <span
                    title={`${item.linkedAttachments.length} attachment(s)`}
                    className="inline-flex items-center gap-0.5 text-[9px] font-mono px-1 py-0.2 rounded bg-carapace-floor border border-carapace-border text-slate-400 shrink-0"
                  >
                    <Paperclip className="w-2.5 h-2.5" />
                    {item.linkedAttachments.length}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 font-mono truncate">
                {item.username || item.url || item.kind}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            {item.secret && (
              <>
                <button
                  type="button"
                  onClick={() => toggleReveal(item.id)}
                  title={isRevealed ? 'Mask secret' : 'Reveal secret'}
                  aria-label={isRevealed ? `Mask secret for ${item.title}` : `Reveal secret for ${item.title}`}
                  className="p-1.5 rounded-row text-slate-400 hover:text-claw hover:bg-carapace-focus transition-colors"
                >
                  {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => handleCopy(item.secret, `secret-${item.id}`)}
                  title="Copy secret"
                  aria-label={`Copy secret for ${item.title}`}
                  className="p-1.5 rounded-row text-slate-400 hover:text-white hover:bg-carapace-focus transition-colors"
                >
                  {copiedId === `secret-${item.id}` ? (
                    <Check className="w-3.5 h-3.5 text-reef-emerald" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setSelectedItemId(item.id)}
              title="Open full view"
              aria-label={`Open full view for ${item.title}`}
              className="p-1 rounded-row text-slate-500 hover:text-claw transition-colors"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {isRevealed && item.secret && (
          <div className="bg-carapace-floor border border-carapace-border/60 rounded-row px-2.5 py-2 font-mono text-[11px] text-slate-200 break-all select-all">
            {item.secret}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="w-[384px] h-[560px] bg-carapace-floor text-slate-100 flex flex-col font-sans text-sm selection:bg-claw selection:text-white antialiased">
      {/* Pinned Carapace Header */}
      <header className="px-4 py-3 bg-carapace-surface border-b border-carapace-border flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <div className="w-7 h-7 rounded-lg bg-lobster flex items-center justify-center text-white shadow-none">
            <Shield className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center space-x-1.5">
              <span className="font-heading font-semibold text-sm tracking-tight text-white">ShellGuard</span>
              {syncStatus === 'synced' && (
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-badge bg-reef-emerald/15 text-reef-emerald border border-reef-emerald/30">
                  • SYNCED
                </span>
              )}
              {syncStatus === 'syncing' && (
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-badge bg-claw/15 text-claw border border-claw/30">
                  • SYNCING
                </span>
              )}
              {syncStatus === 'error' && (
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-badge bg-red-500/15 text-red-400 border border-red-500/30">
                  • OFFLINE
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 font-mono leading-none">v0.0.0.5 (Build 5)</p>
          </div>
        </div>

        <div className="flex items-center space-x-1.5">
          <button
            type="button"
            title="Sync Vault Now"
            onClick={() => void performSync()}
            disabled={syncStatus === 'syncing'}
            className="p-1.5 rounded-row text-slate-400 hover:text-claw hover:bg-carapace-focus transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            title="Lock Vault"
            onClick={() => void handleLock()}
            className="p-1.5 rounded-row text-slate-400 hover:text-white hover:bg-carapace-focus transition-colors"
          >
            <Lock className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Pop out into window"
            onClick={handlePopout}
            className="p-1.5 rounded-row text-slate-400 hover:text-white hover:bg-carapace-focus transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
          <div
            title={sessionUser?.username || 'Authenticated'}
            className="w-6 h-6 rounded-row bg-claw/20 border border-claw/40 flex items-center justify-center font-mono text-[10px] font-bold text-claw"
          >
            {getUserInitials(sessionUser)}
          </div>
        </div>
      </header>

      {/* Main Viewport Content */}
      <main className="flex-1 overflow-y-auto p-4 space-y-3">
        {activeTab === 'vault' && (
          <div className="space-y-3">
            {/* Search Bar */}
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Search vault (${items.length} items)...`}
                className="w-full bg-carapace-surface border border-carapace-border rounded-row pl-9 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-claw transition-colors font-sans"
              />
            </div>

            {/* Kind Filter Matrix */}
            <div className="grid grid-cols-5 gap-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'login', label: 'Logins' },
                  { id: 'note', label: 'Notes' },
                  { id: 'key', label: 'Keys' },
                  { id: 'attachment', label: 'Files' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setKindFilter(tab.id)}
                  className={`py-1 px-1.5 rounded-row text-[10px] font-mono border transition-colors ${
                    kindFilter === tab.id
                      ? 'bg-lobster/15 text-lobster border-lobster/40 font-semibold'
                      : 'bg-carapace-surface text-slate-400 border-carapace-border hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {syncError && (
              <div className="p-2.5 rounded-carapace bg-amber-500/10 border border-amber-500/40 text-amber-300 text-xs flex items-start justify-between gap-2">
                <div className="flex items-start gap-2 min-w-0">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                  <span className="break-words">{syncError}</span>
                </div>
                {sessionExpired && (
                  <button
                    type="button"
                    onClick={() => void handleFullLogout()}
                    className="px-2 py-1 rounded bg-lobster hover:bg-lobster-hover text-white text-[10px] font-semibold shrink-0"
                  >
                    Reconnect
                  </button>
                )}
              </div>
            )}

            {/* Active Tab Matches */}
            {matching.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono tracking-wider text-slate-400 uppercase font-semibold truncate">
                    Autofill Suggestions {activeDomain ? `• ${activeDomain}` : ''}
                  </span>
                  <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-badge bg-claw/15 text-claw border border-claw/30 shrink-0">
                    {matching.length}
                  </span>
                </div>
                <div className="space-y-2">{matching.map(renderItemCard)}</div>
              </div>
            )}

            {/* All / Remaining Vault Items */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono tracking-wider text-slate-400 uppercase font-semibold">
                  {matching.length > 0 ? 'All Other Vault Items' : 'Vault Items'}
                </span>
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-badge bg-carapace-surface text-slate-400 border border-carapace-border">
                  {other.length}
                </span>
              </div>

              {other.length === 0 && matching.length === 0 ? (
                <div className="p-6 rounded-carapace bg-carapace-surface/60 border border-carapace-border text-center space-y-1">
                  <p className="text-xs font-medium text-slate-300">
                    {syncStatus === 'syncing'
                      ? 'Syncing encrypted vault...'
                      : items.length === 0
                        ? 'Your vault is empty.'
                        : 'No items match your filter.'}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {items.length === 0 && syncStatus !== 'syncing'
                      ? 'Add items in ShellGuard Web and tap Refresh.'
                      : 'Try clearing your search or switching category.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-2">{other.map(renderItemCard)}</div>
              )}
            </div>

            {copiedId && (
              <p className="text-[10px] text-reef-emerald font-mono text-center">
                ✓ Copied to clipboard
              </p>
            )}

            {/* Zero-Knowledge Telemetry Banner */}
            <div className="p-2.5 rounded-carapace bg-carapace-surface/60 border border-carapace-border text-[11px] font-mono text-slate-400 flex items-center justify-between">
              <span>🔒 HKDF-SHA256 • AES-GCM-256</span>
              <span className="text-reef-emerald">Axiom 1 Active</span>
            </div>
          </div>
        )}

        {activeTab === 'generator' && (
          <div className="space-y-3">
            <h3 className="font-heading font-semibold text-sm text-white">Entropy Deck</h3>
            <div className="bg-carapace-surface border border-carapace-border rounded-carapace p-3 space-y-3">
              <div className="p-3 bg-carapace-floor border border-carapace-border rounded-row font-mono text-xs text-claw break-all select-all">
                {generatedPassword}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setGeneratedPassword(generateCsprngPassword(20))}
                  className="flex-1 py-1.5 px-3 rounded-row bg-carapace-floor border border-carapace-border text-xs font-medium text-slate-200 hover:border-claw transition-colors flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Regenerate</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCopy(generatedPassword, 'gen')}
                  className="flex-1 py-1.5 px-3 rounded-row bg-lobster hover:bg-lobster-hover text-white text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
                >
                  {copiedId === 'gen' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedId === 'gen' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <div className="text-[11px] font-mono text-slate-400 flex justify-between">
                <span>20 chars • WebCrypto CSPRNG</span>
                <span className="text-reef-emerald">~120 bits entropy</span>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'send' && (
          <div className="space-y-3">
            <h3 className="font-heading font-semibold text-sm text-white">ShellGuard Send</h3>
            <div className="bg-carapace-surface border border-carapace-border rounded-carapace p-4 text-center space-y-1.5">
              <Send className="w-5 h-5 text-claw mx-auto" />
              <p className="text-xs font-medium text-slate-200">Ephemeral Encrypted Shares</p>
              <p className="text-[11px] text-slate-400">
                Zero-knowledge Send links are scheduled for a downstream release.
              </p>
            </div>
          </div>
        )}

        {activeTab === 'settings' && (
          <div className="space-y-3">
            <h3 className="font-heading font-semibold text-sm text-white">Security & Hub</h3>

            {/* Fast Unlock Options (Screen 10 Parity) */}
            <div className="bg-carapace-surface border border-carapace-border rounded-carapace p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-semibold">
                  Fast Unlock Options
                </span>
                <span className="text-[10px] font-mono text-claw">PBKDF2 • 600K</span>
              </div>

              {/* Unlock with PIN Toggle */}
              <div className="flex items-center justify-between gap-2 py-1 border-b border-carapace-border/60">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-white">Unlock with PIN</p>
                  <p className="text-[10px] text-slate-400">Tactile 6-digit numeric keypad</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(pinConfig?.enabled)}
                  onClick={() => void handleTogglePin()}
                  className={`w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 ${
                    pinConfig?.enabled ? 'bg-claw' : 'bg-slate-700'
                  }`}
                >
                  <div
                    className={`w-4 h-4 rounded-full bg-white transition-transform ${
                      pinConfig?.enabled ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Secondary Toggles when PIN is Enabled */}
              {pinConfig?.enabled && (
                <>
                  <div className="flex items-center justify-between gap-2 py-1 border-b border-carapace-border/60">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-white">
                        Require ClawKey with PIN on Unlock
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {pinConfig.requireClawKeyWithPin
                          ? '2FA: requires Master ClawKey + PIN'
                          : 'Fast unlock with 6-digit PIN only'}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={pinConfig.requireClawKeyWithPin}
                      onClick={() => {
                        setPinSettingsError(null);
                        setPinSettingsNotice(null);
                        setPendingPinUpdates({
                          requireClawKeyWithPin: !pinConfig.requireClawKeyWithPin,
                        });
                        setMigratePinInput('');
                      }}
                      className={`w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 ${
                        pinConfig.requireClawKeyWithPin ? 'bg-claw' : 'bg-slate-700'
                      }`}
                    >
                      <div
                        className={`w-4 h-4 rounded-full bg-white transition-transform ${
                          pinConfig.requireClawKeyWithPin ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 py-1">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-white">
                        Require Master ClawKey on Restart
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {pinConfig.requireMasterOnRestart
                          ? 'Re-enter ClawKey after browser close'
                          : 'PIN persists for offline/cached unlock'}
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={pinConfig.requireMasterOnRestart}
                      onClick={() => {
                        setPinSettingsError(null);
                        setPinSettingsNotice(null);
                        setPendingPinUpdates({
                          requireMasterOnRestart: !pinConfig.requireMasterOnRestart,
                        });
                        setMigratePinInput('');
                      }}
                      className={`w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 ${
                        pinConfig.requireMasterOnRestart ? 'bg-claw' : 'bg-slate-700'
                      }`}
                    >
                      <div
                        className={`w-4 h-4 rounded-full bg-white transition-transform ${
                          pinConfig.requireMasterOnRestart ? 'translate-x-4' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </>
              )}

              {/* Inline PIN Setup Drawer (No ClawKey required to set PIN) */}
              {showPinSetup && !pinConfig?.enabled && (
                <form
                  onSubmit={(e) => void handleEnablePinSubmit(e)}
                  className="pt-2 border-t border-carapace-border space-y-2"
                >
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={setupPin}
                      onChange={(e) => setSetupPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="6-digit PIN"
                      className="bg-carapace-floor border border-carapace-border rounded-row px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-claw"
                    />
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={setupPinConfirm}
                      onChange={(e) =>
                        setSetupPinConfirm(e.target.value.replace(/\D/g, '').slice(0, 6))
                      }
                      placeholder="Confirm PIN"
                      className="bg-carapace-floor border border-carapace-border rounded-row px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-claw"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={setupRequireClawKeyWithPin}
                      onChange={(e) => setSetupRequireClawKeyWithPin(e.target.checked)}
                      className="rounded border-carapace-border bg-carapace-floor text-claw"
                    />
                    <span>Require Master ClawKey with PIN on unlock</span>
                  </label>
                  <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={setupRequireMaster}
                      onChange={(e) => setSetupRequireMaster(e.target.checked)}
                      className="rounded border-carapace-border bg-carapace-floor text-claw"
                    />
                    <span>Require Master ClawKey on Browser Restart</span>
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setShowPinSetup(false)}
                      className="flex-1 py-1.5 rounded-row bg-carapace-floor border border-carapace-border text-xs text-slate-300"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSavingPin}
                      className="flex-1 py-1.5 rounded-row bg-claw text-carapace-floor font-semibold text-xs disabled:opacity-50"
                    >
                      {isSavingPin ? 'Wrapping...' : 'Save PIN'}
                    </button>
                  </div>
                </form>
              )}

              {/* Inline PIN Migration Prompt */}
              {pendingPinUpdates !== null && (
                <form
                  onSubmit={(e) => void handleConfirmMigrateSettings(e)}
                  className="pt-2 border-t border-carapace-border space-y-2"
                >
                  <p className="text-[11px] text-slate-300">
                    Enter your 6-digit PIN to apply this security preference:
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={migratePinInput}
                      onChange={(e) =>
                        setMigratePinInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                      }
                      placeholder="6-digit PIN"
                      className="flex-1 bg-carapace-floor border border-carapace-border rounded-row px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-claw"
                    />
                    <button
                      type="submit"
                      disabled={isSavingPin || migratePinInput.length !== 6}
                      className="px-3 py-1.5 rounded-row bg-claw text-carapace-floor font-semibold text-xs disabled:opacity-50"
                    >
                      Apply
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingPinUpdates(null)}
                      className="px-2.5 py-1.5 rounded-row bg-carapace-floor border border-carapace-border text-xs text-slate-400"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              {pinSettingsError && (
                <p className="text-[11px] font-mono text-red-400">{pinSettingsError}</p>
              )}
              {pinSettingsNotice && (
                <p className="text-[11px] font-mono text-reef-emerald">{pinSettingsNotice}</p>
              )}
            </div>

            {/* Security & Watchdogs (#31 Auto-Lock, #32 Clipboard Auto-Clear) */}
            <div className="bg-carapace-surface border border-carapace-border rounded-carapace p-3 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">Security &amp; Watchdogs</span>
                <span className="text-[10px] font-mono text-claw">Zone 0 Enforced</span>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs">
                <label htmlFor="sg-autolock-timeout" className="text-slate-300">
                  Auto-Lock Timeout
                </label>
                <select
                  id="sg-autolock-timeout"
                  value={securitySettings.autoLockMinutes}
                  onChange={(e) => {
                    const val = Number(e.target.value) as SecuritySettings['autoLockMinutes'];
                    void saveSecuritySettings({ autoLockMinutes: val }).then(setSecuritySettings);
                  }}
                  className="bg-carapace-floor border border-carapace-border rounded-row px-2 py-1 text-[11px] font-mono text-white focus:outline-none focus:border-claw"
                >
                  <option value={1}>1 minute</option>
                  <option value={5}>5 minutes</option>
                  <option value={15}>15 minutes</option>
                  <option value={60}>1 hour</option>
                  <option value={0}>Never</option>
                </select>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <p className="text-slate-300">Lock on Popup Close</p>
                  <p className="text-[10px] text-slate-400">
                    Immediately zeroize session keys when popup closes
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={securitySettings.lockOnPopupClose}
                  onClick={() => {
                    void saveSecuritySettings({
                      lockOnPopupClose: !securitySettings.lockOnPopupClose,
                    }).then(setSecuritySettings);
                  }}
                  className={`w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 ${
                    securitySettings.lockOnPopupClose ? 'bg-claw' : 'bg-slate-700'
                  }`}
                >
                  <div
                    className={`w-4 h-4 rounded-full bg-white transition-transform ${
                      securitySettings.lockOnPopupClose ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs">
                <label htmlFor="sg-clipboard-clear" className="text-slate-300">
                  Clipboard Auto-Clear
                </label>
                <select
                  id="sg-clipboard-clear"
                  value={securitySettings.clipboardClearSeconds}
                  onChange={(e) => {
                    const val = Number(e.target.value) as SecuritySettings['clipboardClearSeconds'];
                    void saveSecuritySettings({ clipboardClearSeconds: val }).then(
                      setSecuritySettings
                    );
                  }}
                  className="bg-carapace-floor border border-carapace-border rounded-row px-2 py-1 text-[11px] font-mono text-white focus:outline-none focus:border-claw"
                >
                  <option value={10}>10 seconds</option>
                  <option value={30}>30 seconds</option>
                  <option value={60}>1 minute</option>
                  <option value={120}>2 minutes</option>
                  <option value={0}>Never</option>
                </select>
              </div>
            </div>

            <div className="bg-carapace-surface border border-carapace-border rounded-carapace p-3 space-y-2 font-mono text-xs text-slate-300">
              <div className="flex justify-between items-center py-1 border-b border-carapace-border gap-2">
                <span className="text-slate-400">Server</span>
                <span className="text-claw truncate">
                  {endpoint.protocol}
                  {endpoint.host}
                  {endpoint.port ? `:${endpoint.port}` : ''}
                </span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-carapace-border gap-2">
                <span className="text-slate-400">Identity</span>
                <span className="text-white truncate">{sessionUser?.username || 'Agent Key'}</span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-carapace-border gap-2">
                <span className="text-slate-400">Encrypted Cache</span>
                <span className="text-reef-emerald">{items.length} items (AES-GCM)</span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-carapace-border gap-2">
                <span className="text-slate-400">Last Synced</span>
                <span className="text-slate-300 truncate">
                  {lastSyncedAt ? new Date(lastSyncedAt).toLocaleTimeString() : 'Not yet synced'}
                </span>
              </div>
              <div className="flex justify-between items-center py-1">
                <span className="text-slate-400">Memory Zeroization</span>
                <span className="text-reef-emerald">Rule 4 Enforced</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleLock()}
              className="w-full py-2 px-3 rounded-row bg-lobster hover:bg-lobster-hover text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Lock Vault Now</span>
            </button>
            <button
              type="button"
              onClick={() => void handleFullLogout()}
              className="w-full py-2 px-3 rounded-row bg-carapace-surface border border-red-500/40 text-red-400 hover:bg-red-500/10 text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Log Out & Clear Cache</span>
            </button>
          </div>
        )}
      </main>

      {/* Pinned 4-Tab Bottom Navigation Dock */}
      <nav className="h-14 bg-carapace-surface border-t border-carapace-border grid grid-cols-4 px-2">
        <button
          type="button"
          onClick={() => setActiveTab('vault')}
          className={`flex flex-col items-center justify-center space-y-1 transition-colors ${
            activeTab === 'vault' ? 'text-lobster font-medium' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Shield className="w-4 h-4" />
          <span className="text-[10px] tracking-wide">Vault</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('generator')}
          className={`flex flex-col items-center justify-center space-y-1 transition-colors ${
            activeTab === 'generator' ? 'text-lobster font-medium' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <KeyRound className="w-4 h-4" />
          <span className="text-[10px] tracking-wide">Generator</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('send')}
          className={`flex flex-col items-center justify-center space-y-1 transition-colors ${
            activeTab === 'send' ? 'text-lobster font-medium' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Send className="w-4 h-4" />
          <span className="text-[10px] tracking-wide">Send</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          className={`flex flex-col items-center justify-center space-y-1 transition-colors ${
            activeTab === 'settings' ? 'text-lobster font-medium' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Settings className="w-4 h-4" />
          <span className="text-[10px] tracking-wide">Settings</span>
        </button>
      </nav>
    </div>
  );
}
