// Makes the "Current Fajr Streaks" PDF in the browser (A4, same look as the campaign's printed list).
// Each page is drawn on a canvas, so the browser shapes Arabic and Bangla names correctly, and is stored
// in the PDF as a 300 dpi picture. No PDF library and no server needed.
import { mdiWeatherSunsetUp } from '@mdi/js'
import { addDays, isoDay, parseDay } from './time'

export type StreakRow = { name: string; no: string; streak: number; total: number }

/** Streaks and totals per member from [marks] only, so earlier days do not count.
 *  Same rule as the leaderboard: a streak is still running if its last day is today or yesterday. */
export function countStreaks(marks: { member_id: string; day: string }[], today: string): Map<string, { streak: number; total: number }> {
  const days = new Map<string, Set<string>>()
  for (const m of marks) { if (!days.has(m.member_id)) days.set(m.member_id, new Set()); days.get(m.member_id)!.add(m.day) }
  const out = new Map<string, { streak: number; total: number }>()
  for (const [id, set] of days) {
    let d = parseDay(today), streak = 0
    if (!set.has(isoDay(d))) d = addDays(d, -1)
    while (set.has(isoDay(d))) { streak++; d = addDays(d, -1) }
    out.set(id, { streak, total: set.size })
  }
  return out
}

const K = 12, W = 210, H = 297                       // pixels per mm; A4 in mm
const GOLD = '#B08A4E', GOLD_DARK = '#8A6A36', GREEN = '#2F6F62', DEEP = '#173F37', MUTED = '#5F6B67', INK = '#1E2523'
const SERIF = '"RF Garamond", "Noto Serif Bengali", serif', ARABIC = '"Amiri Quran", serif'
const VERSE = 'إِنَّ قُرْءَانَ ٱلْفَجْرِ كَانَ مَشْهُودًا', NAME_AR = 'رجال الفجر'
const L = 27.4, R = 182.6                            // table edges
const FIRST = 36, NEXT = 36                          // most rows on the first / later pages

async function loadFonts() {
  await Promise.all([
    document.fonts.load(`20px "RF Garamond"`, 'A1'), document.fonts.load(`italic 20px "RF Garamond"`, 'A1'),
    document.fonts.load(`20px "Amiri Quran"`, NAME_AR),
  ])
}

type Placed = StreakRow & { place: number }

function drawPage(rows: Placed[], page: number, pages: number, count: number, from: string, day: string): HTMLCanvasElement {
  const cv = document.createElement('canvas')
  cv.width = W * K; cv.height = H * K
  const g = cv.getContext('2d')
  if (!g) throw new Error('Canvas is not available')
  const line = (y: number, w: number, color: string) => { g.fillStyle = color; g.fillRect(L * K, (y - w / 2) * K, (R - L) * K, w * K) }
  const text = (s: string, x: number, y: number, pt: number, color: string, align: CanvasTextAlign = 'left', o: { font?: string; italic?: boolean; max?: number } = {}) => {
    g.fillStyle = color; g.textAlign = align; g.textBaseline = 'alphabetic'
    g.direction = o.font === ARABIC ? 'rtl' : 'ltr'
    const font = (p: number) => { g.font = `${o.italic ? 'italic ' : ''}${(p * 0.35278 * K).toFixed(2)}px ${o.font ?? SERIF}` }
    font(pt)
    const w = g.measureText(s).width
    if (o.max && w > o.max * K) font((pt * o.max * K) / w)      // very long name: smaller, never cut
    g.fillText(s, x * K, y * K)
  }

  g.fillStyle = '#FBF9F4'; g.fillRect(0, 0, cv.width, cv.height)
  g.strokeStyle = GOLD
  for (const [inset, w] of [[7, 0.35], [8.4, 0.12]]) { g.lineWidth = w * K; g.strokeRect(inset * K, inset * K, (W - 2 * inset) * K, (H - 2 * inset) * K) }

  const long = (s: string, year: boolean) => parseDay(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: year ? 'numeric' : undefined })
  const period = `${long(from, from.slice(0, 4) !== day.slice(0, 4))} to ${long(day, true)}`
  const mid = W / 2
  let top: number
  if (page === 0) {
    g.save(); g.translate((mid - 4.8) * K, 14.6 * K); g.scale((9.6 * K) / 24, (9.6 * K) / 24)
    g.fillStyle = GOLD; g.fill(new Path2D(mdiWeatherSunsetUp)); g.restore()
    text(NAME_AR, mid, 32.6, 19, GOLD, 'center', { font: ARABIC })
    // letter-spaced by hand: canvas letterSpacing is missing in older Safari
    const brand = 'RIZALUL FAJR', gap = 1.3
    g.font = `${(11.5 * 0.35278 * K).toFixed(2)}px ${SERIF}`
    const widths = [...brand].map(c => g.measureText(c).width / K)
    let x = mid - (widths.reduce((a, b) => a + b, 0) + gap * (brand.length - 1)) / 2
    ;[...brand].forEach((c, i) => { text(c, x, 39.9, 11.5, GREEN); x += widths[i] + gap })
    text('Current Fajr Streaks', mid, 50.8, 31, DEEP, 'center')
    text(`${count} ${count === 1 ? 'participant' : 'participants'} under 25, counted from ${period}`, mid, 58.2, 12, MUTED, 'center', { italic: true })
    top = 69.1
  } else {
    text('Current Fajr Streaks', mid, 23, 18, DEEP, 'center')
    text(`Counted from ${period}, continued`, mid, 29, 11, MUTED, 'center', { italic: true })
    top = 40
  }

  const X = { place: L + 2, name: L + 17, id: 107.5, streak: 155.5, total: R - 2 }
  text('Place', X.place, top - 2.3, 9.5, GOLD_DARK); text('Name', X.name, top - 2.3, 9.5, GOLD_DARK)
  text('ID', X.id, top - 2.3, 9.5, GOLD_DARK); text('Days in a row', X.streak, top - 2.3, 9.5, GOLD_DARK, 'right')
  text('Total days', X.total, top - 2.3, 9.5, GOLD_DARK, 'right')

  const h = Math.min(6.12, (264 - top) / rows.length)
  rows.forEach((r, i) => {
    const y = top + i * h, base = y + h * 0.69
    if (i > 0 && r.streak !== rows[i - 1].streak) line(y, 0.15, '#DCD3C1')
    text(String(r.place), X.place, base, 12.5, GOLD_DARK)
    text(r.name, X.name, base, 12.5, r.place <= 3 ? DEEP : INK, 'left', { max: X.id - X.name - 3 })
    text(r.no, X.id, base, 10.5, MUTED)
    text(String(r.streak), X.streak, base, 13.5, GREEN, 'right')
    text(String(r.total), X.total, base, 12.5, MUTED, 'right')
  })
  line(top, 0.3, GOLD); line(top + rows.length * h, 0.3, GOLD)

  text(VERSE, mid, 275, 15, GREEN, 'center', { font: ARABIC })
  text('“Indeed, the recitation at dawn is ever witnessed.” Al-Isra 17:78', mid, 281.6, 11, MUTED, 'center', { italic: true })
  if (pages > 1) text(`${page + 1} / ${pages}`, R, 281.6, 9.5, GOLD_DARK, 'right')
  return cv
}

const jpeg = (cv: HTMLCanvasElement) => new Promise<Uint8Array>((ok, fail) =>
  cv.toBlob(b => (b ? b.arrayBuffer().then(a => ok(new Uint8Array(a)), fail) : fail(new Error('Could not draw the page'))), 'image/jpeg', 0.93))

/** A minimal PDF: one full-page JPEG per page. */
function pdfOf(images: Uint8Array[], title: string): Blob {
  const enc = new TextEncoder(), parts: Uint8Array[] = [], at: number[] = []
  let size = 0
  const put = (d: string | Uint8Array) => { const b = typeof d === 'string' ? enc.encode(d) : d; parts.push(b); size += b.length }
  const obj = (n: number, body: () => void) => { at[n] = size; put(`${n} 0 obj\n`); body(); put('\nendobj\n') }
  put('%PDF-1.4\n')
  obj(1, () => put('<< /Type /Catalog /Pages 2 0 R >>'))
  obj(2, () => put(`<< /Type /Pages /Count ${images.length} /Kids [${images.map((_, i) => `${4 + i * 3} 0 R`).join(' ')}] >>`))
  obj(3, () => put(`<< /Title (${title}) /Creator (Rizalul Fajr) >>`))
  images.forEach((img, i) => {
    const n = 4 + i * 3, draw = 'q 595.28 0 0 841.89 0 0 cm /P Do Q'
    obj(n, () => put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Contents ${n + 1} 0 R /Resources << /XObject << /P ${n + 2} 0 R >> >> >>`))
    obj(n + 1, () => put(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`))
    obj(n + 2, () => {
      put(`<< /Type /XObject /Subtype /Image /Width ${W * K} /Height ${H * K} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.length} >>\nstream\n`)
      put(img); put('\nendstream')
    })
  })
  const xref = size
  put(`xref\n0 ${at.length}\n0000000000 65535 f \n` + at.slice(1).map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join(''))
  put(`trailer\n<< /Size ${at.length} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  return new Blob(parts as BlobPart[], { type: 'application/pdf' })
}

/** [rows] must already be sorted by streak and counted from [from] to [day]. Equal streaks share a place and no number is skipped (1, 2, 2, 3). */
export async function streakPdf(rows: StreakRow[], from: string, day: string): Promise<File> {
  await loadFonts()
  let place = 0
  const placed = rows.map((r, i) => { if (i === 0 || r.streak !== rows[i - 1].streak) place++; return { ...r, place } })
  const chunks = [placed.slice(0, FIRST)]
  for (let i = FIRST; i < placed.length; i += NEXT) chunks.push(placed.slice(i, i + NEXT))
  const images: Uint8Array[] = []
  for (const [i, c] of chunks.entries()) {
    const cv = drawPage(c, i, chunks.length, rows.length, from, day)
    images.push(await jpeg(cv))
    cv.width = cv.height = 0                          // give the memory back (iPhones have little)
  }
  return new File([pdfOf(images, `Rizalul Fajr - Fajr Streaks, ${day}`)], `Rizalul_Fajr_Streaks_${day}.pdf`, { type: 'application/pdf' })
}

/** iPhone/iPad: the share sheet (Save to Files, WhatsApp…), because downloads are unreliable there. Others: a normal download. */
export async function saveFile(file: File) {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  if (ios && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return }
    catch (e) { if ((e as Error)?.name === 'AbortError') return }      // closed by the user; anything else → download
  }
  const url = URL.createObjectURL(file), a = document.createElement('a')
  a.href = url; a.download = file.name
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
