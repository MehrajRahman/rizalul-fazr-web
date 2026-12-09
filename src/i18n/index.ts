import { signal } from '@preact/signals'
import { BN as BN_APP, EN as EN_APP } from './strings.gen'
import { WEB_BN, WEB_EN } from './web'

const EN = { ...EN_APP, ...WEB_EN }
const BN: Partial<Record<keyof typeof EN, string>> = { ...BN_APP, ...WEB_BN }
export type Key = keyof typeof EN
export type Lang = 'en' | 'bn'

const saved = localStorage.getItem('rf_lang')
export const lang = signal<Lang>(saved === 'bn' || saved === 'en' ? saved : navigator.language.startsWith('bn') ? 'bn' : 'en')

export function setLang(l: Lang) {
  lang.value = l
  localStorage.setItem('rf_lang', l)
  document.documentElement.lang = l
}
document.documentElement.lang = lang.value

/** Locale for dates and numbers. Bangla shows Bangla digits, like the Android app. */
export const locale = () => (lang.value === 'bn' ? 'bn-BD' : 'en-GB')

export function num(n: number): string {
  return lang.value === 'bn' ? n.toLocaleString('bn-BD', { useGrouping: false }) : String(n)
}

/** Text in the current language; {1}, {2}… are replaced by the arguments (numbers get local digits). */
export function t(key: Key, ...args: (string | number)[]): string {
  const s = (lang.value === 'bn' ? BN[key] : undefined) ?? EN[key] ?? key
  if (args.length === 0) return s
  return s.replace(/\{(\d+)\}/g, (_, i) => {
    const a = args[Number(i) - 1]
    return a === undefined ? '' : typeof a === 'number' ? num(a) : a
  })
}
