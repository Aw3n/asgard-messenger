/**
 * Exigence post-quantique à la réception.
 *
 * Dès que la clé ML-DSA-44 d'un pair est épinglée, un message qui ne porte pas
 * de signature ML-DSA valide est rejeté : sans cette exigence, casser Ed25519
 * suffirait à forger un message, ou à retirer la signature post-quantique d'un
 * message intercepté. Les signatures sont réelles (aucun mock de `verify` ni de
 * `verifyPq`) : c'est la chaîne complète qui est jugée.
 */
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest'
import { generateKeyPairSync } from 'node:crypto'
import { chatService } from '@/services/ChatService'
import { p2pService } from '@/services/P2PService'
import {
  cryptoService,
  CryptoService,
  bytesToHex,
  hexToBytes,
  PQ_SIGNATURE_HEX_LENGTH,
} from '@/services/CryptoService'
import { storageService } from '@/services/StorageService'
import { useIdentityStore } from '@/stores/identityStore'
import { useMessageStore } from '@/stores/messageStore'
import { useContactStore } from '@/stores/contactStore'
import { useConversationStore } from '@/stores/conversationStore'
import { useNetworkStore } from '@/stores/networkStore'
import type { Contact, ProtocolMessage } from '@/types'

const ME = 'a'.repeat(64)

interface Sender {
  service: CryptoService
  publicKeyHex: string
  secretKeyHex: string
  pqPublicKeyHex: string
}

async function makeSender(): Promise<Sender> {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'der' },
    privateKeyEncoding: { type: 'pkcs8', format: 'der' },
  })
  const service = new CryptoService()
  await service.importKeyPair(publicKey.toString('hex'), privateKey.toString('hex'))
  return {
    service,
    publicKeyHex: publicKey.toString('hex'),
    secretKeyHex: privateKey.toString('hex'),
    pqPublicKeyHex: service.getPqPublicKeyHex()!,
  }
}

/** Message signé par `signer` (Ed25519) et, si fourni, par `pqSigner` (ML-DSA). */
async function signedMessage(
  signer: Sender,
  options: { id?: string; content?: string; pqSigner?: Sender; pqSignature?: string; omitPq?: boolean } = {},
): Promise<Record<string, unknown>> {
  const payload = {
    id: options.id ?? 'm-1',
    content: options.content ?? 'bonjour',
    timestamp: 1_700_000_000_000,
    senderId: signer.publicKeyHex,
  }
  const pqSignature = options.pqSignature
    ?? (options.omitPq ? undefined : await (options.pqSigner ?? signer).service.signPq(payload))
  return {
    ...payload,
    conversationId: 'claimed',
    type: 'text',
    status: 'sent',
    signature: await signer.service.sign(payload),
    ...(pqSignature ? { pqSignature } : {}),
  }
}

const identify = (sender: Sender, pqPublicKey?: string): void => {
  p2pService.emit('peer:identified', {
    peerId: `noise-${sender.publicKeyHex.slice(0, 8)}`,
    publicKey: sender.publicKeyHex,
    ...(pqPublicKey === undefined ? {} : { pqPublicKey }),
  })
}

const deliver = async (payload: Record<string, unknown>, from: string): Promise<void> => {
  const handler = (chatService as unknown as {
    handleIncomingMessage: (msg: ProtocolMessage) => Promise<void>
  }).handleIncomingMessage.bind(chatService)
  await handler({
    id: 'envelope-1',
    from,
    to: ME,
    type: 'chat:message',
    timestamp: Date.now(),
    payload,
  } as unknown as ProtocolMessage)
}

const storedCount = (from: string): number => {
  const convId = cryptoService.deriveConversationId(ME, from)
  return useMessageStore.getState().messages[convId]?.length ?? 0
}

function seedContact(sender: Sender, pqPublicKey?: string): Contact {
  const contact: Contact = {
    publicKey: sender.publicKeyHex,
    displayName: 'Pair',
    status: 'offline',
    relation: 'contact',
    verified: false,
    addedAt: Date.now() - 1000,
    ...(pqPublicKey ? { pqPublicKey } : {}),
  }
  useContactStore.getState().addContact(contact)
  return contact
}

beforeAll(() => {
  chatService.initialize()
})

beforeEach(() => {
  useIdentityStore.setState({
    identity: {
      keyPair: { publicKey: ME, secretKey: 'f'.repeat(128) },
      profile: { publicKey: ME, displayName: 'Moi', status: 'online', createdAt: 0, updatedAt: 0 },
    },
    isSetup: true,
  })
  useMessageStore.setState({
    messages: {}, loading: {}, hasMore: {}, pending: {}, drafts: {},
    scheduledMessages: [], templates: [],
  })
  useContactStore.setState({ contacts: {}, searchQuery: '' })
  useConversationStore.setState({ conversations: {}, activeConversationId: null })
  useNetworkStore.setState({ peers: {} })
  vi.spyOn(storageService, 'saveMessage').mockResolvedValue(undefined)
  vi.spyOn(storageService, 'saveContact').mockResolvedValue(undefined)
  vi.spyOn(p2pService, 'sendMessage').mockResolvedValue(undefined)
})

afterEach(() => {
  vi.mocked(storageService.saveMessage).mockRestore()
  vi.mocked(storageService.saveContact).mockRestore()
  vi.mocked(p2pService.sendMessage).mockRestore()
  if (vi.isMockFunction(p2pService.sendRawMessage)) {
    vi.mocked(p2pService.sendRawMessage).mockRestore()
  }
})

describe('exigence de signature ML-DSA-44 à la réception', () => {
  it('accepte un message sans signature post-quantique tant que le pair n’a pas annoncé de clé', async () => {
    const sender = await makeSender()

    await deliver(await signedMessage(sender, { omitPq: true }), sender.publicKeyHex)

    expect(storedCount(sender.publicKeyHex)).toBe(1)
  })

  it('rejette un message sans signature post-quantique dès que la clé du pair est épinglée', async () => {
    const sender = await makeSender()
    identify(sender, sender.pqPublicKeyHex)

    await deliver(await signedMessage(sender, { omitPq: true }), sender.publicKeyHex)

    expect(storedCount(sender.publicKeyHex)).toBe(0)
  })

  it('accepte un message portant les deux signatures valides', async () => {
    const sender = await makeSender()
    identify(sender, sender.pqPublicKeyHex)

    await deliver(await signedMessage(sender), sender.publicKeyHex)

    expect(storedCount(sender.publicKeyHex)).toBe(1)
  })

  it('ne stocke pas la signature post-quantique : elle est vérifiée puis jetée', async () => {
    const sender = await makeSender()
    identify(sender, sender.pqPublicKeyHex)

    await deliver(await signedMessage(sender), sender.publicKeyHex)

    const convId = cryptoService.deriveConversationId(ME, sender.publicKeyHex)
    const stored = useMessageStore.getState().messages[convId]?.[0]
    expect(stored).toBeDefined()
    expect(stored).not.toHaveProperty('pqSignature')
    expect(stored?.signature).toHaveLength(128)
    const persisted = vi.mocked(storageService.saveMessage).mock.calls.at(-1)?.[1]
    expect(persisted).not.toHaveProperty('pqSignature')
  })

  it('rejette une signature post-quantique altérée', async () => {
    const sender = await makeSender()
    identify(sender, sender.pqPublicKeyHex)
    const altered = hexToBytes((await sender.service.signPq({
      id: 'm-1', content: 'bonjour', timestamp: 1_700_000_000_000, senderId: sender.publicKeyHex,
    })))
    altered[1000] ^= 0x01

    await deliver(
      await signedMessage(sender, { pqSignature: bytesToHex(altered) }),
      sender.publicKeyHex,
    )

    expect(storedCount(sender.publicKeyHex)).toBe(0)
  })

  it('rejette une signature post-quantique valide pour un autre message', async () => {
    const sender = await makeSender()
    identify(sender, sender.pqPublicKeyHex)
    const other = await signedMessage(sender, { id: 'm-autre', content: 'autre texte' })

    await deliver(
      await signedMessage(sender, { pqSignature: other.pqSignature as string }),
      sender.publicKeyHex,
    )

    expect(storedCount(sender.publicKeyHex)).toBe(0)
  })

  it('rejette une signature post-quantique faite avec une autre clé que celle épinglée', async () => {
    const sender = await makeSender()
    const attacker = await makeSender()
    identify(sender, sender.pqPublicKeyHex)

    await deliver(
      await signedMessage(sender, { pqSigner: attacker }),
      sender.publicKeyHex,
    )

    expect(storedCount(sender.publicKeyHex)).toBe(0)
  })

  it('refuse un changement de clé post-quantique annoncé par le pair', async () => {
    const sender = await makeSender()
    const impostor = await makeSender()
    identify(sender, sender.pqPublicKeyHex)
    identify(sender, impostor.pqPublicKeyHex)

    await deliver(await signedMessage(sender, { pqSigner: impostor }), sender.publicKeyHex)
    expect(storedCount(sender.publicKeyHex)).toBe(0)

    await deliver(await signedMessage(sender, { id: 'm-2' }), sender.publicKeyHex)
    expect(storedCount(sender.publicKeyHex)).toBe(1)
  })

  it('n’épingle rien sur une clé post-quantique de longueur invalide', async () => {
    const sender = await makeSender()
    identify(sender, 'ff'.repeat(64))

    await deliver(await signedMessage(sender, { omitPq: true }), sender.publicKeyHex)

    expect(storedCount(sender.publicKeyHex)).toBe(1)
  })

  it('mémorise la clé épinglée sur le contact et la persiste', async () => {
    const sender = await makeSender()
    seedContact(sender)

    identify(sender, sender.pqPublicKeyHex)

    expect(useContactStore.getState().getContact(sender.publicKeyHex)?.pqPublicKey)
      .toBe(sender.pqPublicKeyHex)
    expect(storageService.saveContact).toHaveBeenCalledWith(
      expect.objectContaining({ publicKey: sender.publicKeyHex, pqPublicKey: sender.pqPublicKeyHex }),
    )
  })

  it('fait foi sur la clé déjà stockée du contact, même après redémarrage', async () => {
    const sender = await makeSender()
    const impostor = await makeSender()
    seedContact(sender, sender.pqPublicKeyHex)

    identify(sender, impostor.pqPublicKeyHex)

    await deliver(await signedMessage(sender, { pqSigner: impostor }), sender.publicKeyHex)
    expect(storedCount(sender.publicKeyHex)).toBe(0)

    await deliver(await signedMessage(sender, { id: 'm-2' }), sender.publicKeyHex)
    expect(storedCount(sender.publicKeyHex)).toBe(1)
  })

  it('envoie la signature post-quantique mais ne l’enregistre pas', async () => {
    const me = await makeSender()
    await cryptoService.importKeyPair(me.publicKeyHex, me.secretKeyHex)
    useIdentityStore.setState({
      identity: {
        keyPair: { publicKey: me.publicKeyHex, secretKey: me.secretKeyHex },
        profile: {
          publicKey: me.publicKeyHex, displayName: 'Moi', status: 'online', createdAt: 0, updatedAt: 0,
        },
      },
      isSetup: true,
    })
    const sendSpy = vi.spyOn(p2pService, 'sendRawMessage').mockResolvedValue(undefined)

    const outcome = await chatService.sendMessage(
      { conversationId: 'ignoré', type: 'text', content: 'salut' },
      'ignoré',
      'b'.repeat(64),
    )

    expect(outcome).toBe('sent')
    const wire = sendSpy.mock.calls[0][2] as Record<string, unknown>
    expect(wire.pqSignature).toHaveLength(PQ_SIGNATURE_HEX_LENGTH)
    const persisted = vi.mocked(storageService.saveMessage).mock.calls.at(-1)?.[1] as unknown as Record<string, unknown>
    expect(persisted).not.toHaveProperty('pqSignature')
    expect(persisted.signature).toHaveLength(128)
  })
})
