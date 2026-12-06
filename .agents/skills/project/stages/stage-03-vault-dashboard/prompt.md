# Stage 03 — Vault Dashboard & Basic Sync (`v0.0.0.5` • Build 5)

**Target Oracles:**
- `.agents/skills/project/modules/02-vault-dashboard/01-active-tab-and-list/spec.md` (`screen_2_dashboard.png`, `screen_2_dashboard_bitwarden.png`)
- `.agents/skills/project/specs/network/wire-contracts.md`
- `.agents/skills/project/specs/crypto/encryption-layers.md`

**Task A [Real-Server Vault Sync & ShellCryption v1 Parity] & Task B [Bitwarden Dashboard Carapace]:**
Implement real-server synchronization querying `/api/vault`, `/api/notes`, `/api/keys`, and `/api/attachments` via `apiClient.ts` with volatile `Authorization: Bearer <token>` injection and fail-closed `401` auto-lock. Decrypt item ciphertext envelopes strictly in volatile RAM using the `clawchives-shellcryption-v1` HKDF key and `${table}:${recordId}` AAD validation (`decryptShellField`), while caching strictly ciphertext-only envelopes in `chrome.storage.local` to preserve Rule 1 (zero plaintext on disk).

Purge all hardcoded placeholder vault items from the popup and wire the Bitwarden-pattern Vault Dashboard (`Screens 2 & 2B`): pinned Carapace Header (`ShellGuard`, live `SYNCED`/`SYNCING`/`OFFLINE` badge, manual Sync refresh, Lock button, Popout trigger, and dynamic user initials avatar), search bar with live item count (`Search vault (N items)...`), kind filter bar (`All`, `Logins`, `Notes`, `Keys`, `Files`), active-tab URI matching section (`AUTOFILL SUGGESTIONS`), high-density item cards with Eye-beside-Copy secret controls, and pinned 4-tab bottom navigation dock (`Vault`, `Generator`, `Send`, `Settings`).
