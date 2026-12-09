import { useEffect, useRef, useState } from 'preact/hooks'
import { lang, t } from '../i18n'
import * as Repo from '../data/repo'
import { QURAN_PAGES, type QuranStats } from '../data/models'
import { act, toast, useRemote } from '../lib/hooks'
import { Prefs } from '../lib/prefs'
import { navigate, R } from '../lib/router'
import { addDays, fmtD, isoDay } from '../lib/time'
import { Card, Dialog, Field, Loading, Meter, RemoteContent, Screen, SectionTitle, StatTile, TopBar } from '../ui/components'
import * as I from '../ui/icons'
import { Icon } from '../ui/icons'

/** Seconds on a page before it is counted as read automatically. */
const AUTO_COUNT_SECONDS = 30
const BISMILLAH = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ'

// ---------------------------------------------------------------------
// Quran text (Tanzil Uthmani, Madani 604-page mushaf) — loaded once, cached by the service worker
// ---------------------------------------------------------------------
type Ayah = [surah: number, ayah: number, text: string]
type SurahInfo = { n: number; ar: string; en: string; tr: string; ayahs: number; page: number; type: string }
type QuranData = { pages: Ayah[][]; juz: number[]; surahs: SurahInfo[] }

let quranPromise: Promise<QuranData> | null = null
function loadQuran(): Promise<QuranData> {
  if (!quranPromise) {
    const base = import.meta.env.BASE_URL
    quranPromise = Promise.all([
      fetch(base + 'quran/pages.json').then(r => r.json()),
      fetch(base + 'quran/surahs.json').then(r => r.json()),
    ]).then(([p, s]) => ({ pages: p.pages, juz: p.juz, surahs: s }))
    quranPromise.catch(() => { quranPromise = null })
  }
  return quranPromise
}
function useQuran() {
  const [q, setQ] = useState<QuranData | null>(null)
  const [err, setErr] = useState(false)
  useEffect(() => { loadQuran().then(setQ, () => setErr(true)) }, [])
  return { q, err, retry: () => { setErr(false); loadQuran().then(setQ, () => setErr(true)) } }
}

const arabicDigits = (n: number) => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)])
const edition = () => (lang.value === 'bn' ? 'bn.bengali' : 'en.sahih')

/** Translation lines for a page (same order as the Arabic). Saved in the browser after the first download. */
async function translation(page: number, ed: string): Promise<string[] | null> {
  const url = `https://api.alquran.cloud/v1/page/${page}/${ed}`
  try {
    const cache = 'caches' in window ? await caches.open('rf-quran-tr') : null
    let res = await cache?.match(url)
    if (!res) {
      const fresh = await fetch(url)
      if (!fresh.ok) return null
      await cache?.put(url, fresh.clone())
      res = fresh
    }
    const j = await res.json()
    return (j.data.ayahs as { text: string }[]).map(a => a.text)
  } catch { return null }
}

// =====================================================================
// Home card + tracker
// =====================================================================
export function QuranHomeCard({ stats, todayPages, onOpen }: { stats: QuranStats; todayPages: number; onOpen: () => void }) {
  return (
    <Card onClick={onOpen}>
      <div class="row center gap12">
        <Icon path={I.MenuBook} size={28} color="var(--primary)" />
        <div class="grow col">
          <span class="title-m semibold">{t('quran_today', todayPages, stats.goal)}</span>
          <span class="body-s muted">{t('khatm_progress_short', Math.floor(((stats.total % QURAN_PAGES) * 100) / QURAN_PAGES))}</span>
        </div>
      </div>
      <div style={{ height: 8 }} />
      <Meter frac={stats.goal ? todayPages / stats.goal : 0} height={8} />
    </Card>
  )
}

export function QuranScreen() {
  const today = isoDay(new Date())
  const [pages, setPages] = useState<Record<string, number>>({})
  const [goalDialog, setGoalDialog] = useState(false)
  const [goalText, setGoalText] = useState('')
  const data = useRemote(async () => {
    const [stats, days] = await Promise.all([Repo.quranStats(), Repo.quranDays(isoDay(addDays(new Date(), -6)))])
    const map: Record<string, number> = {}
    days.forEach(d => { map[d.day] = d.pages })
    setPages(map)
    return { stats, days: map }
  })

  return (
    <Screen title={t('quran_tracker')}>
      <RemoteContent remote={data}>{d => {
        const todayPages = pages[today] ?? 0
        const total = d.stats.total - (d.days[today] ?? 0) + todayPages
        const change = (delta: number) => {
          const old = todayPages, nw = Math.min(Math.max(old + delta, 0), QURAN_PAGES)
          if (nw === old) return
          setPages(p => ({ ...p, [today]: nw }))
          act(() => Repo.setQuranPages(today, nw), msg => { setPages(p => ({ ...p, [today]: old })); toast(msg) })
        }
        const inKhatm = total % QURAN_PAGES
        const week = [6, 5, 4, 3, 2, 1, 0].map(n => addDays(new Date(), -n))
        const max = Math.max(d.stats.goal, ...week.map(w => pages[isoDay(w)] ?? 0), 1)
        const last = Prefs.quranLastPage
        return <>
          <button class="btn block" onClick={() => navigate(R.quranRead(last))}><Icon path={I.MenuBook} />{t('continue_reading', last)}</button>
          <button class="btn outlined block" onClick={() => navigate(R.quranIndex)}>{t('choose_surah')}</button>
          <div class="body-s muted">{t('auto_count_hint')}</div>

          <Card>
            <div class="label-l secondary">{t('today')}</div>
            <div class="row" style={{ alignItems: 'flex-end', gap: 6 }}>
              <span class="bold primary" style={{ fontSize: 44, lineHeight: 1.1 }}>{todayPages}</span>
              <span style={{ paddingBottom: 8 }}>{t('pages_of_goal', d.stats.goal)}</span>
            </div>
            <Meter frac={todayPages / Math.max(1, d.stats.goal)} />
            <div class="row gap8" style={{ marginTop: 12 }}>
              <button class="btn outlined grow" onClick={() => change(-1)}>−1</button>
              <button class="btn tonal grow" onClick={() => change(1)}>+1</button>
              <button class="btn tonal grow" onClick={() => change(5)}>+5</button>
              <button class="btn grow" onClick={() => change(20)}>+20</button>
            </div>
            <div class="label-s muted" style={{ marginTop: 4 }}>{t('juz_hint')}</div>
            <button class="btn text" onClick={() => { setGoalText(String(d.stats.goal)); setGoalDialog(true) }}>{t('change_goal')}</button>
          </Card>

          <Card>
            <div class="title-m semibold">{t('khatm')}</div>
            <div style={{ height: 6 }} />
            <Meter frac={inKhatm / QURAN_PAGES} height={12} />
            <div style={{ marginTop: 6 }}>{t('khatm_detail', inKhatm, QURAN_PAGES, Math.floor(inKhatm / 20) + 1)}</div>
            <div class="primary semibold">{t('khatm_completed', Math.floor(total / QURAN_PAGES))}</div>
            {d.stats.goal > 0 && <div class="body-s muted">{t('khatm_eta', Math.ceil((QURAN_PAGES - inKhatm) / d.stats.goal))}</div>}
          </Card>

          <div class="row gap12">
            <StatTile label={t('reading_streak')} value={d.stats.streak} icon={I.LocalFireDepartment} />
            <StatTile label={t('total_pages')} value={total} icon={I.MenuBook} />
          </div>

          <SectionTitle text={t('last_7_days')} />
          <Card>
            <div class="row" style={{ height: 140, alignItems: 'flex-end', justifyContent: 'space-between' }}>
              {week.map(w => {
                const p = pages[isoDay(w)] ?? 0
                return (
                  <div class="col center grow" style={{ height: '100%', justifyContent: 'flex-end' }}>
                    <span class="label-s">{p}</span>
                    <div style={{ width: 18, height: `${Math.min(0.8, Math.max(0.03, p / max)) * 100}%`, borderRadius: '6px 6px 0 0', background: p >= d.stats.goal ? 'var(--primary)' : 'var(--secondary)' }} />
                    <span class="label-s">{fmtD(w, { weekday: 'short' })}</span>
                  </div>
                )
              })}
            </div>
          </Card>

          <Card>
            <div class="row center gap8"><Icon path={I.Groups} color="var(--secondary)" /><span>{t('community_reading', d.stats.community_pages, d.stats.community_readers)}</span></div>
          </Card>
          <div class="row center gap6 body-s muted"><Icon path={I.Lock} size={16} /><span>{t('quran_privacy')}</span></div>

          {goalDialog && (
            <Dialog title={t('change_goal')} onClose={() => setGoalDialog(false)} actions={<>
              <button class="btn text" onClick={() => setGoalDialog(false)}>{t('cancel')}</button>
              <button class="btn text" onClick={() => {
                const g = Number(goalText)
                if (!g) return
                setGoalDialog(false)
                act(async () => { await Repo.setQuranGoal(g); data.reload() })
              }}>{t('save')}</button>
            </>}>
              <Field label={t('pages_per_day')} value={goalText} inputMode="numeric" onInput={v => setGoalText(v.replace(/\D/g, '').slice(0, 3))} />
            </Dialog>
          )}
        </>
      }}</RemoteContent>
    </Screen>
  )
}

// =====================================================================
// Surah index (Learn tab and its own screen)
// =====================================================================
export function QuranIndex() {
  const { q, err, retry } = useQuran()
  const [query, setQuery] = useState('')
  if (err) return <div class="center-box col gap12"><div>{t('error_generic', '')}</div><button class="btn" onClick={retry}>{t('retry')}</button></div>
  if (!q) return <Loading />
  const s = query.trim().toLowerCase()
  const list = q.surahs.filter(x => !s || x.en.toLowerCase().includes(s) || x.tr.toLowerCase().includes(s) || String(x.n) === s || x.ar.includes(query.trim()))
  const last = Prefs.quranLastPage
  return (
    <div class="col gap8" style={{ padding: '12px 16px 96px' }}>
      <button class="btn block" onClick={() => navigate(R.quranRead(last))}><Icon path={I.MenuBook} />{t('continue_reading', last)}</button>
      <Field label={t('search_surah')} value={query} onInput={setQuery} />
      {list.map(x => (
        <Card onClick={() => navigate(R.quranRead(x.page))} key={x.n}>
          <div class="row center gap12">
            <span class="row center jcenter label-l secondary" style={{ width: 36, height: 36, borderRadius: '50%', border: '1.5px solid var(--secondary)', flex: 'none' }}>{x.n}</span>
            <div class="grow col" style={{ textAlign: 'start' }}>
              <span class="semibold">{x.en}</span>
              <span class="body-s muted">{t('surah_info', x.tr, x.ayahs, x.page)}</span>
            </div>
            <span class="quran primary" style={{ fontSize: 20 }}>{x.ar}</span>
          </div>
        </Card>
      ))}
      <div class="label-s muted" style={{ marginTop: 8 }}>{t('quran_credit')}</div>
    </div>
  )
}

export function QuranIndexScreen() {
  return <div class="screen"><TopBar title={t('quran')} /><QuranIndex /></div>
}

// =====================================================================
// Reader — swipe like a mushaf (right-to-left); pages are counted for the tracker
// =====================================================================
export function QuranReaderScreen({ startPage }: { startPage: number }) {
  const { q } = useQuran()
  const today = isoDay(new Date())
  const [page, setPage] = useState(Math.min(Math.max(startPage, 1), QURAN_PAGES))
  const [showTr, setShowTr] = useState(Prefs.quranTranslation)
  const [counted, setCounted] = useState<string[]>(() => Prefs.countedPages(today))
  const [todayTotal, setTodayTotal] = useState<number | null>(null)
  const [dwell, setDwell] = useState(0)
  const totalRef = useRef<number | null>(null)
  totalRef.current = todayTotal
  const countedRef = useRef(counted)
  countedRef.current = counted

  useEffect(() => {
    Promise.resolve().then(() => Repo.quranDays(today)).then(rows => setTodayTotal(rows.find(r => r.day === today)?.pages ?? 0), () => { /* offline */ })
  }, [])

  const markRead = (p: number) => {
    const key = String(p), base = totalRef.current
    if (base == null || countedRef.current.includes(key)) return
    const next = [...countedRef.current, key]
    setCounted(next); Prefs.setCountedPages(today, next)
    const nw = Math.min(base + 1, QURAN_PAGES)
    setTodayTotal(nw)
    act(() => Repo.setQuranPages(today, nw), msg => {
      const back = countedRef.current.filter(k => k !== key)
      setCounted(back); Prefs.setCountedPages(today, back); setTodayTotal(base); toast(msg)
    })
  }

  // Remember the page, and count it after reading for a while (only while the tab is visible).
  useEffect(() => {
    Prefs.quranLastPage = page
    setDwell(0)
    if (counted.includes(String(page)) || todayTotal == null) return
    const steps = AUTO_COUNT_SECONDS * 2
    let i = 0
    const h = setInterval(() => {
      if (document.hidden) return
      i++
      setDwell(i / steps)
      if (i >= steps) { clearInterval(h); markRead(page) }
    }, 500)
    return () => clearInterval(h)
  }, [page, todayTotal == null])

  const go = (p: number) => { if (p >= 1 && p <= QURAN_PAGES) { setPage(p); window.scrollTo(0, 0) } }
  // Keyboard: like a printed mushaf, the left arrow is the next page.
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'ArrowLeft') go(page + 1); else if (e.key === 'ArrowRight') go(page - 1) }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [page])
  // Swipe: finger moving to the right = next page (right-to-left book).
  const touch = useRef<{ x: number; y: number } | null>(null)
  const onTouchStart = (e: TouchEvent) => { const p = e.touches[0]; touch.current = { x: p.clientX, y: p.clientY } }
  const onTouchEnd = (e: TouchEvent) => {
    const s = touch.current; touch.current = null
    if (!s) return
    const p = e.changedTouches[0], dx = p.clientX - s.x, dy = p.clientY - s.y
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx > 0 ? page + 1 : page - 1)
  }

  const title = q ? `${q.surahs[q.pages[page - 1][0][0] - 1].en} · ${t('page_juz', page, q.juz[page - 1])}` : t('quran')
  const isCounted = counted.includes(String(page))

  return (
    <div class="screen reader">
      <TopBar title={title} actions={<>
        <button class={'icon-btn' + (showTr ? ' on' : '')} aria-pressed={showTr} aria-label={t('translation')}
          onClick={() => { setShowTr(!showTr); Prefs.quranTranslation = !showTr }}>
          <Icon path={I.Translate} color={showTr ? 'var(--primary)' : 'var(--muted)'} />
        </button>
        <button class="icon-btn" aria-label={t('search_surah')} onClick={() => navigate(R.quranIndex)}><Icon path={I.FormatListNumbered} /></button>
      </>} />
      <div onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} style={{ minHeight: 'calc(100dvh - 140px)' }}>
        {q ? <QuranPage key={page} q={q} page={page} showTr={showTr} /> : <Loading />}
      </div>
      <div class="reader-bar">
        <div class="row center gap8">
          <button class="icon-btn" aria-label="→" disabled={page >= QURAN_PAGES} onClick={() => go(page + 1)}><Icon path={I.ChevronLeft} /></button>
          <span class="grow body-m tc">{t('today_pages_read', todayTotal ?? 0)}</span>
          {isCounted
            ? <span class="row center gap6 primary semibold"><Icon path={I.CheckCircle} size={20} />{t('page_counted')}</span>
            : <button class="btn tonal" disabled={todayTotal == null} onClick={() => markRead(page)}>{t('mark_read')}</button>}
          <button class="icon-btn" aria-label="←" disabled={page <= 1} onClick={() => go(page - 1)}><Icon path={I.ChevronRight} /></button>
        </div>
        {!isCounted && todayTotal != null && <div style={{ marginTop: 4 }}><Meter frac={dwell} height={4} /></div>}
      </div>
    </div>
  )
}

function QuranPage({ q, page, showTr }: { q: QuranData; page: number; showTr: boolean }) {
  const ayahs = q.pages[page - 1]
  const ed = edition()
  const [tr, setTr] = useState<string[] | null | undefined>(undefined)
  useEffect(() => {
    if (!showTr) { setTr(undefined); return }
    let live = true
    translation(page, ed).then(v => { if (live) setTr(v) })
    // fetch the next page in the background so swiping stays quick
    if (page < QURAN_PAGES) translation(page + 1, ed)
    return () => { live = false }
  }, [page, ed, showTr])

  return (
    <div class="quran-page">
      {ayahs.map(([surah, ayah, text], i) => {
        const s = q.surahs[surah - 1]
        // Tanzil puts the Bismillah inside ayah 1; it is shown in the header instead.
        const shown = ayah === 1 && surah !== 1 && surah !== 9 ? text.split(' ').slice(4).join(' ') : text
        return (
          <div key={`${surah}:${ayah}`}>
            {ayah === 1 && (
              <div class="col center" style={{ padding: '10px 0' }}>
                <div class="surah-head">
                  <div class="quran primary" style={{ fontSize: 26 }}>{s.ar}</div>
                  <div class="label-m muted">{s.n}. {s.en} · {s.tr}</div>
                </div>
                {s.n !== 1 && s.n !== 9 && <div class="quran tc" style={{ fontSize: 24, marginTop: 8 }}>{BISMILLAH}</div>}
              </div>
            )}
            <div class="quran ayah" dir="rtl">{shown} <span class="ayah-no">۝{arabicDigits(ayah)}</span></div>
            {showTr && tr?.[i] && <div class="body-m muted" style={{ paddingBottom: 4 }}>{ayah}. {tr[i]}</div>}
            {i < ayahs.length - 1 && <hr class="divider" style={{ margin: '6px 0' }} />}
          </div>
        )
      })}
      <div class="tc muted" style={{ marginTop: 12, fontSize: 16 }}>{arabicDigits(page)}</div>
      {showTr && tr === null && <div class="tc label-s muted">{t('translation_offline')}</div>}
    </div>
  )
}
