// Tiny hash router: #/member/abc?x=1 — works on any static host without server rules.
import { signal } from '@preact/signals'

export type Route = { path: string; parts: string[]; query: URLSearchParams }

function read(): Route {
  const h = location.hash.replace(/^#/, '') || '/home'
  const [p, qs] = h.split('?')
  const path = p.startsWith('/') ? p : '/' + p
  return { path, parts: path.split('/').filter(Boolean).map(decodeURIComponent), query: new URLSearchParams(qs ?? '') }
}

export const route = signal<Route>(read())
let depth = Number(sessionStorage.getItem('rf_depth') || '0')

window.addEventListener('hashchange', () => { route.value = read(); window.scrollTo(0, 0) })

export function navigate(to: string, replace = false) {
  const target = '#' + to
  if (replace) { location.replace(target); return }
  depth++
  sessionStorage.setItem('rf_depth', String(depth))
  location.hash = to
}

/** Back like the phone's back button; goes Home when there is no history inside the app. */
export function back() {
  if (depth > 0) { depth--; sessionStorage.setItem('rf_depth', String(depth)); history.back() }
  else navigate('/home', true)
}

/** Switch bottom tab: Home resets the stack. */
export function switchTab(to: string) {
  depth = to === '/home' ? 0 : 1
  sessionStorage.setItem('rf_depth', String(depth))
  location.replace('#' + to)
}

export const R = {
  home: '/home', fajr: '/fajr', board: '/board', ilm: '/ilm', idarah: '/idarah',
  majalis: '/majalis', ilanat: '/ilanat', profile: '/profile', prayer: '/prayer', quran: '/quran',
  quranIndex: '/quran-index', family: '/family', members: '/members', ilmForm: '/ilm-form', ilanForm: '/ilan-form',
  usrah: '/usrah', campaignForm: '/campaign-form', campaigns: '/campaigns', register: '/register', fajrSheet: '/fajr-sheet',
  access: '/access', quizForm: '/quiz-form', fixes: '/fixes',
  quranRead: (page: number) => `/quran-read/${page}`,
  majlis: (id: string) => `/majlis/${id}`,
  majlisForm: (id?: string) => (id ? `/majlis-form/${id}` : '/majlis-form'),
  majlisHudur: (id: string) => `/majlis-hudur/${id}`,
  member: (id: string) => `/member/${id}`,
  memberForm: (id?: string) => (id ? `/member-form/${id}` : '/member-form'),
  faceEnroll: (id: string) => `/face-enroll/${id}`,
  limits: (id: string) => `/limits/${id}`,
  fajrLive: (day: string) => `/fajr-live/${day}`,
  campaignBoard: (id: string) => `/campaign-board/${id}`,
  quiz: (id: string) => `/quiz/${id}`,
  quizResults: (id: string) => `/quiz-results/${id}`,
  activity: (member?: string) => (member ? `/activity?member=${member}` : '/activity'),
}
