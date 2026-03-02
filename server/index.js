import fs from 'fs'
import path from 'path'
import http from 'http'
import https from 'https'
import { execFileSync } from 'child_process'
import { fileURLToPath } from 'url'
import os from 'os'
import crypto from 'crypto'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// port is read at runtime when server starts so we can override with env
let PORT = process.env.PORT || 4000
const SAVE_SECRET = process.env.SAVE_SECRET // optional, recommended
// optionally set an admin password hash via environment (sha256)
const ADMIN_HASH = process.env.ADMIN_HASH || '8c6976e5b5410415bde908bd4dee15dfb167a9c873fc4bb8a81f6f2ab448a918'

// simple in-memory token store (persist as long as process runs)
const tokenStore = {}

// Determine mkcert path - check common installation locations
let MKCERT_PATH = 'mkcert'
if (process.platform === 'win32') {
  const possiblePaths = [
    path.join(os.homedir(), 'AppData', 'Local', 'Programs', 'mkcert.exe'),
    path.join(os.homedir(), 'go', 'bin', 'mkcert.exe'),
  ]
  for (const p of possiblePaths) {
    if (fs.existsSync(p)) {
      MKCERT_PATH = p
      break
    }
  }
}

// common CORS headers (adjust origin as needed)
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': 'http://localhost:5173',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Save-Secret, Authorization',
}

function sendJSON(res, code, obj) {
  const s = JSON.stringify(obj, null, 2)
  res.writeHead(code, {
    'Content-Type': 'application/json',
    ...CORS_HEADERS,
  })
  res.end(s)
}

function isValidSlug(slug) {
  return /^[a-z0-9_-]+$/.test(slug)
}

function handleRequest(req, res) {
  const url = req.url || ''
  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS_HEADERS)
    return res.end()
  }

  if (req.method === 'POST' && url === '/api/login') {
    // simple login endpoint, verifies hashed password and issues a token
    let body = ''
    req.on('data', (chunk) => { body += chunk })
    req.on('end', async () => {
      let obj
      try {
        obj = JSON.parse(body)
      } catch (e) {
        return sendJSON(res, 400, { error: 'Invalid JSON' })
      }
      const { username, password, role } = obj
      if (!username || typeof username !== 'string') {
        return sendJSON(res, 400, { error: 'Missing username' })
      }
      if (role !== 'admin' && role !== 'user') {
        return sendJSON(res, 400, { error: 'Invalid role' })
      }
      // hash password server-side
      const hash = crypto.createHash('sha256').update(String(password)).digest('hex')
      if (role === 'admin' && hash !== ADMIN_HASH) {
        return sendJSON(res, 401, { error: 'Invalid credentials' })
      }
      // user accepts any non-empty password
      if (role === 'user' && !password) {
        return sendJSON(res, 401, { error: 'Invalid credentials' })
      }
      // issue token and store user data
      const token = crypto.randomBytes(16).toString('hex')
      tokenStore[token] = { username, role }
      return sendJSON(res, 200, { ok: true, user: { username, role }, token })
    })
    return
  }

  if (req.method === 'GET' && url === '/api/verify') {
    // verify token and return user if valid
    const authHeader = req.headers['authorization'] || ''
    const bearer = typeof authHeader === 'string' && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : ''
    if (!bearer || !tokenStore[bearer]) {
      return sendJSON(res, 401, { ok: false, error: 'Invalid token' })
    }
    return sendJSON(res, 200, { ok: true, user: tokenStore[bearer] })
  }

  if (req.method === 'POST' && url === '/api/save') {
    // auth: Authorization: Bearer <secret> OR X-Save-Secret
    const authHeader = req.headers['authorization'] || req.headers['Authorization']
    const bearer = typeof authHeader === 'string' && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null
    const headerSecret = req.headers['x-save-secret'] || req.headers['X-Save-Secret'] || bearer

    if (SAVE_SECRET && String(headerSecret) !== SAVE_SECRET) {
      return sendJSON(res, 401, { error: 'Invalid save secret' })
    }

    let body = ''
    req.on('data', (chunk) => { body += chunk })
    req.on('end', () => {
      let obj
      try {
        obj = JSON.parse(body)
      } catch (e) {
        return sendJSON(res, 400, { error: 'Invalid JSON' })
      }

      // Expect { drafts: { slug: content } } or plain mapping
      const drafts = obj.drafts || obj
      if (typeof drafts !== 'object' || drafts === null) return sendJSON(res, 400, { error: 'Invalid drafts format' })

      const outDir = path.resolve(process.cwd(), 'src', 'posts')
      if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true })

      const results = []
      for (const [slug, content] of Object.entries(drafts)) {
        if (!isValidSlug(slug)) {
          results.push({ slug, ok: false, reason: 'invalid-slug' })
          continue
        }
        const filename = path.join(outDir, `${slug}.md`)
        try {
          fs.writeFileSync(filename, String(content), 'utf8')
          results.push({ slug, ok: true, path: path.relative(process.cwd(), filename) })
        } catch (e) {
          results.push({ slug, ok: false, reason: String(e) })
        }
      }

      sendJSON(res, 200, { results })
    })
    return
  }

  if (req.method === 'GET' && url === '/api/status') {
    const hasCert = fs.existsSync(keyPath) && fs.existsSync(certPath)
    const usingHttps = hasCert
    return sendJSON(res, 200, { ok: true, https: usingHttps, certExists: hasCert, saveSecretRequired: !!SAVE_SECRET })
  }

  res.writeHead(404, { 'Content-Type': 'text/plain' })
  res.end('Not found')
}

// Try to use HTTPS if cert/key present in server/ directory
const keyPath = path.join(__dirname, 'key.pem')
const certPath = path.join(__dirname, 'cert.pem')

function tryGenerateWithMkcert() {
  try {
    // check mkcert availability
    execFileSync(MKCERT_PATH, ['-version'], { stdio: 'ignore' })
  } catch (e) {
    console.log('mkcert not found at', MKCERT_PATH)
    return false
  }

  try {
    // attempt to generate certs for localhost and loopback addresses
    const args = ['-cert-file', certPath, '-key-file', keyPath, 'localhost', '127.0.0.1', '::1']
    // ensure mkcert root is installed (may be noop)
    try { execFileSync(MKCERT_PATH, ['-install'], { stdio: 'ignore' }) } catch (e) { /* ignore */ }
    execFileSync(MKCERT_PATH, args, { cwd: __dirname, stdio: 'ignore' })
    console.log('mkcert: generated TLS certs at', certPath, keyPath)
    return fs.existsSync(certPath) && fs.existsSync(keyPath)
  } catch (e) {
    console.error('mkcert failed:', e && e.message ? e.message : e)
    return false
  }
}

let server

// recalc PORT at startup in case environment changed after module load
PORT = process.env.PORT || PORT

if (!fs.existsSync(keyPath) || !fs.existsSync(certPath)) {
  // try mkcert if available
  const ok = tryGenerateWithMkcert()
  if (!ok) {
    console.log('No TLS certs found and mkcert not available or failed; starting HTTP server')
  }
}

if (fs.existsSync(keyPath) && fs.existsSync(certPath)) {
  const key = fs.readFileSync(keyPath)
  const cert = fs.readFileSync(certPath)
  server = https.createServer({ key, cert }, handleRequest)
  server.listen(PORT, () => {
    console.log(`HTTPS save server listening on https://localhost:${PORT} (SAVE_SECRET ${SAVE_SECRET ? 'REQUIRED' : 'NOT SET'})`)
  })
} else {
  server = http.createServer(handleRequest)
  server.listen(PORT, () => {
    console.log(`HTTP save server listening on http://localhost:${PORT} (no TLS certificate found; create server/key.pem and server/cert.pem for HTTPS). SAVE_SECRET ${SAVE_SECRET ? 'REQUIRED' : 'NOT SET'}`)
  })
}
