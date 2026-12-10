import express from 'express'
import session from 'express-session'
import cookieParser from 'cookie-parser'
import crypto from 'crypto'
import argon2 from 'argon2'
import { doubleCsrf } from 'csrf-csrf'
import { rateLimit } from 'express-rate-limit'
import { RedisStore as RateLimitStore } from 'rate-limit-redis'
import { RedisStore } from 'connect-redis'
import { z } from 'zod'
import { totpCodeSchema, encryptTotp, checkTotp, verifyTotp, newTotpSetup } from './config/totp.js'
import { pool } from './config/config.js'
import passport from './config/passport.js'
import { redisClient } from './config/redis.js'

const router = express.Router()

const maxNoteContentLength = 50000
const maxEncryptedLength = 300000
const maxNotesPerUser = 100

const smallJson = express.json({ limit: '10kb' })
const noteJson = express.json({ limit: '500kb' })

try {
  await redisClient.connect()
  console.log('Redis client connected')
} catch (err) {
  console.error('Redis connection failed:', err)
  process.exit(1)
}

const sessionStore = new RedisStore({
  client: redisClient,
  prefix: 'notida:',
  ttl: 604800,
  disableTouch: true
})

for (const name of ['SESSION_SECRET', 'CSRF_SECRET']) {
  const param = process.env[name]
  if (!param || param.length < 32) throw new Error(`${name} must be set in .env (>= 32 chars)`)
}

const {
  generateCsrfToken,
  doubleCsrfProtection
} = doubleCsrf({
  getSecret: () => process.env.CSRF_SECRET,
  getSessionIdentifier: (req) => req.sessionID,
  cookieName: 'csrfToken',
  cookieOptions: {
    httpOnly: true,
    sameSite: 'Strict',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000
  },
  size: 64
})

router.use(cookieParser())

const makeLimiter = ({ name, limit, windowMs, ...options }) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    store: new RateLimitStore({
      sendCommand: (...args) => redisClient.sendCommand(args),
      prefix: `notida:rl:${name}:`
    }),
    handler: (req, res) => {
      res.status(429).json({
        message: 'Too many requests, please try again later'
      })
    },
    ...options
  })

const limiter = makeLimiter({ name: 'global', limit: 100, windowMs: 60 * 1000 })

const loginLimiter = makeLimiter({
  name: 'login',
  limit: 10,
  skipSuccessfulRequests: true,
  windowMs: 10 * 60 * 1000
})

const accountLimiter = makeLimiter({
  name: 'account',
  limit: 5,
  windowMs: 60 * 1000
})

router.use(limiter)

router.use(
  session({
    name: 'sessionId',
    store: sessionStore,
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'Strict',
      maxAge: 7 * 24 * 60 * 60 * 1000
    }
  })
)

/**
 * @function verifySession
 */
const verifySession = async (req, res, next) => {
  if (!req.session?.user) {
    res.clearCookie('sessionId')
    res.clearCookie('csrfToken')
    return res.status(403).json({
      response: 0
    })
  }
  req.user = req.session.user
  next()
}

const uuidSchema = z.uuid()

/**
 * @function getAllUserSessions
 * @description Get number of active sessions for a user and clean old sessions.
 */
const getAllUserSessions = async (userId) => {
  try {
    const sessionsKey = `user:sessions:${userId}`
    const sessions = await redisClient.sMembers(sessionsKey)

    if (sessions.length === 0) return 0

    const results = await Promise.all(
      sessions.map(async (sid) => {
        const ttl = await redisClient.ttl(`notida:${sid}`)

        if (ttl > 0) return true

        await redisClient.sRem(sessionsKey, sid)
        return false
      })
    )

    return results.filter(Boolean).length
  } catch {
    console.error('Failed to get user sessions')
    return 0
  }
}

/**
 * @description Route to verify if the user is authenticated and return csrf token
 */
router.get('/whoami', verifySession, (req, res) => {
  const token = generateCsrfToken(req, res)
  return res.json({
    isAuthenticated: true,
    csrfToken: token
  })
})

const createAccountSchema = z.object({
  nameCreate: z
    .string()
    .normalize('NFKC')
    .trim()
    .min(3)
    .max(30)
    .regex(/^[\p{L} -]+$/u),
  psswdCreate: z.string().min(8).max(64),
  wrappedDek: z.string().min(1).max(500)
})

const loginSchema = z.object({
  nameLogin: z
    .string()
    .normalize('NFKC')
    .trim()
    .min(3)
    .max(30)
    .regex(/^[\p{L} -]+$/u),
  psswdLogin: z.string().min(8).max(64),
  totp: totpCodeSchema.optional()
})

const updatePasswordSchema = z.object({
  psswdOld: z.string().min(8).max(64),
  psswdNew: z.string().min(8).max(64),
  wrappedDek: z.string().min(1).max(500)
})

const deleteAccountSchema = z.object({
  psswd: z.string().min(8).max(64),
})

/**
 * @description Route to create a new user account.
 */
router.post('/create-account', accountLimiter, smallJson, async (req, res) => {
  const parsed = createAccountSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).send('Account creation failed')
  }

  const { nameCreate, psswdCreate, wrappedDek } = parsed.data
  const userId = crypto.randomUUID()

  try {
    const psswdCreateHash = await argon2.hash(psswdCreate)

    await pool.execute(
      'INSERT INTO users (id, name, psswd, wrappedDek, creationDate) VALUES (?, ?, ?, ?, UTC_TIMESTAMP())',
      [userId, nameCreate, psswdCreateHash, wrappedDek]
    )
    return res.status(200).send('Account created successfully')
  } catch {
    return res.status(500).json('Internal server error')
  }
})

/**
 * @description Route to log in a user.
 */
router.post('/login', loginLimiter, smallJson, async (req, res, next) => {
  const parsed = loginSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(401).send('Wrong username or password')
  }
  req.body = parsed.data

  try {
    const user = await new Promise((resolve, reject) => {
      passport.authenticate(
        'local',
        { session: false },
        (err, user) => {
          if (err) return reject(err)
          resolve(user)
        }
      )(req, res, next)
    })

    if (!user) {
      return res.status(401).send('Wrong username or password')
    }

    const [[row]] = await pool.execute(
      'SELECT totpSecret, wrappedDek FROM users WHERE id = ? LIMIT 1',
      [user.id]
    )

    if (row?.totpSecret) {
      const code = parsed.data.totp
      if (!code) return res.status(401).json({ totpRequired: true })
      if (!(await verifyTotp(user.id, row.totpSecret, code))) {
        return res.status(401).json({ totpRequired: true, message: 'Invalid 2FA code' })
      }
    }

    await new Promise((resolve, reject) => {
      req.session.regenerate(err => (err ? reject(err) : resolve()))
    })

    req.session.user = { id: user.id, name: user.name }

    await new Promise((resolve, reject) => {
      req.session.save(err => (err ? reject(err) : resolve()))
    })

    await Promise.all([
      redisClient.sAdd(`user:sessions:${user.id}`, req.sessionID),
      pool.execute(
        'UPDATE users SET lastLogin = UTC_TIMESTAMP() WHERE id = ?',
        [user.id]
      )
    ])

    return res.status(200).json({ wrappedDek: row?.wrappedDek ?? null })
  } catch {
    return res.status(500).json('Internal server error')
  }
})

/**
 * @description Route to log out only current device.
 */
router.post('/logout', verifySession, doubleCsrfProtection, async (req, res) => {
  const userId = req.user.id

  try {
    if (redisClient) {
      await redisClient.sRem(`user:sessions:${userId}`, req.sessionID)
    }
    req.session.destroy((err) => {
      if (err) return res.status(500).json('Internal server error')
      res.clearCookie('sessionId')
      res.clearCookie('csrfToken')
      return res.status(200).json('Logged out successfully')
    })
  } catch {
    return res.status(500).json('Internal server error')
  }
})

/**
 * @description Route to log out all devices for a user.
 */
router.post('/logout-all', verifySession, doubleCsrfProtection, async (req, res) => {
  const userId = req.user.id

  try {
    if (redisClient) {
      const sessionKeys = await redisClient.sMembers(`user:sessions:${userId}`)

      if (sessionKeys.length > 0) {
        await Promise.all(
          sessionKeys.map(async (sid) => {
            await redisClient.del(`notida:${sid}`)
          })
        )
      }

      await redisClient.del(`user:sessions:${userId}`)
    }

    req.session.destroy((err) => {
      if (err) return res.status(500).json('Internal server error')
      res.clearCookie('sessionId')
      res.clearCookie('csrfToken')
      return res.status(200).json('All devices logged out successfully')
    })
  } catch {
    return res.status(500).json('Internal server error')
  }
})

/**
 * @description Route to update user password. Log out all devices.
 */
router.post('/update-password', verifySession, accountLimiter, doubleCsrfProtection, smallJson, async (req, res) => {
  const userId = req.user.id
  const parsed = updatePasswordSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json('Invalid input')
  }

  const { psswdOld, psswdNew, wrappedDek } = parsed.data

  try {
    const [rows] = await pool.execute(
      'SELECT psswd FROM users WHERE id = ? LIMIT 1',
      [userId]
    )

    if (rows.length !== 1 || !(await argon2.verify(rows[0].psswd, psswdOld))) {
      return res.status(400).json('Wrong password')
    }

    const psswdNewHash = await argon2.hash(psswdNew)

    await pool.execute(
      'UPDATE users SET psswd = ?, wrappedDek = ? WHERE id = ?',
      [psswdNewHash, wrappedDek, userId]
    )

    if (redisClient) {
      const sessionKeys = await redisClient.sMembers(`user:sessions:${userId}`)

      if (sessionKeys.length > 0) {
        await Promise.all(
          sessionKeys.map(async (sid) => {
            await redisClient.del(`notida:${sid}`)
          })
        )
      }

      await redisClient.del(`user:sessions:${userId}`)
    }

    req.session.destroy((err) => {
      if (err) return res.status(500).json('Internal server error')
      res.clearCookie('sessionId')
      res.clearCookie('csrfToken')
      return res.status(200).json('Password updated. All devices logged out. Please login again')
    })
  } catch {
    return res.status(500).json('Internal server error')
  }
})

/**
 * @description Route to delete an account and all notes ON DELETE CASCADE.
 * Log out all devices.
 */
router.post('/delete-account', verifySession, accountLimiter, doubleCsrfProtection, smallJson, async (req, res) => {
  const userId = req.user.id
  const parsed = deleteAccountSchema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json('Invalid input')
  }

  const { psswd } = parsed.data

  try {
    const [rows] = await pool.execute(
      'SELECT psswd FROM users WHERE id = ? LIMIT 1',
      [userId]
    )
    if (rows.length !== 1 || !(await argon2.verify(rows[0].psswd, psswd))) {
      return res.status(400).json('Wrong password')
    }

    await pool.execute('DELETE FROM users WHERE id = ?', [userId])

    if (redisClient) {
      const sessionKeys = await redisClient.sMembers(`user:sessions:${userId}`)

      if (sessionKeys.length > 0) {
        await Promise.all(
          sessionKeys.map(async (sid) => {
            await redisClient.del(`notida:${sid}`)
          })
        )
      }

      await redisClient.del(`user:sessions:${userId}`)
    }

    req.session.destroy((err) => {
      if (err) return res.status(500).json('Internal server error')
      res.clearCookie('sessionId')
      res.clearCookie('csrfToken')
      return res.status(200).json('Account deleted successfully. All notes deleted. All devices logged out')
    })
  } catch {
    return res.status(500).json('Internal server error')
  }
})

const datetimeLocalRegex = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/

const noteSchema = z.object({
  title: z.string().min(1).max(500),
  content: z.string().min(1).max(maxEncryptedLength),
  color: z.enum([
    'bg-default', 'bg-red', 'bg-orange', 'bg-lime', 'bg-green',
    'bg-cyan', 'bg-blue', 'bg-purple', 'bg-pink'
  ]).default('bg-default'),
  hidden: z.number().int().min(0).max(1).default(0),
  category: z.string().max(63).nullable().optional(),
  reminder: z
    .string()
    .regex(datetimeLocalRegex, 'Invalid reminder format')
    .nullable()
})

const addNoteSchema = noteSchema.extend({ noteId: uuidSchema })

const updateNoteSchema = addNoteSchema.extend({
  sharedTitle: z.string().max(500).optional(),
  sharedContent: z.string().max(maxEncryptedLength).optional()
})

/**
 * @description Route to get all user notes
 */
router.post('/get-notes', verifySession, doubleCsrfProtection, async (req, res) => {
  const userId = req.user.id
  const name = req.user.name

  try {
    const [[userRows], allUserSessions, [noteRows]] = await Promise.all([
      pool.execute('SELECT lastLogin, wrappedDek, totpSecret FROM users WHERE id = ? LIMIT 1', [userId]),
      getAllUserSessions(userId),
      pool.execute(`
        SELECT id, title, content, historic, color, updateDate, hiddenNote, category, pinnedNote, link, shareKey, reminder
        FROM notes
        WHERE userId = ?
      `, [userId])
    ])

    const user = userRows.length === 1 ? userRows[0] : null

    const notes = noteRows.map((row) => ({
      id: row.id,
      title: row.title,
      content: row.content,
      historic: row.historic ?? '',
      color: row.color,
      date: row.updateDate,
      category: row.category,
      link: row.link,
      shareKey: row.shareKey,
      hidden: row.hiddenNote,
      pinned: row.pinnedNote,
      reminder: row.reminder
    }))

    return res.status(200).json({
      notes,
      corruptedNotes: [],
      name,
      lastLogin: user ? user.lastLogin : 0,
      wrappedDek: user ? user.wrappedDek : null,
      allUserSessions,
      maxNoteContentLength,
      maxNotesPerUser,
      totpEnabled: Boolean(user?.totpSecret)
    })
  } catch {
    return res.status(500).json('Internal server error')
  }
})

router.post('/get-note-date', verifySession, doubleCsrfProtection, smallJson, async (req, res) => {
  const { noteId } = req.body
  const userId = req.user.id

  if (!uuidSchema.safeParse(noteId).success) {
    return res.status(400).send('Invalid note id')
  }

  try {
    const [rows] = await pool.execute(
      'SELECT updateDate FROM notes WHERE id = ? AND userId = ?',
      [noteId, userId]
    )
    if (rows.length !== 1) {
      return res.status(400).send('Note retrieval failed')
    }
    return res.status(200).json({ date: rows[0].updateDate })
  } catch {
    return res.status(500).json('Internal server error')
  }
})

router.post('/add-note', verifySession, doubleCsrfProtection, noteJson, async (req, res) => {
  const parsed = addNoteSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).send('Invalid input')

  const userId = req.user.id
  const { noteId, title, content, color, hidden, category, reminder } = parsed.data

  let connection

  try {
    connection = await pool.getConnection()
    await connection.beginTransaction()

    const [userRows] = await connection.execute(
      'SELECT id FROM users WHERE id = ? FOR UPDATE',
      [userId]
    )
    if (userRows.length !== 1) {
      await connection.rollback()
      return res.status(401).send('User not found')
    }

    const [noteRows] = await connection.execute(
      'SELECT COUNT(*) AS count FROM notes WHERE userId = ?',
      [userId]
    )
    if (Number(noteRows[0].count) >= maxNotesPerUser) {
      await connection.rollback()
      return res.status(403).send('Note limit reached')
    }

    await connection.execute(
      `
        INSERT INTO notes (
          id, title, content, creationDate, updateDate,
          color, hiddenNote, category, reminder, userId
        )
        VALUES (?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP(), ?, ?, ?, ?, ?)
      `,
      [noteId, title, content, color, hidden, category ?? null, reminder ?? null, userId]
    )

    await connection.commit()
    return res.status(201).send('Note created successfully')
  } catch {
    if (connection) await connection.rollback()
    return res.status(500).json('Internal server error')
  } finally {
    connection?.release()
  }
})

router.post('/update-note', verifySession, doubleCsrfProtection, noteJson, async (req, res) => {
  const parsed = updateNoteSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).send('Invalid input')

  const userId = req.user.id
  const {
    noteId, title, content, color, hidden, category, reminder,
    sharedTitle, sharedContent
  } = parsed.data

  try {
    const [rows] = await pool.execute(
      'SELECT content FROM notes WHERE id = ? AND userId = ?',
      [noteId, userId]
    )
    if (rows.length === 0) return res.status(400).send('Update failed')

    await pool.execute(`
      UPDATE notes
      SET
        title = ?,
        content = ?,
        historic = ?,
        updateDate = UTC_TIMESTAMP(),
        color = ?,
        hiddenNote = ?,
        category = ?,
        reminder = ?,
        sharedTitle = COALESCE(?, sharedTitle),
        sharedContent = COALESCE(?, sharedContent)
      WHERE id = ? AND userId = ?
    `, [
      title,
      content,
      rows[0].content,
      color,
      hidden,
      category ?? null,
      reminder ?? null,
      sharedTitle ?? null,
      sharedContent ?? null,
      noteId,
      userId
    ])
    return res.status(200).send('Note updated successfully')
  } catch {
    return res.status(500).json('Internal server error')
  }
})

router.post('/pin-note', verifySession, doubleCsrfProtection, smallJson, async (req, res) => {
  const { noteId } = req.body
  const userId = req.user.id

  if (!uuidSchema.safeParse(noteId).success) {
    return res.status(400).send('Invalid note id')
  }

  try {
    await pool.execute(`
      UPDATE notes
      SET pinnedNote = CASE WHEN pinnedNote = '0' THEN '1' ELSE '0' END
      WHERE id = ? AND userId = ?
    `, [noteId, userId])
    return res.status(200).send('Note pinned successfully')
  } catch {
    return res.status(500).json('Internal server error')
  }
})

router.post('/delete-note', verifySession, doubleCsrfProtection, smallJson, async (req, res) => {
  const { noteId } = req.body
  const userId = req.user.id

  if (!uuidSchema.safeParse(noteId).success) {
    return res.status(400).send('Invalid note id')
  }

  try {
    await pool.execute('DELETE FROM notes WHERE id = ? AND userId = ?', [noteId, userId])
    return res.status(200).send('Note deleted successfully')
  } catch {
    return res.status(500).json('Internal server error')
  }
})

const publicNoteSchema = z.object({
  noteId: uuidSchema,
  oneTimeAccess: z.union([z.literal(0), z.literal(1)]),
  sharedTitle: z.string().min(1).max(500),
  sharedContent: z.string().min(1).max(maxEncryptedLength),
  shareKey: z.string().min(1).max(200)
})

router.post('/public-note', verifySession, doubleCsrfProtection, noteJson, async (req, res) => {
  const parsed = publicNoteSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).send('Invalid input')

  const { noteId, oneTimeAccess, sharedTitle, sharedContent, shareKey } = parsed.data
  const userId = req.user.id
  const noteLink = crypto.randomBytes(8).toString('hex')

  try {
    const [result] = await pool.execute(
      `UPDATE notes
       SET link = ?, oneTimeAccess = ?, sharedTitle = ?, sharedContent = ?, shareKey = ?
       WHERE id = ? AND userId = ? AND link IS NULL`,
      [noteLink, oneTimeAccess, sharedTitle, sharedContent, shareKey, noteId, userId]
    )
    if (result.affectedRows !== 1) return res.status(404).send('Note not found')
    return res.status(200).send('Note link added successfully')
  } catch {
    return res.status(500).json('Internal server error')
  }
})

router.post('/private-note', verifySession, doubleCsrfProtection, smallJson, async (req, res) => {
  const { noteId } = req.body
  const userId = req.user.id

  if (!uuidSchema.safeParse(noteId).success) {
    return res.status(400).send('Invalid note id')
  }

  try {
    await pool.execute(
      `UPDATE notes
   SET link = NULL, oneTimeAccess = 0, sharedTitle = NULL, sharedContent = NULL, shareKey = NULL
   WHERE id = ? AND userId = ?`,
      [noteId, userId]
    )
    return res.status(200).send('Note link removed successfully')
  } catch {
    return res.status(500).json('Internal server error')
  }
})

router.post('/get-shared-note', smallJson, async (req, res) => {
  const noteLink = req.body?.noteLink

  if (!noteLink || !/^[a-f0-9]{16}$/i.test(noteLink)) {
    return res.status(400).json('Invalid note link')
  }

  let connection

  try {
    connection = await pool.getConnection()
    await connection.beginTransaction()

    const [noteRows] = await connection.execute(
      `SELECT id, sharedTitle, sharedContent, updateDate, reminder, oneTimeAccess
       FROM notes
       WHERE link = ?
       LIMIT 1
       FOR UPDATE`,
      [noteLink]
    )

    if (noteRows.length !== 1 || !noteRows[0].sharedTitle) {
      await connection.rollback()
      return res.status(404).send('Note not found')
    }

    const { id, sharedTitle, sharedContent, updateDate, reminder, oneTimeAccess } = noteRows[0]

    if (oneTimeAccess) {
      await connection.execute(
        `UPDATE notes
         SET link = NULL, oneTimeAccess = 0, sharedTitle = NULL, sharedContent = NULL, shareKey = NULL
         WHERE id = ?`,
        [id]
      )
    }

    await connection.commit()
    return res.status(200).json({
      title: sharedTitle,
      content: sharedContent,
      date: updateDate,
      reminder,
      oneTimeAccess
    })
  } catch {
    if (connection) await connection.rollback()
    return res.status(500).json('Internal server error')
  } finally {
    connection?.release()
  }
})

const totpEnableSchema = z.object({ code: totpCodeSchema })
const totpDisableSchema = z.object({ psswd: z.string().min(8).max(64) })

router.post('/2fa/setup', verifySession, accountLimiter, doubleCsrfProtection, async (req, res) => {
  try {
    const [rows] = await pool.execute('SELECT totpSecret FROM users WHERE id = ? LIMIT 1', [req.user.id])
    if (rows[0]?.totpSecret) return res.status(409).json('2FA already enabled')
    const { secret, qr } = await newTotpSetup(req.user.name)
    req.session.pendingTotp = secret
    return res.json({ qr, secret })
  } catch {
    return res.status(500).json('Internal server error')
  }
})

router.post('/2fa/enable', verifySession, accountLimiter, doubleCsrfProtection, smallJson, async (req, res) => {
  const parsed = totpEnableSchema.safeParse(req.body)
  const secret = req.session.pendingTotp
  if (!parsed.success || !secret) return res.status(400).json('Invalid input')

  try {
    const step = await checkTotp(secret, parsed.data.code)
    if (step === null) return res.status(400).json('Invalid code')

    const [r] = await pool.execute(
      'UPDATE users SET totpSecret = ?, totpLastStep = ? WHERE id = ? AND totpSecret IS NULL',
      [encryptTotp(secret), step, req.user.id]
    )
    if (r.affectedRows !== 1) return res.status(409).json('2FA already enabled')

    delete req.session.pendingTotp
    return res.status(200).json('2FA enabled')
  } catch {
    return res.status(500).json('Internal server error')
  }
})

router.post('/2fa/disable', verifySession, accountLimiter, doubleCsrfProtection, smallJson, async (req, res) => {
  const parsed = totpDisableSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json('Invalid input')

  try {
    const [rows] = await pool.execute(
      'SELECT psswd, totpSecret FROM users WHERE id = ? LIMIT 1', [req.user.id]
    )
    const u = rows[0]
    if (!u?.totpSecret || !(await argon2.verify(u.psswd, parsed.data.psswd))) {
      return res.status(400).json('Wrong password')
    }
    await pool.execute('UPDATE users SET totpSecret = NULL, totpLastStep = NULL WHERE id = ?', [req.user.id])
    return res.status(200).json('2FA disabled')
  } catch {
    return res.status(500).json('Internal server error')
  }
})

router.get('/health', (req, res) => {
  return res.status(200).send('OK')
})

export default router
