/**
 * Politique de permissions du renderer.
 *
 * Sans handler, Electron accorde tout. Ces tests fixent le refus de ce
 * qu'Asgard ne demande jamais, l'accès conservé de ce qu'il utilise (appels,
 * partage d'écran, collage) et le câblage dans `main.ts` : un module non
 * branché ne protège rien.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, it, expect, vi } from 'vitest'
import { REFUSED_PERMISSIONS, createPermissionRequestHandler } from '../../electron/utils/permissions'

const ask = (permission: string) => {
  const callback = vi.fn()
  createPermissionRequestHandler()({}, permission, callback)
  expect(callback).toHaveBeenCalledTimes(1)
  return callback.mock.calls[0][0]
}

describe('permissions du renderer', () => {
  it('refuse ce qu\u2019Asgard ne demande jamais', () => {
    for (const permission of REFUSED_PERMISSIONS) {
      expect(ask(permission), permission).toBe(false)
    }
  })

  it('la liste de refus contient bien les accès sensibles', () => {
    for (const permission of ['geolocation', 'notifications', 'hid', 'serial', 'usb', 'fileSystem']) {
      expect(REFUSED_PERMISSIONS.has(permission), permission).toBe(true)
    }
  })

  it('accorde ce que les appels, le partage d\u2019écran et le collage utilisent', () => {
    for (const permission of [
      'media',
      'display-capture',
      'fullscreen',
      'clipboard-read',
      'clipboard-sanitized-write',
      'speaker-selection',
      'openExternal',
    ]) {
      expect(ask(permission), permission).toBe(true)
    }
  })

  it('accorde un type inconnu de la liste : un oubli ne doit pas casser une fonction', () => {
    expect(ask('a-permission-chromium-adds-later')).toBe(true)
  })

  it('main.ts branche le handler sur la session par défaut', () => {
    const main = readFileSync(resolve(process.cwd(), 'electron/main.ts'), 'utf8')
    expect(main).toContain('setPermissionRequestHandler(createPermissionRequestHandler())')
  })
})
