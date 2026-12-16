// Small on-device settings (not synced), like Prefs.kt on Android.
export type City = { key: string; en: string; bn: string; lat: number; lng: number }

/** Bangladesh cities for prayer-time calculation (users can also use their own location). */
export const CITIES: City[] = [
  { key: 'dhaka', en: 'Dhaka', bn: 'ঢাকা', lat: 23.8103, lng: 90.4125 },
  { key: 'chattogram', en: 'Chattogram', bn: 'চট্টগ্রাম', lat: 22.3569, lng: 91.7832 },
  { key: 'sylhet', en: 'Sylhet', bn: 'সিলেট', lat: 24.8949, lng: 91.8687 },
  { key: 'rajshahi', en: 'Rajshahi', bn: 'রাজশাহী', lat: 24.3745, lng: 88.6042 },
  { key: 'khulna', en: 'Khulna', bn: 'খুলনা', lat: 22.8456, lng: 89.5403 },
  { key: 'barishal', en: 'Barishal', bn: 'বরিশাল', lat: 22.7010, lng: 90.3535 },
  { key: 'rangpur', en: 'Rangpur', bn: 'রংপুর', lat: 25.7439, lng: 89.2752 },
  { key: 'mymensingh', en: 'Mymensingh', bn: 'ময়মনসিংহ', lat: 24.7471, lng: 90.4203 },
  { key: 'cumilla', en: 'Cumilla', bn: 'কুমিল্লা', lat: 23.4607, lng: 91.1809 },
  { key: 'gazipur', en: 'Gazipur', bn: 'গাজীপুর', lat: 23.9999, lng: 90.4203 },
  { key: 'narayanganj', en: 'Narayanganj', bn: 'নারায়ণগঞ্জ', lat: 23.6238, lng: 90.5000 },
  { key: 'bogura', en: 'Bogura', bn: 'বগুড়া', lat: 24.8465, lng: 89.3773 },
  { key: 'coxsbazar', en: "Cox's Bazar", bn: 'কক্সবাজার', lat: 21.4272, lng: 92.0058 },
  { key: 'jashore', en: 'Jashore', bn: 'যশোর', lat: 23.1664, lng: 89.2081 },
]

const get = (k: string) => localStorage.getItem('rf_' + k)
const put = (k: string, v: string) => localStorage.setItem('rf_' + k, v)

export const Prefs = {
  get cityKey() { return get('city') ?? 'dhaka' },
  set cityKey(v: string) { put('city', v) },
  get gpsLat() { return Number(get('gps_lat') ?? CITIES[0].lat) },
  set gpsLat(v: number) { put('gps_lat', String(v)) },
  get gpsLng() { return Number(get('gps_lng') ?? CITIES[0].lng) },
  set gpsLng(v: number) { put('gps_lng', String(v)) },
  get quranLastPage() { return Number(get('quran_last_page') ?? 1) || 1 },
  set quranLastPage(v: number) { put('quran_last_page', String(v)) },
  get quranTranslation() { return get('quran_translation') !== 'false' },
  set quranTranslation(v: boolean) { put('quran_translation', String(v)) },
  get familyCodes(): string[] { try { return JSON.parse(get('family_codes') ?? '[]') } catch { return [] } },
  set familyCodes(v: string[]) { put('family_codes', JSON.stringify(v)) },
  /** Pages already added to the tracker today (so a page is never counted twice). */
  countedPages(day: string): string[] {
    try { const o = JSON.parse(get('quran_counted') ?? '{}'); return o.day === day ? o.pages : [] } catch { return [] }
  },
  setCountedPages(day: string, pages: string[]) { put('quran_counted', JSON.stringify({ day, pages })) },
  /** Time of the newest notice this phone has shown in the Notices list (null = never opened). */
  get noticesSeenAt(): string | null { return get('notices_seen') },
  set noticesSeenAt(v: string | null) { if (v) put('notices_seen', v) },
  city(): City | undefined { return CITIES.find(c => c.key === this.cityKey) },
  coords(): [number, number] { const c = this.city(); return c ? [c.lat, c.lng] : [this.gpsLat, this.gpsLng] },
}

/** A notice is new if it came after the last one seen here; before the list was ever opened, the last 14 days count as new. */
export function isNewNotice(createdAt: string | null | undefined, seenAt: string | null): boolean {
  if (!createdAt) return false
  const at = new Date(createdAt).getTime()
  return seenAt ? at > new Date(seenAt).getTime() : at > Date.now() - 14 * 86400_000
}

/** Bangladesh numbers → international format for WhatsApp (01712… → 8801712…). */
export function waNumber(raw: string): string {
  const d = raw.replace(/\D/g, '')
  if (d.startsWith('880')) return d
  if (d.startsWith('0')) return '88' + d
  if (d.length === 10 && d.startsWith('1')) return '880' + d
  return d
}
export function openWhatsApp(phone: string | null | undefined, text: string) {
  const num = phone ? waNumber(phone) : ''
  const url = num ? `https://wa.me/${num}?text=${encodeURIComponent(text)}` : `https://wa.me/?text=${encodeURIComponent(text)}`
  window.open(url, '_blank', 'noopener')
}
export async function shareText(text: string) {
  if (navigator.share) { try { await navigator.share({ text }); return } catch { /* cancelled */ } }
  openWhatsApp(null, text)
}
