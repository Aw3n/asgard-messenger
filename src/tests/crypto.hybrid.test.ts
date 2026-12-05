import { describe, it, expect } from 'vitest'
import { generateKeyPairSync } from 'node:crypto'
import { ml_dsa44 } from '@noble/post-quantum/ml-dsa.js'
import {
  CryptoService,
  PQ_PUBLIC_KEY_HEX_LENGTH,
  PQ_SIGNATURE_HEX_LENGTH,
  hexToBytes,
  bytesToHex,
} from '@/services/CryptoService'

function ed25519Der(): { publicKeyHex: string; secretKeyHex: string } {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'der' },
    privateKeyEncoding: { type: 'pkcs8', format: 'der' },
  })
  return { publicKeyHex: publicKey.toString('hex'), secretKeyHex: privateKey.toString('hex') }
}

async function makeIdentity(): Promise<{ service: CryptoService; publicKeyHex: string }> {
  const { publicKeyHex, secretKeyHex } = ed25519Der()
  const service = new CryptoService()
  await service.importKeyPair(publicKeyHex, secretKeyHex)
  return { service, publicKeyHex }
}

const PAYLOAD = { id: 'm1', content: 'bonjour', timestamp: 1730000000000, senderId: 'alice' }

describe('signature hybride Ed25519 + ML-DSA-44', () => {
  it('les longueurs annoncées sont celles de la lib', () => {
    expect(PQ_PUBLIC_KEY_HEX_LENGTH).toBe(ml_dsa44.lengths.publicKey! * 2)
    expect(PQ_SIGNATURE_HEX_LENGTH).toBe(ml_dsa44.lengths.signature! * 2)
  })

  it('la paire ML-DSA est dérivée de la graine Ed25519, jamais avant import', async () => {
    const fresh = new CryptoService()
    expect(fresh.getPqPublicKeyHex()).toBeNull()
    await expect(fresh.signPq(PAYLOAD)).rejects.toThrow('PQ key pair not derived')

    const { service } = await makeIdentity()
    expect(service.getPqPublicKeyHex()).toHaveLength(PQ_PUBLIC_KEY_HEX_LENGTH)
  })

  it('deux identités distinctes ont deux clés ML-DSA distinctes', async () => {
    const a = await makeIdentity()
    const b = await makeIdentity()
    expect(a.service.getPqPublicKeyHex()).not.toBe(b.service.getPqPublicKeyHex())
  })

  it('la même graine redonne la même clé publique', async () => {
    const { publicKeyHex, secretKeyHex } = ed25519Der()
    const a = new CryptoService()
    const b = new CryptoService()
    await a.importKeyPair(publicKeyHex, secretKeyHex)
    await b.importKeyPair(publicKeyHex, secretKeyHex)
    expect(a.getPqPublicKeyHex()).toBe(b.getPqPublicKeyHex())
  })

  it('les deux signatures du même message se vérifient', async () => {
    const { service, publicKeyHex } = await makeIdentity()
    const ed = await service.sign(PAYLOAD)
    const pq = await service.signPq(PAYLOAD)

    expect(ed).toHaveLength(128)
    expect(pq).toHaveLength(PQ_SIGNATURE_HEX_LENGTH)
    expect(await service.verify(PAYLOAD, ed, publicKeyHex)).toBe(true)
    expect(await service.verifyPq(PAYLOAD, pq, service.getPqPublicKeyHex()!)).toBe(true)
  })

  it('une signature ML-DSA altérée, un message altéré ou une autre clé sont rejetés', async () => {
    const { service } = await makeIdentity()
    const other = await makeIdentity()
    const pq = await service.signPq(PAYLOAD)
    const pk = service.getPqPublicKeyHex()!

    const altered = hexToBytes(pq)
    altered[1000] ^= 0x01
    expect(await service.verifyPq(PAYLOAD, bytesToHex(altered), pk)).toBe(false)
    expect(await service.verifyPq({ ...PAYLOAD, content: 'falsifié' }, pq, pk)).toBe(false)
    expect(await service.verifyPq(PAYLOAD, pq, other.service.getPqPublicKeyHex()!)).toBe(false)
  })

  it('une signature ou une clé de mauvaise longueur est rejetée', async () => {
    const { service } = await makeIdentity()
    const pq = await service.signPq(PAYLOAD)
    const pk = service.getPqPublicKeyHex()!

    expect(await service.verifyPq(PAYLOAD, pq.slice(0, -2), pk)).toBe(false)
    expect(await service.verifyPq(PAYLOAD, pq + 'ff', pk)).toBe(false)
    expect(await service.verifyPq(PAYLOAD, pq, pk.slice(0, -2))).toBe(false)
    expect(await service.verifyPq(PAYLOAD, await service.sign(PAYLOAD), pk)).toBe(false)
  })
})
