import { useEffect, useState } from 'preact/hooks'
import { lang, t, type Key } from '../i18n'
import * as Repo from '../data/repo'
import { HUDUR, MAJLIS_KINDS, usrahName, type Hudur, type Majlis } from '../data/models'
import { poster, profile, usrah } from '../data/store'
import { act, toast, useRemote } from '../lib/hooks'
import { back, navigate, R } from '../lib/router'
import { addDays, fmtDate, fmtDateTime, fmtTime, isoDay } from '../lib/time'
import { Card, Chip, ChipRow, ConfirmDelete, EmptyBox, Field, Loading, Pill, RemoteContent, Screen, SectionTitle, SwitchRow } from '../ui/components'
import * as I from '../ui/icons'
import { Icon } from '../ui/icons'

// ---------------------------------------------------------------------
// Shared labels
// ---------------------------------------------------------------------
export const kindLabel = (k: string) => t(({ ijtima: 'kind_ijtima', dars: 'kind_dars', nadwah: 'kind_nadwah', khidmah: 'kind_khidmah', mahfil: 'kind_mahfil' } as Record<string, Key>)[k] ?? 'kind_halaqah')
const kindIcon = (k: string) => ({ ijtima: I.Groups, dars: I.MenuBook, nadwah: I.School, khidmah: I.VolunteerActivism, mahfil: I.Celebration } as Record<string, string>)[k] ?? I.Diversity3
export const statusLabel = (s?: string | null) => t(s === HUDUR.HADIR ? 'hadir_long' : s === HUDUR.GHAIB ? 'ghaib_long' : s === HUDUR.MADHUR ? 'madhur_long' : 'not_marked')
export const methodLabel = (m?: string | null) => t(m === 'qr' ? 'method_qr' : m === 'online' ? 'method_online' : 'method_manual')
export const statusColor = (s?: string | null) =>
  s === HUDUR.HADIR ? 'var(--primary)' : s === HUDUR.GHAIB ? 'var(--error)' : s === HUDUR.MADHUR ? 'var(--secondary)' : 'var(--outline)'

export function KindBadge({ kind }: { kind: string }) {
  return (
    <span class="row center gap6 label-m" style={{ display: 'inline-flex', alignSelf: 'flex-start', padding: '4px 10px', borderRadius: 99, background: 'var(--secondary-c)', color: 'var(--on-secondary-c)' }}>
      <Icon path={kindIcon(kind)} size={16} />{kindLabel(kind)}
    </span>
  )
}
function IconLine({ icon, text }: { icon: string; text: string }) {
  return <div class="row center gap6 body-m muted" style={{ padding: '2px 0' }}><Icon path={icon} size={16} /><span>{text}</span></div>
}

export function HudurRow({ h }: { h: Hudur }) {
  return (
    <Card>
      <div class="row center gap8">
        <div class="grow col">
          <span class="semibold">{h.majalis?.title ?? '—'}</span>
          {h.majalis && <span class="body-s muted">{kindLabel(h.majalis.kind)} · {fmtDate(h.majalis.starts_at)}</span>}
        </div>
        <div class="col" style={{ alignItems: 'flex-end' }}>
          <Pill text={statusLabel(h.status)} color={statusColor(h.status)} />
          <span class="label-s muted">{methodLabel(h.method)}</span>
        </div>
      </div>
    </Card>
  )
}

// =====================================================================
// List
// =====================================================================
export function MajalisScreen() {
  const [tab, setTab] = useState(0)
  const data = useRemote(async () => {
    const [list, mine] = await Promise.all([Repo.majalis(tab === 0), Repo.myTasjil()])
    return { list, mine }
  }, [tab])
  return (
    <>
      <Screen title={t('nav_majalis')} pad={false}>
        <div class="tabs">
          <button class={tab === 0 ? 'on' : ''} onClick={() => setTab(0)}>{t('upcoming')}</button>
          <button class={tab === 1 ? 'on' : ''} onClick={() => setTab(1)}>{t('past')}</button>
        </div>
        <RemoteContent remote={data}>{({ list, mine }) => list.length === 0 ? <EmptyBox text={t('no_majalis')} /> : (
          <div class="col gap12" style={{ padding: '16px 16px 160px' }}>
            {list.map(m => <MajlisCard m={m} registered={mine.has(m.id)} key={m.id} />)}
          </div>
        )}</RemoteContent>
      </Screen>
      {poster.value && <button class="fab" onClick={() => navigate(R.majlisForm())}><Icon path={I.Add} />{t('new_majlis')}</button>}
    </>
  )
}

function MajlisCard({ m, registered }: { m: Majlis; registered: boolean }) {
  return (
    <Card onClick={() => navigate(R.majlis(m.id))}>
      <div class="row center"><KindBadge kind={m.kind} /><div class="grow" />{registered && <Pill text={t('registered')} />}</div>
      <div class="title-m semibold" style={{ marginTop: 8 }}>{m.title}</div>
      <div style={{ height: 4 }} />
      <IconLine icon={I.Schedule} text={fmtDateTime(m.starts_at)} />
      {m.is_online && <IconLine icon={I.Videocam} text={t('online')} />}
      {m.location?.trim() && <IconLine icon={I.Place} text={m.location} />}
    </Card>
  )
}

// =====================================================================
// Detail
// =====================================================================
export function MajlisDetailScreen({ id }: { id: string }) {
  const canPost = poster.value
  const me = profile.value?.id
  const [confirmDelete, setConfirmDelete] = useState(false)
  const data = useRemote(async () => {
    const [majlis, tasjil, hudur] = await Promise.all([Repo.majlis(id), Repo.tasjilFor(id), Repo.hudurFor(id)])
    const mine = hudur.find(h => h.member_id === me)
    return {
      majlis, registered: tasjil.some(x => x.member_id === me), myStatus: mine?.status ?? null, myMethod: mine?.method ?? null,
      registeredCount: tasjil.length, hadirCount: hudur.filter(h => h.status === HUDUR.HADIR).length,
    }
  }, [id])

  return (
    <Screen title={t('nav_majalis')} actions={canPost && <>
      <button class="icon-btn" aria-label={t('edit')} onClick={() => navigate(R.majlisForm(id))}><Icon path={I.Edit} /></button>
      <button class="icon-btn" aria-label={t('delete')} onClick={() => setConfirmDelete(true)}><Icon path={I.Delete} /></button>
    </>}>
      <RemoteContent remote={data}>{d => {
        const m = d.majlis
        const upcoming = new Date(m.starts_at) > new Date()
        const group = usrahName(usrah.value.find(u => u.id === m.usrah_id), lang.value) ?? t('all_usrah')
        return <>
          <KindBadge kind={m.kind} />
          <div class="headline">{m.title}</div>
          <Card>
            <IconLine icon={I.Schedule} text={fmtDateTime(m.starts_at) + (m.ends_at ? ' – ' + fmtTime(m.ends_at) : '')} />
            {m.location?.trim() && <IconLine icon={I.Place} text={m.location} />}
            {m.is_online && <IconLine icon={I.Videocam} text={t('online')} />}
            {m.online_link?.trim() && (
              <a class="btn text" href={m.online_link} target="_blank" rel="noopener noreferrer"><Icon path={I.Link} />{t('open_link')}</a>
            )}
          </Card>
          {m.description?.trim() && <div class="body-l" style={{ whiteSpace: 'pre-wrap' }}>{m.description}</div>}

          <SectionTitle text={t('my_hudur')} />
          <Card>
            <div class="row center gap8">
              <Icon path={I.CheckCircle} color={statusColor(d.myStatus)} />
              <span class="semibold" style={{ color: statusColor(d.myStatus) }}>{statusLabel(d.myStatus)}</span>
              {d.myStatus && <span class="body-s">({methodLabel(d.myMethod)})</span>}
            </div>
            <div class="body-s muted">{t('attendance_by_organizer')}</div>
            <div style={{ height: 12 }} />
            {upcoming
              ? d.registered
                ? <button class="btn outlined block" onClick={() => act(async () => { await Repo.unregister(m.id); data.reload() })}>{t('cancel_tasjil')}</button>
                : <button class="btn block" onClick={() => act(async () => { await Repo.register(m.id); data.reload() })}>{t('tasjil')}</button>
              : d.registered && <Pill text={t('registered')} />}
          </Card>

          {canPost && <>
            <SectionTitle text={t('nav_idarah')} />
            <Card>
              <div class="row gap8">
                <Pill text={t('registered_count', d.registeredCount)} color="var(--tertiary)" />
                <Pill text={t('hadir_count', d.hadirCount)} />
              </div>
              <div style={{ height: 12 }} />
              <button class="btn block" onClick={() => navigate(R.majlisHudur(m.id))}><Icon path={I.FactCheck} />{t('mark_hudur')}</button>
            </Card>
          </>}
          <div class="body-s muted">{t('usrah')}: {group}</div>
        </>
      }}</RemoteContent>
      {confirmDelete && <ConfirmDelete onDismiss={() => setConfirmDelete(false)} onConfirm={() => act(async () => { await Repo.deleteMajlis(id); back() })} />}
    </Screen>
  )
}

// =====================================================================
// Create / edit
// =====================================================================
const pad2 = (n: number) => String(n).padStart(2, '0')

export function MajlisFormScreen({ id }: { id: string | null }) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [kind, setKind] = useState('halaqah')
  const [date, setDate] = useState(isoDay(addDays(new Date(), 1)))
  const [time, setTime] = useState('16:00')
  const [hours, setHours] = useState('2')
  const [location, setLocation] = useState('')
  const [online, setOnline] = useState(false)
  const [link, setLink] = useState('')
  const [usrahId, setUsrahId] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(id == null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (id == null) return
    Repo.majlis(id).then(m => {
      setTitle(m.title); setDescription(m.description ?? ''); setKind(m.kind)
      const s = new Date(m.starts_at)
      setDate(isoDay(s)); setTime(`${pad2(s.getHours())}:${pad2(s.getMinutes())}`)
      if (m.ends_at) { const h = (new Date(m.ends_at).getTime() - s.getTime()) / 3600_000; setHours(String(Math.round(h * 100) / 100)) }
      setLocation(m.location ?? ''); setOnline(m.is_online); setLink(m.online_link ?? ''); setUsrahId(m.usrah_id ?? null)
      setLoaded(true)
    }, e => toast(String(e?.message ?? e)))
  }, [id])

  const save = () => {
    const [y, mo, d] = date.split('-').map(Number), [hh, mm] = time.split(':').map(Number)
    const start = new Date(y, mo - 1, d, hh || 0, mm || 0)
    if (isNaN(start.getTime())) return
    const minutes = Math.max(15, Math.round((Number(hours.replace(',', '.')) || 2) * 60))
    setBusy(true)
    act(async () => {
      try {
        const newId = await Repo.saveMajlis(id, {
          title: title.trim(), description: description.trim() || null, kind, usrah_id: usrahId,
          starts_at: start.toISOString(), ends_at: new Date(start.getTime() + minutes * 60000).toISOString(),
          location: location.trim() || null, is_online: online, online_link: online ? link.trim() || null : null,
        })
        toast(t('saved'))
        if (id == null) navigate(R.majlis(newId), true); else back()
      } finally { setBusy(false) }
    })
  }

  if (!loaded) return <Screen title={t('edit_majlis')}><Loading /></Screen>
  return (
    <Screen title={t(id == null ? 'new_majlis' : 'edit_majlis')}>
      <Field label={t('title')} value={title} onInput={setTitle} />
      <div class="label-l">{t('kind')}</div>
      <ChipRow wrap>{MAJLIS_KINDS.map(k => <Chip selected={kind === k} onClick={() => setKind(k)}>{kindLabel(k)}</Chip>)}</ChipRow>
      <Field label={t('description')} value={description} onInput={setDescription} multiline={3} />
      <div class="row gap8">
        <div class="grow"><Field type="date" value={date} onInput={setDate} /></div>
        <div class="grow"><Field type="time" value={time} onInput={setTime} /></div>
      </div>
      <Field label={t('duration_hours')} value={hours} onInput={setHours} inputMode="decimal" />
      <Field label={t('location')} value={location} onInput={setLocation} />
      <SwitchRow label={t('online')} checked={online} onChange={setOnline} />
      {online && <Field label={t('online_link')} value={link} onInput={setLink} type="url" inputMode="url" />}
      <div class="label-l">{t('usrah')}</div>
      <ChipRow wrap>
        <Chip selected={usrahId == null} onClick={() => setUsrahId(null)}>{t('all_usrah')}</Chip>
        {usrah.value.map(u => <Chip selected={usrahId === u.id} onClick={() => setUsrahId(u.id)}>{usrahName(u, lang.value)}</Chip>)}
      </ChipRow>
      <button class="btn block" disabled={!title.trim() || busy} onClick={save}>{t('save')}</button>
    </Screen>
  )
}

// =====================================================================
// Manual attendance marking
// =====================================================================
const STATUSES: [string, Key][] = [[HUDUR.HADIR, 'hadir'], [HUDUR.GHAIB, 'ghaib'], [HUDUR.MADHUR, 'madhur']]

export function HudurMarkingScreen({ id }: { id: string }) {
  const [query, setQuery] = useState('')
  const [statuses, setStatuses] = useState<Record<string, string>>({})
  const data = useRemote(async () => {
    const [m, members, hudur, tasjil] = await Promise.all([Repo.majlis(id), Repo.memberSummary(), Repo.hudurFor(id), Repo.tasjilFor(id)])
    const st: Record<string, string> = {}
    hudur.forEach(h => { st[h.member_id] = h.status })
    setStatuses(st)
    const list = members.filter(x => x.is_active && (m.usrah_id == null || x.usrah_id === m.usrah_id || st[x.id] != null))
    return { m, list, registered: new Set(tasjil.map(x => x.member_id)) }
  }, [id])

  const setStatus = (memberId: string, prev: string | undefined, next: string | undefined) => {
    setStatuses(s => { const c = { ...s }; if (next) c[memberId] = next; else delete c[memberId]; return c })
    act(() => (next ? Repo.setHudur(id, memberId, next) : Repo.clearHudur(id, memberId)), msg => {
      setStatuses(s => { const c = { ...s }; if (prev) c[memberId] = prev; else delete c[memberId]; return c })
      toast(msg)
    })
  }

  return (
    <Screen title={t('mark_hudur')}>
      <RemoteContent remote={data}>{({ m, list, registered }) => {
        const q = query.trim().toLowerCase()
        const shown = list.filter(x => !q || x.full_name.toLowerCase().includes(q))
          .sort((a, b) => Number(registered.has(b.id)) - Number(registered.has(a.id)) || a.full_name.localeCompare(b.full_name))
        return <>
          <div class="title-m semibold">{m.title}</div>
          <div class="row gap8">
            <Pill text={t('hadir_count', Object.values(statuses).filter(s => s === HUDUR.HADIR).length)} />
            <Pill text={t('registered_count', registered.size)} color="var(--tertiary)" />
          </div>
          <Field label={t('search')} value={query} onInput={setQuery} />
          {shown.map(x => {
            const current = statuses[x.id]
            const group = usrahName(usrah.value.find(u => u.id === x.usrah_id), lang.value)
            return (
              <Card key={x.id}>
                <div class="row center gap8">
                  <div class="grow col"><span class="semibold">{x.full_name}</span>{group && <span class="body-s muted">{group}</span>}</div>
                  {registered.has(x.id) && <Pill text={t('registered')} color="var(--tertiary)" />}
                </div>
                <div class="row gap6" style={{ marginTop: 8, flexWrap: 'wrap' }}>
                  {STATUSES.map(([s, label]) => (
                    <Chip selected={current === s} onClick={() => setStatus(x.id, current, current === s ? undefined : s)}>{t(label)}</Chip>
                  ))}
                </div>
              </Card>
            )
          })}
        </>
      }}</RemoteContent>
    </Screen>
  )
}
