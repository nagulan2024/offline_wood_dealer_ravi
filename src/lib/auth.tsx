import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { db, setSetting, type Role, type User } from './db'
import { hashPassword, newSalt, verifyPassword } from './crypto'

const SESSION_KEY = 'wd-session'
const IDLE_MS = 30 * 60 * 1000 // auto sign-out after 30 minutes without activity

export type SessionUser = Pick<User, 'id' | 'username' | 'fullName' | 'role'>

interface AuthCtx {
  user: SessionUser | null
  loading: boolean
  needsSetup: boolean
  login: (username: string, password: string, remember: boolean) => Promise<string | null>
  logout: () => void
  setupOwner: (p: { business: string; fullName: string; username: string; password: string }) => Promise<void>
  isOwner: boolean
}

const Ctx = createContext<AuthCtx>(null as unknown as AuthCtx)

export const useAuth = () => useContext(Ctx)

export async function createUser(p: { username: string; fullName: string; password: string; role: Role }) {
  const salt = newSalt()
  const hash = await hashPassword(p.password, salt)
  return db.users.add({
    username: p.username.trim().toLowerCase(),
    fullName: p.fullName.trim(),
    role: p.role,
    salt,
    hash,
    active: true,
    createdAt: Date.now(),
  })
}

export async function setPassword(userId: number, password: string) {
  const salt = newSalt()
  const hash = await hashPassword(password, salt)
  await db.users.update(userId, { salt, hash })
}

export async function checkPassword(userId: number, password: string) {
  const u = await db.users.get(userId)
  return !!u && verifyPassword(password, u.salt, u.hash)
}

function readSession(): { id: number; exp: number } | null {
  const raw = sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY)
  if (!raw) return null
  try {
    const s = JSON.parse(raw)
    return s.exp > Date.now() ? s : null
  } catch {
    return null
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null)
  const [loading, setLoading] = useState(true)
  const [needsSetup, setNeedsSetup] = useState(false)

  const logout = useCallback(() => {
    sessionStorage.removeItem(SESSION_KEY)
    localStorage.removeItem(SESSION_KEY)
    // Always land on the dashboard after the next sign-in.
    if (location.hash && location.hash !== '#/') location.hash = '/'
    setUser(null)
  }, [])

  useEffect(() => {
    ;(async () => {
      const count = await db.users.count()
      setNeedsSetup(count === 0)
      const s = readSession()
      if (s) {
        const u = await db.users.get(s.id)
        if (u && u.active) setUser({ id: u.id, username: u.username, fullName: u.fullName, role: u.role })
      }
      setLoading(false)
    })()
  }, [])

  // Idle timeout: refresh expiry on activity; sign out once it passes.
  useEffect(() => {
    if (!user) return
    const store = () => (localStorage.getItem(SESSION_KEY) ? localStorage : sessionStorage)
    const touch = () => {
      const st = store()
      const raw = st.getItem(SESSION_KEY)
      if (!raw) return
      const s = JSON.parse(raw)
      if (!s.remember) st.setItem(SESSION_KEY, JSON.stringify({ ...s, exp: Date.now() + IDLE_MS }))
    }
    const events = ['pointerdown', 'keydown', 'scroll'] as const
    events.forEach((e) => window.addEventListener(e, touch, { passive: true }))
    const timer = setInterval(() => {
      if (!readSession()) logout()
    }, 30_000)
    return () => {
      events.forEach((e) => window.removeEventListener(e, touch))
      clearInterval(timer)
    }
  }, [user, logout])

  const login = useCallback(async (username: string, password: string, remember: boolean) => {
    const u = await db.users.where('username').equals(username.trim().toLowerCase()).first()
    if (!u || !(await verifyPassword(password, u.salt, u.hash))) return 'Wrong username or password'
    if (!u.active) return 'This account is disabled. Ask the owner to enable it.'
    const s = { id: u.id, remember, exp: Date.now() + (remember ? 30 * 24 * 3600 * 1000 : IDLE_MS) }
    ;(remember ? localStorage : sessionStorage).setItem(SESSION_KEY, JSON.stringify(s))
    setUser({ id: u.id, username: u.username, fullName: u.fullName, role: u.role })
    return null
  }, [])

  const setupOwner = useCallback(
    async (p: { business: string; fullName: string; username: string; password: string }) => {
      await createUser({ username: p.username, fullName: p.fullName, password: p.password, role: 'owner' })
      await setSetting('business', { name: p.business.trim(), owner: p.fullName.trim() })
      setNeedsSetup(false)
      await login(p.username, p.password, false)
    },
    [login],
  )

  return (
    <Ctx.Provider value={{ user, loading, needsSetup, login, logout, setupOwner, isOwner: user?.role === 'owner' }}>
      {children}
    </Ctx.Provider>
  )
}
