/**
 * Permissions demandées par le renderer.
 *
 * Sans handler, Electron accorde toute demande. Asgard ne demande que la
 * caméra/micro, la capture d'écran, le plein écran et le presse-papiers ; le
 * reste (géolocalisation, notifications web, HID, série, USB…) n'a aucune
 * raison d'être accordé à une page qui affiche des messages reçus.
 *
 * Liste de refus plutôt que d'autorisation : un type légitime omis doit
 * continuer de marcher (appels, partage d'écran), pas tomber en panne.
 */
export const REFUSED_PERMISSIONS: ReadonlySet<string> = new Set([
  'geolocation',
  'idle-detection',
  'notifications',
  'midi',
  'midiSysex',
  'midiSysEx',
  'hid',
  'serial',
  'usb',
  'bluetooth',
  'bluetoothScanning',
  'nfc',
  'payment-handler',
  'background-fetch',
  'background-sync',
  'storage-access',
  'top-level-storage-access',
  'pointerLock',
  'keyboardLock',
  'window-management',
  'fileSystem',
  'mediaKeySystem',
  'unknown',
])

export type PermissionRequestHandler = (
  webContents: unknown,
  permission: string,
  callback: (permissionGranted: boolean) => void
) => void

export function createPermissionRequestHandler(): PermissionRequestHandler {
  return (_webContents, permission, callback) => {
    callback(!REFUSED_PERMISSIONS.has(permission))
  }
}
