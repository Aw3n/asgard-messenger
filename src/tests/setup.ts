/// <reference types="vitest/globals" />
import '@testing-library/jest-dom'

// Mock Electron API for tests
const mockAsgardAPI = {
  debugLog: vi.fn(),
  setLanguage: vi.fn().mockResolvedValue(true),
  window: {
    minimize: vi.fn(),
    maximize: vi.fn(),
    close: vi.fn(),
    isMaximized: vi.fn().mockResolvedValue(false),
    onMaximizeChange: vi.fn().mockReturnValue(() => {}),
  },
  identity: {
    create: vi.fn().mockResolvedValue({
      publicKey: 'a'.repeat(64),
      keyPair: { publicKey: new Uint8Array(32), secretKey: new Uint8Array(64) },
    }),
    load: vi.fn().mockResolvedValue(null),
    save: vi.fn().mockResolvedValue(undefined),
    exists: vi.fn().mockResolvedValue(false),
    exportSeedPhrase: vi.fn().mockResolvedValue(Array(24).fill('abandon')),
    importSeedPhrase: vi.fn().mockResolvedValue({
      publicKey: 'a'.repeat(64),
      keyPair: { publicKey: new Uint8Array(32), secretKey: new Uint8Array(64) },
    }),
  },
  network: {
    join: vi.fn().mockResolvedValue(undefined),
    leave: vi.fn().mockResolvedValue(undefined),
    flush: vi.fn().mockResolvedValue(undefined),
    joinPeer: vi.fn().mockResolvedValue(undefined),
    prioritize: vi.fn().mockResolvedValue(undefined),
    connectToContact: vi.fn().mockResolvedValue(undefined),
    deriveNoisePublicKey: vi.fn().mockResolvedValue('c'.repeat(64)),
    fetchProfile: vi.fn().mockResolvedValue(null),
    publishProfile: vi.fn().mockResolvedValue(true),
    publishStatus: vi.fn().mockResolvedValue(true),
    send: vi.fn().mockResolvedValue(undefined),
    onPeer: vi.fn().mockReturnValue(() => {}),
    onMessage: vi.fn().mockReturnValue(() => {}),
    getStatus: vi.fn().mockResolvedValue({ connected: false, peers: 0, topics: [], bandwidth: { up: 0, down: 0 } }),
  },
  storage: {
    getPath: vi.fn().mockResolvedValue('/mock/path'),
    getSize: vi.fn().mockResolvedValue(0),
    deleteBlob: vi.fn().mockResolvedValue(true),
  },
  file: {
    saveAs: vi.fn().mockResolvedValue({ success: false, reason: 'canceled' }),
    open: vi.fn().mockResolvedValue({ success: false, reason: 'not-found' }),
  },
  dialog: {
    pickFolder: vi.fn().mockResolvedValue({ success: false, reason: 'canceled' }),
  },
  notifications: {
    show: vi.fn(),
    requestPermission: vi.fn().mockResolvedValue(true),
  },
  app: {
    getVersion: vi.fn().mockResolvedValue('1.0.1'),
    getPlatform: vi.fn().mockReturnValue('win32'),
    openExternal: vi.fn(),
    flashFrame: vi.fn(),
    getTheme: vi.fn().mockResolvedValue('dark'),
    onThemeChange: vi.fn().mockReturnValue(() => {}),
    getPendingDeepLink: vi.fn().mockResolvedValue(null),
    onDeepLink: vi.fn().mockReturnValue(() => {}),
  },
}

Object.defineProperty(window, 'asgard', {
  value: mockAsgardAPI,
  writable: true,
})
