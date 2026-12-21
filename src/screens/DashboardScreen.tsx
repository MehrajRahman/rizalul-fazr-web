import { useEffect, useState } from 'preact/hooks'
import { num, t } from '../i18n'
import * as Repo from '../data/repo'
import type { Dashboard, DashPerson } from '../data/models'
import { memberNoLabel } from '../data/models'
import { lateUntil, myBlocked, poster, staff as staffSig, superAdmin } from '../data/store'
import { useNow, useRemote } from '../lib/hooks'
import { navigate, R } from '../lib/router'
import { fmtD, fmtDur, fmtTimeD, parseDay } from '../lib/time'
import { openWhatsApp } from '../lib/prefs'
import { Card, ErrorBox, Loading, Meter, NavRow, Ring } from '../ui/components'
import * as I from '../ui/icons'
import { Icon } from '../ui/icons'

const dayMonth = (s: string) => fmtD(s, { day: 'numeric', month: 'short' })

// =====================================================================
// Rizalul Fajr — campaign dashboard (the Fajr tab)
// Everyone sees the overall picture; organizers also get actions and follow-up lists.
// =====================================================================
export function CampaignDashboardScreen() {
  const data = useRemote(() => Repo.dashboard())
  const now = useNow(30_000)
  // refresh the numbers every 2 minutes
  useEffect(() => { const h = setInterval(() => data.reload(), 120_000); return () => clearInterval(h) }, [])
  const d = data.value
  if (!d && data.error) return <div style={{ paddingTop: 'var(--safe-top)' }}><ErrorBox message={data.error} onRetry={data.reload} /></div>
  if (!d) return <div style={{ paddingTop: 'var(--safe-top)' }}><Loading /></div>
  return <DashboardContent d={d} now={now} />
}

function DashboardContent({ d, now }: { d: Dashboard; now: Date }) {
  const staff = !!d.staff && staffSig.value
  const canPost = poster.value
  const c = d.campaign
  const opens = d.window?.opens ? new Date(d.window.opens) : null
  const closes = d.window?.closes ? new Date(d.window.closes) : null
  const late = useRemote(() => lateUntil(d.today), [d.today, superAdmin.value])
  const lateEnd = late.value ? new Date(late.value) : null
  const isLate = !!closes && !!lateEnd && now > closes && now < lateEnd      // super admin only, same day
  const isOpen = !!opens && !!closes && now >= opens && now <= closes
  const afterClose = !!closes && now > closes
  const fixes = useRemote(() => (canPost ? Repo.fajrFixList(null) : Promise.resolve([])), [canPost])
  const blocked = useRemote(() => (canPost ? myBlocked() : Promise.resolve(new Set<string>())), [canPost])
  const fixesForMe = blocked.value ? (fixes.value ?? []).filter(f => !f.mine && !blocked.value!.has(f.member_id)).length : 0

  return (
    <div>
      <Hero d={d} now={now} opens={opens} closes={closes} isOpen={isOpen} isLate={isLate} />
      <div class="col gap14 px16" style={{ paddingBottom: 32 }}>
        <TodayCard d={d} isOpen={isOpen} afterClose={afterClose} />

        {staff && <>
          <div class="row gap10">
            <button class="btn big grow" disabled={!isOpen && !isLate} onClick={() => navigate(R.fajrLive(d.today))}>
              <Icon path={I.Face} />{t('face_short')}
            </button>
            <button class="btn tonal big grow" onClick={() => navigate(R.fajrSheet)}>
              <Icon path={I.Checklist} />{t('checklist')}
            </button>
          </div>
          <div class="row wrap gap8">
            <QuickAction icon={I.PersonAdd} label={t('register_participant')} onClick={() => navigate(R.register)} />
            <QuickAction icon={I.Groups} label={t('participants')} onClick={() => navigate(R.members)} />
            {canPost && c && <QuickAction icon={I.CardGiftcard} label={t('prize_list')} onClick={() => navigate(R.campaignBoard(c.id))} />}
            {canPost && <QuickAction icon={I.Settings} label={t('challenge_settings')} onClick={() => navigate(R.campaigns)} />}
            {canPost && <QuickAction icon={I.Edit} label={t('fix_approvals') + ((fixes.value?.length ?? 0) > 0 ? ` · ${num(fixes.value!.length)}` : '')} onClick={() => navigate(R.fixes)} />}
          </div>
        </>}

        {canPost && fixesForMe > 0 && (
          <button class="banner" style={{ background: 'color-mix(in srgb, var(--fix) 14%, transparent)', border: 0, textAlign: 'left', cursor: 'pointer' }}
            onClick={() => navigate(R.fixes)}>
            <Icon path={I.Edit} color="var(--fix)" />
            <span class="body-m semibold grow" style={{ color: 'var(--fix)' }}>{t('fix_banner', fixesForMe)}</span>
            <Icon path={I.ChevronRight} color="var(--fix)" />
          </button>
        )}

        {d.participants === 0 && (
          <Card>
            <div class="title-m">{t('no_participants_yet')}</div>
            <div class="body-m muted">{t(staff ? 'no_participants_staff' : 'no_participants_public')}</div>
            {staff && <button class="btn" style={{ marginTop: 8 }} onClick={() => navigate(R.register)}>{t('register_participant')}</button>}
          </Card>
        )}

        {/* ---- Organizer follow-up ---- */}
        {staff && (d.at_risk?.length ?? 0) > 0 && (
          <FollowUpCard title={t(afterClose ? 'risk_title_missed' : 'risk_title_waiting')}
            help={t(afterClose ? 'risk_help_missed' : 'risk_help_waiting')} people={d.at_risk!} />
        )}
        {staff && (d.near?.length ?? 0) > 0 && <NearCard people={d.near!} />}
        {staff && ((d.missing_face ?? 0) > 0 || (d.missing_age ?? 0) > 0) && (
          <button class="banner" style={{ background: 'color-mix(in srgb, var(--error-c) 50%, transparent)', border: 0, textAlign: 'left', cursor: 'pointer' }}
            onClick={() => navigate(R.members)}>
            <Icon path={I.WarningAmber} color="var(--error)" />
            <span class="body-m">{t('data_health', d.missing_face ?? 0, d.missing_age ?? 0)}</span>
          </button>
        )}

        {/* ---- Trend ---- */}
        {(d.trend?.length ?? 0) > 0 && (
          <Card>
            <div class="title-s">{t('last_14_days')}</div>
            <div class="body-s muted">{t('trend_help')}</div>
            <div style={{ height: 12 }} />
            <TrendChart points={d.trend!} today={d.today} participants={d.participants} />
          </Card>
        )}

        {/* ---- Milestones ---- */}
        {c && (c.milestones?.length ?? 0) > 0 && (
          <Card onClick={canPost ? () => navigate(R.campaignBoard(c.id)) : undefined}>
            <div class="title-s">{t('milestone_journey')}</div>
            <div class="body-s muted">{t('milestone_journey_help')}</div>
            <div style={{ height: 14 }} />
            <MilestoneJourney d={d} staff={canPost} />
          </Card>
        )}

        {/* ---- Streak spread ---- */}
        {d.participants > 0 && d.buckets?.length === 6 && (
          <Card>
            <div class="title-s">{t('streak_spread')}</div>
            <div class="body-s muted">{t('streak_spread_help')}</div>
            <div style={{ height: 12 }} />
            <StreakSpread buckets={d.buckets} />
          </Card>
        )}

        {/* ---- Top streaks ---- */}
        {(d.top?.length ?? 0) > 0 && (
          <Card onClick={() => navigate(R.board)}>
            <div class="row center">
              <div class="title-s grow">{t('top_streaks')}</div>
              <div class="label-l primary">{t('see_all')}</div>
            </div>
            <div style={{ height: 10 }} />
            <Podium d={d} />
          </Card>
        )}

        {/* ---- Groups ---- */}
        {(d.groups?.length ?? 0) > 1 && (
          <Card>
            <div class="title-s">{t('groups_today')}</div>
            <div style={{ height: 10 }} />
            {d.groups!.map(g => (
              <div class="row center gap8" style={{ padding: '4px 0' }}>
                <div class="body-m clamp1" style={{ width: 110 }}>{g.name}</div>
                <div class="grow"><Meter frac={g.members === 0 ? 0 : g.present / g.members} /></div>
                <div class="label-l tr" style={{ width: 52 }}>{g.present}/{g.members}</div>
              </div>
            ))}
          </Card>
        )}

        {/* ---- For everyone ---- */}
        {!staff && (
          <div class="banner" style={{ background: 'var(--secondary-c)' }}>
            <Icon path={I.Verified} color="var(--secondary)" />
            <span class="body-m">{t('public_note')}</span>
          </div>
        )}
        <NavRow icon={I.EmojiEvents} title={t('leaderboard')} subtitle={t('leaderboard_sub')} onClick={() => navigate(R.board)} />
        <NavRow icon={I.FamilyRestroom} title={t('family_status')} subtitle={t('family_status_sub')} onClick={() => navigate(R.family)} />
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------
// Hero: title, campaign day, Fajr-time countdown
// ---------------------------------------------------------------------
function Hero({ d, now, opens, closes, isOpen, isLate }: { d: Dashboard; now: Date; opens: Date | null; closes: Date | null; isOpen: boolean; isLate: boolean }) {
  const c = d.campaign
  let line = ''
  if (c) {
    if (c.status === 'upcoming') {
      const days = Math.round((parseDay(c.start_date).getTime() - parseDay(d.today).getTime()) / 86400_000)
      line = t('starts_in', dayMonth(c.start_date), days)
    } else if (c.status === 'ended') line = t('challenge_ended')
    else line = c.total_days != null ? t('day_of', c.day_no, c.total_days) : t('day_n', c.day_no)
  }
  return (
    <div class="hero col gap6">
      <div class="label-l secondary" style={{ letterSpacing: 1 }}>{t('rizalul_fajr')}</div>
      <div class="headline" style={{ color: 'var(--on-primary-c)' }}>{c?.title ?? t('no_challenge_yet')}</div>
      {c && <div class="title-m primary">{line}</div>}
      {c && c.status === 'running' && c.total_days != null && <>
        <Meter frac={c.day_no / c.total_days} height={8} />
        <div class="row between label-s muted">
          <span>{dayMonth(c.start_date)}</span><span>{c.end_date ? dayMonth(c.end_date) : ''}</span>
        </div>
      </>}
      <div style={{ height: 2 }} />
      <WindowChip now={now} opens={opens} closes={closes} isOpen={isOpen} isLate={isLate} />
    </div>
  )
}

function WindowChip({ now, opens, closes, isOpen, isLate }: { now: Date; opens: Date | null; closes: Date | null; isOpen: boolean; isLate: boolean }) {
  if (!opens || !closes) return null
  let text: string, color: string
  if (isOpen) { text = t('win_open_for', fmtDur(closes.getTime() - now.getTime()), fmtTimeD(closes)); color = 'var(--primary)' }
  else if (isLate) { text = t('late_open_short'); color = 'var(--secondary)' }
  else if (now < opens) { text = t('win_opens_in', fmtDur(opens.getTime() - now.getTime()), fmtTimeD(opens)); color = 'var(--secondary)' }
  else { text = t('win_closed_today', fmtTimeD(new Date(opens.getTime() + 86400_000))); color = 'var(--muted)' }
  return (
    <div class="row center gap8" style={{ alignSelf: 'flex-start', borderRadius: 999, padding: '6px 12px', color, background: `color-mix(in srgb, ${color} 12%, transparent)` }}>
      {isOpen ? <span class="dot" style={{ background: color }} /> : <Icon path={I.HourglassEmpty} size={16} />}
      <span class="label-l">{text}</span>
    </div>
  )
}

// ---------------------------------------------------------------------
// Today: ring + numbers
// ---------------------------------------------------------------------
function TodayCard({ d, isOpen, afterClose }: { d: Dashboard; isOpen: boolean; afterClose: boolean }) {
  const diff = d.present_today - d.present_yesterday
  return (
    <Card>
      <div class="row center gap16">
        <Ring value={d.present_today} total={d.participants} />
        <div class="col gap6 grow">
          <div class="title-m">{t('present_today')}</div>
          <div class="body-m muted">
            {t('yesterday_n', d.present_yesterday)}{afterClose && diff !== 0 ? '  ·  ' + (diff > 0 ? `▲ ${diff}` : `▼ ${-diff}`) : ''}
          </div>
          {(d.perfect ?? 0) > 0 && (
            <div class="row center gap4 secondary body-s"><Icon path={I.LocalFireDepartment} size={16} />{t('perfect_n', d.perfect!)}</div>
          )}
          <div class="body-s muted">{t(isOpen ? 'today_hint_open' : afterClose ? 'today_hint_closed' : 'today_hint_before')}</div>
        </div>
      </div>
    </Card>
  )
}

function QuickAction({ icon, label, onClick }: { icon: string; label: string; onClick: () => void }) {
  return (
    <button class="chip" style={{ borderRadius: 999, padding: '9px 14px', background: 'var(--surface-lowest)', borderColor: 'var(--outline-v)' }} onClick={onClick}>
      <Icon path={icon} size={18} color="var(--primary)" />{label}
    </button>
  )
}

// ---------------------------------------------------------------------
// 14-day trend (bars; today highlighted, dashed line = everyone)
// ---------------------------------------------------------------------
function TrendChart({ points, today, participants }: { points: { day: string; present: number }[]; today: string; participants: number }) {
  const max = Math.max(participants, ...points.map(p => p.present), 1)
  return (
    <div>
      <div style={{ position: 'relative', height: 120, display: 'flex', alignItems: 'flex-end', borderTop: participants > 0 ? '1px dashed var(--outline)' : undefined }}>
        {points.map(p => {
          const h = p.present === 0 ? 3 : (120 * p.present) / max
          const bg = p.present === 0 ? 'var(--surface-high)' : p.day === today ? 'var(--primary)' : 'color-mix(in srgb, var(--primary) 55%, transparent)'
          return <div style={{ flex: 1, display: 'flex', justifyContent: 'center' }}><div style={{ width: '62%', height: h, background: bg, borderRadius: 6 }} /></div>
        })}
      </div>
      <div class="row" style={{ marginTop: 4 }}>
        {points.map(p => (
          <div class="col center" style={{ flex: 1, minWidth: 0 }}>
            <span class="label-s muted">{p.present > 0 ? p.present : ' '}</span>
            <span class="label-s" style={{ color: p.day === today ? 'var(--primary)' : 'var(--outline)', fontWeight: p.day === today ? 700 : 400 }}>
              {fmtD(p.day, { day: 'numeric' })}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------
// Milestone journey: a path with stations at 14 · 30 · 40 days
// ---------------------------------------------------------------------
function MilestoneJourney({ d, staff }: { d: Dashboard; staff: boolean }) {
  const ms = [...(d.milestones ?? [])].sort((a, b) => a.days - b.days)
  const edge = `${100 / (ms.length * 2)}%`
  return (
    <div style={{ position: 'relative' }}>
      <div style={{ position: 'absolute', top: 23, left: edge, right: edge, borderTop: '3px dashed var(--outline-v)' }} />
      <div class="row">
        {ms.map((m, i) => {
          const last = i === ms.length - 1, any = m.reached > 0, pending = m.reached - m.given
          return (
            <div class="col center grow" style={{ position: 'relative' }}>
              <div style={{ width: 48, height: 48, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: any ? 'var(--primary)' : 'var(--surface-high)' }}>
                <Icon path={last ? I.EmojiEvents : I.CardGiftcard} color={any ? 'var(--on-primary)' : 'var(--muted)'} />
              </div>
              <div class="label-l semibold" style={{ marginTop: 6 }}>{t('day_n', m.days)}</div>
              <div class="body-s muted">{t('reached_n', m.reached)}</div>
              {staff && pending > 0 && <span class="pill label-s" style={{ marginTop: 2, color: 'var(--secondary)', background: 'color-mix(in srgb, var(--secondary) 15%, transparent)' }}>{t('gifts_to_give', pending)}</span>}
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------
// Streak spread: one bar split into 0 · 1–6 · 7–13 · 14–29 · 30–39 · 40+
// ---------------------------------------------------------------------
function StreakSpread({ buckets }: { buckets: number[] }) {
  const total = Math.max(buckets.reduce((a, b) => a + b, 0), 1)
  const colors = ['var(--outline-v)', ...[0, 1, 2, 3, 4].map(i => `color-mix(in srgb, var(--primary) ${25 + i * 18.75}%, var(--primary-c))`)]
  const labels = ['0', '1–6', '7–13', '14–29', '30–39', '40+']
  return (
    <>
      <div class="row gap4" style={{ height: 22 }}>
        {buckets.map((n, i) => n > 0 && <div style={{ width: `${(n / total) * 100}%`, background: colors[i], borderRadius: 6, minWidth: 2 }} />)}
      </div>
      <div style={{ height: 10 }} />
      <div class="row wrap" style={{ gap: '6px 12px' }}>
        {buckets.map((n, i) => (
          <div class="row center gap4"><span style={{ width: 10, height: 10, borderRadius: 3, background: colors[i] }} /><span class="label-m muted">{labels[i]}: {n}</span></div>
        ))}
      </div>
    </>
  )
}

// ---------------------------------------------------------------------
// Podium for the top 3 + the next two
// ---------------------------------------------------------------------
const MEDAL: Record<number, string> = { 1: '#D4A017', 2: '#9AA5AE', 3: '#B0773C' }
function Podium({ d }: { d: Dashboard }) {
  const top = d.top ?? []
  const order = ([[2, top[1]], [1, top[0]], [3, top[2]]] as const).filter(([, p]) => p)
  return (
    <>
      <div class="row gap8" style={{ alignItems: 'flex-end' }}>
        {order.map(([rank, p]) => (
          <div class="col center grow">
            <div class="label-l tc clamp2">{p!.name}</div>
            <div style={{ height: 4 }} />
            <div class="col center jcenter w100" style={{ height: rank === 1 ? 84 : rank === 2 ? 64 : 50, borderRadius: '12px 12px 0 0', background: `color-mix(in srgb, ${MEDAL[rank]} 22%, transparent)` }}>
              <div style={{ width: 24, height: 24, borderRadius: '50%', background: MEDAL[rank], color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 12 }}>{rank}</div>
              <div class="label-m semibold">{t('streak_short', p!.cur)}</div>
            </div>
          </div>
        ))}
      </div>
      {top.slice(3).map((p, i) => (
        <div class="row center" style={{ paddingTop: 8 }}>
          <span class="muted" style={{ width: 28 }}>{i + 4}</span>
          <span class="grow clamp1">{p.name}</span>
          <span class="label-l primary">{t('streak_short', p.cur)}</span>
        </div>
      ))}
    </>
  )
}

// ---------------------------------------------------------------------
// Organizer lists
// ---------------------------------------------------------------------
function FollowUpCard({ title, help, people }: { title: string; help: string; people: DashPerson[] }) {
  const [expanded, setExpanded] = useState(false)
  return (
    <Card>
      <div class="row center gap8">
        <Icon path={I.WarningAmber} color="var(--secondary)" />
        <div class="title-s grow">{title} · {people.length}</div>
      </div>
      <div class="body-s muted">{help}</div>
      <div style={{ height: 6 }} />
      {(expanded ? people : people.slice(0, 4)).map(p => (
        <div class="row center" style={{ padding: '2px 0' }}>
          <div class="grow col">
            <span class="semibold clamp1">{p.name}</span>
            <span class="body-s muted">{[memberNoLabel(p.num), t('streak_short', p.cur)].filter(Boolean).join(' · ')}</span>
          </div>
          {p.phone && <>
            <button class="icon-btn" onClick={() => openWhatsApp(p.phone, t('wa_reminder', p.name))} aria-label="WhatsApp"><Icon path={I.Share} color="var(--primary)" /></button>
            <a class="icon-btn" href={`tel:${p.phone}`} aria-label={p.phone}><Icon path={I.Call} color="var(--primary)" /></a>
          </>}
          <button class="icon-btn" onClick={() => navigate(R.member(p.id))}><Icon path={I.ChevronRight} color="var(--outline)" /></button>
        </div>
      ))}
      {people.length > 4 && <button class="btn text" onClick={() => setExpanded(!expanded)}>{expanded ? t('show_less') : t('show_all_n', people.length)}</button>}
    </Card>
  )
}

function NearCard({ people }: { people: DashPerson[] }) {
  return (
    <Card>
      <div class="row center gap8">
        <Icon path={I.CardGiftcard} color="var(--secondary)" />
        <div class="title-s">{t('almost_there')} · {people.length}</div>
      </div>
      <div class="body-s muted">{t('almost_there_help')}</div>
      <div style={{ height: 6 }} />
      {people.slice(0, 8).map(p => (
        <button class="row center w100" style={{ padding: '6px 0', background: 'none', border: 0, cursor: 'pointer', textAlign: 'left' }} onClick={() => navigate(R.member(p.id))}>
          <span class="grow clamp1 semibold">{p.name}</span>
          <span class="label-l secondary">{t('days_to_gift', (p.next ?? 0) - p.cur, p.next ?? 0)}</span>
        </button>
      ))}
    </Card>
  )
}

// ---------------------------------------------------------------------
// Small card for the Home screen
// ---------------------------------------------------------------------
export function CampaignHomeCard({ d, onOpen }: { d: Dashboard; onOpen: () => void }) {
  const c = d.campaign
  let line: string
  if (!c) line = t('present_today_n', d.present_today, d.participants)
  else if (c.status === 'upcoming') line = t('starts_on', c.start_date)
  else if (c.status === 'ended') line = t('challenge_ended')
  else line = (c.total_days != null ? t('day_of', c.day_no, c.total_days) : t('day_n', c.day_no)) + ' · ' + t('present_today_n', d.present_today, d.participants)
  return (
    <Card onClick={onOpen}>
      <div class="row center gap14">
        <Ring value={d.present_today} total={d.participants} size={64} />
        <div class="col grow">
          <div class="label-m secondary">{t('rizalul_fajr')}</div>
          <div class="title-m clamp2">{c?.title ?? t('no_challenge_yet')}</div>
          <div class="body-s muted">{line}</div>
        </div>
      </div>
    </Card>
  )
}
