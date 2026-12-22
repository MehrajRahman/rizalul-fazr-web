import { useState } from 'preact/hooks'
import { lang, num, t, type Key } from '../i18n'
import * as Repo from '../data/repo'
import { memberNoLabel, usrahName, type Campaign, type FajrFix, type FajrMark } from '../data/models'
import { blockedText, lateUntil, myBlocked, poster, profile, superAdmin, usrah } from '../data/store'
import { act, toast, useNow, useRemote } from '../lib/hooks'
import { back, navigate, R } from '../lib/router'
import { addDays, fmtD, fmtDate, fmtDateTime, fmtTime, fmtTimeD, isoDay, parseDay } from '../lib/time'
import { Card, Chip, ChipRow, ConfirmDelete, Dialog, EmptyBox, Field, Pill, RemoteContent, Screen, SwitchRow } from '../ui/components'
import { ManualMarkDialog } from '../ui/ManualPhoto'
import * as I from '../ui/icons'
import { Icon } from '../ui/icons'

// =====================================================================
// Organizers: daily attendance checklist
// =====================================================================
export function FajrSheetScreen() {
  const [selected, setSelected] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [asking, setAsking] = useState<{ id: string; name: string } | null>(null)
  const [deciding, setDeciding] = useState<FajrFix | null>(null)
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
  // correction requests for this day (special organizers + super admin see them)
  const fixes = useRemote(() => (day && poster.value ? Repo.fajrFixList(day) : Promise.resolve([] as FajrFix[])), [day, poster.value])
  const reloadDay = () => { sheet.reload(); fixes.reload() }
  // tiny photos of manual marks, last 24 hours (special organizers + super admin)
  const photos = useRemote(() => (day && poster.value ? Repo.fajrPhotos(day) : Promise.resolve(new Map<string, string>())), [day, poster.value])
  const blocked = useRemote(() => myBlocked(), [superAdmin.value])

  const w = win.value
  const opens = w ? new Date(w.opens) : null, closes = w ? new Date(w.closes) : null
  const lateEnd = late.value ? new Date(late.value) : null
  const isLate = !!closes && !!lateEnd && now > closes && now < lateEnd      // super admin only, same day
  const windowOpen = !!opens && !!closes && now >= opens && now <= closes
  // correcting a past day (or today after closing): special organizers + super admin, current challenge only.
  // A correction is a request: it changes nothing until another special organizer approves it.
  const fix = days.value?.fix, today = days.value?.today
  const canFix = !!fix && !!day && day >= fix.from_day && day <= fix.to_day && (day !== today || (!!closes && now > closes))
  const correcting = canFix && !windowOpen && !isLate
  const isOpen = windowOpen || isLate || canFix

  const toggle = (memberId: string, photo: string | null = null) => {
    if (!day) return
    const before = marks[memberId], v = !before
    setMarks(m => {
      const c = { ...m }
      if (v) c[memberId] = { member_id: memberId, day, method: 'manual', marked_at: new Date().toISOString(), marked_by: profile.value?.id, marked_by_name: profile.value?.full_name }
      else delete c[memberId]
      return c
    })
    act(async () => {
      await Repo.setFajr(memberId, day, v)
      if (photo) { try { await Repo.savePhoto(memberId, day, photo) } catch { toast(t('photo_not_saved')) } }
      photos.reload()
    }, msg => {
      setMarks(m => { const c = { ...m }; if (before) c[memberId] = before; else delete c[memberId]; return c })
      toast(fixError(msg))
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
              : canFix ? [t('fix_open'), 'var(--fix)']
              : now < opens ? [t('window_not_yet', fmtTimeD(opens)), 'var(--secondary)']
                : [t('window_closed', fmtTimeD(closes)), 'var(--error)']
            return (
              <div class="banner" style={{ background: `color-mix(in srgb, ${color} 12%, transparent)` }}>
                <Icon path={correcting ? I.Edit : isOpen ? I.CheckCircle : I.HourglassEmpty} color={color} />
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
            const fx = fixes.value ?? []
            const pendingOf = (id: string) => fx.find(f => f.member_id === id && f.status === 'pending')
            const approvedOf = (id: string) => fx.find(f => f.member_id === id && f.status === 'approved')   // newest first
            const shown = members
              .filter(m => !q || m.full_name.toLowerCase().includes(ql) || (memberNoLabel(m.member_no) ?? '').toLowerCase().includes(ql) || (qn != null && m.member_no === qn))
              .sort((a, b) => Number(!!pendingOf(b.id)) - Number(!!pendingOf(a.id)) || Number(!!marks[a.id]) - Number(!!marks[b.id]) || a.full_name.localeCompare(b.full_name))
            const present = members.filter(m => marks[m.id]).length
            const waiting = fx.filter(f => f.status === 'pending').length
            const corrected = members.filter(m => marks[m.id] && approvedOf(m.id)?.present).length
            const byFace = members.filter(m => marks[m.id]?.method === 'face' && !approvedOf(m.id)?.present).length
            const byHand = present - byFace - corrected
            return <>
              <div class="row center">
                <span class="title-m grow">{t('present_count', present, members.length)}</span>
                <span class="body-s muted">{fmtDate(day)}</span>
              </div>
              {present > 0 && (
                <div class="row gap6" style={{ flexWrap: 'wrap' }}>
                  <Pill text={`◉ ${t('sheet_face')} ${num(byFace)}`} />
                  <Pill text={`✋ ${t('sheet_manual')} ${num(byHand)}`} color="var(--tertiary)" />
                  {corrected > 0 && <Pill text={`✎ ${t('log_corrections')} ${num(corrected)}`} color="var(--fix)" />}
                </div>
              )}
              {waiting > 0 && <div class="label-l secondary">⏳ {t('fix_waiting_n', waiting)}</div>}
              <Field value={query} onInput={setQuery} placeholder={t('search')} />
              <div class="col gap8">
                {shown.map(m => {
                  const mk = marks[m.id], checked = !!mk, pending = pendingOf(m.id)
                  const approved = approvedOf(m.id)
                  const fixed = approved && approved.present === checked ? approved : null     // the current state came from a correction
                  const group = usrahName(usrah.value.find(u => u.id === m.usrah_id), lang.value)
                  const cls = 'card clickable sheet-row' + (pending ? ' pending' : fixed ? ' fixed' : !mk ? '' : mk.method === 'face' ? ' checked' : ' manual')
                  const limited = blocked.value?.has(m.id) ?? false, photo = checked ? photos.value?.get(m.id) : undefined
                  const recent = !!mk?.marked_at && Date.now() - new Date(mk.marked_at).getTime() < 24 * 3600_000
                  const onClick = () => pending ? setDeciding(pending) : setAsking({ id: m.id, name: m.full_name })
                  return (
                    <button class={cls} disabled={!blocked.value || (limited ? !pending?.mine : !isOpen && !pending)} onClick={onClick} key={m.id}>
                      <div class="row center gap8">
                        <div class="grow col" style={{ textAlign: 'start' }}>
                          <span class="semibold clamp2">{m.full_name}</span>
                          <span class="body-s muted">{[memberNoLabel(m.member_no), group, m.age != null ? t('age_n', m.age) : null].filter(Boolean).join(' · ') || ' '}</span>
                          {pending ? <span class="label-s secondary">⏳ {t(pending.present ? 'fix_pending_mark' : 'fix_pending_unmark', pending.requested_by_name ?? '—')}</span>
                            : fixed ? <span class="label-s fix-text">✎ {t(fixed.present ? 'fix_done_mark' : 'fix_done_unmark', fixed.requested_by_name ?? '—', fixed.decided_by_name ?? '—')}</span>
                            : mk && <span class={'label-s ' + (mk.method === 'face' ? 'primary' : 'manual-text')}>
                                {[(mk.method === 'face' ? '◉ ' + t('sheet_face') : '✋ ' + t('sheet_manual')), t('marked_by_at', mk.marked_by_name ?? '—', mk.marked_at ? fmtTime(mk.marked_at) : '—'),
                                  poster.value && photos.value && mk.method !== 'face' && recent && !photo ? t('photo_none') : null].filter(Boolean).join(' · ')}</span>}
                          {limited && <span class="label-s" style={{ color: 'var(--error)' }}>{blockedText(m.id)}</span>}
                        </div>
                        {photo && <img class="sheet-photo" src={photo} alt="" />}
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
      {asking && day && !correcting && !marks[asking.id] && (
        <ManualMarkDialog name={asking.name} day={day} onClose={() => setAsking(null)}
          onMark={photo => { const id = asking.id; setAsking(null); toggle(id, photo) }} />
      )}
      {asking && day && !correcting && marks[asking.id] && (() => {
        return (
          <Dialog title={t('confirm_unmark_title')} onClose={() => setAsking(null)} actions={<>
            <button class="btn text" onClick={() => setAsking(null)}>{t('cancel')}</button>
            <button class="btn text danger" onClick={() => { const id = asking.id; setAsking(null); toggle(id) }}>{t('remove_mark')}</button>
          </>}>
            <BigPhoto src={photos.value?.get(asking.id)} />
            {t('confirm_unmark', asking.name, fmtDate(day))}
          </Dialog>
        )
      })()}
      {asking && day && correcting && (
        <FixRequestDialog name={asking.name} day={day} present={!marks[asking.id]} photo={marks[asking.id] ? photos.value?.get(asking.id) : undefined} onClose={() => setAsking(null)}
          onSend={note => { const id = asking.id, present = !marks[id]; setAsking(null)
            act(async () => { await Repo.requestFix(id, day, present, note); toast(t('fix_sent')); fixes.reload() }, msg => toast(fixError(msg))) }} />
      )}
      {deciding && <FixDecisionDialog f={deciding} onClose={() => setDeciding(null)} onDone={() => { setDeciding(null); reloadDay() }} />}
    </Screen>
  )
}

const BigPhoto = ({ src }: { src?: string }) =>
  src ? <img src={src} alt="" style={{ display: 'block', width: 160, height: 160, borderRadius: 16, margin: '0 auto 10px' }} /> : null

/** Server codes from 014 / 015 → readable text. */
function fixError(msg: string): string {
  const code = ['MARK_BLOCKED', 'OWN_REQUEST', 'ALREADY_PENDING', 'NO_CHANGE', 'NOT_PENDING', 'NOT_ALLOWED'].find(c => msg.includes(c))
  return code ? t(('fix_err_' + code.toLowerCase()) as Key) : msg
}

/** Ask for a correction (with a reason). It changes nothing until someone else approves it. */
function FixRequestDialog({ name, day, present, photo, onClose, onSend }: { name: string; day: string; present: boolean; photo?: string; onClose: () => void; onSend: (note: string) => void }) {
  const [note, setNote] = useState('')
  return (
    <Dialog title={t(present ? 'fix_ask_mark_title' : 'fix_ask_unmark_title')} icon={<Icon path={I.Edit} color="var(--fix)" />} onClose={onClose} actions={<>
      <button class="btn text" onClick={onClose}>{t('cancel')}</button>
      <button class="btn text" onClick={() => onSend(note)}>{t('fix_send')}</button>
    </>}>
      <div class="col gap10">
        <BigPhoto src={photo} />
        <div>{t(present ? 'confirm_mark' : 'confirm_unmark', name, fmtDate(day))}</div>
        <Field value={note} onInput={setNote} label={t('fix_reason')} placeholder={t('fix_reason_hint')} multiline={2} maxLength={300} />
        <div class="body-s muted">{t('fix_needs_second')}</div>
      </div>
    </Dialog>
  )
}

/** Approve / reject someone else's request, or cancel your own. */
function FixDecisionDialog({ f, onClose, onDone }: { f: FajrFix; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  const run = (job: () => Promise<unknown>, done: string) => {
    setBusy(true)
    act(async () => { await job(); toast(done); onDone() }, msg => { setBusy(false); toast(fixError(msg)) })
  }
  return (
    <Dialog title={t('fix_request_title')} icon={<Icon path={I.Edit} color="var(--fix)" />} onClose={onClose} actions={f.mine ? <>
      <button class="btn text" onClick={onClose}>{t('close')}</button>
      <button class="btn text danger" disabled={busy} onClick={() => run(() => Repo.cancelFix(f.id), t('fix_cancelled'))}>{t('fix_cancel')}</button>
    </> : <>
      <button class="btn text danger" disabled={busy} onClick={() => run(() => Repo.decideFix(f.id, false), t('fix_rejected'))}>{t('fix_reject')}</button>
      <button class="btn text" disabled={busy} onClick={() => run(() => Repo.decideFix(f.id, true), t('fix_approved'))}>{t('fix_approve')}</button>
    </>}>
      <FixSummary f={f} />
      {f.mine && <div class="body-s secondary" style={{ marginTop: 10 }}>{t('fix_own_wait')}</div>}
    </Dialog>
  )
}

function FixSummary({ f }: { f: FajrFix }) {
  const color = f.present ? 'var(--primary)' : 'var(--error)'
  return (
    <div class="col gap4">
      <div class="row center gap8">
        <span class="title-m grow clamp2">{f.member_name}</span>
        <Pill text={t(f.present ? 'mark_present' : 'remove_mark')} color={color} />
      </div>
      <div class="body-m">{[memberNoLabel(f.member_no), fmtD(f.day, { weekday: 'long', day: 'numeric', month: 'short' })].filter(Boolean).join(' · ')}</div>
      {f.note && <div class="body-m pre" style={{ padding: '6px 10px', borderRadius: 8, background: 'var(--surface-high)' }}>“{f.note}”</div>}
      <div class="body-s muted">{t('fix_asked_by', f.requested_by_name ?? '—', fmtDateTime(f.requested_at))}</div>
    </div>
  )
}

// =====================================================================
// Approvals: correction requests waiting for a second special organizer
// =====================================================================
export function FixApprovalsScreen() {
  const data = useRemote(() => Repo.fajrFixList(null))
  const blocked = useRemote(() => myBlocked(), [superAdmin.value])
  const limited = (f: FajrFix) => !f.mine && (blocked.value?.has(f.member_id) ?? true)
  const [deciding, setDeciding] = useState<FajrFix | null>(null)
  return (
    <Screen title={t('fix_approvals')}>
      <div class="body-m muted">{t('fix_approvals_help')}</div>
      <RemoteContent remote={data}>{list => list.length === 0 ? <EmptyBox text={t('fix_none')} /> : <>
        {list.map(f => (
          <Card key={f.id} onClick={limited(f) ? undefined : () => setDeciding(f)} style={{ borderLeft: '4px solid var(--secondary)' }}>
            <FixSummary f={f} />
            <div class="label-l" style={{ marginTop: 8, color: f.mine || limited(f) ? 'var(--muted)' : 'var(--fix)' }}>
              {f.mine ? t('fix_own_wait') : !limited(f) ? t('fix_tap_to_decide') : blocked.value ? blockedText(f.member_id) : ' '}
            </div>
          </Card>
        ))}
      </>}</RemoteContent>
      {deciding && <FixDecisionDialog f={deciding} onClose={() => setDeciding(null)} onDone={() => { setDeciding(null); data.reload() }} />}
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

