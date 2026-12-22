// The signed-in member's profile and the group list for the whole app (AppViewModel on Android).
import { computed, signal } from '@preact/signals'
import { t } from '../i18n'
import type { Profile, Usrah } from './models'
import { canPost, isStaff, isSuper } from './models'
import * as Repo from './repo'

export type Session = 'loading' | 'out' | 'in'
export const session = signal<Session>('loading')
export const profile = signal<Profile | null>(null)
export const usrah = signal<Usrah[]>([])
export const loadError = signal<string | null>(null)

export const me = computed(() => profile.value)
export const staff = computed(() => isStaff(profile.value))
export const poster = computed(() => canPost(profile.value))
export const superAdmin = computed(() => isSuper(profile.value))

/** Until when I can still mark [day] after closing time. Only the super admin can; null for everyone else. */
export const lateUntil = (day: string) => (superAdmin.value ? Repo.fajrLateUntil(day) : Promise.resolve(null))

/** Participants I may not mark: myself (everyone, even the super admin) and people the super admin chose,
 *  e.g. my relatives. The database enforces it too (015, 017). */
export async function myBlocked(): Promise<Set<string>> {
  const me = profile.value?.id
  const set = new Set(superAdmin.value ? [] : (await Repo.markBlocks()).filter(b => b.organizer_id === me).map(b => b.member_id))
  if (me) set.add(me)
  return set
}
/** Why I cannot mark this person. */
export const blockedText = (memberId: string) => t(memberId === profile.value?.id ? 'limit_self' : 'limit_ask_other')

export async function refresh() {
  loadError.value = null
  try {
    usrah.value = await Repo.usrahList()
    const p = await Repo.myProfile()
    if (!p) throw new Error('Profile not found. Was supabase/schema.sql run?')
    profile.value = p
  } catch (e) {
    loadError.value = (e as Error)?.message ?? String(e)
  }
}

export function startSession() {
  Repo.supa.auth.getSession().then(({ data }) => {
    Repo.setUid(data.session?.user.id ?? null)
    session.value = data.session ? 'in' : 'out'
    if (data.session) refresh()
  })
  Repo.supa.auth.onAuthStateChange((event, s) => {
    Repo.setUid(s?.user.id ?? null)
    if (!s) { session.value = 'out'; profile.value = null; loadError.value = null; return }
    const wasIn = session.value === 'in'
    session.value = 'in'
    if (!wasIn || event === 'SIGNED_IN' || event === 'USER_UPDATED') {
      if (!wasIn || profile.value?.user_id !== s.user.id) refresh()
    }
  })
}

export async function signOut() { try { await Repo.signOut() } catch { /* offline */ } }
