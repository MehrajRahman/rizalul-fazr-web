// All database calls — the same ones the Android app makes (Repo.kt). Security is enforced by the
// database (row level security + functions), so the web app has exactly the same rights as the phone app.
import { createClient } from '@supabase/supabase-js'
import type * as M from './models'
import { QURAN_PAGES } from './models'
import { isoDay } from '../lib/time'

const URL_ = import.meta.env.VITE_SUPABASE_URL as string | undefined
const KEY = import.meta.env.VITE_SUPABASE_KEY as string | undefined
export const configured = !!URL_ && !!KEY

export const supa = createClient(URL_ || 'http://localhost', KEY || 'missing', {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'rf_auth' },
})

type Res<T> = { data: T | null; error: { message: string; details?: string | null; hint?: string | null } | null }

/** Throws on a database error (message includes details, e.g. DUPLICATE_FACE:7:Name). */
async function q<T>(p: PromiseLike<Res<unknown>>): Promise<T> {
  const { data, error } = await p
  if (error) throw new Error([error.message, error.details, error.hint].filter(Boolean).join(' — '))
  return data as T
}
const rpc = <T>(fn: string, args?: Record<string, unknown>) => q<T>(supa.rpc(fn, args) as unknown as PromiseLike<Res<T>>)
const blank = (s?: string | null) => (s == null || s.trim() === '' ? null : s.trim())

let uid: string | null = null
supa.auth.onAuthStateChange((_e, s) => { uid = s?.user?.id ?? null })
export const myId = () => uid
function me(): string { if (!uid) throw new Error('Not signed in'); return uid }
export function setUid(id: string | null) { uid = id }

// ---------- Auth ----------
export async function signIn(email: string, password: string) {
  await q(supa.auth.signInWithPassword({ email: email.trim(), password }) as unknown as PromiseLike<Res<unknown>>)
}
export async function signUp(name: string, email: string, password: string) {
  await q(supa.auth.signUp({
    email: email.trim(), password,
    options: { data: { full_name: name.trim() }, emailRedirectTo: location.origin + location.pathname },
  }) as unknown as PromiseLike<Res<unknown>>)
}
export const signOut = () => supa.auth.signOut()

// ---------- Profiles ----------
export const profile = (id: string) =>
  q<M.Profile | null>(supa.from('profiles').select('*').eq('id', id).maybeSingle())
export const myProfile = () => profile(me())

export async function updateMyProfile(name: string, phone: string, usrahId: string | null, interests: string) {
  await q(supa.from('profiles').update({ full_name: name.trim(), phone: blank(phone), usrah_id: usrahId, interests: blank(interests) }).eq('id', me()))
}
export async function setActive(memberId: string, active: boolean) {
  await q(supa.from('profiles').update({ is_active: active }).eq('id', memberId))
}
export const memberSummary = () =>
  q<M.MemberSummary[]>(supa.from('member_summary').select('*').order('full_name', { ascending: true }))
export const participants = async () => (await memberSummary()).filter(m => m.is_participant && m.is_active)

// ---------- Usrah ----------
export const usrahList = () => q<M.Usrah[]>(supa.from('usrah').select('*').order('name', { ascending: true }))
export async function addUsrah(name: string, nameBn: string, area: string) {
  await q(supa.from('usrah').insert({ name: name.trim(), name_bn: blank(nameBn), area: blank(area) }))
}
export async function deleteUsrah(id: string) { await q(supa.from('usrah').delete().eq('id', id)) }

// ---------- Majalis (programs) ----------
/** Upcoming = started within the last 6 hours or later (so a running program stays visible). */
export function majalis(upcoming: boolean, limit = 100) {
  const pivot = new Date(Date.now() - 6 * 3600_000).toISOString()
  let b = supa.from('majalis').select('*')
  b = upcoming ? b.gte('starts_at', pivot) : b.lt('starts_at', pivot)
  return q<M.Majlis[]>(b.order('starts_at', { ascending: upcoming }).limit(limit))
}
export const majlis = (id: string) => q<M.Majlis>(supa.from('majalis').select('*').eq('id', id).single())
export async function saveMajlis(id: string | null, input: Omit<M.Majlis, 'id'>): Promise<string> {
  if (id == null) {
    const row = await q<M.Majlis>(supa.from('majalis').insert({ ...input, created_by: uid }).select().single())
    return row.id
  }
  await q(supa.from('majalis').update(input).eq('id', id))
  return id
}
export async function deleteMajlis(id: string) { await q(supa.from('majalis').delete().eq('id', id)) }
export async function majalisCountSince(since: Date) {
  const rows = await q<{ id: string }[]>(supa.from('majalis').select('id').gte('starts_at', since.toISOString()).lte('starts_at', new Date().toISOString()))
  return rows.length
}

// ---------- Tasjil (registration for a program) ----------
export async function myTasjil(): Promise<Set<string>> {
  const rows = await q<M.Tasjil[]>(supa.from('tasjil').select('majlis_id,member_id').eq('member_id', me()))
  return new Set(rows.map(r => r.majlis_id))
}
export const tasjilFor = (majlisId: string) => q<M.Tasjil[]>(supa.from('tasjil').select('majlis_id,member_id').eq('majlis_id', majlisId))
export async function register(majlisId: string) { await q(supa.from('tasjil').insert({ majlis_id: majlisId, member_id: me() })) }
export async function unregister(majlisId: string) { await q(supa.from('tasjil').delete().eq('majlis_id', majlisId).eq('member_id', me())) }

// ---------- Hudur (program attendance) ----------
export const hudurFor = (majlisId: string) =>
  q<M.Hudur[]>(supa.from('hudur').select('majlis_id,member_id,status,method,marked_at').eq('majlis_id', majlisId))
export const hudurHistory = (memberId = me()) =>
  q<M.Hudur[]>(supa.from('hudur').select('majlis_id,member_id,status,method,marked_at,majalis(title,kind,starts_at)')
    .eq('member_id', memberId).order('marked_at', { ascending: false }).limit(200))
export async function setHudur(majlisId: string, memberId: string, status: string) {
  await q(supa.from('hudur').upsert({ majlis_id: majlisId, member_id: memberId, status, method: 'manual', marked_by: uid }, { onConflict: 'majlis_id,member_id' }))
}
export async function clearHudur(majlisId: string, memberId: string) {
  await q(supa.from('hudur').delete().eq('majlis_id', majlisId).eq('member_id', memberId))
}

// ---------- I'lanat (notices) ----------
export const ilanat = (limit = 50) =>
  q<M.Ilan[]>(supa.from('ilanat').select('*').order('pinned', { ascending: false }).order('created_at', { ascending: false }).limit(limit))
export async function addIlan(title: string, body: string, pinned: boolean) {
  await q(supa.from('ilanat').insert({ title: title.trim(), body: body.trim(), pinned, created_by: uid }))
}
export async function deleteIlan(id: string) { await q(supa.from('ilanat').delete().eq('id', id)) }

// ---------- 'Ilm (learning) ----------
export function ilm(kind: string | null) {
  let b = supa.from('ilm').select('*')
  if (kind) b = b.eq('kind', kind)
  return q<M.Ilm[]>(b.lte('publish_on', isoDay(new Date())).order('publish_on', { ascending: false }).order('created_at', { ascending: false }).limit(100))
}
export const ilmOfDay = async (kind: string) => (await ilm(kind))[0] ?? null
export async function addIlm(kind: string, title: string, arabic: string, en: string, bn: string, reference: string, publishOn: string) {
  await q(supa.from('ilm').insert({
    kind, title: title.trim(), arabic_text: blank(arabic), text_en: blank(en), text_bn: blank(bn),
    reference: blank(reference), publish_on: publishOn, created_by: uid,
  }))
}
export async function deleteIlm(id: string) { await q(supa.from('ilm').delete().eq('id', id)) }

// ---------- Fajr ----------
export const localToday = () => rpc<string>('local_today')
export const fajrStats = (memberId: string | null = null) => rpc<M.FajrStats>('fajr_stats', { p_member: memberId })
export const fajrOn = (day: string) => q<M.FajrRow[]>(supa.from('fajr').select('member_id,day,method').eq('day', day))
/** Every attendance mark from [day] on (organizers). Read in pages: the server returns at most 1000 rows at a time. */
export async function fajrSince(day: string): Promise<{ member_id: string; day: string }[]> {
  const all: { member_id: string; day: string }[] = [], size = 1000
  for (;;) {
    const rows = await q<{ member_id: string; day: string }[]>(supa.from('fajr').select('member_id,day').gte('day', day)
      .order('day', { ascending: true }).order('member_id', { ascending: true }).range(all.length, all.length + size - 1))
    all.push(...rows)
    if (rows.length < size) return all
  }
}
export async function setFajr(memberId: string, day: string, present: boolean, method = 'manual') {
  if (present) {
    await q(supa.from('fajr').upsert({ member_id: memberId, day, method, marked_by: uid }, { onConflict: 'member_id,day' }))
  } else {
    await q(supa.from('fajr').delete().eq('member_id', memberId).eq('day', day))
  }
}
/** The tiny photo of a manual mark I just made (016). Kept 24 hours. */
export const savePhoto = (memberId: string, day: string, image: string) =>
  rpc<void>('fajr_photo_save', { p_member: memberId, p_day: day, p_image: image })
/** Photos of [day] younger than 24 hours, for special organizers + super admin. Empty before 016. */
export async function fajrPhotos(day: string): Promise<Map<string, string>> {
  try { return new Map((await rpc<{ member_id: string; image: string }[]>('fajr_photo_list', { p_day: day })).map(p => [p.member_id, p.image])) }
  catch { return new Map() }
}
/** Who may not mark whom (015). Super admin: all; others: only their own. Empty before 015. */
export async function markBlocks(): Promise<M.MarkBlock[]> {
  try { return await rpc<M.MarkBlock[]>('mark_block_list') } catch { return [] }
}
export const setMarkBlock = (organizerId: string, memberId: string, blocked: boolean) =>
  rpc<void>('set_mark_block', { p_organizer: organizerId, p_member: memberId, p_blocked: blocked })
export async function fajrMarks(day: string): Promise<M.FajrMark[]> {
  try { return await rpc<M.FajrMark[]>('fajr_marks', { p_day: day }) }
  catch { return (await fajrOn(day)).map(r => ({ member_id: r.member_id, day, method: r.method })) }   // before 008
}
export const fajrHistory = (memberId: string, days = 60) => rpc<M.FajrHistoryRow[]>('fajr_history', { p_member: memberId, p_days: days })
export const fajrDays = (days = 14) => rpc<M.FajrDay[]>('fajr_day_list', { p_days: days })
export const fajrWindow = async (day: string) => (await rpc<M.FajrWindow[]>('fajr_window', { p_day: day }))[0]
/** Until when the super admin can still mark [day] after closing (midnight, same day only). Null for everyone else. */
export async function fajrLateUntil(day: string): Promise<string | null> {
  try { return await rpc<string | null>('fajr_late_until', { p_day: day }) } catch { return null }   // before 012
}
/** Correction requests: all waiting ones (day null) or everything for one day. Empty before 014. */
export async function fajrFixList(day: string | null = null): Promise<M.FajrFix[]> {
  try { return await rpc<M.FajrFix[]>('fajr_fix_list', { p_day: day }) } catch { return [] }
}
export const requestFix = (memberId: string, day: string, present: boolean, note: string) =>
  rpc<string>('fajr_fix_request', { p_member: memberId, p_day: day, p_present: present, p_note: note.trim() || null })
export const decideFix = (id: string, approve: boolean) => rpc<void>('fajr_fix_decide', { p_id: id, p_approve: approve })
export const cancelFix = (id: string) => rpc<void>('fajr_fix_cancel', { p_id: id })
/** Days of the current challenge a special organizer / super admin may correct. Null for others (and before 013). */
export async function fajrFixRange(): Promise<{ from_day: string; to_day: string } | null> {
  try { return (await rpc<{ from_day: string; to_day: string }[]>('fajr_fix_range'))[0] ?? null } catch { return null }
}

// ---------- Campaigns ----------
export const campaigns = () => q<M.Campaign[]>(supa.from('campaigns').select('*').order('start_date', { ascending: false }))
export const campaign = (id: string) => q<M.Campaign>(supa.from('campaigns').select('*').eq('id', id).single())
export const campaignBoard = (id: string) => rpc<M.BoardRow[]>('campaign_board', { p_campaign: id })
export async function addCampaign(c: {
  title: string; description: string; target: number; start: string; end: string | null; prize: string; maxAge: number | null; milestones: number[]
}) {
  await q(supa.from('campaigns').insert({
    max_age: c.maxAge, milestones: [...c.milestones].sort((a, b) => a - b), title: c.title.trim(),
    description: blank(c.description), target_days: c.target, start_date: c.start, end_date: c.end, prize: blank(c.prize), created_by: uid,
  }))
}
export async function deleteCampaign(id: string) { await q(supa.from('campaigns').delete().eq('id', id)) }
export async function setAwardGiven(campaignId: string, memberId: string, milestone: number, given: boolean) {
  if (given) {
    await q(supa.from('campaign_awards').upsert({ campaign_id: campaignId, member_id: memberId, milestone, given_by: uid }, { onConflict: 'campaign_id,member_id,milestone' }))
  } else {
    await q(supa.from('campaign_awards').delete().eq('campaign_id', campaignId).eq('member_id', memberId).eq('milestone', milestone))
  }
}

// ---------- Quizzes ----------
export const quizzes = () => q<M.Quiz[]>(supa.from('quizzes').select('*').order('created_at', { ascending: false }))
export const quiz = (id: string) => q<M.Quiz>(supa.from('quizzes').select('*').eq('id', id).single())
export async function myQuizScores(): Promise<Map<string, M.QuizAttempt>> {
  const rows = await q<M.QuizAttempt[]>(supa.from('quiz_attempts').select('quiz_id,member_id,score,total,submitted_at').eq('member_id', me()))
  return new Map(rows.map(r => [r.quiz_id, r]))
}
export const quizQuestions = (id: string) => rpc<M.QuizQuestion[]>('quiz_questions_for', { p_quiz: id })
export const quizResult = (id: string) => rpc<M.QuizResult | null>('quiz_result', { p_quiz: id })
export const submitQuiz = (id: string, answers: number[]) => rpc<M.QuizResult>('submit_quiz', { p_quiz: id, p_answers: answers })
export const quizAttempts = (id: string) =>
  q<M.QuizAttempt[]>(supa.from('quiz_attempts').select('quiz_id,member_id,score,total,submitted_at,profiles(full_name)').eq('quiz_id', id).order('score', { ascending: false }))
export async function createQuiz(title: string, description: string, questions: [string, string[], number][]) {
  const z = await q<M.Quiz>(supa.from('quizzes').insert({ title: title.trim(), description: blank(description), created_by: uid }).select().single())
  await q(supa.from('quiz_questions').insert(questions.map(([text, options, correct], i) => ({
    quiz_id: z.id, position: i, question: text.trim(), options, correct_index: correct,
  }))))
}
export async function deleteQuiz(id: string) { await q(supa.from('quizzes').delete().eq('id', id)) }

// ---------- Quran reading (private to each member) ----------
export const quranStats = () => rpc<M.QuranStats>('quran_stats')
export const quranDays = (since: string) =>
  q<M.QuranDay[]>(supa.from('quran_daily').select('member_id,day,pages').eq('member_id', me()).gte('day', since).order('day', { ascending: true }))
export async function setQuranPages(day: string, pages: number) {
  await q(supa.from('quran_daily').upsert({
    member_id: me(), day, pages: Math.min(Math.max(pages, 0), QURAN_PAGES), updated_at: new Date().toISOString(),
  }, { onConflict: 'member_id,day' }))
}
export async function setQuranGoal(goal: number) {
  await q(supa.from('profiles').update({ quran_daily_goal: Math.min(Math.max(goal, 1), QURAN_PAGES) }).eq('id', me()))
}

// ---------- Members created by organizers ----------
export async function saveMember(id: string | null, input: M.MemberInput): Promise<string> {
  if (id == null) {
    const row = await q<{ id: string }>(supa.from('profiles').insert({ ...input, created_by: uid }).select('id').single())
    return row.id
  }
  await q(supa.from('profiles').update(input).eq('id', id))
  return id
}
export async function deleteMember(id: string) { await q(supa.from('profiles').delete().eq('id', id)) }

// ---------- Faces (organizers only) ----------
/** Version of the face code (older codes are ignored) — same as the phone apps. */
export const FACE_MODEL = 2
export const allFaces = () => q<M.FaceRow[]>(supa.from('member_faces').select('id,member_id,embedding').eq('model', FACE_MODEL))
export const facesOf = (memberId: string) =>
  q<M.FaceRow[]>(supa.from('member_faces').select('id,member_id,embedding').eq('member_id', memberId).eq('model', FACE_MODEL))
export async function addFace(memberId: string, embedding: Float32Array, source = 'enroll') {
  await q(supa.from('member_faces').insert({ member_id: memberId, source, model: FACE_MODEL, embedding: Array.from(embedding), created_by: uid }))
}
const facesJson = (faces: Float32Array[]) => faces.map(f => Array.from(f))
/** The database refuses a face that matches an already registered participant (DUPLICATE_FACE). */
export const registerParticipant = (input: M.ParticipantInput, faces: Float32Array[]) =>
  rpc<M.RegisterResult>('register_participant', { p: input, p_faces: facesJson(faces) })
export async function replaceFaces(memberId: string, faces: Float32Array[]) {
  await rpc('replace_faces', { p_member: memberId, p_faces: facesJson(faces) })
}

// ---------- Leaderboard, family codes, dashboard ----------
export const leaderboard = () => rpc<M.LeaderRow[]>('leaderboard')
export const statusByCode = (code: string) => rpc<M.FamilyStatus | null>('status_by_code', { p_code: code.trim().toUpperCase() })
export const dashboard = () => rpc<M.Dashboard>('campaign_dashboard')

/** Super admin only. Throws LAST_SUPER when removing the last super admin. */
export async function setAccess(memberId: string, level: string) { await rpc('set_access', { p_member: memberId, p_access: level }) }

/** Activity log (special organizers and super admin). */
export function auditLog(actions: string[] | null, memberId: string | null, limit = 300) {
  let b = supa.from('audit_log').select('*')
  if (actions) b = b.in('action', actions)
  if (memberId) b = b.eq('member_id', memberId)
  return q<M.AuditRow[]>(b.order('at', { ascending: false }).limit(limit))
}
