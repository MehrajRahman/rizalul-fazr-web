import { signal } from '@preact/signals'
import { useCallback, useEffect, useRef, useState } from 'preact/hooks'
import { t } from '../i18n'

export type Remote<T> = { value: T | undefined; error: string | null; loading: boolean; reload: () => void; set: (v: T) => void }

/** Loads data from Supabase; reloads when [deps] change. Like rememberRemote on Android. */
export function useRemote<T>(loader: () => Promise<T>, deps: unknown[] = []): Remote<T> {
  const [value, setValue] = useState<T | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const latest = useRef(loader)
  latest.current = loader
  const run = useRef(0)
  const reload = useCallback(() => {
    const id = ++run.current
    setLoading(true); setError(null)
    // run inside a promise so a synchronous throw (e.g. not signed in) becomes an error message
    Promise.resolve().then(() => latest.current()).then(
      v => { if (id === run.current) { setValue(() => v); setLoading(false) } },
      e => { if (id === run.current) { setError(e?.message ?? String(e)); setLoading(false) } },
    )
  }, [])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { setValue(undefined); reload() }, deps)
  return { value, error, loading, reload, set: (v: T) => setValue(() => v) }
}

// ---------- Toast (snackbar) ----------
export const toastMsg = signal<{ text: string; id: number } | null>(null)
let toastTimer: number | undefined
export function toast(text: string) {
  toastMsg.value = { text, id: Date.now() }
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => { toastMsg.value = null }, 3500)
}
export const errorText = (e: unknown) => t('error_generic', '') + ' ' + ((e as Error)?.message ?? String(e))

/** Runs an action, reporting failures through the toast (like scope.act on Android). */
export async function act(block: () => Promise<unknown>, onError?: (msg: string) => void) {
  try { await block() } catch (e) {
    const msg = errorText(e)
    if (onError) onError(msg); else toast(msg)
  }
}

/** Re-render every [ms] milliseconds and return the current time. */
export function useNow(ms = 30_000): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => { const h = setInterval(() => setNow(new Date()), ms); return () => clearInterval(h) }, [ms])
  return now
}
