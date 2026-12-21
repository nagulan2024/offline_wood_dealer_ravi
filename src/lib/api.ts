// Talks to the Node.js server. The session token is kept in sessionStorage, or localStorage with "keep me signed in".
const KEY = 'wd-token'

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

// Storage can be blocked (for example inside a sandboxed frame): then the token lives in memory.
let memToken: string | null = null
export const getToken = () => {
  try {
    return sessionStorage.getItem(KEY) || localStorage.getItem(KEY) || memToken
  } catch {
    return memToken
  }
}
export function setToken(token: string | null, remember = false) {
  memToken = token
  try {
    sessionStorage.removeItem(KEY)
    localStorage.removeItem(KEY)
    if (token) (remember ? localStorage : sessionStorage).setItem(KEY, token)
  } catch {
    // memory only
  }
}

/** The online demo (npm run build:demo) has no server: its answers come from sample data in the browser. */
export const DEMO = !!import.meta.env.VITE_DEMO
export const DEMO_EMPTY = DEMO && !!import.meta.env.VITE_DEMO_EMPTY

let onUnauthorized: () => void = () => {}
export const setUnauthorizedHandler = (fn: () => void) => (onUnauthorized = fn)

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  if (DEMO) {
    try {
      const { demoApi } = await import('../demo/api')
      return await demoApi<T>(path, opts)
    } catch (e) {
      throw new ApiError((e as { status?: number }).status || 400, (e as Error).message)
    }
  }
  const token = getToken()
  let res: Response
  try {
    res = await fetch(`./api${path}`, {
      method: opts.method || (opts.body !== undefined ? 'POST' : 'GET'),
      headers: { ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    })
  } catch {
    throw new ApiError(0, 'Cannot reach the Wood Dealer server. Make sure it is running on the main computer.')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    if (res.status === 401 && token) onUnauthorized()
    throw new ApiError(res.status, data.error || `Request failed (${res.status})`)
  }
  return data as T
}
