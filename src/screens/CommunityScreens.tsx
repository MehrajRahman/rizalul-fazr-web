import { useEffect, useState } from 'preact/hooks'
import { num, t } from '../i18n'
import * as Repo from '../data/repo'
import { memberNoLabel, type FamilyStatus, type LeaderRow } from '../data/models'
import { poster } from '../data/store'
import { act, toast, useRemote } from '../lib/hooks'
import { back } from '../lib/router'
import { Prefs } from '../lib/prefs'
import { Card, Chip, ChipRow, DawnHeader, EmptyBox, Field, Meter, RemoteContent, Screen } from '../ui/components'
import * as I from '../ui/icons'
import { Icon } from '../ui/icons'

// =====================================================================
// Leaderboard — everyone can see it
// =====================================================================
type Metric = 'month' | 'streak' | 'total'
type Ranked = LeaderRow & { value: number; place: number | null }

const METRIC_VALUE: Record<Metric, (r: LeaderRow) => number> = {
  month: r => r.month_days, streak: r => r.streak, total: r => r.total,
}
const METRIC_UNIT: Record<Metric, 'days_this_month' | 'days_in_row' | 'lb_days_total'> = {
  month: 'days_this_month', streak: 'days_in_row', total: 'lb_days_total',
}
const MEDAL: Record<number, string> = { 1: '#D4A017', 2: '#9AA5AE', 3: '#B0773C' }

/** Sort by the chosen number; equal numbers share a place (1, 1, 3). Nobody with 0 gets a place. */
function rank(rows: LeaderRow[], metric: Metric): Ranked[] {
  const v = METRIC_VALUE[metric]
  const sorted = [...rows].sort((a, b) =>
    v(b) - v(a) || b.month_days - a.month_days || b.streak - a.streak || b.total - a.total
    || (a.full_name ?? '').localeCompare(b.full_name ?? ''))
  let place = 0
  return sorted.map((r, i) => {
    const value = v(r)
    if (i === 0 || value !== v(sorted[i - 1])) place = i + 1
    return { ...r, value, place: value > 0 ? place : null }
  })
}

export function LeaderboardScreen() {
  const [metric, setMetric] = useState<Metric>('month')
  const [unit, setUnit] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const data = useRemote(() => Repo.leaderboard())

  return (
    <div>
      <DawnHeader title={t('leaderboard')} subtitle={t('leaderboard_sub')}
        trailing={<button class="icon-btn" onClick={data.reload} disabled={data.loading} aria-label={t('reload')}>
          <Icon path={I.Refresh} color="var(--primary)" />
        </button>} />
      <div class="px16">
        <div class="segmented full">
          {(['month', 'streak', 'total'] as const).map(m => (
            <button class={metric === m ? 'on' : ''} onClick={() => setMetric(m)} aria-pressed={metric === m}>
              {t(m === 'month' ? 'this_month' : m === 'streak' ? 'lb_streak' : 'lb_all_time')}
            </button>
          ))}
        </div>
      </div>
      <RemoteContent remote={data}>{rows => {
        if (rows.length === 0) return <EmptyBox text={t('lb_empty')} />
        const units = [...new Set(rows.map(r => r.usrah_name).filter((u): u is string => !!u))].sort()
        const inUnit = unit && units.includes(unit) ? rows.filter(r => r.usrah_name === unit) : rows
        const ranked = rank(inUnit, metric)
        const q = query.trim().toLowerCase()
        const shown = q ? ranked.filter(r => (r.full_name ?? '').toLowerCase().includes(q)) : ranked
        const podium = !q && ranked.length >= 3 && ranked[2].place != null
        const list = podium ? shown.slice(3) : shown
        const me = ranked.find(r => r.is_me)
        return (
          <div class="col gap10 p16">
            {poster.value && <StreakPdfButton />}
            {units.length > 1 && (
              <ChipRow>
                <Chip selected={!unit} onClick={() => setUnit(null)}>{t('lb_everyone')}</Chip>
                {units.map(u => <Chip selected={unit === u} onClick={() => setUnit(unit === u ? null : u)}>{u}</Chip>)}
              </ChipRow>
            )}
            {me && <MyPlaceCard me={me} ranked={ranked} metric={metric} />}
            {podium && <PodiumCard top={ranked.slice(0, 3)} metric={metric} />}
            {ranked.length > 12 && (
              <input class="search" type="search" value={query} placeholder={t('lb_search')}
                onInput={e => setQuery((e.target as HTMLInputElement).value)} />
            )}
            {list.map(r => <LeaderRowView r={r} metric={metric} key={r.member_id} />)}
            {q && shown.length === 0 && <EmptyBox text={t('lb_no_match')} />}
            {!unit && !q && units.length > 1 && <UnitStandings rows={rows} metric={metric} onPick={setUnit} />}
          </div>
        )
      }}</RemoteContent>
    </div>
  )
}

const PDF_UNDER_AGE = 25
const PDF_FROM = '2026-12-12'      // the PDF ignores attendance before this day; the leaderboard still counts it

/** Special organizers + super admin: everyone under 25 with a running streak, as a PDF. */
function StreakPdfButton() {
  const [busy, setBusy] = useState(false)
  const download = async () => {
    setBusy(true)
    await act(async () => {
      const [marks, people, day, pdf] = await Promise.all([Repo.fajrSince(PDF_FROM), Repo.memberSummary(), Repo.localToday(), import('../lib/streakPdf')])
      const counts = pdf.countStreaks(marks, day)
      const running = people.filter(p => p.is_active).map(p => ({ ...p, ...(counts.get(p.id) ?? { streak: 0, total: 0 }) })).filter(p => p.streak > 0)
        .sort((a, b) => b.streak - a.streak || b.total - a.total || a.full_name.localeCompare(b.full_name))
      const noAge = running.filter(p => p.age == null).length
      const rows = running.filter(p => p.age != null && p.age < PDF_UNDER_AGE)
        .map(p => ({ name: p.full_name, no: memberNoLabel(p.member_no) ?? '', streak: p.streak, total: p.total }))
      if (rows.length === 0) { toast(t('streak_pdf_none')); return }
      await pdf.saveFile(await pdf.streakPdf(rows, PDF_FROM, day))
      if (noAge > 0) toast(t('streak_pdf_no_age', noAge))
    })
    setBusy(false)
  }
  return (
    <button class="navrow" onClick={download} disabled={busy}>
      <span class="navrow-icon">{busy ? <span class="spinner small" /> : <Icon path={I.Download} size={22} />}</span>
      <span class="grow col">
        <span class="title-s">{t('streak_pdf')}</span>
        <span class="muted body-s">{t('streak_pdf_help')}</span>
      </span>
    </button>
  )
}

function LeaderRowView({ r, metric }: { r: Ranked; metric: Metric }) {
  // the other two numbers, small, under the name
  const extra = [
    metric !== 'streak' && r.streak > 0 ? t('streak_short', r.streak) : null,
    metric !== 'month' ? t('lb_month_short', r.month_days) : null,
    metric !== 'total' ? t('lb_total_short', r.total) : null,
  ].filter(Boolean).join('  ·  ')
  return (
    <div id={'lb-' + r.member_id} class="list-row" style={{ cursor: 'default', background: r.is_me ? 'var(--primary-c)' : undefined, opacity: r.place == null ? 0.7 : 1 }}>
      <RankBadge rank={r.place} />
      <div class="grow col" style={{ marginLeft: 2, minWidth: 0 }}>
        <span class="semibold clamp2">{r.full_name ?? '—'}{r.is_me && <span class="label-s primary"> · {t('you')}</span>}</span>
        <span class="body-s muted clamp1">{[r.usrah_name, extra].filter(Boolean).join('  ·  ')}</span>
      </div>
      <div class="col" style={{ alignItems: 'flex-end', flex: 'none' }}>
        <span class="title-l primary">{num(r.value)}</span>
        <span class="label-s muted">{t(METRIC_UNIT[metric])}</span>
      </div>
    </div>
  )
}

function RankBadge({ rank }: { rank: number | null }) {
  const medal = rank != null ? MEDAL[rank] : undefined
  return <div class="badge-num" style={{ background: medal ?? 'var(--surface-high)', color: medal ? '#fff' : 'var(--on-bg)' }}>{rank != null ? num(rank) : '–'}</div>
}

/** "You are #5 — 2 days behind Abdullah (#4)". Tapping it scrolls to your row. */
function MyPlaceCard({ me, ranked, metric }: { me: Ranked; ranked: Ranked[]; metric: Metric }) {
  const ahead = [...ranked].reverse().find(r => r.value > me.value)    // the closest person above
  const tied = ranked.filter(r => r.value === me.value && !r.is_me).length
  let line: string
  if (me.place == null) line = t(metric === 'streak' ? 'lb_start_streak' : 'lb_start')
  else if (!ahead) line = tied > 0 ? t('lb_top_tied', tied) : t('lb_top')
  else line = t(ahead.value - me.value === 1 ? 'lb_behind_one' : 'lb_behind', ahead.value - me.value, ahead.full_name ?? '—', ahead.place ?? 0)
  return (
    <Card onClick={() => document.getElementById('lb-' + me.member_id)?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
      style={{ background: 'var(--primary-c)', borderColor: 'transparent' }}>
      <div class="row center gap14">
        <div class="col center jcenter" style={{ width: 58, height: 58, borderRadius: '50%', flex: 'none', background: 'var(--primary)', color: 'var(--on-primary)' }}>
          <span class="label-s" style={{ opacity: 0.85 }}>{t('lb_rank')}</span>
          <span style={{ fontSize: 20, fontWeight: 700, lineHeight: 1 }}>{me.place != null ? num(me.place) : '–'}</span>
        </div>
        <div class="col grow" style={{ minWidth: 0 }}>
          <div class="label-m secondary">{t('lb_your_place', num(ranked.length))}</div>
          <div class="title-m">{num(me.value)} {t(METRIC_UNIT[metric])}</div>
          <div class="body-s muted">{line}</div>
        </div>
      </div>
    </Card>
  )
}

function PodiumCard({ top, metric }: { top: Ranked[]; metric: Metric }) {
  const order = [top[1], top[0], top[2]]
  const heights = [64, 84, 50]
  return (
    <Card>
      <div class="row gap8" style={{ alignItems: 'flex-end' }}>
        {order.map((p, i) => {
          const medal = MEDAL[p.place ?? 0] ?? 'var(--outline)'
          return (
            <div id={'lb-' + p.member_id} class="col center grow" style={{ minWidth: 0 }} key={p.member_id}>
              {i === 1 && <Icon path={I.EmojiEvents} color={MEDAL[1]} size={22} />}
              <div class="label-l tc clamp2" style={{ color: p.is_me ? 'var(--primary)' : undefined, fontWeight: p.is_me ? 700 : undefined }}>{p.full_name ?? '—'}</div>
              {p.usrah_name && <div class="label-s muted tc clamp1">{p.usrah_name}</div>}
              <div style={{ height: 4 }} />
              <div class="col center jcenter w100 gap4" style={{ height: heights[i], borderRadius: '12px 12px 0 0', background: `color-mix(in srgb, ${medal} 22%, transparent)` }}>
                <div style={{ width: 24, height: 24, borderRadius: '50%', background: medal, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 12 }}>{num(p.place ?? 0)}</div>
                <div class="label-m semibold">{metric === 'streak' ? t('streak_short', p.value) : num(p.value)}</div>
              </div>
            </div>
          )
        })}
      </div>
      <div class="label-s muted tc" style={{ marginTop: 6 }}>{t(METRIC_UNIT[metric])}</div>
    </Card>
  )
}

/** Units compared fairly: the average per member, so a small unit can beat a big one. */
function UnitStandings({ rows, metric, onPick }: { rows: LeaderRow[]; metric: Metric; onPick: (u: string) => void }) {
  const v = METRIC_VALUE[metric]
  const groups = new Map<string, LeaderRow[]>()
  rows.forEach(r => { if (r.usrah_name) groups.set(r.usrah_name, [...(groups.get(r.usrah_name) ?? []), r]) })
  const list = [...groups].map(([name, rs]) => ({ name, members: rs.length, avg: rs.reduce((s, r) => s + v(r), 0) / rs.length }))
    .sort((a, b) => b.avg - a.avg)
  const max = Math.max(...list.map(g => g.avg), 1)
  return (
    <Card>
      <div class="row center gap8"><Icon path={I.Groups} color="var(--secondary)" /><div class="title-s">{t('lb_units')}</div></div>
      <div class="body-s muted">{t('lb_units_help')}</div>
      <div style={{ height: 8 }} />
      {list.map((g, i) => (
        <button class="row center gap8 w100" style={{ padding: '6px 0', background: 'none', border: 0, cursor: 'pointer', textAlign: 'left' }} onClick={() => onPick(g.name)}>
          <span class="label-l muted" style={{ width: 20 }}>{num(i + 1)}</span>
          <div class="col" style={{ width: 110, minWidth: 0 }}>
            <span class="body-m clamp1">{g.name}</span>
            <span class="label-s muted">{t('lb_members_n', g.members)}</span>
          </div>
          <div class="grow"><Meter frac={g.avg / max} /></div>
          <span class="label-l tr primary" style={{ width: 40 }}>{num(Math.round(g.avg * 10) / 10)}</span>
        </button>
      ))}
    </Card>
  )
}

// =====================================================================
// Family status — for children without a phone. Works without signing in.
// =====================================================================
export function FamilyStatusScreen({ onBack = back }: { onBack?: () => void }) {
  const [codes, setCodes] = useState<string[]>(() => [...Prefs.familyCodes].sort())
  const [statuses, setStatuses] = useState<Record<string, FamilyStatus | null>>({})
  const [input, setInput] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    codes.forEach(c => {
      if (!(c in statuses)) Repo.statusByCode(c).catch(() => null).then(s => setStatuses(m => ({ ...m, [c]: s })))
    })
  }, [codes])

  async function add() {
    setBusy(true)
    const s = await Repo.statusByCode(input).catch(() => null)
    if (!s) setError(t('code_not_found'))
    else {
      setStatuses(m => ({ ...m, [s.code]: s }))
      const next = [...new Set([...codes, s.code])].sort()
      setCodes(next); Prefs.familyCodes = next; setInput('')
    }
    setBusy(false)
  }
  function remove(code: string) {
    const next = codes.filter(c => c !== code)
    setCodes(next); Prefs.familyCodes = next
  }

  return (
    <Screen title={t('family_status')} onBack={onBack}>
      <div class="muted">{t('family_help')}</div>
      <div class="row center gap8">
        <div class="grow">
          <Field value={input} placeholder={t('family_code')} capitalize="characters" error={!!error}
            onInput={v => { setInput(v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)); setError(null) }} />
        </div>
        <button class="btn" disabled={input.length !== 8 || busy} onClick={add}>{t('add')}</button>
      </div>
      {error && <div class="error body-s">{error}</div>}
      {codes.length === 0 && <EmptyBox text={t('no_children')} />}
      {codes.map(code => {
        const s = statuses[code]
        return s ? <FamilyStatusCard s={s} onRemove={() => remove(code)} key={code} /> : <Card key={code}>{code}</Card>
      })}
    </Screen>
  )
}

export function FamilyStatusCard({ s, onRemove }: { s: FamilyStatus; onRemove?: () => void }) {
  const c = s.campaign
  return (
    <Card>
      <div class="row center">
        <div class="grow col">
          <span class="title-m">{s.name}</span>
          <span class="body-s muted">{[s.usrah, s.code].filter(Boolean).join(' · ')}</span>
        </div>
        {onRemove && <button class="icon-btn" onClick={onRemove} aria-label={t('remove')}><Icon path={I.Close} color="var(--outline)" /></button>}
      </div>
      <div class="row center gap8" style={{ marginTop: 8 }}>
        <Icon path={s.today ? I.CheckCircle : I.HourglassEmpty} color={s.today ? 'var(--primary)' : 'var(--secondary)'} />
        <span class="semibold">{t(s.today ? 'fajr_today_done' : 'fajr_today_not')}</span>
      </div>
      <div class="row between" style={{ marginTop: 10 }}>
        <MiniStat value={String(s.streak)} label={t('current_streak')} />
        <MiniStat value={String(s.month_days)} label={t('this_month')} />
        <MiniStat value={s.rank != null ? `#${s.rank}` : '—'} label={t('rank_of', s.members)} />
      </div>
      {c && (
        <div style={{ marginTop: 12 }}>
          <div class="label-l secondary">{c.title}</div>
          <div style={{ height: 4 }} />
          <MilestoneBar current={c.current} best={c.best} milestones={c.milestones ?? [14, 30, 40]} target={c.target} />
          <div class="body-s" style={{ marginTop: 4 }}>{progressText(c.current, c.best, c.milestones ?? [14, 30, 40], c.target)}</div>
        </div>
      )}
      {(s.last14?.length ?? 0) > 0 && (
        <div style={{ marginTop: 10 }}>
          <div class="label-m muted">{t('last_14_days')}</div>
          <div class="row between" style={{ marginTop: 4 }}>
            {s.last14!.map(done => <span style={{ width: 16, height: 16, borderRadius: '50%', background: done ? 'var(--primary)' : 'var(--surface-high)' }} />)}
          </div>
        </div>
      )}
    </Card>
  )
}

export function progressText(current: number, best: number, milestones: number[], target: number): string {
  const next = [...milestones].sort((a, b) => a - b).find(m => m > current)
  if (best >= target) return t('campaign_completed')
  if (next != null) return t('days_to_next', current, next - current, next)
  return t('campaign_progress', current, target)
}

function MiniStat({ value, label }: { value: string; label: string }) {
  return (
    <div class="col center">
      <span class="primary semibold" style={{ fontSize: 22 }}>{value}</span>
      <span class="label-s muted tc">{label}</span>
    </div>
  )
}

/** Progress bar with milestone dots (e.g. 14, 30, 40). */
export function MilestoneBar({ current, best, milestones, target }: { current: number; best: number; milestones: number[]; target: number }) {
  const ms = [...milestones].sort((a, b) => a - b)
  const max = Math.max(target, ms[ms.length - 1] ?? target)
  const top = ms[ms.length - 1]
  return (
    <div>
      <Meter frac={current / max} />
      <div class="row between" style={{ marginTop: 6 }}>
        {ms.map(m => {
          const reached = best >= m
          return (
            <span class="row center gap4 label-m" style={{ padding: '4px 10px', borderRadius: 999, background: reached ? 'var(--primary)' : 'var(--surface-high)', color: reached ? 'var(--on-primary)' : 'var(--muted)' }}>
              <Icon path={m === top ? I.EmojiEvents : I.CardGiftcard} size={14} />{t('day_n', m)}
            </span>
          )
        })}
      </div>
    </div>
  )
}
