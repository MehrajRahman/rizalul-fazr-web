import { useState } from 'preact/hooks'
import { t, type Key } from '../i18n'
import * as Repo from '../data/repo'
import { ACCESS_ALL, levelOf, memberNoLabel, type AuditRow, type MemberSummary } from '../data/models'
import { profile, refresh } from '../data/store'
import { errorText, toast, useRemote } from '../lib/hooks'
import { fmtD, fmtTime } from '../lib/time'
import { Chip, ChipRow, Dialog, EmptyBox, Field, Pill, RemoteContent, Screen, SectionTitle } from '../ui/components'
import * as I from '../ui/icons'
import { Icon } from '../ui/icons'

export const accessLabel = (level?: string | null): string =>
  t(level === 'super' ? 'access_super' : level === 'special' ? 'access_special' : level === 'organizer' ? 'access_organizer' : 'access_member')
export const accessHelp = (level: string): string =>
  t(level === 'super' ? 'access_super_help' : level === 'special' ? 'access_special_help' : level === 'organizer' ? 'access_organizer_help' : 'access_member_help')
export const accessColor = (level: string): string =>
  level === 'super' ? 'var(--error)' : level === 'special' ? 'var(--secondary)' : level === 'organizer' ? 'var(--primary)' : 'var(--outline)'

const LEVELS_DESC = [...ACCESS_ALL].reverse()

/** Pick an access level. Used here and on a member's page. */
export function AccessDialog({ name, current, onPick, onDismiss }: { name: string; current: string; onPick: (l: string) => void; onDismiss: () => void }) {
  const [chosen, setChosen] = useState(current)
  return (
    <Dialog title={t('change_access_for', name)} icon={<Icon path={I.AdminPanelSettings} />} onClose={onDismiss} actions={<>
      <button class="btn text" onClick={onDismiss}>{t('cancel')}</button>
      <button class="btn text" disabled={chosen === current} onClick={() => onPick(chosen)}>{t('save')}</button>
    </>}>
      <div class="col">
        {LEVELS_DESC.map(level => (
          <label class="row center gap8" style={{ padding: '6px 0', cursor: 'pointer' }}>
            <input type="radio" class="radio" name="access" checked={chosen === level} onChange={() => setChosen(level)} />
            <div class="grow col">
              <span class="semibold" style={{ color: accessColor(level) }}>{accessLabel(level)}</span>
              <span class="body-s muted">{accessHelp(level)}</span>
            </div>
          </label>
        ))}
      </div>
    </Dialog>
  )
}

/** Saves a new level; shows the "last super admin" message when the database refuses. */
export async function saveAccess(memberId: string, level: string, after: () => void) {
  try {
    await Repo.setAccess(memberId, level)
    toast(t('saved'))
    after()
    if (memberId === profile.value?.id) refresh()
  } catch (e) {
    toast(String((e as Error)?.message).includes('LAST_SUPER') ? t('last_super') : errorText(e))
  }
}

// =====================================================================
// Super admin: who has which access
// =====================================================================
export function AccessScreen() {
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<MemberSummary | null>(null)
  const data = useRemote(async () => (await Repo.memberSummary()).filter(m => m.has_account))
  const myId = profile.value?.id
  return (
    <Screen title={t('access_roles')}>
      <div class="body-s muted">{t('access_roles_help')}</div>
      <Field value={query} onInput={setQuery} placeholder={t('search_accounts')} />
      <RemoteContent remote={data}>{accounts => {
        const q = query.trim().toLowerCase()
        return <>{LEVELS_DESC.map(level => {
          const people = accounts.filter(m => levelOf(m) === level)
            .filter(m => !q || m.full_name.toLowerCase().includes(q) || (m.email ?? '').toLowerCase().includes(q) || (m.phone ?? '').includes(q))
          if (level === 'member' && !q) return (
            <div>
              <SectionTitle text={`${accessLabel(level)} · ${people.length}`} />
              <div class="body-s muted">{t('search_to_promote')}</div>
            </div>
          )
          return (
            <div class="col gap8">
              <SectionTitle text={`${accessLabel(level)} · ${people.length}`} />
              <div class="body-s muted">{accessHelp(level)}</div>
              {people.length === 0 && <div style={{ color: 'var(--outline)' }}>—</div>}
              {people.map(m => (
                <button class="card clickable" onClick={() => setEditing(m)} key={m.id}>
                  <div class="row center gap8">
                    <div class="grow col" style={{ textAlign: 'start' }}>
                      <span class="semibold clamp2">{m.full_name}{m.id === myId ? ` (${t('you')})` : ''}</span>
                      <span class="body-s muted">{[m.email, m.phone].filter(Boolean).join(' · ') || ' '}</span>
                    </div>
                    <Pill text={accessLabel(levelOf(m))} color={accessColor(levelOf(m))} />
                  </div>
                </button>
              ))}
            </div>
          )
        })}</>
      }}</RemoteContent>
      {editing && (
        <AccessDialog name={editing.full_name} current={levelOf(editing)} onDismiss={() => setEditing(null)}
          onPick={level => { const m = editing; setEditing(null); saveAccess(m.id, level, data.reload) }} />
      )}
    </Screen>
  )
}

// =====================================================================
// Activity log: every attendance mark / unmark, registration, face retake, access change
// =====================================================================
const FILTERS: [Key, string[] | null][] = [
  ['all', null],
  ['log_attendance', ['fajr_mark', 'fajr_unmark']],
  ['log_corrections', ['fix_request', 'fix_approve', 'fix_reject', 'fix_cancel']],
  ['log_registrations', ['register', 'face_replace', 'participant_delete']],
  ['log_access_filter', ['access_change']],
]

export function ActivityLogScreen({ memberId }: { memberId: string | null }) {
  const [filter, setFilter] = useState(0)
  const data = useRemote(() => Repo.auditLog(FILTERS[filter][1], memberId), [filter, memberId])
  return (
    <Screen title={t('activity_log')}>
      <ChipRow>{FILTERS.map(([label], i) => <Chip selected={filter === i} onClick={() => setFilter(i)}>{t(label)}</Chip>)}</ChipRow>
      <RemoteContent remote={data}>{rows => {
        if (rows.length === 0) return <EmptyBox text={t('log_empty')} />
        const groups: { day: string; list: AuditRow[] }[] = []
        for (const r of rows) {
          const day = new Date(r.at).toDateString()
          const g = groups[groups.length - 1]
          if (g && g.day === day) g.list.push(r); else groups.push({ day, list: [r] })
        }
        return <>{groups.map(g => (
          <div class="col gap6">
            <div class="label-l secondary" style={{ marginTop: 8 }}>{fmtD(new Date(g.list[0].at), { weekday: 'long', day: 'numeric', month: 'short' })}</div>
            {g.list.map(r => <LogRow r={r} key={r.id} />)}
          </div>
        ))}</>
      }}</RemoteContent>
    </Screen>
  )
}

function LogRow({ r }: { r: AuditRow }) {
  const who = r.actor_name ?? '—'
  const no = memberNoLabel(r.member_no)
  const whom = [r.member_name, no && `(${no})`].filter(Boolean).join(' ') || '—'
  const day = r.day ? fmtD(r.day, { day: 'numeric', month: 'short' }) : ''
  const d = (k: string) => (r.detail?.[k] == null ? null : String(r.detail[k]))
  let icon = I.CheckCircle, color = 'var(--outline)', text = `${r.action}: ${who} → ${whom}`
  switch (r.action) {
    case 'fajr_mark': icon = I.CheckCircle; color = 'var(--primary)'
      text = t('log_fajr_mark', who, whom, day) + (d('method') === 'face' ? ' · ' + t('method_face') : ''); break
    case 'fajr_unmark': icon = I.RemoveCircleOutline; color = 'var(--error)'; text = t('log_fajr_unmark', who, whom, day); break
    case 'fix_request': case 'fix_approve': case 'fix_reject': case 'fix_cancel': {
      const what = t(r.detail?.present === false ? 'log_fix_unmark' : 'log_fix_mark')
      icon = r.action === 'fix_reject' || r.action === 'fix_cancel' ? I.Cancel : I.Edit
      color = r.action === 'fix_reject' || r.action === 'fix_cancel' ? 'var(--error)' : 'var(--fix)'
      text = t(('log_' + r.action) as Key, who, what, whom, day, d('requested_by') ?? '—'); break
    }
    case 'register': icon = I.PersonAdd; color = 'var(--primary)'; text = t('log_register', who, whom); break
    case 'face_replace': icon = I.Face; color = 'var(--secondary)'; text = t('log_face_replace', who, whom); break
    case 'participant_delete': icon = I.Delete; color = 'var(--error)'; text = t('log_delete', who, whom); break
    case 'access_change': icon = I.AdminPanelSettings; color = 'var(--tertiary)'
      text = t('log_access', who, whom, accessLabel(d('from')), accessLabel(d('to'))); break
  }
  return (
    <div class="row gap8" style={{ alignItems: 'flex-start' }}>
      <span class="row center jcenter" style={{ width: 30, height: 30, borderRadius: '50%', flex: 'none', background: `color-mix(in srgb, ${color} 12%, transparent)` }}>
        <Icon path={icon} size={18} color={color} />
      </span>
      <span class="grow body-m">{text}</span>
      <span class="label-s muted">{fmtTime(r.at)}</span>
    </div>
  )
}
