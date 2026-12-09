import { lang, locale, t } from '../i18n'

/** yyyy-mm-dd of a date in the phone's own time zone (like LocalDate.now()). */
export function isoDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
/** "2026-12-09" → local Date at midnight. */
export function parseDay(s: string): Date {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, d)
}
export function addDays(d: Date, n: number): Date { const x = new Date(d); x.setDate(x.getDate() + n); return x }
export const parseTs = (s: string) => new Date(s)
const valid = (d: Date) => !isNaN(d.getTime())
const fmt = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale(), o).format(d)
const asDate = (s: string) => (s.length <= 10 ? parseDay(s) : new Date(s))

/** h:mm a */
export function fmtTimeD(d: Date): string {
  return fmt(d, { hour: 'numeric', minute: '2-digit', hour12: true })
}
export function fmtTime(s?: string | null): string {
  if (!s) return ''
  const d = new Date(s)
  return valid(d) ? fmtTimeD(d) : ''
}
/** EEE, d MMM yyyy · h:mm a */
export function fmtDateTime(s?: string | null): string {
  if (!s) return ''
  const d = new Date(s)
  return valid(d) ? `${fmt(d, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })} · ${fmtTimeD(d)}` : s
}
/** d MMM yyyy */
export function fmtDate(s?: string | null): string {
  if (!s) return ''
  const d = asDate(s)
  return valid(d) ? fmt(d, { day: 'numeric', month: 'short', year: 'numeric' }) : s
}
/** Custom pieces, e.g. { weekday: 'short', day: 'numeric', month: 'short' } */
export function fmtD(s: string | Date, o: Intl.DateTimeFormatOptions): string {
  const d = typeof s === 'string' ? asDate(s) : s
  return valid(d) ? fmt(d, o) : String(s)
}

/** "2h 05m" / "35m" from milliseconds. */
export function fmtDur(ms: number): string {
  const mins = Math.max(0, Math.floor(ms / 60000))
  return mins >= 60 ? t('dur_hm', Math.floor(mins / 60), mins % 60) : t('dur_m', mins)
}

/** First day of this month, local midnight. */
export function monthStart(): Date { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1) }

export const isBn = () => lang.value === 'bn'
