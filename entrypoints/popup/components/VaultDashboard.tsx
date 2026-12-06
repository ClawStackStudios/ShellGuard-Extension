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
} from 'lucide-react';
import { getSessionKey, destroySessionVault } from '../../../src/crypto/sessionVault';
import type { ShellFieldKey } from '../../../src/crypto/aesGcm';
import {
  loadCachedVault,
  syncVaultFromServer,
  clearVaultCache,
  matchItemsToUrl,
  getSavedEndpointConfig,
} from '../../../src/services/vaultSyncService';
import type { DecryptedVaultItem } from '../../../src/types/vault';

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
  const [activeTabUrl, setActiveTabUrl] = useState<string | undefined>(undefined);
  const [revealedItemIds, setRevealedItemIds] = useState<Record<string, boolean>>({});
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [generatedPassword, setGeneratedPassword] = useState<string>(() => generateCsprngPassword(20));

  const endpoint = useMemo(() => getSavedEndpointConfig(), []);

  const performSync = useCallback(async () => {
    setSyncStatus('syncing');
    setSyncError(null);
    try {
      const shellKey = (await getSessionKey('shellcryption_v1')) as ShellFieldKey | null;
      if (!shellKey) {
        onLock();
        return;
      }

      // Render cached ciphertext immediately if available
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
      setSyncError(err instanceof Error ? err.message : 'Failed to sync vault from server.');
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
    void navigator.clipboard.writeText(text);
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
    onLock();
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

  const renderItemCard = (item: DecryptedVaultItem) => {
    const isRevealed = Boolean(revealedItemIds[item.id]);
    const isExpanded = expandedItemId === item.id;

    return (
      <div
        key={item.id}
        className="bg-carapace-surface border border-carapace-border rounded-carapace p-2.5 space-y-2 hover:border-[#3D484E] transition-colors"
      >
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setExpandedItemId(isExpanded ? null : item.id)}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
          >
            <div className="w-7 h-7 rounded bg-slate-800/90 border border-slate-700 flex items-center justify-center shrink-0">
              {renderItemIcon(item)}
            </div>
            <div className="min-w-0 flex-1">
              <h4 className="font-heading font-medium text-xs text-white truncate">{item.title}</h4>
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
          </div>
        </div>

        {(isRevealed || isExpanded) && (
          <div className="bg-carapace-floor border border-carapace-border/60 rounded-row px-2.5 py-2 space-y-1.5 font-mono text-[11px]">
            {item.username && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400 truncate">{item.username}</span>
                <button
                  type="button"
                  onClick={() => handleCopy(item.username, `user-${item.id}`)}
                  className="text-slate-400 hover:text-white shrink-0"
                  title="Copy username"
                >
                  {copiedId === `user-${item.id}` ? (
                    <Check className="w-3 h-3 text-reef-emerald" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                </button>
              </div>
            )}
            {item.secret && (
              <div className="text-slate-200 break-all select-all">
                {isRevealed ? item.secret : '••••••••••••••••'}
              </div>
            )}
            {item.url && <div className="text-[10px] text-claw/80 truncate">{item.url}</div>}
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
              <div className="p-2.5 rounded-carapace bg-red-500/10 border border-red-500/40 text-red-400 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="break-words">{syncError}</span>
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
