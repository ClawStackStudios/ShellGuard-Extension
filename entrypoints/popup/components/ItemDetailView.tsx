import React, { useState } from 'react';
import {
  ArrowLeft,
  Pencil,
  Copy,
  Eye,
  EyeOff,
  Check,
  Download,
  Paperclip,
  ExternalLink,
  FileText,
  Terminal,
  Shield,
  Save,
  X,
  AlertTriangle,
} from 'lucide-react';
import { getSessionKey } from '../../../src/crypto/sessionVault';
import type { ShellFieldKey } from '../../../src/crypto/aesGcm';
import {
  downloadAndDecryptAttachment,
  updateVaultItemOnServer,
} from '../../../src/services/vaultSyncService';
import { copySecretWithAutoClear } from '../../../src/services/securityWatchdog';
import { isPermittedCleartextHost } from '../../../src/utils/transport';
import type { DecryptedVaultItem, LinkedAttachmentRef } from '../../../src/types/vault';

interface ItemDetailViewProps {
  item: DecryptedVaultItem;
  isOffline: boolean;
  onBack: () => void;
  onSaved: () => Promise<void>;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return 'Encrypted';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function isLanHttpUrl(rawUrl: string): boolean {
  if (!rawUrl.toLowerCase().startsWith('http://')) return false;
  try {
    const host = new URL(rawUrl).hostname;
    return isPermittedCleartextHost(host);
  } catch {
    return false;
  }
}

function parseCustomFields(raw: string): Array<{ name: string; value: string; hidden?: boolean }> {
  if (!raw || !raw.trim()) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed
        .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
        .map((f) => ({
          name: String(f.name || f.label || 'Field'),
          value: String(f.value ?? ''),
          hidden: f.type === 'hidden' || f.type === 1,
        }));
    }
  } catch {
    return [{ name: 'Custom', value: raw }];
  }
  return [];
}

export function ItemDetailView({
  item,
  isOffline,
  onBack,
  onSaved,
}: ItemDetailViewProps): React.JSX.Element {
  const [isEditing, setIsEditing] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [showTotp, setShowTotp] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Edit Form State
  const [editTitle, setEditTitle] = useState(item.title);
  const [editCategory, setEditCategory] = useState(item.category);
  const [editUsername, setEditUsername] = useState(item.username);
  const [editSecret, setEditSecret] = useState(item.secret);
  const [editUrl, setEditUrl] = useState(item.url);
  const [editTotp, setEditTotp] = useState(item.totpSecret);
  const [editNotes, setEditNotes] = useState(item.notes);

  const handleCopy = (value: string, key: string) => {
    if (!value) return;
    void copySecretWithAutoClear(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
  };

  const handleDownloadAttachment = async (att: LinkedAttachmentRef) => {
    setActionError(null);
    setDownloadingId(att.id);
    try {
      const shellKey = (await getSessionKey('shellcryption_v1')) as ShellFieldKey | null;
      if (!shellKey) {
        throw new Error('Vault session key unavailable.');
      }

      const decryptedData = await downloadAndDecryptAttachment(att.id, shellKey);

      let href = decryptedData;
      let revokeAfter = false;
      if (!decryptedData.startsWith('data:')) {
        const blob = new Blob([decryptedData], {
          type: att.mimeType || 'application/octet-stream',
        });
        href = URL.createObjectURL(blob);
        revokeAfter = true;
      }

      const anchor = document.createElement('a');
      anchor.href = href;
      anchor.download = att.fileName || 'shellguard-attachment';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      if (revokeAfter) {
        setTimeout(() => URL.revokeObjectURL(href), 2000);
      }
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Failed to download attachment.');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    setIsSaving(true);
    try {
      const shellKey = (await getSessionKey('shellcryption_v1')) as ShellFieldKey | null;
      if (!shellKey) {
        throw new Error('Vault session key unavailable.');
      }
      await updateVaultItemOnServer(
        item,
        {
          title: editTitle,
          category: editCategory,
          username: editUsername,
          secret: editSecret,
          url: editUrl,
          totpSecret: editTotp,
          notes: editNotes,
        },
        shellKey
      );
      setIsEditing(false);
      await onSaved();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Failed to save changes.');
    } finally {
      setIsSaving(false);
    }
  };

  const customFields = parseCustomFields(item.customFields);

  const renderKindBadge = () => {
    if (item.kind === 'note') return 'NOTE';
    if (item.kind === 'key') return 'SSH KEY';
    if (item.kind === 'attachment') return 'FILE';
    return 'LOGIN';
  };

  const renderHeroIcon = () => {
    if (item.kind === 'note') return <FileText className="w-5 h-5 text-claw" />;
    if (item.kind === 'key') return <Terminal className="w-5 h-5 text-[#F59E0B]" />;
    if (item.kind === 'attachment') return <Paperclip className="w-5 h-5 text-slate-300" />;
    return <Shield className="w-5 h-5 text-claw" />;
  };

  if (isEditing) {
    return (
      <form
        onSubmit={(e) => void handleSaveEdit(e)}
        className="w-[384px] h-[560px] bg-carapace-floor text-slate-100 flex flex-col font-sans text-sm antialiased"
      >
        <header className="px-4 py-3 bg-carapace-surface border-b border-carapace-border flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              setIsEditing(false);
              setActionError(null);
            }}
            className="text-xs font-mono text-slate-400 hover:text-white flex items-center gap-1"
          >
            <X className="w-3.5 h-3.5" />
            <span>Cancel</span>
          </button>
          <span className="font-heading font-semibold text-xs text-white tracking-wide">
            Edit {renderKindBadge()}
          </span>
          <button
            type="submit"
            disabled={isSaving}
            className="px-3 py-1 rounded-row bg-lobster hover:bg-lobster-hover text-white text-xs font-semibold flex items-center gap-1 disabled:opacity-50"
          >
            <Save className="w-3 h-3" />
            <span>{isSaving ? 'Saving...' : 'Save'}</span>
          </button>
        </header>

        <main className="flex-1 overflow-y-auto p-4 space-y-3">
          {actionError && (
            <div className="p-2.5 rounded-carapace bg-red-500/10 border border-red-500/40 text-red-400 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{actionError}</span>
            </div>
          )}

          <div className="bg-carapace-surface border border-carapace-border rounded-carapace p-3 space-y-2.5">
            <div>
              <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                Item Name
              </label>
              <input
                type="text"
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full bg-carapace-floor border border-carapace-border rounded-row px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-claw"
              />
            </div>
            <div>
              <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                Pod / Category
              </label>
              <input
                type="text"
                value={editCategory}
                onChange={(e) => setEditCategory(e.target.value)}
                placeholder="e.g. Infrastructure"
                className="w-full bg-carapace-floor border border-carapace-border rounded-row px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-claw"
              />
            </div>
          </div>

          <div className="bg-carapace-surface border border-carapace-border rounded-carapace p-3 space-y-2.5">
            {(item.kind === 'login' || item.kind === 'key') && (
              <div>
                <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                  Username
                </label>
                <input
                  type="text"
                  value={editUsername}
                  onChange={(e) => setEditUsername(e.target.value)}
                  className="w-full bg-carapace-floor border border-carapace-border rounded-row px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-claw"
                />
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[10px] font-mono uppercase text-slate-400">
                  {item.kind === 'note'
                    ? 'Note Content'
                    : item.kind === 'key'
                      ? 'SSH Key Value'
                      : 'Password / Secret'}
                </label>
                {item.kind !== 'note' && (
                  <button
                    type="button"
                    onClick={() => setShowSecret((p) => !p)}
                    className="text-slate-400 hover:text-claw"
                  >
                    {showSecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                )}
              </div>
              {item.kind === 'note' || item.kind === 'key' ? (
                <textarea
                  rows={5}
                  value={editSecret}
                  onChange={(e) => setEditSecret(e.target.value)}
                  className="w-full bg-carapace-floor border border-carapace-border rounded-row px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-claw"
                />
              ) : (
                <input
                  type={showSecret ? 'text' : 'password'}
                  value={editSecret}
                  onChange={(e) => setEditSecret(e.target.value)}
                  className="w-full bg-carapace-floor border border-carapace-border rounded-row px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-claw"
                />
              )}
            </div>

            {item.kind === 'login' && (
              <>
                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                    Authenticator Key (TOTP Seed)
                  </label>
                  <input
                    type="text"
                    value={editTotp}
                    onChange={(e) => setEditTotp(e.target.value)}
                    placeholder="Base32 or otpauth://..."
                    className="w-full bg-carapace-floor border border-carapace-border rounded-row px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-claw"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                    Website URL
                  </label>
                  <input
                    type="text"
                    value={editUrl}
                    onChange={(e) => setEditUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full bg-carapace-floor border border-carapace-border rounded-row px-2.5 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-claw"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono uppercase text-slate-400 mb-1">
                    Notes
                  </label>
                  <textarea
                    rows={3}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    className="w-full bg-carapace-floor border border-carapace-border rounded-row px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-claw"
                  />
                </div>
              </>
            )}
          </div>
        </main>
      </form>
    );
  }

  return (
    <div className="w-[384px] h-[560px] bg-carapace-floor text-slate-100 flex flex-col font-sans text-sm antialiased">
      {/* Pinned Detail Header */}
      <header className="px-4 py-3 bg-carapace-surface border-b border-carapace-border flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1.5 text-xs font-mono text-slate-300 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Vault</span>
        </button>

        <span className="text-[10px] font-mono px-2 py-0.5 rounded-badge bg-claw/15 text-claw border border-claw/30">
          {renderKindBadge()}
        </span>

        {item.kind !== 'attachment' ? (
          <button
            type="button"
            disabled={isOffline}
            title={isOffline ? 'Reconnect to server to edit' : 'Edit item'}
            onClick={() => setIsEditing(true)}
            className="px-2.5 py-1 rounded-row bg-carapace-floor border border-carapace-border hover:border-claw text-xs font-medium text-white flex items-center gap-1 disabled:opacity-40"
          >
            <Pencil className="w-3 h-3" />
            <span>Edit</span>
          </button>
        ) : (
          <div className="w-12" />
        )}
      </header>

      {/* Scrollable Full View Body */}
      <main className="flex-1 overflow-y-auto p-4 space-y-3">
        {actionError && (
          <div className="p-2.5 rounded-carapace bg-red-500/10 border border-red-500/40 text-red-400 text-xs flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{actionError}</span>
          </div>
        )}

        {/* Hero Card */}
        <div className="bg-carapace-surface border border-carapace-border rounded-carapace p-3 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-carapace-floor border border-claw/30 flex items-center justify-center shrink-0">
            {renderHeroIcon()}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-heading font-bold text-sm text-white truncate">{item.title}</h2>
            <p className="text-[11px] font-mono text-slate-400 truncate">
              {item.category || 'Default Vault Pod'}
            </p>
            {item.tags.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-1.5">
                {item.tags.map((tag) => (
                  <span
                    key={tag}
                    className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-carapace-floor border border-carapace-border text-claw"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Credentials / SSH Key / Note Body */}
        {item.kind !== 'attachment' && (
          <div className="bg-carapace-surface border border-carapace-border rounded-carapace p-3 space-y-3">
            {(item.kind === 'login' || item.kind === 'key') && item.username && (
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-carapace-border/60">
                <div className="min-w-0">
                  <span className="block text-[10px] font-mono uppercase text-slate-400">
                    Username
                  </span>
                  <span className="text-xs font-mono text-white break-all">{item.username}</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(item.username, 'username')}
                  className="p-1.5 rounded-row text-slate-400 hover:text-white hover:bg-carapace-focus shrink-0"
                  title="Copy username"
                >
                  {copiedKey === 'username' ? (
                    <Check className="w-3.5 h-3.5 text-reef-emerald" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            )}

            {item.secret && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono uppercase text-slate-400">
                    {item.kind === 'note'
                      ? 'Decrypted Note'
                      : item.kind === 'key'
                        ? 'Private / Public Key'
                        : 'Password'}
                  </span>
                  <div className="flex items-center gap-1">
                    {item.kind !== 'note' && (
                      <button
                        type="button"
                        onClick={() => setShowSecret((p) => !p)}
                        title={showSecret ? 'Mask secret' : 'Reveal secret'}
                        className="p-1 rounded text-slate-400 hover:text-claw hover:bg-carapace-focus"
                      >
                        {showSecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleCopy(item.secret, 'secret')}
                      title="Copy"
                      className="p-1 rounded text-slate-400 hover:text-white hover:bg-carapace-focus"
                    >
                      {copiedKey === 'secret' ? (
                        <Check className="w-3.5 h-3.5 text-reef-emerald" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
                <div className="bg-carapace-floor border border-carapace-border/60 rounded-row p-2.5 font-mono text-xs text-slate-200 whitespace-pre-wrap break-all select-all max-h-40 overflow-y-auto">
                  {item.kind === 'note' || showSecret ? item.secret : '••••••••••••••••••••'}
                </div>
              </div>
            )}

            {item.totpSecret && (
              <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-carapace-border/60">
                <div className="min-w-0">
                  <span className="block text-[10px] font-mono uppercase text-slate-400">
                    Authenticator Seed (TOTP)
                  </span>
                  <span className="text-xs font-mono text-claw break-all">
                    {showTotp ? item.totpSecret : '••••••••••••••••'}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowTotp((p) => !p)}
                    className="p-1.5 rounded-row text-slate-400 hover:text-claw hover:bg-carapace-focus"
                  >
                    {showTotp ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopy(item.totpSecret, 'totp')}
                    className="p-1.5 rounded-row text-slate-400 hover:text-white hover:bg-carapace-focus"
                  >
                    {copiedKey === 'totp' ? (
                      <Check className="w-3.5 h-3.5 text-reef-emerald" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Website URIs */}
        {item.uris.length > 0 && (
          <div className="bg-carapace-surface border border-carapace-border rounded-carapace p-3 space-y-2">
            <span className="block text-[10px] font-mono uppercase text-slate-400">
              Website URIs
            </span>
            {item.uris.map((uri) => (
              <div key={uri} className="space-y-1">
                <div className="flex items-center justify-between gap-2 bg-carapace-floor border border-carapace-border/60 rounded-row px-2.5 py-1.5">
                  <span className="text-xs font-mono text-claw truncate">{uri}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
                          void chrome.tabs.create({ url: uri });
                        } else {
                          window.open(uri, '_blank');
                        }
                      }}
                      title="Open URL"
                      className="p-1 text-slate-400 hover:text-white"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopy(uri, `uri-${uri}`)}
                      title="Copy URL"
                      className="p-1 text-slate-400 hover:text-white"
                    >
                      {copiedKey === `uri-${uri}` ? (
                        <Check className="w-3.5 h-3.5 text-reef-emerald" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
                {isLanHttpUrl(uri) && (
                  <p className="text-[10px] font-mono text-amber-400">
                    ⚠️ HTTP LAN (RFC 1918 Private Net)
                  </p>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Login Notes (when kind === 'login') */}
        {item.kind === 'login' && item.notes && (
          <div className="bg-carapace-surface border border-carapace-border rounded-carapace p-3 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase text-slate-400">Notes</span>
              <button
                type="button"
                onClick={() => handleCopy(item.notes, 'notes')}
                className="p-1 text-slate-400 hover:text-white"
              >
                {copiedKey === 'notes' ? (
                  <Check className="w-3.5 h-3.5 text-reef-emerald" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
            <p className="text-xs text-slate-300 whitespace-pre-wrap break-words bg-carapace-floor border border-carapace-border/60 rounded-row p-2.5">
              {item.notes}
            </p>
          </div>
        )}

        {/* Custom Fields */}
        {customFields.length > 0 && (
          <div className="bg-carapace-surface border border-carapace-border rounded-carapace p-3 space-y-2">
            <span className="block text-[10px] font-mono uppercase text-slate-400">
              Custom Fields
            </span>
            {customFields.map((cf, idx) => (
              <div
                key={`${cf.name}-${idx}`}
                className="flex items-center justify-between gap-2 bg-carapace-floor border border-carapace-border/60 rounded-row px-2.5 py-1.5"
              >
                <div className="min-w-0">
                  <span className="block text-[10px] font-mono text-slate-400">{cf.name}</span>
                  <span className="text-xs font-mono text-slate-200 break-all">
                    {cf.hidden ? '••••••••' : cf.value}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(cf.value, `cf-${idx}`)}
                  className="p-1 text-slate-400 hover:text-white shrink-0"
                >
                  {copiedKey === `cf-${idx}` ? (
                    <Check className="w-3.5 h-3.5 text-reef-emerald" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Attachments (Display Metadata + Client-Decrypted Download Only — Never Rendered) */}
        {item.linkedAttachments.length > 0 && (
          <div className="bg-carapace-surface border border-carapace-border rounded-carapace p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase text-slate-400">
                Encrypted Attachments ({item.linkedAttachments.length})
              </span>
              <span className="text-[9px] font-mono text-claw">AES-256-GCM</span>
            </div>
            {item.linkedAttachments.map((att) => (
              <div
                key={att.id}
                className="flex items-center justify-between gap-2 bg-carapace-floor border border-carapace-border/60 rounded-row px-2.5 py-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Paperclip className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-mono text-white truncate">{att.fileName}</p>
                    <p className="text-[10px] font-mono text-slate-400 truncate">
                      {formatBytes(att.fileSize)}
                      {att.mimeType ? ` • ${att.mimeType}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={downloadingId === att.id}
                  onClick={() => void handleDownloadAttachment(att)}
                  className="px-2.5 py-1 rounded-row bg-claw/15 border border-claw/40 hover:bg-claw/25 text-claw text-[11px] font-mono font-semibold flex items-center gap-1 shrink-0 disabled:opacity-50"
                >
                  <Download className="w-3 h-3" />
                  <span>{downloadingId === att.id ? 'Decrypting...' : 'Download'}</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
