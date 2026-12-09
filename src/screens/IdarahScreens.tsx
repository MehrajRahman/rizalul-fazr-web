import { useEffect, useState } from 'preact/hooks'
import { lang, t } from '../i18n'
import * as Repo from '../data/repo'
import { hasAccount, levelOf, memberNoLabel, usrahName, type MemberSummary } from '../data/models'
import { poster, profile, refresh, staff, superAdmin, usrah } from '../data/store'
import { act, errorText, toast, useRemote } from '../lib/hooks'
import { openWhatsApp } from '../lib/prefs'
import { back, navigate, R } from '../lib/router'
import { fmtD, fmtDate, fmtTime, monthStart } from '../lib/time'
import {
  Card, Chip, ChipRow, ConfirmDelete, DawnHeader, EmptyBox, Field, Loading, NavRow, Pill, RemoteContent, Screen,
  SectionTitle, StatTile, SwitchRow,
} from '../ui/components'
import * as I from '../ui/icons'
import { Icon } from '../ui/icons'
import { AccessDialog, accessColor, accessLabel, saveAccess } from './AccessScreens'

// =====================================================================
// Admin home (organizers)
// =====================================================================
export function IdarahScreen() {
  const data = useRemote(async () => {
    const [members, fajrToday, majalisMonth] = await Promise.all([
      Repo.memberSummary(),
      Repo.localToday().then(d => Repo.fajrOn(d)).then(r => r.length).catch(() => 0),
      Repo.majalisCountSince(monthStart()),
    ])
    return { members, fajrToday, majalisMonth }
  })
  const me = profile.value
  return (
    <div class="screen" style={{ paddingBottom: 24 }}>
      <DawnHeader title={t('idarah_title')} subtitle={accessLabel(me ? levelOf(me) : 'organizer')} />
      <div class="col gap12" style={{ padding: '0 16px' }}>
        <RemoteContent remote={data}>{d => {
          const active = d.members.filter(m => m.is_active)
          const participants = active.filter(m => m.is_participant)
          const followUp = participants.filter(m => (m.hadir_30d ?? 0) === 0)
          return <>
            <div class="row gap12">
              <StatTile label={t('participants')} value={participants.length} icon={I.Groups} />
              <StatTile label={t('fajr_present_today')} value={d.fajrToday} icon={I.WbTwilight} />
            </div>
            <div class="row gap12">
              <StatTile label={t('app_users')} value={active.filter(m => m.has_account).length} icon={I.HowToReg} />
              <StatTile label={t('majalis_this_month')} value={d.majalisMonth} icon={I.EventNote} />
            </div>
            {followUp.length > 0 && <>
              <SectionTitle text={t('follow_up')} />
              <div class="body-s muted">{t('follow_up_help')}</div>
              {followUp.slice(0, 8).map(m => <MemberRow m={m} key={m.id} />)}
            </>}
          </>
        }}</RemoteContent>
        <SectionTitle text={t('manage')} />
        <NavRow icon={I.PersonAdd} title={t('register_participant')} subtitle={t('register_participant_sub')} onClick={() => navigate(R.register)} />
        <NavRow icon={I.Groups} title={t('members')} subtitle={t('members_sub')} onClick={() => navigate(R.members)} />
        <NavRow icon={I.Checklist} title={t('attendance_sheet')} onClick={() => navigate(R.fajrSheet)} />
        {poster.value && <>
          <NavRow icon={I.History} title={t('activity_log')} subtitle={t('activity_log_sub')} onClick={() => navigate(R.activity())} />
          <NavRow icon={I.EmojiEvents} title={t('challenge_settings')} onClick={() => navigate(R.campaigns)} />
          <NavRow icon={I.EventNote} title={t('nav_majalis')} onClick={() => navigate(R.majalis)} />
          <NavRow icon={I.Campaign} title={t('new_ilan')} onClick={() => navigate(R.ilanForm)} />
          <NavRow icon={I.AutoStories} title={t('new_ilm')} onClick={() => navigate(R.ilmForm)} />
          <NavRow icon={I.Quiz} title={t('new_quiz')} onClick={() => navigate(R.quizForm)} />
          <NavRow icon={I.Diversity3} title={t('manage_usrah')} onClick={() => navigate(R.usrah)} />
        </>}
        {superAdmin.value && <NavRow icon={I.AdminPanelSettings} title={t('access_roles')} subtitle={t('access_roles_sub')} onClick={() => navigate(R.access)} />}
      </div>
    </div>
  )
}

export function MemberRow({ m, onClick }: { m: MemberSummary; onClick?: () => void }) {
  const level = levelOf(m)
  const no = memberNoLabel(m.member_no)
  const group = usrahName(usrah.value.find(u => u.id === m.usrah_id), lang.value)
  const faces = m.face_count ?? 0
  return (
    <button class="card clickable" onClick={onClick ?? (() => navigate(R.member(m.id)))}>
      <div class="row center gap8">
        <div class="grow col gap2" style={{ textAlign: 'start' }}>
          <span class="semibold clamp2">{m.full_name.trim() || '—'}</span>
          {(level !== 'member' || !m.is_active || m.is_participant) && (
            <div class="row gap6" style={{ flexWrap: 'wrap' }}>
              {no && <Pill text={no} />}
              {level !== 'member' && <Pill text={accessLabel(level)} color={accessColor(level)} />}
              {!m.is_active && <Pill text={t('inactive')} color="var(--error)" />}
            </div>
          )}
          <span class="body-s muted">{[m.age != null ? t('age_n', m.age) : null, group, t('fajr_days_n', m.fajr_total ?? 0)].filter(Boolean).join(' · ')}</span>
        </div>
        {m.is_participant && faces === 0 && <Icon path={I.Face} size={18} color="var(--error)" title={t('no_face_yet')} />}
        {faces > 0 && <Icon path={I.Face} size={18} color="var(--primary)" title={t('face_enrolled')} />}
        {m.has_account && <Icon path={I.PhoneAndroid} size={18} color="var(--outline)" title={t('has_app')} />}
      </div>
    </button>
  )
}

// =====================================================================
// Members list
// =====================================================================
export function MembersScreen() {
  const [query, setQuery] = useState('')
  const [view, setView] = useState(0)   // 0 participants, 1 app users, 2 everyone
  const data = useRemote(() => Repo.memberSummary())
  return (
    <>
      <Screen title={t('members')}>
        <Field value={query} onInput={setQuery} placeholder={t('search')} />
        <div class="row center gap8">
          <Chip selected={view === 0} onClick={() => setView(0)}>{t('participants')}</Chip>
          <Chip selected={view === 1} onClick={() => setView(1)}>{t('app_users')}</Chip>
          <Chip selected={view === 2} onClick={() => setView(2)}>{t('all')}</Chip>
        </div>
        <RemoteContent remote={data}>{members => {
          const q = query.trim().toLowerCase(), qn = /^\d+$/.test(q) ? Number(q) : null
          let shown = members.filter(m =>
            (!q || m.full_name.toLowerCase().includes(q) || (m.phone ?? '').includes(q) || (m.guardian_phone ?? '').includes(q) ||
              (memberNoLabel(m.member_no) ?? '').toLowerCase().includes(q) || (qn != null && m.member_no === qn)) &&
            (view === 0 ? m.is_participant : view === 1 ? m.has_account : true))
          if (view === 0) shown = [...shown].sort((a, b) => (a.member_no ?? 1e9) - (b.member_no ?? 1e9))
          return <>
            <div class="body-s muted" style={{ textAlign: 'end' }}>{shown.length}</div>
            {shown.length === 0 ? <EmptyBox text="—" /> : <div class="col gap8" style={{ paddingBottom: 80 }}>{shown.map(m => <MemberRow m={m} key={m.id} />)}</div>}
          </>
        }}</RemoteContent>
      </Screen>
      {staff.value && <button class="fab" onClick={() => navigate(R.register)}><Icon path={I.PersonAdd} />{t('register_participant')}</button>}
    </>
  )
}

// =====================================================================
// Add / edit a member
// =====================================================================
export function MemberFormScreen({ id }: { id: string | null }) {
  const [name, setName] = useState('')
  const [age, setAge] = useState('')
  const [phone, setPhone] = useState('')
  const [guardian, setGuardian] = useState('')
  const [guardianPhone, setGuardianPhone] = useState('')
  const [notes, setNotes] = useState('')
  const [usrahId, setUsrahId] = useState<string | null>(null)
  const [consent, setConsent] = useState(false)
  const [participant, setParticipant] = useState(false)
  const [loaded, setLoaded] = useState(id == null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (id == null) return
    Repo.profile(id).then(p => {
      if (!p) return
      setName(p.full_name); setAge(p.age?.toString() ?? ''); setPhone(p.phone ?? '')
      setGuardian(p.guardian_name ?? ''); setGuardianPhone(p.guardian_phone ?? '')
      setNotes(p.notes ?? ''); setUsrahId(p.usrah_id ?? null); setConsent(!!p.face_consent); setParticipant(!!p.is_participant)
      setLoaded(true)
    }, e => toast(errorText(e)))
  }, [id])

  if (!loaded) return <Screen title={t('edit_member')}><Loading /></Screen>
  const star = participant ? ' *' : ''
  const ok = !!name.trim() && !busy && (!participant || (!!Number(age) && !!guardian.trim() && guardianPhone.replace(/\D/g, '').length >= 10))
  return (
    <Screen title={t(id == null ? 'add_member' : 'edit_member')}>
      <Field label={t('full_name') + ' *'} value={name} onInput={setName} capitalize="words" />
      <Field label={t('age') + star} value={age} onInput={v => setAge(v.replace(/\D/g, '').slice(0, 2))} inputMode="numeric" />
      <Field label={t('phone_own')} value={phone} onInput={setPhone} type="tel" inputMode="tel" />
      <SectionTitle text={t('guardian')} />
      <Field label={t('guardian_name') + star} value={guardian} onInput={setGuardian} capitalize="words" />
      <Field label={t('guardian_phone') + star} value={guardianPhone} onInput={setGuardianPhone} type="tel" inputMode="tel" help={t('guardian_phone_help')} />
      <div class="label-l">{t('usrah')}</div>
      <ChipRow wrap>
        <Chip selected={usrahId == null} onClick={() => setUsrahId(null)}>{t('none')}</Chip>
        {usrah.value.map(u => <Chip selected={usrahId === u.id} onClick={() => setUsrahId(u.id)}>{usrahName(u, lang.value)}</Chip>)}
      </ChipRow>
      <Field label={t('notes')} value={notes} onInput={setNotes} multiline={2} />
      <button class="btn block" disabled={!ok} onClick={() => {
        setBusy(true)
        act(async () => {
          try {
            const newId = await Repo.saveMember(id, {
              full_name: name.trim(), age: Number(age) || null, phone: phone.trim() || null,
              guardian_name: guardian.trim() || null, guardian_phone: guardianPhone.trim() || null,
              usrah_id: usrahId, notes: notes.trim() || null, face_consent: consent,
            })
            toast(t('saved'))
            if (id == null) navigate(R.member(newId), true); else back()
          } finally { setBusy(false) }
        }, msg => toast(msg.includes('participants_unique_person') ? t('dup_person_generic') : msg))
      }}>{t('save')}</button>
    </Screen>
  )
}

// =====================================================================
// Member detail
// =====================================================================
export function MemberDetailScreen({ id }: { id: string }) {
  const me = profile.value
  const isSelf = me?.id === id
  const iAmStaff = staff.value, iAmSuper = superAdmin.value, iCanPost = poster.value
  const [showAccess, setShowAccess] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const data = useRemote(async () => {
    const [p, stats, faces, history] = await Promise.all([
      Repo.profile(id).then(p => { if (!p) throw new Error('Member not found'); return p }),
      Repo.fajrStats(id).catch(() => null),
      Repo.facesOf(id).then(f => f.length),
      Repo.fajrHistory(id, 60).catch(() => []),
    ])
    const family = p.family_code ? await Repo.statusByCode(p.family_code).catch(() => null) : null
    return { p, stats, faces, history, family }
  }, [id])

  return (
    <Screen title={t('members')} actions={(iAmStaff || data.value?.p.is_participant === false) &&
      <button class="icon-btn" aria-label={t('edit')} onClick={() => navigate(R.memberForm(id))}><Icon path={I.Edit} /></button>}>
      <RemoteContent remote={data}>{({ p, stats, faces, history, family }) => {
        const level = levelOf(p), account = hasAccount(p)
        const no = memberNoLabel(p.member_no)
        const group = usrahName(usrah.value.find(u => u.id === p.usrah_id), lang.value)
        const shareCodeMsg = t('wa_share_code', p.full_name, p.family_code ?? '')
        const c = family?.campaign
        const updateMsg = t('wa_update', p.full_name, t(stats?.today ? 'wa_present' : 'wa_not_yet'), stats?.current ?? 0, stats?.total ?? 0) +
          (c ? '\n' + t('wa_challenge', c.title, c.current, c.target) : '')
        const phoneToCall = p.guardian_phone || p.phone
        const canControl = !isSelf && (p.is_participant && !account ? iAmStaff : iAmSuper)
        return <>
          {no && <div class="title-m mono bold primary">{no}</div>}
          <div class="headline">{p.full_name}</div>
          <div class="row gap6" style={{ flexWrap: 'wrap' }}>
            {p.is_participant && <Pill text={t('participant')} />}
            {account && <Pill text={accessLabel(level)} color={accessColor(level)} />}
            <Pill text={t(account ? 'has_app' : 'no_app')} color="var(--tertiary)" />
            {p.age != null && <Pill text={t('age_n', p.age)} />}
            {group && <Pill text={group} />}
          </div>

          {stats && (
            <div class="row gap12">
              <StatTile label={t('current_streak')} value={stats.current} />
              <StatTile label={t('best_streak')} value={stats.best} />
              <StatTile label={t('total_days')} value={stats.total} />
            </div>
          )}

          {p.is_participant && (
            <Card>
              <div class="row center gap12">
                <Icon path={I.Face} color="var(--primary)" />
                <span class="grow semibold">{faces > 0 ? t('face_samples_n', faces) : t('no_face_yet')}</span>
              </div>
              {iAmStaff && <button class="btn" style={{ marginTop: 8 }} onClick={() => navigate(R.faceEnroll(id))}>{t(faces > 0 ? 'retake_face' : 'add_face')}</button>}
            </Card>
          )}

          {p.is_participant && (
            <Card>
              <div class="row center gap12">
                <Icon path={I.History} color="var(--primary)" />
                <span class="grow semibold">{t('attendance_history')}</span>
                {iCanPost && <button class="btn text" onClick={() => navigate(R.activity(id))}>{t('activity_log')}</button>}
              </div>
              {history.length === 0 && <div class="body-s muted">{t('no_attendance_yet')}</div>}
              {(showAll ? history : history.slice(0, 7)).map(h => (
                <div class="row center gap8" style={{ padding: '4px 0' }}>
                  <Icon path={h.method === 'face' ? I.Face : I.CheckCircle} size={16} color="var(--primary)" />
                  <span class="body-m" style={{ width: 104, flex: 'none' }}>{fmtD(h.day, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                  <span class="grow body-s muted">{t('marked_by_at', h.marked_by_name ?? '—', h.marked_at ? fmtTime(h.marked_at) : '—')}</span>
                </div>
              ))}
              {history.length > 7 && !showAll && <button class="btn text" onClick={() => setShowAll(true)}>{t('show_all_n', history.length)}</button>}
            </Card>
          )}

          {p.is_participant && (
            <Card>
              <div class="label-l muted">{t('family_code')}</div>
              <div class="mono bold primary" style={{ fontSize: 26 }}>{p.family_code ?? '—'}</div>
              <div class="body-s muted">{t('family_code_help')}</div>
              {(p.guardian_name?.trim() || p.guardian_phone?.trim()) && (
                <div style={{ marginTop: 6 }}>{t('guardian')}: {[p.guardian_name, p.guardian_phone].filter(Boolean).join(' · ')}</div>
              )}
              <div class="row gap8" style={{ marginTop: 8, flexWrap: 'wrap' }}>
                <button class="btn" onClick={() => openWhatsApp(p.guardian_phone, updateMsg)}><Icon path={I.Share} size={18} />{t('send_update')}</button>
                <button class="btn outlined" onClick={() => openWhatsApp(p.guardian_phone, shareCodeMsg)}>{t('send_code')}</button>
              </div>
              {phoneToCall && <a class="btn outlined" style={{ marginTop: 8 }} href={'tel:' + phoneToCall}><Icon path={I.Call} size={18} />{phoneToCall}</a>}
            </Card>
          )}

          {p.notes?.trim() && <Card><div style={{ whiteSpace: 'pre-wrap' }}>{p.notes}</div></Card>}

          {canControl && (
            <Card>
              <div class="col gap8">
                <SwitchRow label={t('active')} checked={p.is_active} onChange={v => act(async () => { await Repo.setActive(id, v); data.reload() })} />
                {iAmSuper && account && (
                  <button class="list-row" onClick={() => setShowAccess(true)}>
                    <Icon path={I.AdminPanelSettings} color={accessColor(level)} />
                    <span class="grow col" style={{ textAlign: 'start' }}>
                      <span>{t('access_level')}</span>
                      <span class="body-s semibold" style={{ color: accessColor(level) }}>{accessLabel(level)}</span>
                    </span>
                    <Icon path={I.Edit} size={18} />
                  </button>
                )}
                {iAmSuper && !account && (
                  <button class="btn outlined block danger" onClick={() => setConfirmDelete(true)}><Icon path={I.Delete} size={18} />{t('delete_member')}</button>
                )}
              </div>
            </Card>
          )}
          {showAccess && <AccessDialog name={p.full_name} current={level} onDismiss={() => setShowAccess(false)}
            onPick={l => { setShowAccess(false); saveAccess(id, l, data.reload) }} />}
          {p.joined_at && <div class="body-s muted">{t('joined', fmtDate(p.joined_at))}</div>}
        </>
      }}</RemoteContent>
      {confirmDelete && <ConfirmDelete onDismiss={() => setConfirmDelete(false)} onConfirm={() => act(async () => { await Repo.deleteMember(id); back() })} />}
    </Screen>
  )
}

// =====================================================================
// Units (Usrah)
// =====================================================================
export function UsrahScreen() {
  const [name, setName] = useState('')
  const [nameBn, setNameBn] = useState('')
  const [area, setArea] = useState('')
  const [deleting, setDeleting] = useState<string | null>(null)
  return (
    <Screen title={t('manage_usrah')}>
      <Card>
        <div class="col gap8">
          <div class="title-m">{t('new_usrah')}</div>
          <Field label={t('name')} value={name} onInput={setName} />
          <Field label={t('name_bn')} value={nameBn} onInput={setNameBn} />
          <Field label={t('area')} value={area} onInput={setArea} />
          <button class="btn block" disabled={!name.trim()} onClick={() => act(async () => {
            await Repo.addUsrah(name, nameBn, area); setName(''); setNameBn(''); setArea(''); await refresh()
          })}><Icon path={I.Add} />{t('save')}</button>
        </div>
      </Card>
      {usrah.value.map(u => (
        <Card key={u.id}>
          <div class="row center gap8">
            <div class="grow col">
              <span class="semibold">{u.name}</span>
              {[u.name_bn, u.area].filter(x => x?.trim()).length > 0 && <span class="body-s muted">{[u.name_bn, u.area].filter(x => x?.trim()).join(' · ')}</span>}
            </div>
            <button class="icon-btn" aria-label={t('delete')} onClick={() => setDeleting(u.id)}><Icon path={I.Delete} /></button>
          </div>
        </Card>
      ))}
      {deleting && <ConfirmDelete onDismiss={() => setDeleting(null)} onConfirm={() => act(async () => { await Repo.deleteUsrah(deleting); await refresh() })} />}
    </Screen>
  )
}
