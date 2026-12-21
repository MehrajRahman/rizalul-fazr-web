import type { ComponentChildren } from 'preact'
import { lang, t } from './i18n'
import { configured } from './data/repo'
import { loadError, poster, profile, refresh, session, signOut, staff, superAdmin } from './data/store'
import { toastMsg } from './lib/hooks'
import { R, route, switchTab } from './lib/router'
import { Icon } from './ui/icons'
import * as I from './ui/icons'
import { Loading } from './ui/components'
import { AuthScreen } from './screens/AuthScreen'
import { HomeScreen } from './screens/HomeScreen'
import { CampaignDashboardScreen } from './screens/DashboardScreen'
import { FamilyStatusScreen, LeaderboardScreen } from './screens/CommunityScreens'
import { IlmScreen, IlmFormScreen, IlanatScreen, IlanFormScreen } from './screens/IlmScreens'
import { MajalisScreen, MajlisDetailScreen, MajlisFormScreen, HudurMarkingScreen } from './screens/MajalisScreens'
import { ProfileScreen } from './screens/ProfileScreen'
import { PrayerTimesScreen } from './screens/PrayerScreens'
import { QuranScreen, QuranIndexScreen, QuranReaderScreen } from './screens/QuranScreens'
import { QuizScreen, QuizFormScreen, QuizResultsScreen } from './screens/QuizScreens'
import { IdarahScreen, MembersScreen, MemberDetailScreen, MemberFormScreen, UsrahScreen } from './screens/IdarahScreens'
import { CampaignsScreen, CampaignFormScreen, CampaignBoardScreen, FajrSheetScreen, FixApprovalsScreen } from './screens/FajrScreens'
import { RegisterParticipantScreen } from './screens/RegisterScreen'
import { FaceEnrollScreen, FajrLiveScreen } from './screens/FaceScreens'
import { AccessScreen, ActivityLogScreen, LimitsScreen } from './screens/AccessScreens'

const TABS = [
  { route: R.home, label: 'nav_home', icon: I.Home },
  { route: R.fajr, label: 'nav_campaign', icon: I.WbTwilight },
  { route: R.board, label: 'nav_board', icon: I.EmojiEvents },
  { route: R.ilm, label: 'nav_ilm', icon: I.AutoStories },
  { route: R.idarah, label: 'nav_idarah', icon: I.AdminPanelSettings, staffOnly: true },
] as const

function Centered({ children }: { children: ComponentChildren }) {
  return <div class="col center jcenter gap12 p16 tc" style={{ minHeight: '100dvh' }}>{children}</div>
}

export function App() {
  void lang.value   // re-render everything when the language changes
  const toast = toastMsg.value
  return (
    <>
      <Root />
      {toast && <div class="toast" key={toast.id} role="status">{toast.text}</div>}
    </>
  )
}

function Root() {
  if (!configured) return <Centered>{t('missing_config')}</Centered>
  const s = session.value
  if (s === 'loading') return <Centered><div class="spinner" /></Centered>
  if (s === 'out') return <AuthScreen />
  if (!profile.value) {
    if (loadError.value) return (
      <Centered>
        <div>{t('error_generic', loadError.value)}</div>
        <button class="btn" onClick={refresh}>{t('retry')}</button>
        <button class="btn outlined" onClick={signOut}>{t('sign_out')}</button>
      </Centered>
    )
    return <Centered><Loading /></Centered>
  }
  return <Shell />
}

function Shell() {
  const r = route.value
  const [p0, p1] = r.parts
  const isStaff = staff.value, canPost = poster.value, isSuper = superAdmin.value
  const tabs = TABS.filter(tb => !('staffOnly' in tb) || isStaff)
  const showBar = tabs.some(tb => tb.route === r.path)

  const screen = ((): ComponentChildren => {
    switch (p0) {
      case 'home': return <HomeScreen />
      case 'fajr': return <CampaignDashboardScreen />
      case 'board': return <LeaderboardScreen />
      case 'ilm': return <IlmScreen />
      case 'majalis': return <MajalisScreen />
      case 'ilanat': return <IlanatScreen />
      case 'profile': return <ProfileScreen />
      case 'prayer': return <PrayerTimesScreen />
      case 'quran': return <QuranScreen />
      case 'quran-index': return <QuranIndexScreen />
      case 'quran-read': return <QuranReaderScreen startPage={Number(p1) || 1} key={'q'} />
      case 'family': return <FamilyStatusScreen />
      case 'majlis': return <MajlisDetailScreen id={p1} key={p1} />
      case 'quiz': return <QuizScreen id={p1} key={p1} />
    }
    // ---- Organizer screens (every organizer level) ----
    if (isStaff) switch (p0) {
      case 'idarah': return <IdarahScreen />
      case 'members': return <MembersScreen />
      case 'member': return <MemberDetailScreen id={p1} key={p1} />
      case 'member-form': return <MemberFormScreen id={p1 ?? null} key={p1 ?? 'new'} />
      case 'register': return <RegisterParticipantScreen />
      case 'fajr-sheet': return <FajrSheetScreen />
      case 'face-enroll': return <FaceEnrollScreen id={p1} key={p1} />
      case 'fajr-live': return <FajrLiveScreen day={p1} key={p1} />
    }
    // ---- Posting & content: special organizers + super admin ----
    if (canPost) switch (p0) {
      case 'majlis-form': return <MajlisFormScreen id={p1 ?? null} key={p1 ?? 'new'} />
      case 'majlis-hudur': return <HudurMarkingScreen id={p1} key={p1} />
      case 'ilm-form': return <IlmFormScreen />
      case 'ilan-form': return <IlanFormScreen />
      case 'usrah': return <UsrahScreen />
      case 'quiz-form': return <QuizFormScreen />
      case 'quiz-results': return <QuizResultsScreen id={p1} key={p1} />
      case 'campaigns': return <CampaignsScreen />
      case 'campaign-form': return <CampaignFormScreen />
      case 'campaign-board': return <CampaignBoardScreen id={p1} key={p1} />
      case 'fixes': return <FixApprovalsScreen />
      case 'activity': return <ActivityLogScreen memberId={r.query.get('member')} key={r.query.get('member') ?? 'all'} />
    }
    // ---- Super admin ----
    if (isSuper && p0 === 'access') return <AccessScreen />
    if (isSuper && p0 === 'limits') return <LimitsScreen id={p1} key={p1} />
    return <HomeScreen />
  })()

  return (
    <>
      <div class={showBar ? 'with-tabs' : ''}>{screen}</div>
      {showBar && (
        <nav class="tabbar">
          <div class="tabbar-inner">
            {tabs.map(tb => (
              <button class={'tab' + (r.path === tb.route ? ' on' : '')} onClick={() => switchTab(tb.route)} aria-current={r.path === tb.route ? 'page' : undefined}>
                <span class="pillbg"><Icon path={tb.icon} /></span>
                <span>{t(tb.label)}</span>
              </button>
            ))}
          </div>
        </nav>
      )}
    </>
  )
}
