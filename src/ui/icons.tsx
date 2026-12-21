// Material Design Icons (Apache-2.0) — only the ones the app uses.
export {
  mdiAccountCheck as HowToReg, mdiAccountCircle as AccountCircle, mdiAccountGroup as Groups,
  mdiAccountMultiple as Diversity3, mdiAccountPlus as PersonAdd, mdiAccountChild as FamilyRestroom,
  mdiAlertCircleOutline as ErrorOutline, mdiAlertOutline as WarningAmber, mdiArrowLeft as ArrowBack,
  mdiBookOpenPageVariant as AutoStories, mdiBookOpenVariant as MenuBook, mdiBullhorn as Campaign,
  mdiCalendarText as EventNote, mdiCameraFlipOutline as Cameraswitch, mdiCellphone as PhoneAndroid,
  mdiCheck as Check, mdiCheckCircle as CheckCircle, mdiCheckDecagram as Verified, mdiChevronRight as ChevronRight,
  mdiClipboardCheckOutline as FactCheck, mdiClockOutline as Schedule, mdiClose as Close, mdiCloseCircle as Cancel,
  mdiCog as Settings, mdiCrosshairsGps as MyLocation, mdiDeleteOutline as Delete, mdiFaceRecognition as Face,
  mdiFire as LocalFireDepartment, mdiFormatListChecks as Checklist, mdiFormatListNumbered as FormatListNumbered,
  mdiGift as CardGiftcard, mdiHandHeart as VolunteerActivism, mdiHelpCircleOutline as Quiz, mdiHistory as History,
  mdiHome as Home, mdiLink as Link, mdiLock as Lock, mdiLogout as Logout, mdiMagnify as Search,
  mdiMapMarker as Place, mdiMinusCircleOutline as RemoveCircleOutline, mdiPartyPopper as Celebration,
  mdiPencil as Edit, mdiPhone as Call, mdiPin as PushPin, mdiPlus as Add, mdiPodium as Leaderboard,
  mdiSchool as School, mdiShieldAccount as AdminPanelSettings, mdiTimerSand as HourglassEmpty,
  mdiTranslate as Translate, mdiTrophy as EmojiEvents, mdiVideo as Videocam, mdiWeatherSunsetUp as WbTwilight,
  mdiWhatsapp as Share, mdiChevronLeft as ChevronLeft, mdiRefresh as Refresh, mdiDownload as Download, mdiCamera as Camera, mdiAccountCancel as Blocked,
} from '@mdi/js'

export function Icon({ path, size = 24, color, class: cls, title }: { path: string; size?: number; color?: string; class?: string; title?: string }) {
  return (
    <svg class={'icon ' + (cls ?? '')} width={size} height={size} viewBox="0 0 24 24" aria-hidden={title ? undefined : 'true'} role={title ? 'img' : undefined}>
      {title && <title>{title}</title>}
      <path d={path} fill={color ?? 'currentColor'} />
    </svg>
  )
}
