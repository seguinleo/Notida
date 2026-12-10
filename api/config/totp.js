import crypto from 'crypto'
import { z } from 'zod'
import { generateSecret, generateURI, generate } from 'otplib'
import QRCode from 'qrcode'
import { pool } from './config.js'

const key = Buffer.from(process.env.TOTP_SECRET ?? '', 'hex')
if (key.length !== 32) {
  throw new Error('TOTP_SECRET must be 64 hex chars (32 bytes)')
}

const TOTP_PERIOD = 30

export const totpCodeSchema = z.string().regex(/^\d{6}$/)

export const encryptTotp = (secret) => {
  const iv = crypto.randomBytes(12)
  const c = crypto.createCipheriv('aes-256-gcm', key, iv)
  const enc = Buffer.concat([c.update(secret, 'utf8'), c.final()])
  return [iv, c.getAuthTag(), enc].map(b => b.toString('base64')).join('.')
}

const decryptTotp = (stored) => {
  const [iv, tag, enc] = stored.split('.').map(x => Buffer.from(x, 'base64'))
  const d = crypto.createDecipheriv('aes-256-gcm', key, iv)
  d.setAuthTag(tag)
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8')
}

export const checkTotp = async (secret, code) => {
  const now = Math.floor(Date.now() / 1000)
  const given = Buffer.from(code)
  let matched = null

  for (const delta of [-1, 0, 1]) {
    const expected = Buffer.from(await generate({ secret, epoch: now + delta * TOTP_PERIOD }))
    if (expected.length === given.length && crypto.timingSafeEqual(expected, given)) {
      matched = Math.floor(now / TOTP_PERIOD) + delta
    }
  }
  return matched
}

export const verifyTotp = async (userId, storedSecret, code) => {
  const step = await checkTotp(decryptTotp(storedSecret), code)
  if (step === null) return false
  const [r] = await pool.execute(
    'UPDATE users SET totpLastStep = ? WHERE id = ? AND (totpLastStep IS NULL OR totpLastStep < ?)',
    [step, userId, step]
  )
  return r.affectedRows === 1
}

export const newTotpSetup = async (label) => {
  const secret = generateSecret()
  const uri = generateURI({ issuer: 'Notida', label, secret })
  const qr = await QRCode.toDataURL(uri)
  return { secret, qr }
}
