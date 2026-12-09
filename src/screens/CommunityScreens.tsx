import { useEffect, useState } from 'preact/hooks'
import { t } from '../i18n'
import * as Repo from '../data/repo'
import type { FamilyStatus, LeaderRow } from '../data/models'
import { useRemote } from '../lib/hooks'
import { back } from '../lib/router'
import { Prefs } from '../lib/prefs'
import { Card, DawnHeader, EmptyBox, Field, Meter, RemoteContent, Screen } from '../ui/components'
import * as I from '../ui/icons'
import { Icon } from '../ui/icons'

// =====================================================================
// Leaderboard — everyone can see it
// =====================================================================
export function LeaderboardScreen() {
  const [byStreak, setByStreak] = useState(false)
  const data = useRemote(() => Repo.leaderboard())
  return (
    <div>
      <DawnHeader title={t('leaderboard')} subtitle={t('leaderboard_sub')} />
      <div class="px16">
        <div class="segmented full">
          <button class={!byStreak ? 'on' : ''} onClick={() => setByStreak(false)}>{t('this_month')}</button>
          <button class={byStreak ? 'on' : ''} onClick={() => setByStreak(true)}>{t('current_streak')}</button>
        </div>
      </div>
      <RemoteContent remote={data}>{rows => {
        const sorted: LeaderRow[] = byStreak ? [...rows].sort((a, b) => b.streak - a.streak || b.month_days - a.month_days) : rows
        if (sorted.length === 0) return <EmptyBox text="—" />
        return (
          <div class="col gap8 p16">
            {sorted.map((r, i) => {
              const rank = i + 1
              const value = byStreak ? r.streak : r.month_days
              return (
                <div class="list-row" style={{ cursor: 'default', background: r.is_me ? 'var(--primary-c)' : undefined }} key={r.member_id}>
                  <RankBadge rank={rank} />
                  <div class="grow col" style={{ marginLeft: 2 }}>
                    <span class="semibold clamp2">{r.full_name ?? '—'}</span>
                    {r.usrah_name && <span class="body-s muted">{r.usrah_name}</span>}
                  </div>
                  <div class="col" style={{ alignItems: 'flex-end' }}>
                    <span class="title-l primary">{value}</span>
                    <span class="label-s muted">{t(byStreak ? 'days_in_row' : 'days_this_month')}</span>
                  </div>
                </div>
              )
            })}
          </div>
        )
      }}</RemoteContent>
    </div>
  )
}

function RankBadge({ rank }: { rank: number }) {
  const color = rank === 1 ? '#D4A017' : rank === 2 ? '#9AA5AE' : rank === 3 ? '#B0773C' : 'var(--surface-high)'
  return <div class="badge-num" style={{ background: color, color: rank <= 3 ? '#fff' : 'var(--on-bg)' }}>{rank}</div>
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
