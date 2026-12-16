import { lang, t } from '../i18n'
import * as Repo from '../data/repo'
import { ilmText, levelOf, usrahName } from '../data/models'
import { profile, usrah } from '../data/store'
import { useRemote } from '../lib/hooks'
import { navigate, R } from '../lib/router'
import { fmtDateTime, isoDay } from '../lib/time'
import { isNewNotice, Prefs } from '../lib/prefs'
import { accessLabel } from './AccessScreens'
import { ArabicText, Card, DawnHeader, NavRow, RemoteContent, SectionTitle } from '../ui/components'
import * as I from '../ui/icons'
import { Icon } from '../ui/icons'
import { CampaignHomeCard } from './DashboardScreen'
import { NextPrayerCard } from './PrayerScreens'
import { QuranHomeCard } from './QuranScreens'
import { ilmKindLabel } from './IlmScreens'

const ok = <T,>(p: Promise<T>) => p.catch(() => null)

/** "Md. Mahamudur Rahman" → "Mahamudur" (skips common name prefixes). */
function shortName(full: string): string {
  const prefixes = new Set(['md', 'md.', 'mohammad', 'mohammed', 'muhammad', 'mohd', 'mohd.', 'sk', 'sk.', 'sheikh', 'shaikh', 'mst', 'mst.', 'mrs', 'mr', 'mr.'])
  const words = full.trim().split(/\s+/).filter(Boolean)
  return words.find(w => !prefixes.has(w.toLowerCase())) ?? words[0] ?? ''
}

export function HomeScreen() {
  const p = profile.value!
  const group = usrahName(usrah.value.find(u => u.id === p.usrah_id), lang.value)
  const data = useRemote(async () => {
    const [campaign, ayah, next, ilan, quran, days] = await Promise.all([
      ok(Repo.dashboard()), ok(Repo.ilmOfDay('ayah')), ok(Repo.majalis(true, 1)), ok(Repo.ilanat(20)),
      ok(Repo.quranStats()), ok(Repo.quranDays(isoDay(new Date()))),
    ])
    const seen = Prefs.noticesSeenAt
    const unseen = (ilan ?? []).filter(i => isNewNotice(i.created_at, seen))
      .sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))
    return { campaign, ayah, next: next?.[0] ?? null, ilan: ilan?.[0] ?? null, unseen, quran, quranToday: days?.[0]?.pages ?? 0 }
  })

  return (
    <div>
      <DawnHeader
        title={`${t('salam')}, ${shortName(p.full_name)}`}
        subtitle={[accessLabel(levelOf(p)), group].filter(Boolean).join(' · ')}
        trailing={<button class="icon-btn" onClick={() => navigate(R.profile)} aria-label={t('nav_profile')}>
          <Icon path={I.AccountCircle} size={32} color="var(--primary)" />
        </button>}
      />
      <RemoteContent remote={data}>{d => (
        <div class="col gap12" style={{ padding: '8px 16px 16px' }}>
          {d.unseen.length > 0 && <NewNoticeCard title={d.unseen[0].title} body={d.unseen[0].body} count={d.unseen.length} />}
          {d.campaign && <CampaignHomeCard d={d.campaign} onOpen={() => navigate(R.fajr)} />}
          <NextPrayerCard onOpen={() => navigate(R.prayer)} />
          {d.quran && <QuranHomeCard stats={d.quran} todayPages={d.quranToday} onOpen={() => navigate(R.quran)} />}
          {d.ayah && (
            <Card>
              <div class="label-l secondary">{t('ayah_of_day')}</div>
              <div style={{ height: 8 }} />
              {d.ayah.arabic_text?.trim() && <><ArabicText text={d.ayah.arabic_text} color="var(--primary)" /><div style={{ height: 6 }} /></>}
              {ilmText(d.ayah, lang.value) && <div class="body-l pre">{ilmText(d.ayah, lang.value)}</div>}
              {d.ayah.reference && <div class="label-m muted" style={{ marginTop: 4 }}>— {d.ayah.reference} · {ilmKindLabel(d.ayah.kind)}</div>}
            </Card>
          )}
          <SectionTitle text={t('community')} />
          <NavRow icon={I.EventNote} title={t('nav_majalis')}
            subtitle={d.next ? `${d.next.title} · ${fmtDateTime(d.next.starts_at)}` : t('no_majalis')} onClick={() => navigate(R.majalis)} />
          <NavRow icon={I.Campaign} title={t('nav_ilanat')} subtitle={d.ilan?.title ?? t('no_ilanat')} onClick={() => navigate(R.ilanat)} />
          <NavRow icon={I.FamilyRestroom} title={t('family_status')} subtitle={t('family_status_sub')} onClick={() => navigate(R.family)} />
        </div>
      )}</RemoteContent>
    </div>
  )
}

/** Shown at the top of Home until the Notices list is opened. */
function NewNoticeCard({ title, body, count }: { title: string; body: string; count: number }) {
  return (
    <Card onClick={() => navigate(R.ilanat)} style={{ background: 'var(--secondary-c)', borderColor: 'transparent' }}>
      <div class="row center gap12">
        <span style={{ position: 'relative', display: 'flex', flex: 'none' }}>
          <Icon path={I.Campaign} size={30} color="var(--secondary)" />
          <span class="dot" style={{ position: 'absolute', top: -2, right: -3, width: 10, height: 10, background: 'var(--error)' }} />
        </span>
        <div class="col grow" style={{ minWidth: 0 }}>
          <div class="label-m secondary">{count > 1 ? t('notice_new_n', count) : t('notice_new')}</div>
          <div class="title-m clamp2">{title}</div>
          <div class="body-s muted clamp2">{body}</div>
        </div>
        <Icon path={I.ChevronRight} color="var(--outline)" />
      </div>
    </Card>
  )
}
