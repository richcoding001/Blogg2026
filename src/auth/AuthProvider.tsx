import React, { createContext, useContext, useEffect, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'

type Role = 'admin' | 'user'
export type User = { username: string; role: Role }

type AuthContextType = {
  user: User | null
  login: (username: string, password: string, role: Role) => Promise<boolean>
  logout: () => void
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)

  // server URL may be overridden via Vite env variable
  const SERVER_URL = import.meta.env.VITE_SERVER_URL || 'http://localhost:4000'

  useEffect(() => {
    // attempt to restore from storage and verify with server
    async function restore() {
      try {
        const raw = localStorage.getItem('authData')
        if (raw) {
          const { token: t } = JSON.parse(raw)
          if (t) {
            // verify token with server
            try {
              const res = await fetch(`${SERVER_URL}/api/verify`, {
                headers: { Authorization: `Bearer ${t}` }
              })
              if (res.ok) {
                const data = await res.json()
                if (data.ok && data.user) {
                  setUser(data.user)
                  return
                }
              }
            } catch {
              // server down; fall through to local check
            }
          }
        }
      } catch {
        // parsing/storage error, ignore
      }
      // if we get here, clear storage
      try { localStorage.removeItem('authData') } catch { /* ignore */ }
    }
    restore()
  }, [SERVER_URL])

  // basic SHA-256 hasher using Web Crypto
  async function sha256(str: string) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str))
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('')
  }

  async function login(username: string, password: string, role: Role) {
    if (!username) return false

    // try hitting server login endpoint if available
    try {
      const res = await fetch(`${SERVER_URL}/api/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, role })
      })
      if (res.ok) {
        const data = await res.json()
        const u: User = data.user
        setUser(u)
        try { localStorage.setItem('authData', JSON.stringify({ user: u, token: data.token || '' })) } catch { /* ignore write error */ }
        return true
      }
      // fall through to local check on failure
    } catch (e) {
      // server unreachable, continue with client-side fallback
      console.debug('login request failed', e)
    }

    // client-side fallback hashing
    const ADMIN_HASH = '8c6976e5b5410415bde908bd4dee15dfb167a9c873fc4bb8a81f6f2ab448a918'
    const userHash = await sha256(password)

    if (role === 'admin') {
      if (userHash !== ADMIN_HASH) return false
    }
    if (role === 'user' && password.length === 0) return false

    const u: User = { username, role }
    setUser(u)
    try {
      localStorage.setItem('authData', JSON.stringify({ user: u, token: '' }))
    } catch { /* ignore storage error */ }
    return true
  }

  function logout() {
    setUser(null)
    try {
      localStorage.removeItem('authData')
    } catch {
      // ignore
    }
  }

  return (
    <AuthContext.Provider value={{ user, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function RequireAuth({ children, requiredRole }: { children: React.ReactNode; requiredRole?: Role }) {
  const auth = useAuth()
  const location = useLocation()
  if (!auth.user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />
  if (requiredRole && auth.user.role !== requiredRole) return <Navigate to="/" replace />
  return children
}
