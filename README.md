# ⚡ Asgard — Decentralized P2P Messenger

> No servers. No accounts. No surveillance. Pure peer-to-peer messaging secured by cryptography.

![Asgard](https://img.shields.io/badge/version-1.0.1-blue?style=flat-square)
![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20Linux%20%7C%20macOS-0078d4?style=flat-square)
![License](https://img.shields.io/badge/license-MIT-green?style=flat-square)
![TypeScript](https://img.shields.io/badge/TypeScript-100%25-3178c6?style=flat-square)

---

## Overview

Asgard is a modern decentralized messenger that leverages the **Pear Runtime / Holepunch** ecosystem to provide fully serverless, end-to-end encrypted communication. It is a spiritual successor to Keet with its own visual identity and completely original codebase.

### Philosophy

- 🔐 **Zero Trust** — Private keys never leave your device
- 🌐 **Serverless** — All communication is peer-to-peer via Hyperswarm
- 🛡️ **Privacy First** — No accounts, no emails, no phone numbers
- ⚡ **Performance** — Handles 100K+ messages with virtualized rendering

---

## Architecture

```
Asgard/
├── electron/                  # Electron main process (Node.js)
│   ├── main.ts                # App entry, BrowserWindow + Mica effect
│   ├── preload.ts             # Secure contextBridge API
│   ├── tray.ts                # System tray
│   ├── ipc/
│   │   └── handlers.ts        # All IPC channel handlers
│   └── services/
│       ├── IdentityService.ts # Ed25519 key management
│       └── NetworkService.ts  # Hyperswarm P2P networking
│
└── src/                       # React renderer process
    ├── types/                 # Global TypeScript types
    │   ├── identity.ts
    │   ├── message.ts
    │   ├── conversation.ts
    │   ├── contact.ts
    │   ├── group.ts
    │   ├── network.ts
    │   ├── ui.ts
    │   └── electron.ts        # Window.asgard type declarations
    │
    ├── stores/                # Zustand state management
    │   ├── identityStore.ts   # Local identity + profile
    │   ├── messageStore.ts    # All messages (immer)
    │   ├── conversationStore.ts
    │   ├── contactStore.ts
    │   ├── networkStore.ts
    │   └── uiStore.ts         # Theme, modals, toasts
    │
    ├── services/              # Business logic layer
    │   ├── CryptoService.ts   # Ed25519 + ML-DSA-44 signing, AES-GCM encryption
    │   ├── P2PService.ts      # Hyperswarm bridge + message signing
    │   └── ChatService.ts     # Chat orchestration
    │
    ├── components/            # Reusable UI components
    │   ├── ui/
    │   │   ├── Avatar.tsx     # Deterministic gradient avatars
    │   │   ├── Button.tsx     # Framer Motion buttons
    │   │   ├── Input.tsx
    │   │   └── Toast.tsx      # Toast notification system
    │   └── layout/
    │       ├── AppShell.tsx   # Root layout
    │       ├── TitleBar.tsx   # Custom Windows 11 title bar
    │       └── Sidebar.tsx    # Navigation rail
    │
    └── features/              # Feature modules
        ├── onboarding/        # First-run identity creation
        ├── chat/              # Conversations + messages
        ├── contacts/          # Contact management
        ├── groups/            # Group chat (Discord-like)
        ├── calls/             # Audio/video calls
        └── settings/          # App configuration
```

---

## Technology Stack

| Layer | Technology |
|-------|-----------|
| Desktop shell | Electron 31 + Mica effect |
| Frontend | React 18 + TypeScript 5 |
| Build | Vite 5 |
| Styling | TailwindCSS 3 + Framer Motion |
| State | Zustand 4 + Immer |
| Routing | React Router 7 |
| Lists | React Virtuoso (virtualized) |
| P2P Network | Hyperswarm 4 · HyperDHT 6 |
| Storage | Hypercore 11 · Hyperbee 2 · Corestore 7 |
| Blobs | Hyperblobs 2 |
| Multiplexing | Protomux 3 (3 dedicated channels) |
| Collaboration | Autobase 7 |
| Cryptography | @noble/ed25519 (Ed25519) · @noble/post-quantum (ML-DSA-44, FIPS 204) · Web Crypto API (SHA-256, AES-GCM) |
| Native modules | udx-native 1.22.2 · rocksdb-native 3.19.7 · fs-native-extensions 1.5.5 (pinned for Electron 31) |
| Testing | Vitest + Testing Library |

---

## P2P Network Architecture

```
User A                              User B
  │                                   │
  ├─ Hyperswarm                       ├─ Hyperswarm
  │   └─ join(topic)                  │   └─ join(topic)
  │                                   │
  └─ Holepunch NAT Traversal ─────────┘
              │
     [Direct P2P connection]
              │
  ProtocolMessage {
    type, payload,
    from, signature,  ← Ed25519 signed
    seq               ← Replay protection
  }
```

**Topic derivation**: `SHA-256("asgard:conversation:" + sorted([pkA, pkB]))`  
Both parties arrive at the same topic independently — no coordination server needed.

Signed message payloads carry a second signature, **ML-DSA-44 (FIPS 204)**, whose key pair is derived
from the same seed as the Ed25519 identity. The envelope above stays Ed25519-only so that older
builds keep verifying it.

---

## Security Model

| Threat | Mitigation |
|--------|-----------|
| MITM | Hybrid signing — every message carries an Ed25519 signature and an ML-DSA-44 signature, both verified |
| Replay attacks | Monotonic sequence numbers + deduplication cache |
| Identity spoofing | Public key IS the identity — cryptographically bound |
| Post-quantum forgery / downgrade | Once a contact's ML-DSA-44 key is pinned, a message without a valid post-quantum signature is rejected, and a key change is refused |
| Seed phrase restore | The 24-word phrase derives both key pairs (HKDF-SHA256), so a restore needs nothing new |
| Key theft | Private keys stored in Electron userData, non-extractable |
| Spam/Flood | Peer firewall + blocked contacts list |
| Data corruption | Hypercore integrity checks (Merkle trees) |

---

## Installation

### Prerequisites
- Node.js 20.19+ (required by the post-quantum library; CI uses 22)
- npm 10+
- Windows 11 (for Mica effect), or Linux / macOS for those platforms

### Development

```bash
# Clone the repository
git clone https://github.com/Aw3n/asgard-messenger.git
cd asgard-messenger

# Install dependencies
npm install

# Start development (Vite + Electron)
npm run dev
```

### Build & Package

```bash
# Build renderer + electron
npm run build

# Windows installer (.exe)
npm run package:win

# Linux (AppImage, .deb, pacman, tar.gz) — must be run *on Linux*
# so native modules (sodium-native, udx-native) are compiled for Linux.
npm run package:linux

# macOS
npm run package:mac
```

Installers land in `release/`.

### Linux — install and run

Packaging **must** happen on a Linux machine (or GitHub Actions `build-linux`).
A Windows-built AppImage will crash because Holepunch native addons are the wrong ABI.

**AppImage (recommended, no root):**

```bash
chmod +x Asgard-*-linux-x86_64.AppImage
./Asgard-*-linux-x86_64.AppImage
```

If FUSE is missing (`fuse: failed to exec fusermount`):

```bash
sudo apt install libfuse2   # Debian/Ubuntu
# or extract without FUSE:
APPIMAGE_EXTRACT_AND_RUN=1 ./Asgard-*-linux-x86_64.AppImage
```

**Debian / Ubuntu (.deb):**

```bash
sudo apt install ./Asgard-*-linux-amd64.deb
asgard
```

**Arch (.pacman):**

```bash
sudo pacman -U Asgard-*-linux-x64.pacman
```

**tarball:**

```bash
tar -xzf Asgard-*-linux-x64.tar.gz
./Asgard-*/asgard
```

Logs: `~/.config/Asgard/logs/asgard.log`

---

## Running Tests

```bash
# Run all tests once
npm run test

# Watch mode
npm run test:watch

# With UI
npm run test:ui
```

```bash
# Lint, types, i18n audits and native module load check
npm run check:all

# Check that the packaged app embeds the expected strings
npm run verify:build
```

---

## Development Guide

### Adding a New Feature

1. Create a feature directory: `src/features/my-feature/`
2. Structure: `components/`, `hooks/`, `services/`, `store/`, `types/`
3. Register routes in `src/App.tsx`
4. Add navigation in `src/components/layout/Sidebar.tsx`

### Adding a New IPC Channel

1. Add handler in `electron/ipc/handlers.ts`
2. Expose API in `electron/preload.ts`
3. Add TypeScript types in `src/types/electron.ts`

### Extending P2P Protocol

1. Add new `ProtocolMessageType` in `src/types/network.ts`
2. Handle in `src/services/ChatService.ts`
3. Listen in `p2pService.on('message:your:type', ...)`

---

## Design System

### Color Palette

| Token | Value | Usage |
|-------|-------|-------|
| `asgard-black` | `#0A0A0F` | App background |
| `asgard-glacier` | `#4FC3F7` | Primary accent |
| `asgard-nordic` | `#1565C0` | Buttons, highlights |
| `asgard-cyan` | `#00E5FF` | Glow effects |
| `asgard-text-primary` | `#E8EAF6` | Main text |

### Key CSS Classes

```css
.mica-bg        /* Mica backdrop blur effect */
.glass          /* Frosted glass card */
.glow-blue      /* Nordic blue glow */
.message-bubble-own    /* Sent message bubble */
.message-bubble-other  /* Received message bubble */
.aurora-border  /* Gradient border effect */
```

---

## Roadmap

### Shipped

**Core messaging**
- [x] Identity creation (Ed25519) + 24-word seed phrase backup
- [x] P2P messaging (Hyperswarm)
- [x] Message signing + verification
- [x] Hybrid post-quantum signatures (Ed25519 + ML-DSA-44, FIPS 204) with pinned keys and downgrade protection
- [x] Replay attack protection
- [x] Contact management + QR code identity sharing
- [x] Conversation persistence (Hypercore + Hyperbee)
- [x] Presence (online / away / offline)
- [x] Typing indicators
- [x] Reactions
- [x] Message editing / deletion / forwarding
- [x] Delivery & read receipts
- [x] Pinned messages & favorites
- [x] Message search (in-memory + Hyperbee deep search)
- [x] Voice messages

**Files**
- [x] File / image transfer (Hyperblobs, multicast)
- [x] Downloads with save dialog and live progress
- [x] Download history, trash & share links

**Groups**
- [x] Group channels (Discord-style)
- [x] Members, roles & group settings
- [x] Group file collaboration

**Calls**
- [x] 1:1 audio / video calls (WebRTC over Hyperswarm)
- [x] Group calls with per-peer audio mixing & video
- [x] Screen sharing
- [x] Ringtones & incoming call overlay

**Networking & connectivity**
- [x] DHT profile & status publishing (mutable records)
- [x] Direct peer connections (`joinPeer` for fast reconnect)
- [x] Swarm suspend / resume (battery saving)
- [x] Peer firewall & blocking (spam protection)
- [x] Rate limiting per peer (DDoS protection)
- [x] Protomux cork/uncork batching (real-time streaming)
- [x] Dedicated Protomux channels: messages, media, files
- [x] Peer scoring & smart routing (latency tracking)
- [x] Corestore auto-replication on connect (`findingPeers`)
- [x] Deterministic Noise keypair from Ed25519 identity
- [x] Holepunch stack updated (HyperDHT 6.37, Hypercore 11.41, Protomux 3.13, Corestore 7.16)

**Platform & UX**
- [x] Windows 11 Mica effect
- [x] Themes (multiple, dark / light adaptive)
- [x] i18n — 25 languages
- [x] Packaging: Windows (NSIS + portable), Linux (AppImage, deb, pacman, tar.gz), macOS (dmg, zip) — x64 + arm64
- [x] macOS builds in CI (GitHub Actions)
- [x] CI gate: lint, types and tests run before packaging (Linux & macOS workflows, manual dispatch)
- [x] Native modules pinned for Electron 31 (udx-native, rocksdb-native, fs-native-extensions)
- [x] Hardened release builds (DevTools disabled)

### Planned
- [ ] Post-quantum signatures on the P2P envelope (presence, typing, receipts, call signalling) — still Ed25519-only for compatibility with older builds
- [ ] Auto-updates (electron-updater)
- [ ] macOS code signing & notarization (requires an Apple Developer certificate)
- [ ] Corestore 7 → Corestore 11 migration (RocksDB backend)

---

## License

MIT — See [LICENSE](LICENSE) for details.

---

*Built with ❄️ by the Asgard team. Powered by [Holepunch](https://holepunch.to/).*
