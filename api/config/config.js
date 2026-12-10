import mysql from 'mysql2/promise'

const {
  DB_HOST,
  DB_DATABASE,
  DB_USER,
  DB_PASSWORD,
  DB_PORT,
  DB_CHARSET
} = process.env

if (!DB_HOST || !DB_DATABASE || !DB_USER || !DB_PASSWORD) {
  throw new Error('Missing required database environment variables')
}

const options = {
  host: DB_HOST,
  port: Number(DB_PORT || 3306),
  database: DB_DATABASE,
  user: DB_USER,
  password: DB_PASSWORD,
  charset: DB_CHARSET || 'utf8mb4',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  enableKeepAlive: true,
  allowPublicKeyRetrieval: true,
  connectTimeout: 10000
}

const pool = mysql.createPool(options)

const sleep = (ms) =>
  new Promise(resolve => setTimeout(resolve, ms))

async function initializeDatabase() {
  const maxRetries = 30
  const retryDelay = 2000

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const connection = await pool.getConnection()

      try {
        await connection.ping()
        console.log('Database connected successfully')
      } finally {
        connection.release()
      }

      return
    } catch (error) {
      console.error(
        `Database connection attempt ${attempt}/${maxRetries} failed: ${error.message}`
      )

      if (attempt === maxRetries) {
        await pool.end()
        throw new Error('Unable to connect to database after maximum retries', {
          cause: error
        })
      }

      await sleep(retryDelay)
    }
  }
}

await initializeDatabase()

export { pool }
