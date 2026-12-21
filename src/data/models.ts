// Same shapes as the Android app's Models.kt (database column names).

export const Access = { SUPER: 'super', SPECIAL: 'special', ORGANIZER: 'organizer', MEMBER: 'member' } as const
export const ACCESS_ALL = ['member', 'organizer', 'special', 'super'] as const
export type AccessLevel = (typeof ACCESS_ALL)[number]

export const MAJLIS_KINDS = ['halaqah', 'ijtima', 'dars', 'nadwah', 'khidmah', 'mahfil'] as const
export const ILM_KINDS = ['ayah', 'hadith', 'maqalah'] as const
export const HUDUR = { HADIR: 'hadir', GHAIB: 'ghaib', MADHUR: 'madhur' } as const
export const QURAN_PAGES = 604

export type Profile = {
  id: string
  full_name: string
  phone?: string | null
  usrah_id?: string | null
  role?: string
  interests?: string | null
  joined_at?: string | null
  is_active: boolean
  user_id?: string | null
  age?: number | null
  guardian_name?: string | null
  guardian_phone?: string | null
  notes?: string | null
  face_consent?: boolean
  family_code?: string | null
  email?: string | null
  is_participant?: boolean
  member_no?: number | null
  access?: string | null
}

/** Access level (falls back to the old role until 008 is run). */
export const levelOf = (p: { access?: string | null; role?: string }): AccessLevel =>
  (p.access as AccessLevel) ?? (p.role === 'masul' ? 'organizer' : 'member')
export const isMasul = (p?: Profile | null) => !!p && levelOf(p) !== 'member'
export const isStaff = isMasul
export const canPost = (p?: Profile | null) => !!p && (levelOf(p) === 'special' || levelOf(p) === 'super')
export const isSuper = (p?: Profile | null) => !!p && levelOf(p) === 'super'
export const hasAccount = (p: { user_id?: string | null }) => p.user_id != null

/** Participant number as shown everywhere: RF-0007. */
export const memberNoLabel = (n?: number | null) => (n == null ? null : 'RF-' + String(n).padStart(4, '0'))

export type Usrah = { id: string; name: string; name_bn?: string | null; area?: string | null }
export const usrahName = (u: Usrah | undefined, lang: string) =>
  !u ? undefined : lang === 'bn' && u.name_bn ? u.name_bn : u.name

export type Majlis = {
  id: string; title: string; description?: string | null; kind: string; usrah_id?: string | null
  starts_at: string; ends_at?: string | null; location?: string | null; is_online: boolean; online_link?: string | null
}
export type Tasjil = { majlis_id: string; member_id: string }
export type Hudur = {
  majlis_id: string; member_id: string; status: string; method: string; marked_at?: string | null
  majalis?: { title: string; kind: string; starts_at: string } | null
}
export type Ilan = { id: string; title: string; body: string; pinned: boolean; created_at?: string | null }
export type Ilm = {
  id: string; kind: string; title: string; arabic_text?: string | null; text_en?: string | null
  text_bn?: string | null; reference?: string | null; publish_on?: string | null
}
export const ilmText = (i: Ilm, lang: string) =>
  lang === 'bn' ? (i.text_bn?.trim() ? i.text_bn : i.text_en) : (i.text_en?.trim() ? i.text_en : i.text_bn)

export type MemberSummary = {
  id: string; full_name: string; phone?: string | null; role?: string; usrah_id?: string | null
  usrah_name?: string | null; is_active: boolean; joined_at?: string | null
  hadir_total?: number; hadir_30d?: number; last_hadir?: string | null
  age?: number | null; guardian_name?: string | null; guardian_phone?: string | null; family_code?: string | null
  has_account?: boolean; face_count?: number; fajr_total?: number; email?: string | null
  face_consent?: boolean; is_participant?: boolean; member_no?: number | null; access?: string | null
}

export type FajrStats = { total: number; best: number; current: number; today: boolean; day: string }
export type FajrRow = { member_id: string; day: string; method: string }
export type Campaign = {
  id: string; title: string; description?: string | null; target_days: number; start_date: string
  end_date?: string | null; prize?: string | null; max_age?: number | null; milestones?: number[] | null
}
export type CampaignMe = {
  best: number; current: number; total: number; target: number; participants: number; completed: number
  milestones?: number[]; eligible?: boolean; reached?: number[]
}
export type BoardRow = {
  member_id: string; full_name?: string | null; usrah_name?: string | null; best_streak: number
  current_streak: number; total_days: number; qualified?: boolean; age?: number | null; reached?: number[]; given?: number[]
}
export type Quiz = { id: string; title: string; description?: string | null; is_published: boolean; created_at?: string | null }
export type QuizQuestion = { id: string; position: number; question: string; options: string[] }
export type QuizResult = { score: number; total: number; answers: (number | null)[]; correct: number[] }
export type QuizAttempt = {
  quiz_id: string; member_id: string; score: number; total: number; submitted_at?: string | null
  profiles?: { full_name: string } | null
}
export type QuranStats = { total: number; streak: number; goal: number; community_pages: number; community_readers: number }
export type QuranDay = { member_id: string; day: string; pages: number }
export type MemberInput = {
  full_name: string; age: number | null; phone: string | null; guardian_name: string | null
  guardian_phone: string | null; usrah_id: string | null; notes: string | null; face_consent: boolean
}
export type ParticipantInput = {
  full_name: string; age: number | null; phone: string | null; guardian_name: string | null
  guardian_phone: string | null; usrah_id: string | null; notes: string | null
}
export type FaceRow = { id: string; member_id: string; embedding: number[] }
export type FajrDay = { day: string; present: number }
export type LeaderRow = {
  rank: number; member_id: string; full_name?: string | null; usrah_name?: string | null
  streak: number; month_days: number; total: number; is_me: boolean
}
export type FamilyStatus = {
  code: string; member_no?: number | null; name: string; usrah?: string | null; today: boolean
  streak: number; month_days: number; total: number; rank?: number | null; members: number; last14?: boolean[]
  campaign?: { title: string; target: number; milestones?: number[]; current: number; best: number; end_date?: string | null } | null
}
export type FajrWindow = { day: string; opens: string; closes: string; is_open: boolean }
export type RegisterResult = { id: string; member_no: number; family_code?: string | null }
export type DashPerson = { id: string; name: string; num?: number | null; phone?: string | null; cur: number; next?: number | null }
export type Dashboard = {
  today: string; staff?: boolean
  campaign?: {
    id: string; title: string; start_date: string; end_date?: string | null; target: number; milestones?: number[]
    prize?: string | null; max_age?: number | null; status: 'upcoming' | 'running' | 'ended'; day_no: number; total_days?: number | null
  } | null
  window?: { opens?: string | null; closes?: string | null; is_open?: boolean } | null
  participants: number; present_today: number; present_yesterday: number
  trend?: FajrDay[]; milestones?: { days: number; reached: number; given: number }[]; buckets?: number[]
  top?: { name: string; usrah?: string | null; cur: number; best: number }[]
  groups?: { name: string; members: number; present: number }[]
  perfect?: number | null; at_risk?: DashPerson[]; near?: DashPerson[]
  missing_face?: number | null; missing_age?: number | null
}
export type FajrMark = {
  member_id: string; day: string; method: string; marked_at?: string | null
  marked_by?: string | null; marked_by_name?: string | null
}
/** A request to correct a past day; applied only after another special organizer approves it. */
export type FajrFix = {
  id: string; member_id: string; member_name: string; member_no?: number | null; day: string; present: boolean
  note?: string | null; status: 'pending' | 'approved' | 'rejected' | 'cancelled'
  requested_by_name?: string | null; requested_at: string; decided_by_name?: string | null; decided_at?: string | null; mine: boolean
}
export type MarkBlock = { organizer_id: string; member_id: string; member_name: string }
export type FajrHistoryRow = { day: string; method: string; marked_at?: string | null; marked_by_name?: string | null }
export type AuditRow = {
  id: number; at: string; actor_name?: string | null; action: string; member_id?: string | null
  member_name?: string | null; member_no?: number | null; day?: string | null; detail?: Record<string, unknown> | null
}

/** A registration/face error from the server, e.g. DUPLICATE_FACE:7:Abdullah Rahman. */
export type ServerCheck = { code: string; memberNo?: number; name?: string }
export function serverCheck(e: unknown): ServerCheck | null {
  const msg = e instanceof Error ? e.message : String(e ?? '')
  const m = /(DUPLICATE_FACE|DUPLICATE_PERSON):(\d*):([^"\n\\]+)/.exec(msg)
  if (m) return { code: m[1], memberNo: m[2] ? Number(m[2]) : undefined, name: m[3].trim() }
  if (msg.includes('participants_unique_person')) return { code: 'DUPLICATE_PERSON' }
  const c = ['NAME_REQUIRED', 'AGE_REQUIRED', 'GUARDIAN_REQUIRED', 'PHONE_REQUIRED', 'FACE_REQUIRED'].find(k => msg.includes(k))
  return c ? { code: c } : null
}
