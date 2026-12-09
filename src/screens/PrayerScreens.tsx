import { useMemo, useState } from 'preact/hooks'
import { CalculationMethod, Coordinates, Madhab, PrayerTimes } from 'adhan'
import { lang, t, type Key } from '../i18n'
import { toast, useNow } from '../lib/hooks'
import { CITIES, Prefs } from '../lib/prefs'
import { addDays, fmtD, fmtTimeD } from '../lib/time'
import { Card, Dialog, Screen } from '../ui/components'
import * as I from '../ui/icons'
import { Icon } from '../ui/icons'

// Offline prayer times: University of Islamic Sciences, Karachi (standard in Bangladesh), Asr Hanafi.
export type PrayerTime = { name: Key; time: Date; isPrayer: boolean }

export function prayerDay(lat: number, lng: number, date: Date): PrayerTime[] {
  const params = CalculationMethod.Karachi()
  params.madhab = Madhab.Hanafi
  const pt = new PrayerTimes(new Coordinates(lat, lng), date, params)
  return [
    { name: 'p_fajr', time: pt.fajr, isPrayer: true },
    { name: 'p_sunrise', time: pt.sunrise, isPrayer: false },
    { name: 'p_dhuhr', time: pt.dhuhr, isPrayer: true },
    { name: 'p_asr', time: pt.asr, isPrayer: true },
    { name: 'p_maghrib', time: pt.maghrib, isPrayer: true },
    { name: 'p_isha', time: pt.isha, isPrayer: true },
  ]
}

/** The next prayer (or sunrise) after [now], looking into tomorrow if needed. */
export function nextPrayer(lat: number, lng: number, now: Date): PrayerTime {
  return prayerDay(lat, lng, now).find(p => p.time > now) ?? prayerDay(lat, lng, addDays(now, 1))[0]
}

export function untilText(now: Date, target: Date): string {
  const mins = Math.max(0, Math.floor((target.getTime() - now.getTime()) / 60000))
  return t('in_h_m', Math.floor(mins / 60), mins % 60)
}

export function locationName(): string {
  const c = Prefs.city()
  return c ? (lang.value === 'bn' ? c.bn : c.en) : t('my_location')
}

/** Small "next prayer" card for the Home screen. */
export function NextPrayerCard({ onOpen }: { onOpen: () => void }) {
  const now = useNow(30_000)
  const [lat, lng] = Prefs.coords()
  const next = nextPrayer(lat, lng, now)
  return (
    <Card onClick={onOpen}>
      <div class="row center gap12">
        <Icon path={I.Schedule} size={28} color="var(--primary)" />
        <div class="grow col">
          <span class="label-m muted">{t('next_prayer')}</span>
          <span class="title-m semibold">{t(next.name)} · {fmtTimeD(next.time)}</span>
          <span class="body-s muted">{untilText(now, next.time)} · {locationName()}</span>
        </div>
      </div>
    </Card>
  )
}

// =====================================================================
// Prayer times (the Fajr alarm is phone-only)
// =====================================================================
export function PrayerTimesScreen() {
  const now = useNow(30_000)
  const [cityKey, setCityKey] = useState(Prefs.cityKey)
  const [pickCity, setPickCity] = useState(false)
  const [locating, setLocating] = useState(false)
  const [lat, lng] = useMemo(() => Prefs.coords(), [cityKey])
  const today = useMemo(() => prayerDay(lat, lng, now), [lat, lng, now.toDateString()])
  const next = nextPrayer(lat, lng, now)

  const choose = (key: string) => { Prefs.cityKey = key; setCityKey(key); setPickCity(false) }
  const useMyLocation = () => {
    if (!navigator.geolocation) { toast(t('location_unavailable')); return }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      pos => { setLocating(false); Prefs.gpsLat = pos.coords.latitude; Prefs.gpsLng = pos.coords.longitude; choose('gps') },
      () => { setLocating(false); toast(t('location_unavailable')) },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 3600_000 },
    )
  }

  return (
    <Screen title={t('prayer_times')}>
      <Card onClick={() => setPickCity(true)}>
        <div class="row center gap8">
          <Icon path={I.Place} color="var(--primary)" />
          <div class="grow col">
            <span class="semibold">{locationName()}</span>
            <span class="body-s">{fmtD(now, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span>
          </div>
          <span class="btn text">{t('change')}</span>
        </div>
      </Card>

      <Card>
        <div class="label-l secondary">{t('next_prayer')}</div>
        <div class="bold primary" style={{ fontSize: 30 }}>{t(next.name)}</div>
        <div class="title-m">{fmtTimeD(next.time)} · {untilText(now, next.time)}</div>
      </Card>

      <Card>
        {today.map((p, i) => {
          const isNext = p.time.getTime() === next.time.getTime()
          return (
            <>
              <div class="row center" style={{ padding: '10px', borderRadius: 10, background: isNext ? 'var(--primary-c)' : undefined }}>
                <span class="grow" style={{ fontWeight: isNext ? 700 : 400, color: p.isPrayer ? undefined : 'var(--muted)' }}>{t(p.name)}</span>
                <span style={{ fontWeight: isNext ? 700 : 500 }}>{fmtTimeD(p.time)}</span>
              </div>
              {i < today.length - 1 && <hr class="divider" style={{ margin: '0 8px' }} />}
            </>
          )
        })}
        <div class="label-s muted" style={{ marginTop: 6 }}>{t('calc_method')}</div>
      </Card>

      <div class="row center gap8 muted body-s">
        <Icon path={I.PhoneAndroid} size={18} />
        <span>{t('web_alarm_note')}</span>
      </div>

      {pickCity && (
        <Dialog title={t('choose_location')} onClose={() => setPickCity(false)}
          actions={<button class="btn text" onClick={() => setPickCity(false)}>{t('cancel')}</button>}>
          <div class="col" style={{ maxHeight: '55vh', overflowY: 'auto' }}>
            <button class="list-row primary semibold" onClick={useMyLocation} disabled={locating}>
              <Icon path={I.MyLocation} /> {locating ? '…' : t('use_my_location')}
            </button>
            <hr class="divider" />
            {CITIES.map(c => (
              <button class="list-row" style={{ fontWeight: cityKey === c.key ? 700 : 400 }} onClick={() => choose(c.key)}>
                {lang.value === 'bn' ? c.bn : c.en}
              </button>
            ))}
          </div>
        </Dialog>
      )}
    </Screen>
  )
}
