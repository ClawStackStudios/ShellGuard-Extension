# The Story of ShellGuard-Extension UI

I am working on the User Interface design track for the ShellGuard browser extension.

### Stitch Connection & Sibling Mapping
1. I verified the connection to Google Stitch via StitchMCP. 
2. I inspected the existing sibling projects in Google Stitch and across the local repository structure:
   - **ShellGuard (Web & Server)**: `projects/11297015231862245744` ("ShellGuard Design System"), `/config/Local-Storage/workspace-lucas/projects/Agents/ShellGuard/DESIGN.md`, and `project/ui-ux-design-system.md`.
     - Master-Detail three-pane layout (Sidebar Pods -> List -> Detail).
     - Reef Modernist CSS tokens: Abyssal Dark (`#0F1419` base, `#171C21` surface, `#3D484E` carapace ridges, `#E4048A` Lobster Red primary, `#06B6D4` Claw Cyan secondary).
     - Standardized ClawStack Gateway with `hu-` and `lb-` key inputs, protocol diagrams, and amber transport warnings for LAN HTTP.
     - Bitwarden-style custom fields (Text, Hidden, Checkbox, Linked) and lock discipline.
   - **ShellGuard-Mobile (Android)**: `projects/2260877849238380316`, `/config/Local-Storage/workspace-lucas/projects/Agents/ShellGuard-Mobile/DESIGN.md`, and `project/ui-ux-design-system.md`.
     - Material 3 Compose adaptation with flat exoskeletal cards, 6 dynamic theme accents, spring press physics (0.97 scale on touch), circular TOTP countdown arcs, and adaptive window scaffolding.
     - Decoupled top-level LockScreen overlay.
     - Settings hub with 6 granular sub-screens.
   - **ShellGuard-TOTP (Android Companion)**: `projects/15122831413530552128`, `/config/Local-Storage/workspace-lucas/projects/Agents/ShellGuard-TOTP/DESIGN.md`, and `project/ui-ux-design-system.md`.
     - Specialized 3x3 monospace split codes (`123 456`), live circular countdown rings with color shifting (Cyan -> Coral Orange <10s -> Lobster Red <5s), swipe actions, and auto-clearing clipboard toasts.

### Extension Design Synthesis (Bespoke Extension Ergonomics)
I synthesized the Reef Modernist design language into the bespoke constraints and superpowers of a Chromium MV3 Extension:
1. **Primary Context Awareness (Active Tab URI Matching)**: Unlike full-screen Web or Mobile views, the extension popup defaults immediately to items matching the active browser tab (`Matching Logins for <domain>`).
2. **Compact Viewport Optimization (384px x 560px)**: Pinned carapace header with search + quick lock, scrollable list of matching cards followed by all-vault search, and pinned bottom navigation bar (`Vault`, `Generator`, `Settings`).
3. **Action-First Layout**: Direct "Autofill" button (`#E4048A`), unmask toggle directly LEFT of Copy ("Eye-beside-Copy" rule from `AGENTS.md`), and integrated micro TOTP countdown ring.
4. **Closed Shadow DOM In-Page Overlay**: Floating bioluminescent carapace pill directly anchored below username/password fields on web pages with zero style contamination.
5. **Amber HTTP Indicator**: Strict compliance with the LAN cleartext rule (RFC 1918 / Tailscale HTTP triggers an amber warning pill).

### Project Setup & Visual Assets
- Created Stitch project: `projects/16721661696857232516` (`ShellGuard Extension UI`).
- Created vector SVG icons: `assets/icons/shellguard-shell.svg`, `public/icons/shellguard-shell.svg`, `assets/icons/icon-128.svg`.
- Generated 16:9 feature graphic for `README.md` (`docs/assets/feature-graphic.png`).
- Authored canonical root `DESIGN.md`.

### Screen 1 Generated in Google Stitch: Vault Login
- Screen Name: `projects/16721661696857232516/screens/9c05ac8cab7344de9c5be7e05b829499`
- Screen Title: `ShellGuard Extension Vault Login`
- Device: `MOBILE` (390px viewport matching extension popup)
- Faithful 1:1 port of `ShellGuard` Web `LoginView.tsx`.
- Saved screenshot to `docs/stitch/screen_1_login.png` and HTML to `docs/stitch/screen_1_login.html`.

### Screen 2 Generated in Google Stitch: Vault Dashboard (Bitwarden-Pattern Enhanced)
- Screen Name: `projects/16721661696857232516/screens/6191de156bd44f46a7d1257453ed3cab`
- Screen Title: `ShellGuard Extension Vault - Bitwarden Layout`
- Device: `MOBILE` (390px viewport matching extension popup)
- Bitwarden-pattern enhancements implemented:
  - Pinned Carapace Header with glowing brand emblem, emerald `SYNCED` badge, `+ New` button in Lobster Red, Popout trigger, and `LU` avatar badge.
  - Top Search Bar with live count (`Search vault (48 items)...`) and filter sliders trigger.
  - 2x2 Scoped Filter Matrix (`Pod ▾`, `Tag ▾`, `Type ▾`, `Domain ▾`).
  - Clean Section Hierarchy: `AUTOFILL SUGGESTIONS` with cyan count pill (`2`) and `INFRASTRUCTURE & SSH` with count pill (`2`).
  - High-Density Row Ergonomics: Favicon/initial badge on left, Title + Username in middle, and right-aligned Action Cluster (`24s` cyan TOTP countdown circle, compact Lobster Red `Fill` button, Copy button, and `⋮` overflow menu).
  - Pinned 4-Tab Bottom Navigation Dock (`Vault`, `Generator`, `Send`, `Settings`).
- Saved screenshot to `docs/stitch/screen_2_dashboard_bitwarden.png` and HTML to `docs/stitch/screen_2_dashboard_bitwarden.html`.

### Screen 2C Generated in Google Stitch: Vault Dashboard - Quick Actions Menu (Active State)
- Screen Name: `projects/16721661696857232516/screens/b3d5f658be0a414fa4b08a6d7fd6e371`
- Screen Title: `ShellGuard Extension - Vault Quick Action Menu`
- Device: `MOBILE` (390px viewport matching extension popup)
- Interaction Architecture:
  - Instead of overwriting the clean resting dashboard, I created an explicit interactive state screen for the open overflow menu. This preserves the resting dashboard as the baseline SSoT while giving frontend engineers a pixel-perfect spec for menu positioning, elevation, and hover styling.
  - The 3-dots button on `GitHub Corporate` shows an active selected state with cyan highlight ring.
  - Floating elevated chitin flyout menu (`#1E252C`, 1px `#3D484E` border, 12px rounded corners, bioluminescent cyan halo):
    - `⚡ Autofill`
    - `⭐ Favorite` (hover state with cyan accent, directly matching the Bitwarden pattern)
    - `✏️ Edit Item`
    - `⏱ Copy TOTP Code` (with live `24s` countdown pill)
    - `📋 Copy Password`
    - `📁 Move to Pod...` (ShellGuard collection mapping)
    - `🗑 Delete Item` (danger state)
- Saved screenshot to `docs/stitch/screen_2c_dashboard_quick_menu.png` and HTML to `docs/stitch/screen_2c_dashboard_quick_menu.html`.

### Screen 3 Generated in Google Stitch: View Login Item Detail
- Screen Name: `projects/16721661696857232516/screens/2fb3746af91142278dae862f9caa029c`
- Screen Title: `ShellGuard Extension - View Login Item`
- Device: `MOBILE` (390px viewport matching extension popup)
- Extracted Bitwarden patterns repurposed for ShellGuard:
  - **Top Contextual Hero Card**: Pinned server icon, title (`Checkmk Server`), taxonomy tag (`📁 Infrastructure Pod`), status pill (`• ACTIVE`), and prominent full-width Lobster Red CTA (`⚡ Autofill into Page`).
  - **Card-Grouped Field Ergonomics**: Divided row structure for credentials.
    - Username (`cmkadmin`) with direct copy trigger.
    - Password (`••••••••••••••••`) preserving the **Eye-beside-Copy invariant** (unmask eye icon directly to the left of the copy button).
    - Monospace TOTP 2FA authenticator row with live split code (`839 204`) in Claw Cyan `#06B6D4`, circular countdown progress ring (`20s`), and 1-tap copy.
  - **RFC 1918 Private LAN Indicator**: Cleartext HTTP warning pill (`⚠️ HTTP LAN (RFC 1918 Private Net)`) strictly adhering to ecosystem rule 2/carve-out.
  - **Zero-Knowledge Header Pill**: Explicit `ZERO-KNOWLEDGE` telemetry indicator.
  - **Sticky Action Footer**: Bottom-docked `✏️ Edit` button, clone icon, and red delete icon.
- Saved screenshot to `docs/stitch/screen_3_view_item.png` and HTML to `docs/stitch/screen_3_view_item.html`.

### Screen 4 Generated in Google Stitch: Password & Passphrase Generator
- Screen Name: `projects/16721661696857232516/screens/4b13983c0c054b879738460e54e81389`
- Screen Title: `ShellGuard Extension - Generator Screen`
- Device: `MOBILE` (390px viewport matching extension popup)
- Re-organized Bespoke Ergonomics:
  - **Segmented Mode Switcher**: Seamless switching between `Password`, `Passphrase`, and `Username`.
  - **Reef Modernist Output Deck**: Syntax-colored JetBrains Mono display (digits in Claw Cyan `#06B6D4`, special symbols in Lobster Red `#E4048A`), with inline instant re-roll (🔄) and copy (⧉).
  - **Live Bioluminescent Entropy Gauge**: 4-segment bar indicating `104 bits entropy • Cryptographically Strong` in Emerald `#10B981`.
  - **Extension-First Primary CTA**: Full-width `⚡ Insert into Active Tab` button in Lobster Red `#E4048A`.
  - **Tactile Length Slider & Preset Jump Chips**: Range slider with dynamic numeric badge (`16`) and quick-jump pills (`12`, `16`, `24`, `32`, `64`).
  - **2x2 Character Set Matrix**: Segmented button tiles for `A-Z`, `a-z`, `0-9`, `!@#$`, side-by-side steppers for minimum numbers/symbols, and an ambiguous character filter toggle.
  - **History Header Trigger**: Direct navigation via `🕒 12` badge in header.
  - **Pinned Dock**: Bottom navigation bar with `Generator` tab active in Claw Cyan.
- Saved screenshot to `docs/stitch/screen_4_generator.png` and HTML to `docs/stitch/screen_4_generator.html`.

### Screen 5 Generated in Google Stitch: Generator History
- Screen Name: `projects/16721661696857232516/screens/9f07b7a8bcfc4416a334372964aa2aba`
- Screen Title: `ShellGuard Extension - Generator History`
- Device: `MOBILE` (390px viewport matching extension popup)
- Security & Layout Features:
  - Top app bar with back navigation `←` and cyan item counter pill (`10 items`).
  - **Volatile Storage Advisory**: Zero-knowledge callout reminding operators that generation history is stored purely in volatile session memory and zeroized on lock (Rule 4).
  - High-density history cards with monospace output, syntax-highlighted characters, timestamp, type tags (`PASSWORD`, `USERNAME`, `PASSPHRASE`), and 1-tap copy buttons.
  - Sticky bottom action bar with Coral Red `🗑 Clear History` button and `Close` button.
- Saved screenshot to `docs/stitch/screen_5_generator_history.png` and HTML to `docs/stitch/screen_5_generator_history.html`.

### Screen 6 Generated in Google Stitch: Edit / Add Login Credential (Phase A)
- Screen Name: `projects/16721661696857232516/screens/84f9c31d1eb64aeb971714712e60a31a`
- Screen Title: `ShellGuard Extension - Edit Login Credential`
- Device: `MOBILE` (390px viewport matching extension popup)
- Edit Form Architecture:
  - Pinned Top App Bar: `Cancel` text on left, centered `• Edit Login` title, and high-impact `Save` pill button in solid Lobster Red `#E4048A`.
  - Item Identity Card: Recessed `#0F1419` field for Item Name (`Checkmk Server`) with server squircle, and `Vault Pod` selector (`📁 Infrastructure Pod ▾`).
  - Credentials Deck:
    - Monospace `Username` field (`cmkadmin`) with copy action.
    - `Password` field featuring `••••••••••••••••`, inline under-stroke entropy diagnostic bar (`104 bits • cryptographically strong • 0 breaches`), and the **Eye-beside-Action** button cluster (`[👁]` directly to the left of the generate `[⚡]` trigger).
    - `AES-256-GCM` cryptographic cipher badge.
    - `Authenticator Key (TOTP Seed)` in Claw Cyan `#06B6D4` JetBrains Mono with QR code scan trigger.
  - Autofill & Network Card: URI mapping with RFC 1918 LAN warning.
  - Status footer: `• Zero-Knowledge Master Root` indicator.
- Saved screenshot to `docs/stitch/screen_6_edit_item.png` and HTML to `docs/stitch/screen_6_edit_item.html`.

### Screen 7 Generated in Google Stitch: In-Page Closed Shadow DOM Autofill Overlay (Phase B)
- Screen Name: `projects/16721661696857232516/screens/fb7af079a89243b39dc8dabe1fefcd53`
- Screen Title: `ShellGuard Extension - Desktop In-Page Autofill Overlay`
- Device: `DESKTOP` (2560x2048 authentic browser environment)
- In-Page Shadow DOM Architecture:
  - **Browser Context**: Renders an authentic desktop browser tab at `https://github.com/login`, with active ShellGuard extension icon in the toolbar.
  - **In-Field Glyph**: On the focused username input field (`octocat|`), a bioluminescent Claw Cyan `#06B6D4` ShellGuard carapace glyph is docked on the right edge.
  - **Closed Shadow DOM Floating Carapace Dropdown**:
    - Floating 6px directly below the input field, protected by `attachShadow({ mode: 'closed' })` to guarantee strict DOM isolation from hostile page scripts (Rule 2).
    - Top carapace rim features a micro 1px gradient accent line (`#06B6D4` to `#E4048A`).
    - Header: Branded ShellGuard mark, `ShellGuard Autofill`, and emerald `• ZK ISOLATED` badge.
    - Matching Credential Rows:
      - Active row (`GitHub Corporate` / `octocat@corp.io`): Cyan accent highlight, live `24s` TOTP countdown ring, and prominent Lobster Red `Fill` button (`#E4048A`).
      - Secondary row (`GitHub Personal` / `lucas-personal`): High-density card with quick `Fill`.
    - Footer Utility: `⚡ Generate Password` (in Claw Cyan) and `Open Vault →`.
- Saved screenshot to `docs/stitch/screen_7_inpage_overlay.png` and HTML to `docs/stitch/screen_7_inpage_overlay.html`.

### Screen 8 Generated in Google Stitch: Vault Quick Lock / Biometric & PIN Pad (Phase C)
- Screen Name: `projects/16721661696857232516/screens/c414609e94804ad5ab653a3d759d667e`
- Screen Title: `ShellGuard Extension - Vault Quick Lock & PIN Pad`
- Device: `MOBILE` (390px viewport matching extension popup)
- Quick Lock Architecture:
  - Top Bar: ShellGuard emblem with active cyan dot, `• VAULT ENCRYPTED` cyan pill badge, and `LU` operator avatar.
  - Hero Lock Shutter: Glowing cyan carapace padlock emblem with dual halo, Space Grotesk `Vault Locked` headline, and memory zeroization warning.
  - 6-Digit PIN Indicator: Discrete slots showing 3 active cyan bioluminescent dots and 3 empty framed slots.
  - Tactile 3×4 Keypad Matrix:
    - Squircles (`#171C21`, 1px `#3D484E` border) with Space Grotesk bold numbers and monospace sub-letters (`ABC`, `DEF`, etc.).
    - WebAuthn / Passkey Biometric Fingerprint button in Claw Cyan `#06B6D4` with active glow.
    - Tactile `0` and backspace keys.
  - Fallback: `Unlock with Master Password →` link.
  - Cryptographic Zeroization Telemetry: `🔒 ZEROIZED MEMORY ACTIVE • AES-256-GCM SESSION KEY FLUSHED` (strictly enforcing Rule 4 Volatile Session Zeroization).
- Saved screenshot to `docs/stitch/screen_8_lock_screen.png` and HTML to `docs/stitch/screen_8_lock_screen.html`.

### Full UI Suite Inspection: Screens 9 through 20b
I inspected the complete suite of 28 screens created in Google Stitch and stored in `docs/stitch/`:
1. **Screen 9 (Settings Hub):** Operator session card, auto-lock timeout interval chips, and categorized settings navigation matrix.
2. **Screen 10 (Account & Security):** Fast PIN/WebAuthn toggles, 5-word account fingerprint phrase, and emergency panic wipe.
3. **Screen 11 (Autofill Settings):** Closed Shadow DOM overlay toggle, in-field carapace glyphs toggle, and default URI match detection heuristics (Base Domain vs Host & Port vs Exact).
4. **Screens 12, 12a, 12b (Notifications & Prompts):** Pinned popup view (12a) with save prompts for Passkeys, new logins, password rotations, and `lb-` keys. Expanded side panel (12b) with target Pod routing, anchor position, strict iframe verification, CIDR exclusion lists (`10.0.0.0/8`), and live intercept terminal log.
5. **Screen 13 (In-Page Autofill Overlay & Carapace Glyph States):** Authored the **Anti-Collision Dynamic Offset Engine** (`DYNAMIC_INSET_RIGHT = 68px`) eliminating Bitwarden's password-reveal eye collision bug, and defined the 4 bioluminescent glyph states (Resting Slate, Active Cyan + Count, Locked Padlock, Error Coral).
6. **Screens 14 & 14a (Vault Operations Hub):** Operational telemetry deck (`48 Active`, `12 Archived`, `3 Trash`), delta sync triggers, and navigation cards.
7. **Screen 15 (Pods & Compartments Manager):** Sovereign cryptographic compartments with per-pod `lb-` agent permission badges (`LB-RW`, `LB-EXEC`, `HUMAN ONLY`, `LOCKED`).
8. **Screen 16 (Import Credentials):** Multi-format drag-and-drop ingestion (`.json`, `.csv`, `.1pux`, `.kdbx`) with in-memory dry-run signature audit.
9. **Screen 17 (Export Vault):** HKDF-bound AES-256-GCM encrypted backup export and challenged plaintext CSV export.
10. **Screen 18 (Trash & Memory Shredder):** 30-day soft-delete retention with expiration countdown badges, and immediate Rule 4 volatile session shredder.
11. **Screens 19, 19a, 19b (Appearance Engine):** 4 biomorphic themes (Abyssal Dark, Trench Slate, Hydro Coral, Bioluminescent Cyan), viewport width presets (`340/384/480px`), density switcher, and **Zero-Leakage Local Favicons** resolving strictly via browser-origin cache with zero third-party CDN leaks.
12. **Screens 20a & 20b (About & Enclave Verification):** Genesis `v0.0.0.1` hero deck, AGPLv3 / MIT Sovereign license, direct GitHub repo card, and 2×2 Cryptographic Enclave Specification.

### Oracles & Documentation Alignment
- Codified `.agents/rules/ui-stewardship-philosophy.md` establishing the 6 UI stewardship invariants.
- Authored `specs/ui/screen-blueprints-core.md` (Screens 1–8) and `specs/ui/screen-blueprints-settings.md` (Screens 9–20B).
- Updated `specs/autofill/autofill-mechanics.md` with the Anti-Collision Dynamic Offset Formula and glyph state machine.
- Expanded `ROADMAP.md` across Stages 04 through 10 to incorporate all 28 screens.
- Updated `08-project-skill-blueprint.md` and `09-user-facing-docs-blueprint.md` in the brain artifacts to cover all 28 screens and 11 user-facing documentation guides.
- Authored synthesis artifact `10-full-ui-inspection-synthesis.md`.
- Ran `python3 scripts/audit_docs_drift.py`; passed 100% green.

### Deterministic Multimodal Skill Restructuring (`refactor/deterministic-modular-project-skill`)
1. I inspected all 22 unique visual screenshot PNGs in `docs/stitch/` directly via `view_file` (`screen_1_login.png` through `screen_20b_about_expanded.png`) to eliminate the Double-Translation Tax (where visual mockups are summarized into lossy prose and then re-imagined into drifting UI).
2. I discovered critical details visible directly in the screenshots that prose summaries had flattened:
   - `screen_1_login.png` authenticates via `.json` Identity File upload (`Local Decrypt`) OR pasted ClawKey (`hu-` / `lb-`) against a split `https://` | `host` | `:port` bar, with `Molt a New Identity` routing to the server's web portal.
   - `screen_12b_notifications_expanded.png` configures 6 capture triggers (including `SSH Public/Private Keys` and default-OFF `Payment Cards & Identifiers`), `440Hz` capture chime, and 3 fail-closed heuristic guards (`Strict Origin Verification`, `Third-Party Iframe Protection`, `Prompt Suppression in Incognito`).
   - `screen_13_inpage_glyph_states.png` specifies `STATE 01` (`Generate Alias / Email Mask`) and `STATE 02` (`ENFORCED_OFFSET: 68PX`, `AUTO-CASCADE 2FA: ON`, `Fill All`, `Never for this site`).
   - `screen_14a_vault_operations.png` and `screen_18_trash_shredder.png` pair `Archive (Cold Storage)` (excluded from autofill heuristics and global search) with `Trash (30-Day Purge)` and `Empty Trash & Shred Memory Now`.
3. I authored three chronological phased artifacts (`11-deterministic-skill-methodology.md`, `12-phase-core-modules-specs.md`, `13-phase-settings-modules-and-criteria.md`) and refactored `.agents/skills/project/` into:
   - **21 Feature-Activity Modules (`modules/01-login-gateway` through `modules/06-settings/10-about-and-enclave-audit`):** Each module opens with a mandatory `view_file` pointer to its `docs/stitch/screen_*.{png,html}` visual oracle followed by $\le 2$ paragraphs of high-density, zero-qualifier, falsifiable, decompressible subterranean prose.
   - **6 Compressed Cross-Cutting Laws (`specs/`):** Removed the monolithic `screen-blueprints-core.md` and `screen-blueprints-settings.md` files and compressed `crypto/`, `autofill/`, `ui/`, `network/`, and `verification/` into $\le 2$-paragraph probability-collapse invariants.
   - **11 Sliding Release Stage Directories (`stages/stage-00-genesis` through `stage-10-web-store-release`):** Bound each stage directly to its target `modules/` and `specs/`.
4. I upgraded `scripts/audit_docs_drift.py` to verify all 21 feature-activity modules and their Stitch visual oracle bindings; ran the audit and confirmed 100% alignment (`exit code 0`).

### Stage 00 — Extension Scaffold & Toolchain Genesis (`feat/stage-00-genesis-scaffold`)
1. I branched `feat/stage-00-genesis-scaffold` off `main` to establish the foundational WXT + React 18 + TypeScript + Tailwind CSS v3 architecture.
2. I configured `package.json` with strict versioning (`0.0.1.0`), WXT, React 18, Tailwind CSS v3, Zod, and sub-second pre-flight scripts (`typecheck`, `lint`, `audit:docs`).
3. I configured `tailwind.config.ts` and `src/styles/globals.css` with the 4 Reef Modernist theme palettes (Abyssal Dark, Trench Slate, Hydro Coral, Bioluminescent Cyan) and tripartite font stack (`Space Grotesk`, `Hanken Grotesk`/`Inter`, `JetBrains Mono`), setting planar `elevation: 0`, 12px carapace radii, and 0.97 scale tactile press physics.
4. I created `wxt.config.ts` with Manifest V3 permissions (`storage`, `unlimitedStorage`, `activeTab`, `scripting`, `alarms`, `offscreen`, `sidePanel`, `favicon`, `contextMenus`), shortcuts (`Ctrl+Shift+L`, `Ctrl+Shift+9`), and action/side_panel paths.
5. I generated pristine PNG icon suites (16x16, 48x48, 128x128) in both `public/icons/` and `assets/icons/` using a pure Node PNG builder (`scripts/generate_png_icons.mjs`).
6. I established compiling entrypoints:
   - `entrypoints/background.ts`: Service worker (Zone 0) listening for keyboard shortcuts and alarms.
   - `entrypoints/offscreen/`: Persistent offscreen document (Zone 0) for WebCrypto execution.
   - `entrypoints/content.ts`: Content script (Zone 2) for future form observer attachment.
   - `entrypoints/popup/`: Primary popup SPA (Zone 1) with Reef Modernist header, active match card, and the Eye-beside-Copy invariant.
   - `entrypoints/sidepanel/`: Persistent drawer companion (Zone 1).
   - `entrypoints/options/`: Options hub (Zone 1).
7. I created `.github/workflows/ci.yml` offloading test execution and production extension packaging (`wxt build`, `wxt zip`) to GitHub Actions Cloud CI while enforcing sub-second local pre-flight gates.
8. I verified the entire toolchain:
   - `npm run lint` -> 0 warnings, 0 errors.
   - `npm run typecheck` -> 0 errors.
   - `npm run test` -> 2 tests passed.
   - `python3 scripts/audit_docs_drift.py` -> 100% SSoT alignment.

### Meta-Phase 1 Version Alignment & Phase 2 Handoff Protocol (`refactor/meta-phase-1-versioning-and-handoff`)
I aligned the release versions so Genesis Scaffold is `0.0.0.1` (1:1 with Stitch Screen 20a). The 11 sliding stages increment through `v0.0.0.1` to `v0.0.0.10`, landing on `v0.0.1.0` at Stage 10. Stage 10 marks the formal culmination of Meta-Phase 1 (Extension Core & Sovereign Parity) with an explicit architectural handoff into scoping and mapping Meta-Phase 2. This was merged to `main` via PR #9.

### Semantic Versioning Rule Codification (`docs/semantic-versioning-rule`)
I authored `.agents/rules/semantic-versioning.md` establishing the 4-digit `MAJOR.MINOR.PATCH.REVISION` convention for ShellGuard-Extension and enshrining the **Hotfix Cascading Push Invariant**: any out-of-band hotfix patch introduced between planned stages claims the next sequential revision digit (e.g. `v0.0.0.9`), cascading all downstream planned stages forward by $+1$ in `ROADMAP.md` and `meta-prompt-antigravity.md`. I added Rule 7 to `AGENTS.md`. Merged to `main` via PR #10.

### Stage 01 Delegation to Google Jules (`v0.0.0.2` • Build 2)
I prepped Stage 01 (Cryptographic Bedrock & Session Quarantine) for asynchronous background execution by Google Jules CLI (`jules-cli`). I authored `15-stage-01-prepped-work-outline.md` defining the 10 domain key namespaces, WebCrypto HKDF-SHA256, AES-GCM-256 with AAD binding, native IndexedDB `ShellGuardSessionVault`, `@noble` LAN fallback, and memory zeroizer. I crafted `16-stage-01-jules-socratic-prompt.md` with 5 Socratic architectural dilemmas and the `// TODO(uncertainty):` epistemic escape hatch.
I verified the git working tree on `main` at `fc3486e`. I aligned with Lucas on the ShellGuard server connection contracts, Bearer token handshake, and the Bitwarden-model offline cache invariant (Locking keeps encrypted cache for offline unlock; Logging Out purges `chrome.storage.local`).
I launched Google Jules session `13620177955616341306` (`https://jules.google.com/session/13620177955616341306`) targeting `ClawStackStudios/ShellGuard-Extension`.

### Stage 01 PR Review & Socratic Remediation (`git-review-pr`)
Jules completed the implementation and opened Pull Request #11 (`feat-crypto-bedrock-stage-01-13620177955616341306` at commit `bef3c8a`).
I activated `/config/.gemini/config/skills/git-review-pr/SKILL.md` to perform an evidence-backed review of the PR.
I inspected all 13 changed files (+699 lines):
- Verified WebCrypto HKDF derivation with `extractable: false` across all 10 namespaces.
- Verified AES-GCM-256 seal/open with strict AAD binding and 1-bit tamper rejection.
- Verified native IndexedDB `ShellGuardSessionVault` with structured clone.
- Observed Jules's epistemic uncertainty comment on MV3 service worker IndexedDB persistence; ratified it against Chromium 116+ specs.
- Identified two `[SHOULD-FIX]` items: `package.json` version left at `0.0.0.1` instead of advancing to `0.0.0.2` (Build 2) per Rule 7; and missing bidirectional cross-decryption test between WebCrypto and `@noble` fallback.
I authored artifact `pr_review_11_2026_10_24_1930.md` with verdict `MERGE-AFTER-FIXES`.
Per Lucas's instruction (Option 1), I posted a formal code review to PR #11 (`review ID: 5639764311`) containing 3 line-anchored Socratic questions on `package.json:21` (versioning), `tests/crypto/fallback.test.ts:25` (cross-compatibility assertions), and `src/crypto/zeroizer.ts:5` (ergonomic aliases).
Jules processed the review, implemented the fixes, and opened PR #12 (`feat/crypto-bedrock-stage-01-13620177955616341306` at commit `4944ae2`):
- Bumped version to `v0.0.0.2` (Build 2) across `package.json`, `wxt.config.ts`, and `tests/genesis.test.ts`.
- Added bidirectional cross-decryption tests (`tests/crypto/fallback.test.ts:43-58`) proving WebCrypto-sealed envelopes open in `@noble` and `@noble`-sealed envelopes open in WebCrypto.
- Exported `zeroizeBytes` and `zeroizeBuffer` aliases in `src/crypto/zeroizer.ts`.
- Cloud CI passed 100% across both jobs (16 tests green, 0 lint warnings).
I authored `pr_review_12_2026_10_24_2120.md` with verdict `MERGE`.
With Lucas's authorization, I squash-merged PR #12 into `main` (`924fe6b`), closed superseded PR #11, deleted remote branches, and pulled `main` locally.
I ran `npm install` locally, verified `eslint`, `tsc`, and `audit_docs_drift.py` with 0 warnings/errors.
I updated `ROADMAP.md` and `.agents/skills/project/meta-prompt-antigravity.md` marking Stage 01 complete and setting the leading active stage to Stage 02 (MV3 Runtime & Offscreen Enclave Router).

### Stage 00 & 01 Autobiography & Root Handoff Protocol (`docs/phase-1-autobiography-and-handoff`)
I generated `17-meta-phase-1-stages-00-01-autobiography.md` documenting the chronological progression of Meta-Phase 1 across Stage 00 (Genesis Scaffold) and Stage 01 (Cryptographic Bedrock & Session Quarantine), walking backward through the architectural decisions, pull requests, and cryptographic validations.
I authored `HANDOFF.md` in the repository root as the canonical launchpad for Stage 02 (MV3 Runtime & Offscreen Enclave Router). Merged into `main` via PR #14 (`3be1d07`).

### GitHub Workflows Parity with ShellGuard Server (`feat/release-workflow-parity`)
Lucas requested auditing the GitHub Actions workflows of the primary `ShellGuard` server repository (`ClawStackStudios/ShellGuard`) and bringing `ShellGuard-Extension` into 1:1 operational parity.
1. I inspected `ShellGuard/.github/workflows/` (`release.yml`, `ci.yml`, `pr-check.yml`) and `ShellGuard-Mobile/.github/workflows/`.
2. I authored `18-release-workflow-parity-and-gap-analysis.md` outlining the 6 operational gaps:
   - Automated commit flag triggering (`--release[ =]+v?[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+` on `main`).
   - SSoT release documentation invariant (`RELEASE-v<version>.md` required in repo root).
   - Strict 4-digit monotonic SemVer tag creation and propagation.
   - Dual-asset release packaging (`.output/*.zip` + `sha256sums.txt`).
   - Repository mirroring synchronization job (`mirror`).
   - Clean separation of PR gates (`pr-check.yml`) from branch push CI (`ci.yml`).
3. On branch `feat/release-workflow-parity`:
   - Created `.github/workflows/release.yml` with dual trigger (commit flag regex + manual `workflow_dispatch`), SSoT validation, WXT build + zip packaging, SHA-256 checksum generation, `softprops/action-gh-release@v2` publishing, and repository mirroring.
   - Created `.github/workflows/pr-check.yml` targeting PRs into `main`.
   - Updated `.github/workflows/ci.yml` targeting direct pushes to `main` and feature branches (excluding tags `v*`).
   - Authored root SSoT release notes `RELEASE-v0.0.0.2.md` documenting Genesis (Stage 00) and Crypto Bedrock (Stage 01).
   - Enhanced `scripts/audit_docs_drift.py` with `audit_release_document(ver)` to assert `RELEASE-v{ver}.md` presence in root.
   - Verified local pre-flight checks: `lint` (0 warnings), `typecheck` (0 errors), and `audit_docs_drift.py` (all checks green).
4. Merged PR #15 to `main` (`59a3ebe`) with `--release v0.0.0.2`, automatically triggering `release.yml`, creating tag `v0.0.0.2`, and publishing the inaugural release with `shellguard-extension-0.0.0.2-chrome.zip` and `sha256sums.txt`.

### Front-Door-First Roadmap Reorganization (`refactor/reorder-front-door-stages`)
Lucas identified a critical UX gap upon installing the extension in a browser: the extension defaulted to a static mock dashboard with hardcoded items and lacked a Login Gateway. The original roadmap had scheduled UI views for Stage 05 while prioritizing headless service workers and injectors.
1. I authored `19-reordered-front-door-modular-stages.md` establishing a screen-by-screen progression starting at the front door.
2. Re-sequenced the 11 sliding stages:
   - Stage 02 (`v0.0.0.3`): Login Gateway (`01-login-gateway`, Screen 1) & Session State Machine.
   - Stage 03 (`v0.0.0.4`): Vault Dashboard (`02-vault-dashboard/01-active-tab-and-list`, Screen 2) & Basic Sync.
   - Stage 04 (`v0.0.0.5`): Settings Hub Base Menu (`06-settings/00-settings-hub`, Screen 9).
   - Stage 05 (`v0.0.0.6`): Granular Settings Sections Suite (Screens 10, 11, 14–18).
   - Stage 06 (`v0.0.0.7`): Dashboard Polish, Attachments, Detail View & Lock Screen (Screens 2C, 3, 6, 8).
   - Stage 07 (`v0.0.0.8`): Micro-TOTP Engine & Animated SVG Pulse Ring.
   - Stage 08 (`v0.0.0.9`): Credential Generator Suite & Volatile History (Screens 4, 5).
   - Stage 09 (`v0.0.0.10`): In-Page Autofill & Closed Shadow DOM Overlays (Screens 7, 12, 13).
   - Stage 10 (`v0.0.1.0`): MV3 Background Router, Watchdogs, Appearance Engine & Web Store Release.
3. Created all 9 updated stage prompts under `.agents/skills/project/stages/` with explicit references to the 21 permanent module specifications.
4. Updated `ROADMAP.md` and `meta-prompt-antigravity.md`, advancing the Active Leading Edge to `Stage 02: Login Gateway & Session State Machine`.
5. Verified 100% SSoT alignment via `python3 scripts/audit_docs_drift.py`, `npm run lint`, and `npm run typecheck`.
6. Merged PR #16 (`ce95c1b`) to seal the re-ordered roadmap on `main`.

### Stage 02 Delegation to Google Jules (`v0.0.0.3` • Build 3)
I executed the `/prep-jules-work` 4-Gate preparation pipeline for Stage 02 (Login Gateway & Session State Machine):
1. Authored `20-stage-02-domain-map.md` establishing in-scope boundaries, server auth contracts (`POST /api/auth/token`), RFC 1918 transport classification, HKDF derivation into `ShellGuardSessionVault`, and memory zeroization.
2. Authored `21-stage-02-jules-launch-brief.md` defining security redlines, sub-phase task pairing, and PR reporting contracts.
3. Authored `22-stage-02-jules-socratic-prompt.md` featuring 5 probability-collapse dilemmas (V8 interning vs memory zeroization, LAN HTTP fallback, self-signed TLS escape hatch, JSON vs raw ClawKey parsing, and non-extractable session state).
4. Created `.jules/knowledge/KNOWLEDGE.md`, `.jules/tasks/task-02.md`, and planted inline `// TODO(jules):` anchor in `entrypoints/popup/App.tsx`; merged into `main` via PR #17 (`ce3258b`).
5. Dispatched task to Google Jules CLI (Session ID `16108275043681958379` at `https://jules.google.com/session/16108275043681958379`).

### Stage 02 Review Loop & Self-Signed Cert Integration (`pull/19`)
Jules completed Stage 02 and opened PR #19 (`stage-02-login-gateway-16108275043681958379` at commit `f6af457`).
1. I conducted the initial code review (`pr_review_19_2026_10_25_1550.md`):
   - Verified transport classifier, Zod envelopes, HKDF derivation, and visual parity with Stitch `screen_1_login.html`.
   - Probed adjacent seams: missing MV3 `host_permissions` in `wxt.config.ts`, lack of endpoint persistence across popup mounts, lingering raw key strings in memory, and absence of a manual Lock button on the resting dashboard.
   - Jules immediately responded and pushed commit `c5ac386` addressing all three items.
3. Jules pushed commit `6c4efb9` adding the persistent `Allow ShellGuard Self Signed Cert` toggle, subpath separation in `apiClient.ts`, and unit test coverage in `tests/network/apiClient.test.ts`.
4. I identified a violation of the Reef Modernist zero-native-dialogs rule: Jules used `confirm()` to prompt before opening the certificate approval URL, which in Chromium extension popups can cause premature popup dismissal.
5. Cross-referenced conversation `564b5c09-808a-43af-9361-3a0a9ecd689c` to align with the primary ShellGuard server's Phase 27 SuperLobster TLS Control Plane architecture (`TLS_ENABLED=true/false`, EC P-256 self-signed certs, `GET /api/public/tls-manifest`, and proxy subpath support).
6. Authored `23-stage-02-release-v0.0.0.3-execution-plan.md` and pushed commit `0ccbfc5` to PR #19:
   - Sanitized `LoginGateway.tsx`: replaced synchronous `confirm()` with a stateful in-carapace *"Approve Certificate in Browser"* CTA button inside the error banner.
   - Updated `modules/01-login-gateway/spec.md` and `specs/network/wire-contracts.md` in the `/project` skill.
   - Updated `RELEASE-v0.0.0.3.md` and `ROADMAP.md` advancing the leading active edge to Stage 03 (`v0.0.0.4`).
7. Squash-merged PR #19 into `main` (`17b794e`) with `--release v0.0.0.3`.
8. The GitHub Actions Release Pipeline executed successfully: created git tag `v0.0.0.3`, published GitHub Release `v0.0.0.3`, and uploaded `shellguard-extension-0.0.0.3-chrome.zip` + `sha256sums.txt`.

### Stage 02b-HF: Lucide Vector Icon Migration & Typography Hardening (`v0.0.0.4` • Build 4)
Lucas tested the `v0.0.0.3` release build in the browser and observed visual breakdowns across the live Login Gateway:
1. Google Material Symbols ligature strings (`arrow_back`, `lock`, `shield` overflowing as `hield`, `upload_file`, `vpn_key`, `cloud_upload`, `key`) rendered as raw text due to missing font assets in the offline MV3 environment.
2. The file dropzone leaked the browser's native `"No file chosen"` file input button through the styled drop surface.
3. The hero squircle emblem was misaligned.

I executed the out-of-band hotfix:
1. Purged all `material-symbols-outlined` spans in `entrypoints/popup/components/LoginGateway.tsx` in favor of `lucide-react` inline SVGs (`ArrowLeft`, `Lock`, `LockOpen`, `Check`, `Shield`, `Upload`, `KeyRound`, `ShieldCheck`, `UploadCloud`, `ExternalLink`, `ShieldAlert`, `Key`), eliminating web font dependencies and CSP/network FOUT.
2. Re-architected the file dropzone using an accessible `<label>` wrapper with an `sr-only` native `<input type="file" />`, completely eliminating native browser button bleed-through.
3. Re-centered the hero emblem inside a 64x64 squircle with Claw Cyan bioluminescent glow.
4. Codified the Offline Vector Iconography Invariant in `modules/01-login-gateway/spec.md`.
5. Created `stage-02b-hotfix-lucide-icons` prompt and executed the Cascading Push (+1) per Rule 7 and `.agents/rules/semantic-versioning.md`, bumping this hotfix release to `v0.0.0.4 (Build 4)` and shifting Stages 03 through 10 to `v0.0.0.5` through `v0.0.1.0 (Build 12)`.
6. Generated `RELEASE-v0.0.0.4.md`, updated `ROADMAP.md` and `meta-prompt-antigravity.md`.
7. Verified full local pre-flight gate: `npm run lint` (0 errors), `npm run typecheck` (0 errors), `npm test` (25/25 passed across 9 test suites), and `python3 scripts/audit_docs_drift.py` (100% aligned).

#### Live Login API 500 Root-Cause Trace & Wire-Contract Fix
Lucas tested the `v0.0.0.4` zip against his live ShellGuard server and hit `API Error 500: {"success":false,"error":"The shell cracked under pressure. ShellGuard is experiencing issues. Please try again later."}`.
I traced both sides of the seam across `ShellGuard-Extension` and the sibling `ShellGuard` server codebase:
1. **HTTP 500 Root Cause (CORS Origin Rejection)**: Chromium MV3 always attaches `Origin: chrome-extension://<id>` on `POST` fetches. On the ShellGuard server (`src/config/corsConfig.ts`), production CORS rejects `chrome-extension://` by passing `new Error(...)` without a status code; `errorHandler.ts` masks it as HTTP 500 (`The shell cracked under pressure...`). Meanwhile, `corsConfig.ts` explicitly permits originless native clients (`if (!origin) return callback(null, true)`).
   - **Fix**: Added `declarativeNetRequestWithHostAccess` to `wxt.config.ts` and implemented `ensureExtensionOriginRule()` in `src/services/apiClient.ts` using `chrome.declarativeNetRequest.updateSessionRules` scoped strictly to `tabIds: [-1]` (`TAB_ID_NONE` — popup/service worker/sidepanel only, zero impact on browser tabs), `resourceTypes: ['xmlhttprequest']`, and the default-port-normalized `urlFilter` (`${new URL(url).origin}${pathPart}/api/`).
2. **Response Envelope Mismatch**: Real `POST /api/auth/token` returns `{ success: true, data: { token, type, createdAt, expiresAt, user: { uuid, username, displayName } } }` (and omits `user` for `agent`). The extension previously expected top-level `response.user` and crashed Zod parsing. Fixed `src/types/auth.ts` and `src/services/authService.ts`.
3. **Identity JSON & Agent Key Parity**: Real ShellGuard identity `.json` files store the key under `token` (not `key`) alongside `uuid`. Updated `LoginGateway.tsx` to extract `token || key || secret || identityKey` and `uuid || id` (and support pasting raw JSON), updated `authService.ts` to detect `lb-` agent keys (`type: 'agent'`, omitting `uuid`), persisted the volatile Bearer token in `chrome.storage.session`, and wired `destroySessionVault()` to wipe session storage on lock.
4. **Tailscale MagicDNS & Structured Errors**: Added `*.ts.net` support in `src/utils/transport.ts` and structured `ApiError` JSON error parsing in `src/services/apiClient.ts`.
5. **Note for Stage 03 (Vault Sync)**: Observed that Web's `src/lib/shellCryption.ts` derives its vault key with HKDF info `"clawchives-shellcryption-v1"` and AAD `${table}:${recordId}`, whereas Stage 01 extension crypto uses `ShellGuard-Domain-${namespace}`. Flagged for Stage 03 decryption interoperability verification.
6. Verified 30/30 Vitest unit tests, `npm run typecheck`, `npm run lint`, and `python3 scripts/audit_docs_drift.py` all green.

### Stage 03: Vault Dashboard & Real Server Sync (`v0.0.0.5` • Build 5)
PR #20 (`v0.0.0.4`) was squash-merged into `main` (`18986de`), and Milestone #1 (`v0.0.0.5 — Stage 03: Vault Dashboard & Real Server Sync`) was created with Issues #21–#25.
On branch `feat/stage-03-vault-dashboard-sync`, I implemented:
1. **ShellCryption v1 Parity (#21)**: Added `deriveShellCryptionKey` (`clawchives-shellcryption-v1`), pure-TS fallback `fallbackDeriveShellCryptionKeyRaw`, and `decryptShellField` (`${table}:${recordId}` AAD) across `src/crypto/{hkdf,webCryptoFallback,aesGcm}.ts`, storing `shellcryption_v1` in `ShellGuardSessionVault` during `login()`.
2. **Bearer Auth & Boot Guard (#22)**: Added `sg_session_token` Bearer injection and fail-closed `401` `destroySessionVault()` handling in `src/services/apiClient.ts`, plus dual-factor boot verification (`shellcryption_v1` + `sg_session_token`) in `entrypoints/popup/App.tsx`.
3. **Real-Server Vault Sync (#23)**: Created `src/types/vault.ts` and `src/services/vaultSyncService.ts` querying `/api/vault`, `/api/notes`, `/api/keys`, and `/api/attachments` in parallel, caching strictly ciphertext-only envelopes in `chrome.storage.local`, and decrypting in volatile RAM.
4. **Zero-Placeholder Dashboard (#24)**: Created `entrypoints/popup/components/VaultDashboard.tsx` purging all hardcoded mock items, adding active-tab URI matching (`AUTOFILL SUGGESTIONS`), live search/kind filters, Eye-beside-Copy, WebCrypto CSPRNG generator, and Lock/Full Logout.
5. **Docs & Release Alignment (#25)**: Aligned `wire-contracts.md`, `stage-03-vault-dashboard/prompt.md`, `ROADMAP.md`, `meta-prompt-antigravity.md`, and created `RELEASE-v0.0.0.5.md`.
6. **PIN Lock & Offline Encrypted Cache (#27–#30)**: Implemented `src/crypto/pinVault.ts` (PBKDF2-SHA256 600k iterations + AES-GCM-256 + 3-strike kill switch), `entrypoints/popup/components/LockScreen.tsx` (`Screen 8` 6-digit keypad), tri-state `App.tsx` router, `background.ts` `onStartup` key flush, Settings `Fast Unlock Options` (Unlock with PIN + Require Master ClawKey on Restart toggle), and offline/401-safe cached sync in `VaultDashboard.tsx`.


