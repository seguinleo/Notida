import _sodium from 'libsodium-wrappers-sumo'
import { get, set, del } from 'idb-keyval'

let dek = null

const sodium = async () => {
  await _sodium.ready
  return _sodium
}

const normalizeName = (name) => name.normalize('NFKC').trim().toLowerCase()

async function seal(key, plain, aad = null) {
  const s = await sodium()
  const nonce = s.randombytes_buf(s.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES)
  const ct = s.crypto_aead_xchacha20poly1305_ietf_encrypt(plain, aad, null, nonce, key)
  const out = new Uint8Array(nonce.length + ct.length)
  out.set(nonce)
  out.set(ct, nonce.length)
  return s.to_base64(out)
}

async function open(key, blob, aad = null) {
  const s = await sodium()
  const all = s.from_base64(blob)
  const n = s.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES
  return s.crypto_aead_xchacha20poly1305_ietf_decrypt(
    null, all.subarray(n), aad, all.subarray(0, n), key
  )
}

export async function getDek() {
  dek ??= (await get('dek')) ?? null
  return dek
}
export const hasDek = async () => Boolean(await getDek())
export async function clearDek() {
  dek = null
  await del('dek')
}

let localKeyPromise = null
const getLocalKey = () =>
(localKeyPromise ??= (async () => {
  let key = await get('local-key')
  if (!key) {
    key = (await sodium()).randombytes_buf(32)
    await set('local-key', key)
  }
  return key
})())

export async function deriveKeys(name, password) {
  const s = await sodium()
  const salt = s.crypto_generichash(s.crypto_pwhash_SALTBYTES, 'notida:v1:' + normalizeName(name))
  const master = s.crypto_pwhash(
    32, password, salt,
    s.crypto_pwhash_OPSLIMIT_INTERACTIVE,
    s.crypto_pwhash_MEMLIMIT_INTERACTIVE,
    s.crypto_pwhash_ALG_ARGON2ID13
  )
  return {
    authToken: s.to_base64(s.crypto_kdf_derive_from_key(32, 1, 'auth____', master)),
    kek: s.crypto_kdf_derive_from_key(32, 2, 'kek_____', master)
  }
}

export async function createAccountKeys(name, password) {
  const s = await sodium()
  const { authToken, kek } = await deriveKeys(name, password)
  return { authToken, wrappedDek: await seal(kek, s.randombytes_buf(32)) }
}

export async function unlockDek(kek, wrappedDek) {
  dek = await open(kek, wrappedDek)
  await set('dek', dek)
}

export async function rewrapDek(name, oldPassword, newPassword, wrappedDek) {
  const oldK = await deriveKeys(name, oldPassword)
  const raw = await open(oldK.kek, wrappedDek)
  const newK = await deriveKeys(name, newPassword)
  return {
    psswdOld: oldK.authToken,
    psswdNew: newK.authToken,
    wrappedDek: await seal(newK.kek, raw)
  }
}

const fieldCrypto = (getKey) => ({
  encrypt: async (text, noteId, field) =>
    seal(await getKey(), text, `${noteId}|${field}`),
  decrypt: async (blob, noteId, field) =>
    (await sodium()).to_string(await open(await getKey(), blob, `${noteId}|${field}`))
})

export const cloudNotes = fieldCrypto(getDek)
export const localNotes = fieldCrypto(getLocalKey)

async function keyFromPassword(password, salt) {
  const s = await sodium()
  return s.crypto_pwhash(
    32, password, salt,
    s.crypto_pwhash_OPSLIMIT_INTERACTIVE,
    s.crypto_pwhash_MEMLIMIT_INTERACTIVE,
    s.crypto_pwhash_ALG_ARGON2ID13
  )
}

const sealShared = async (key, title, content) => ({
  sharedTitle: await seal(key, title),
  sharedContent: await seal(key, content)
})

export async function newShare(noteId, title, content, password = '') {
  const s = await sodium()
  let key
  let secret
  if (password) {
    const salt = s.randombytes_buf(s.crypto_pwhash_SALTBYTES)
    key = await keyFromPassword(password, salt)
    secret = new Uint8Array(1 + salt.length + key.length)
    secret[0] = 1
    secret.set(salt, 1)
    secret.set(key, 1 + salt.length)
  } else {
    key = secret = s.randombytes_buf(32)
  }
  return {
    ...(await sealShared(key, title, content)),
    shareKey: await seal(await getDek(), secret, `${noteId}|shareKey`)
  }
}

async function shareSecretOf(noteId, shareKey) {
  const secret = await open(await getDek(), shareKey, `${noteId}|shareKey`)
  return secret.length === 32
    ? { key: secret, salt: null }
    : { salt: secret.slice(1, 17), key: secret.slice(17) }
}

export async function recoverShareFragment(noteId, shareKey) {
  const s = await sodium()
  const { key, salt } = await shareSecretOf(noteId, shareKey)
  return salt ? 'p.' + s.to_base64(salt) : s.to_base64(key)
}

export async function reshare(noteId, shareKey, title, content) {
  const { key } = await shareSecretOf(noteId, shareKey)
  return sealShared(key, title, content)
}

export async function decryptShared(fragment, sharedTitle, sharedContent, password = '') {
  const s = await sodium()
  const key = fragment.startsWith('p.')
    ? await keyFromPassword(password, s.from_base64(fragment.slice(2)))
    : s.from_base64(fragment)
  return {
    title: s.to_string(await open(key, sharedTitle)),
    content: s.to_string(await open(key, sharedContent))
  }
}
