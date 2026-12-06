# 🦞 ShellGuard Extension — Release v0.0.0.5 (Build 5)
> **"Vault Dashboard & Real Server Sync"** — Stage 03: Live ShellGuard API Synchronization, ShellCryption v1 HKDF/AAD Interoperability, and Zero-Placeholder Bitwarden-Pattern Dashboard.

---

## 🚀 The Core Summary

Welcome to **v0.0.0.5 (Build 5)** of **ShellGuard-Extension**! This release delivers **Stage 03**, connecting the extension popup directly to your live self-hosted ShellGuard server and purging every hardcoded placeholder item from the vault interface.

---

## 💎 Key Themes & Highlights

### 🔐 1. ShellCryption v1 Cryptographic Parity
- **1:1 Web/Server Key Derivation**: Derives and stores the non-extractable `shellcryption_v1` key (`HKDF-SHA256`, info `"clawchives-shellcryption-v1"`, salt `user.uuid`) in `ShellGuardSessionVault` during login.
- **`table:recordId` AAD Verification**: Added `decryptShellField()` supporting `vault_pearls`, `vault_pearls_totp`, `vault_pearls_custom`, `vault_secure_notes`, `vault_ssh_keys`, and `vault_secure_attachments` with pure-TS LAN HTTP fallback parity and fail-closed tamper rejection.

### 🔌 2. Authenticated Session & Real-Server Sync
- **Volatile Bearer Injection & 401 Auto-Lock**: `apiClient.ts` injects `sg_session_token` from `chrome.storage.session` and automatically calls `destroySessionVault()` on HTTP `401`.
- **Dual-Factor Boot Guard**: `App.tsx` requires both `shellcryption_v1` in IndexedDB and `sg_session_token` in `chrome.storage.session` before unlocking the dashboard.
- **4-Endpoint Parallel Sync**: `vaultSyncService.ts` queries `/api/vault`, `/api/notes`, `/api/keys`, and `/api/attachments`, caches **ciphertext-only** envelopes in `chrome.storage.local`, and decrypts strictly in volatile RAM.

### 🧭 3. Zero-Placeholder Vault Dashboard
- **Live Vault Carapace**: Replaced all mock items (`GitHub Corporate`, static `48 items`, hardcoded `LU` avatar, static `Entropy Deck`) with real decrypted items, live search, kind filters (`All`, `Logins`, `Notes`, `Keys`, `Files`), active-tab URI matching (`AUTOFILL SUGGESTIONS`), Eye-beside-Copy secret controls, CSPRNG generator, and Lock/Logout actions.

---

*ClawStack Studios©™ — Sovereign, client-decrypted vault management for homelabs and agents.*
