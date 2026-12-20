import { useState } from 'preact/hooks'
import { lang, t } from '../i18n'
import * as Repo from '../data/repo'
import { memberNoLabel, usrahName, type Campaign, type FajrMark } from '../data/models'
import { lateUntil, poster, profile, superAdmin, usrah } from '../data/store'
import { act, toast, useNow, useRemote } from '../lib/hooks'
import { back, navigate, R } from '../lib/router'
import { addDays, fmtD, fmtDate, fmtTime, fmtTimeD, isoDay, parseDay } from '../lib/time'
import { Card, Chip, ChipRow, ConfirmDelete, Dialog, EmptyBox, Field, RemoteContent, Screen, SwitchRow } from '../ui/components'
import * as I from '../ui/icons'
import { Icon } from '../ui/icons'

// =====================================================================
// Organizers: daily attendance checklist
// =====================================================================
export function FajrSheetScreen() {
  const [selected, setSelected] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [asking, setAsking] = useState<{ id: string; name: string } | null>(null)
  const [marks, setMarks] = useState<Record<string, FajrMark>>({})
  const now = useNow(20_000)
  // the last 14 days, plus every day of the current challenge for special organizers and the super admin
  const days = useRemote(async () => {
    const [recent, fix] = await Promise.all([Repo.fajrDays(14), poster.value ? Repo.fajrFixRange() : Promise.resolve(null)])
    const all = new Set(recent.map(d => d.day))
    if (fix) for (let d = parseDay(fix.to_day); isoDay(d) >= fix.from_day; d = addDays(d, -1)) all.add(isoDay(d))
    return { list: [...all].sort().reverse(), today: recent[0]?.day ?? null, fix }
  }, [poster.value])
  const day = selected ?? days.value?.today ?? days.value?.list[0] ?? null
  const win = useRemote(() => (day ? Repo.fajrWindow(day).catch(() => null) : Promise.resolve(null)), [day])
  const late = useRemote(() => (day ? lateUntil(day) : Promise.resolve(null)), [day, superAdmin.value])
  const sheet = useRemote(async () => {
    if (!day) return []
    const [members, rows] = await Promise.all([Repo.participants(), Repo.fajrMarks(day)])
    const m: Record<string, FajrMark> = {}
    rows.forEach(r => { m[r.member_id] = r })
    setMarks(m)
    return members
  }, [day])

  const w = win.value
  const opens = w ? new Date(w.opens) : null, closes = w ? new Date(w.closes) : null
  const lateEnd = late.value ? new Date(late.value) : null
  const isLate = !!closes && !!lateEnd && now > closes && now < lateEnd      // super admin only, same day
  const windowOpen = !!opens && !!closes && now >= opens && now <= closes
  // correcting a past day (or today after closing): special organizers + super admin, current challenge only
  const fix = days.value?.fix, today = days.value?.today
  const canFix = !!fix && !!day && day >= fix.from_day && day <= fix.to_day && (day !== today || (!!closes && now > closes))
  const isOpen = windowOpen || isLate || canFix

  const toggle = (memberId: string) => {
    if (!day) return
    const before = marks[memberId], v = !before
    setMarks(m => {
      const c = { ...m }
      if (v) c[memberId] = { member_id: memberId, day, method: 'manual', marked_at: new Date().toISOString(), marked_by: profile.value?.id, marked_by_name: profile.value?.full_name }
      else delete c[memberId]
      return c
    })
    act(() => Repo.setFajr(memberId, day, v), msg => {
      setMarks(m => { const c = { ...m }; if (before) c[memberId] = before; else delete c[memberId]; return c })
      toast(msg)
    })
  }

  return (
    <Screen title={t('attendance_sheet')}>
      <RemoteContent remote={days}>{({ list }) => <>
        <ChipRow>{list.map(d => <Chip selected={d === day} onClick={() => setSelected(d)}>{fmtD(d, { weekday: 'short', day: 'numeric', month: 'short' })}</Chip>)}</ChipRow>
        {day && <>
          {opens && closes && (() => {
            const [msg, color] = windowOpen ? [t('window_open', fmtTimeD(closes)), 'var(--primary)']
              : isLate ? [t('late_open'), 'var(--secondary)']
              : canFix ? [t('fix_open'), 'var(--secondary)']
              : now < opens ? [t('window_not_yet', fmtTimeD(opens)), 'var(--secondary)']
                : [t('window_closed', fmtTimeD(closes)), 'var(--error)']
            return (
              <div class="banner" style={{ background: `color-mix(in srgb, ${color} 12%, transparent)` }}>
                <Icon path={isOpen ? I.CheckCircle : I.HourglassEmpty} color={color} />
                <div class="col">
                  <span class="semibold" style={{ color }}>{msg}</span>
                  <span class="body-s muted">{t('attendance_times', fmtTimeD(opens), fmtTimeD(closes))}</span>
                </div>
              </div>
            )
          })()}
          <button class="btn big block" disabled={!windowOpen && !isLate} onClick={() => navigate(R.fajrLive(day))}><Icon path={I.Face} />{t('start_face_attendance')}</button>
          <RemoteContent remote={sheet}>{members => {
            const q = query.trim(), ql = q.toLowerCase(), qn = /^\d+$/.test(q) ? Number(q) : null
            const shown = members
              .filter(m => !q || m.full_name.toLowerCase().includes(ql) || (memberNoLabel(m.member_no) ?? '').toLowerCase().includes(ql) || (qn != null && m.member_no === qn))
              .sort((a, b) => Number(!!marks[a.id]) - Number(!!marks[b.id]) || a.full_name.localeCompare(b.full_name))
            const present = members.filter(m => marks[m.id]).length
            return <>
              <div class="row center">
                <span class="title-m grow">{t('present_count', present, members.length)}</span>
                <span class="body-s muted">{fmtDate(day)}</span>
              </div>
              <Field value={query} onInput={setQuery} placeholder={t('search')} />
              <div class="col gap8">
                {shown.map(m => {
                  const mk = marks[m.id], checked = !!mk
                  const group = usrahName(usrah.value.find(u => u.id === m.usrah_id), lang.value)
                  return (
                    <button class={'card clickable sheet-row' + (checked ? ' checked' : '')} disabled={!isOpen} onClick={() => setAsking({ id: m.id, name: m.full_name })} key={m.id}>
                      <div class="row center gap8">
                        <div class="grow col" style={{ textAlign: 'start' }}>
                          <span class="semibold clamp2">{m.full_name}</span>
                          <span class="body-s muted">{[memberNoLabel(m.member_no), group, m.age != null ? t('age_n', m.age) : null].filter(Boolean).join(' · ') || ' '}</span>
                          {mk && <span class="label-s primary">{(mk.method === 'face' ? '◉ ' : '✓ ') + t('marked_by_at', mk.marked_by_name ?? '—', mk.marked_at ? fmtTime(mk.marked_at) : '—')}</span>}
                        </div>
                        {(m.face_count ?? 0) > 0 && <Icon path={I.Face} size={18} color="var(--outline)" />}
                        <input type="checkbox" class="checkbox" checked={checked} tabIndex={-1} readOnly />
                      </div>
                    </button>
                  )
                })}
              </div>
            </>
          }}</RemoteContent>
        </>}
      </>}</RemoteContent>
      {asking && day && (() => {
        const removing = !!marks[asking.id], d = fmtDate(day)
        return (
          <Dialog title={t(removing ? 'confirm_unmark_title' : 'confirm_mark_title')} onClose={() => setAsking(null)} actions={<>
            <button class="btn text" onClick={() => setAsking(null)}>{t('cancel')}</button>
            <button class={'btn text' + (removing ? ' danger' : '')} onClick={() => { const id = asking.id; setAsking(null); toggle(id) }}>
              {t(removing ? 'remove_mark' : 'mark_present')}
            </button>
          </>}>{t(removing ? 'confirm_unmark' : 'confirm_mark', asking.name, d)}</Dialog>
        )
      })()}
    </Screen>
  )
}

// =====================================================================
// Challenges (campaigns)
// =====================================================================
function CampaignCard({ c, onBoard, onDelete }: { c: Campaign; onBoard: () => void; onDelete: () => void }) {
  return (
    <Card>
      <div class="row center gap8">
        <Icon path={I.EmojiEvents} color="var(--secondary)" />
        <span class="title-m grow">{c.title}</span>
        <button class="icon-btn" aria-label={t('delete')} onClick={onDelete}><Icon path={I.Delete} color="var(--outline)" /></button>
      </div>
      <div class="body-s muted">
        {fmtDate(c.start_date)} – {c.end_date ? fmtDate(c.end_date) : t('no_end')}{c.max_age != null ? ' · ' + t('under_age', c.max_age) : ''}
      </div>
      {c.description?.trim() && <div class="body-m" style={{ marginTop: 6 }}>{c.description}</div>}
      {c.prize?.trim() && (
        <div class="row center gap6" style={{ marginTop: 6 }}>
          <Icon path={I.CardGiftcard} size={18} color="var(--secondary)" />
          <span class="semibold">{t('prize')}: {c.prize}</span>
        </div>
      )}
      <button class="btn tonal" style={{ marginTop: 8 }} onClick={onBoard}>{t('prize_list')}</button>
    </Card>
  )
}

export function CampaignsScreen() {
  const [deleting, setDeleting] = useState<Campaign | null>(null)
  const data = useRemote(() => Repo.campaigns())
  return (
    <Screen title={t('challenge_settings')}>
      <button class="btn block" onClick={() => navigate(R.campaignForm)}>{t('new_campaign')}</button>
      <div class="body-s muted">{t('change_dates_help')}</div>
      <RemoteContent remote={data}>{list => list.length === 0 ? <EmptyBox text={t('no_campaigns')} /> : (
        <div class="col gap12">{list.map(c => <CampaignCard c={c} key={c.id} onBoard={() => navigate(R.campaignBoard(c.id))} onDelete={() => setDeleting(c)} />)}</div>
      )}</RemoteContent>
      {deleting && <ConfirmDelete onDismiss={() => setDeleting(null)} onConfirm={() => act(async () => { await Repo.deleteCampaign(deleting.id); data.reload() })} />}
    </Screen>
  )
}

/** Next Saturday (or today if it is Saturday). */
function nextSaturday(): Date {
  let d = new Date()
  while (d.getDay() !== 6) d = addDays(d, 1)
  return d
}

export function CampaignFormScreen() {
  const [title, setTitle] = useState(t('campaign_default_title'))
  const [description, setDescription] = useState('')
  const [target, setTarget] = useState('40')
  const [milestones, setMilestones] = useState('14, 30, 40')
  const [maxAge, setMaxAge] = useState('17')
  const [prize, setPrize] = useState(t('campaign_default_prize'))
  const [start, setStart] = useState(isoDay(nextSaturday()))
  const [hasEnd, setHasEnd] = useState(true)
  const [end, setEnd] = useState(() => { const n = new Date(); return `${n.getFullYear() + (n.getMonth() >= 1 ? 1 : 0)}-01-31` })
  const [busy, setBusy] = useState(false)

  const targetNum = Number(target) || 0
  const ms = [...new Set(milestones.split(/[ ,]+/).map(Number).filter(n => Number.isInteger(n) && n > 0))].sort((a, b) => a - b)
  const longFmt: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }
  const valid = !busy && !!title.trim() && targetNum > 0 && !!start && (!hasEnd || (!!end && end >= start))

  return (
    <Screen title={t('new_campaign')}>
      <Field label={t('title')} value={title} onInput={setTitle} />
      <Field label={t('description')} value={description} onInput={setDescription} multiline={2} />
      <div class="row gap8">
        <div class="grow"><Field label={t('target_days')} value={target} inputMode="numeric" onInput={v => setTarget(v.replace(/\D/g, '').slice(0, 3))} /></div>
        <div class="grow"><Field label={t('max_age')} value={maxAge} inputMode="numeric" help={t('max_age_help')} onInput={v => setMaxAge(v.replace(/\D/g, '').slice(0, 2))} /></div>
      </div>
      <Field label={t('milestones')} value={milestones} onInput={setMilestones} help={t('milestones_help')} />
      <Field label={t('prize')} value={prize} onInput={setPrize} multiline={2} />
      <Field label={t('start_date')} type="date" value={start} onInput={setStart} />
      <SwitchRow label={t('end_date')} checked={hasEnd} onChange={setHasEnd} />
      {hasEnd && <Field type="date" value={end} onInput={setEnd} />}
      {hasEnd && targetNum > 0 && end && (
        <div class="body-s secondary">{t('last_start_day', targetNum, fmtD(addDays(parseDay(end), -(targetNum - 1)), longFmt))}</div>
      )}
      <button class="btn block" disabled={!valid} onClick={() => {
        setBusy(true)
        act(async () => {
          try {
            await Repo.addCampaign({
              title, description, target: targetNum, start, end: hasEnd ? end : null, prize,
              maxAge: Number(maxAge) || null, milestones: [...new Set([...ms, targetNum])],
            })
            toast(t('saved')); back()
          } finally { setBusy(false) }
        })
      }}>{t('save')}</button>
    </Screen>
  )
}

/** Organizer: who reached which milestone, and tick when the gift is given. */
export function CampaignBoardScreen({ id }: { id: string }) {
  const [filter, setFilter] = useState<number | null>(null)
  const [given, setGiven] = useState<Record<string, number[]>>({})
  const data = useRemote(async () => {
    const [c, rows] = await Promise.all([Repo.campaign(id), Repo.campaignBoard(id)])
    const g: Record<string, number[]> = {}
    rows.forEach(r => { g[r.member_id] = r.given ?? [] })
    setGiven(g)
    return { c, rows }
  }, [id])

  const toggle = (campaignId: string, memberId: string, m: number) => {
    const before = given[memberId] ?? [], isGiven = before.includes(m)
    setGiven(g => ({ ...g, [memberId]: isGiven ? before.filter(x => x !== m) : [...before, m] }))
    act(() => Repo.setAwardGiven(campaignId, memberId, m, !isGiven), msg => { setGiven(g => ({ ...g, [memberId]: before })); toast(msg) })
  }

  return (
    <Screen title={t('prize_list')}>
      <RemoteContent remote={data}>{({ c, rows }) => {
        const ms = [...(c.milestones ?? [])].sort((a, b) => a - b)
        const shown = rows.filter(r => filter == null || r.best_streak >= filter)
        return <>
          <div>
            <div class="title-l">{c.title}</div>
            {c.max_age != null && <div class="muted">{t('under_age', c.max_age)}</div>}
          </div>
          <ChipRow>
            <Chip selected={filter == null} onClick={() => setFilter(null)}>{t('all')} · {rows.length}</Chip>
            {ms.map(m => <Chip selected={filter === m} onClick={() => setFilter(m)}>{t('day_n', m)} · {rows.filter(r => r.best_streak >= m).length}</Chip>)}
          </ChipRow>
          {shown.length === 0 && <EmptyBox text="—" />}
          {shown.map(r => {
            const reached = ms.filter(m => r.best_streak >= m)
            return (
              <Card key={r.member_id}>
                <div class="row center gap8">
                  <div class="grow col">
                    <span class="semibold clamp2">{r.full_name ?? '—'}</span>
                    <span class="body-s" style={{ color: r.age == null ? 'var(--error)' : 'var(--muted)' }}>
                      {[r.usrah_name, r.age != null ? t('age_n', r.age) : t('age_unknown')].filter(Boolean).join(' · ')}
                    </span>
                  </div>
                  <div class="col" style={{ alignItems: 'flex-end' }}>
                    <span class="title-l primary">{r.current_streak}</span>
                    <span class="label-s muted">{t('best_n', r.best_streak)}</span>
                  </div>
                </div>
                {reached.length > 0 && (
                  <div class="chiprow" style={{ marginTop: 8 }}>
                    {reached.map(m => {
                      const isGiven = (given[r.member_id] ?? []).includes(m)
                      return <Chip selected={isGiven} icon={isGiven ? I.CheckCircle : I.CardGiftcard} onClick={() => toggle(c.id, r.member_id, m)}>{t(isGiven ? 'gift_given' : 'gift_due', m)}</Chip>
                    })}
                  </div>
                )}
              </Card>
            )
          })}
        </>
      }}</RemoteContent>
    </Screen>
  )
}

