import { useEffect, useRef, useState } from 'preact/hooks'
import { t, type Key } from '../i18n'
import * as Repo from '../data/repo'
import { memberNoLabel, serverCheck, type MemberSummary, type ServerCheck } from '../data/models'
import { average, cosine, matchCode, MIN_BRIGHTNESS, MIN_SHARPNESS, oddPhotos, type DetectedFace } from '../face/engine'
import { createAnalyzer, type FrameAnalyzer } from '../face/runtime'
import { blockedText, lateUntil, myBlocked, superAdmin } from '../data/store'
import { act, errorText, toast, useRemote } from '../lib/hooks'
import { back } from '../lib/router'
import { Dialog, Field, Meter, RemoteContent, Screen, SwitchRow } from '../ui/components'
import { ManualMarkDialog } from '../ui/ManualPhoto'
import * as I from '../ui/icons'
import { Icon } from '../ui/icons'

// =====================================================================
// Camera with live face analysis
// =====================================================================
let analyzerPromise: Promise<FrameAnalyzer> | null = null
function getAnalyzer() {
  if (!analyzerPromise) {
    analyzerPromise = createAnalyzer()
    analyzerPromise.catch(() => { analyzerPromise = null })
  }
  return analyzerPromise
}

type CamState = 'starting' | 'loading' | 'ready' | 'denied' | 'unsupported' | 'error'

/**
 * Rounded camera box with a soft oval guide. Calls [onFace] for every analysed frame
 * (null when no usable face). The front camera preview is mirrored like a mirror; the
 * analysis always uses the real (unmirrored) picture, same as the phone app.
 */
export function CameraBox({ useFront, onFace, small = false, minFraction = 0.22, maxYaw = 22, overlay }: {
  useFront: boolean; onFace: (f: DetectedFace | null) => void; small?: boolean; minFraction?: number; maxYaw?: number
  overlay?: preact.ComponentChildren
}) {
  const video = useRef<HTMLVideoElement>(null)
  const cb = useRef(onFace)
  cb.current = onFace
  const opts = useRef({ minFraction, maxYaw })
  opts.current = { minFraction, maxYaw }
  const [state, setState] = useState<CamState>('starting')
  const [errMsg, setErrMsg] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let stream: MediaStream | null = null
    let stopped = false
    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) { setState('unsupported'); return }
      setState('starting')
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: useFront ? 'user' : 'environment', width: { ideal: 1280 }, height: { ideal: 960 } },
        })
      } catch (e) {
        const name = (e as DOMException)?.name
        setErrMsg(String((e as Error)?.message ?? e))
        setState(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'error')
        return
      }
      if (stopped) { stream.getTracks().forEach(tr => tr.stop()); return }
      const v = video.current!
      v.srcObject = stream
      try { await v.play() } catch { /* autoplay with muted+playsinline should work */ }
      setState('loading')
      let analyzer: FrameAnalyzer
      try { analyzer = await getAnalyzer() } catch (e) { setErrMsg(String((e as Error)?.message ?? e)); setState('error'); return }
      if (stopped) return
      setState('ready')
      // Analyse frames one after another (never two at once).
      while (!stopped) {
        if (document.hidden || v.readyState < 2) { await sleep(200); continue }
        let face: DetectedFace | null = null
        try { face = await analyzer.analyze(v, opts.current.minFraction, opts.current.maxYaw) } catch { face = null }
        if (stopped) break
        cb.current(face)
        await sleep(60)
      }
    }
    start()
    return () => { stopped = true; stream?.getTracks().forEach(tr => tr.stop()) }
  }, [useFront, attempt])

  return (
    <div class={'camera' + (small ? ' small' : '')}>
      <video ref={video} class={useFront ? 'mirror' : ''} muted playsInline autoPlay />
      <div class="oval" />
      {overlay}
      {state !== 'ready' && (
        <div class="cam-msg">
          {(state === 'starting' || state === 'loading') && <><div class="spinner light" /><span>{t(state === 'loading' ? 'face_engine_loading' : 'camera_starting')}</span></>}
          {state === 'denied' && <><Icon path={I.Face} size={40} /><span>{t('camera_blocked')}</span><button class="btn" onClick={() => setAttempt(a => a + 1)}>{t('allow_camera')}</button></>}
          {state === 'unsupported' && <><Icon path={I.ErrorOutline} size={40} /><span>{t('camera_unsupported')}</span></>}
          {state === 'error' && <><Icon path={I.ErrorOutline} size={40} /><span>{t('error_generic', errMsg)}</span><button class="btn" onClick={() => setAttempt(a => a + 1)}>{t('retry')}</button></>}
        </div>
      )}
    </div>
  )
}
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

function CameraSwitch({ useFront, set }: { useFront: boolean; set: (v: boolean) => void }) {
  return <button class="icon-btn" aria-label={t('switch_camera')} onClick={() => set(!useFront)}><Icon path={I.Cameraswitch} /></button>
}
const FaceThumb = ({ src, size = 64 }: { src: string; size?: number }) =>
  <img class="thumb" src={src} width={size} height={size} alt="" style={{ width: size, height: size }} />

// =====================================================================
// Live Fajr attendance with confirmation
// =====================================================================
type LiveState =
  | { k: 'scan' }
  | { k: 'proposal'; memberId: string; score: number; sure: boolean; code: Float32Array; thumb: string }
  | { k: 'unknown'; code: Float32Array; thumb: string }
  | { k: 'done'; name: string; already: boolean }

/** Frames averaged before deciding (more stable than a single frame). */
const TRACK_FRAMES = 4
/** Frames without a match before showing "not recognised". */
const UNKNOWN_FRAMES = 8
/** Auto-confirm only above this similarity (when switched on). */
const AUTO_SCORE = 0.72

export function FajrLiveScreen({ day }: { day: string }) {
  const [useFront, setUseFront] = useState(true)
  const [autoConfirm, setAutoConfirm] = useState(false)
  const [state, setStateRaw] = useState<LiveState>({ k: 'scan' })
  const [present, setPresent] = useState<Set<string>>(new Set())
  const [searching, setSearching] = useState<{ code: Float32Array | null; thumb?: string } | null>(null)
  const [photoFor, setPhotoFor] = useState<MemberSummary | null>(null)      // picked by name without a scan: take a photo
  const [closed, setClosed] = useState(false)
  const enrolled = useRef(new Map<string, Float32Array[]>())
  const track = useRef<Float32Array[]>([])
  const stateRef = useRef<LiveState>(state)
  const setState = (s: LiveState) => { stateRef.current = s; setStateRaw(s) }
  const presentRef = useRef(present)
  presentRef.current = present
  const searchingRef = useRef(searching)
  searchingRef.current = searching
  const autoRef = useRef(autoConfirm)
  autoRef.current = autoConfirm

  const data = useRemote(async () => {
    const [members, faces, already, win, late, blocked] = await Promise.all([
      Repo.participants(), Repo.allFaces(), Repo.fajrOn(day).then(r => r.map(x => x.member_id)), Repo.fajrWindow(day).catch(() => null), lateUntil(day), myBlocked(),
    ])
    setPresent(new Set(already))
    const map = new Map<string, Float32Array[]>()
    for (const f of faces) {
      const l = map.get(f.member_id) ?? []
      l.push(Float32Array.from(f.embedding))
      map.set(f.member_id, l)
    }
    enrolled.current = map
    // The super admin can go on after closing time, until midnight of the same day.
    const started = !!win && new Date() >= new Date(win.opens)
    const closes = started && late ? new Date(late) : win?.is_open ? new Date(win.closes) : null
    setClosed(closes == null || new Date() > closes)
    return { members, blocked, byId: new Map(members.map(m => [m.id, m])), closes, normalCloses: win ? new Date(win.closes) : null }
  }, [day, superAdmin.value])

  // Close the camera when the Fajr window ends.
  const closes = data.value?.closes
  useEffect(() => {
    if (!closes) return
    const h = setInterval(() => { if (new Date() > closes) setClosed(true) }, 15_000)
    return () => clearInterval(h)
  }, [closes])

  // "Done" message shows briefly, then scanning continues.
  useEffect(() => {
    if (state.k !== 'done') return
    const h = setTimeout(() => setState({ k: 'scan' }), 1300)
    return () => clearTimeout(h)
  }, [state])

  /** Mark present, and (with consent) keep this face code so recognition improves.
   *  [manual]: the name was picked by hand, not recognised → saved as a manual mark, with a tiny photo if there is one. */
  const confirm = (memberId: string, code: Float32Array | null, manual?: { photo: string | null }) => {
    const d = data.value
    if (!d) return
    const m = d.byId.get(memberId)
    const name = m?.full_name ?? '—'
    if (d.blocked.has(memberId)) { toast(blockedText(memberId)); setState({ k: 'scan' }); return }
    if (presentRef.current.has(memberId)) { setState({ k: 'done', name, already: true }); return }
    setPresent(p => new Set(p).add(memberId))
    setState({ k: 'done', name, already: false })
    act(async () => {
      await Repo.setFajr(memberId, day, true, manual ? 'manual' : 'face')
      if (manual?.photo) { try { await Repo.savePhoto(memberId, day, manual.photo) } catch { toast(t('photo_not_saved')) } }
      // Learn only from a clear match to this same person — never from a weak match or a name picked by search.
      const match = code ? matchCode(code, enrolled.current) : null
      if (code && match?.sure && match.memberId === memberId && m?.face_consent) {
        const samples = enrolled.current.get(memberId) ?? []
        // only learn codes that add something new; the database refuses one that looks like someone else — fine.
        if (!samples.some(s => cosine(s, code) > 0.93)) {
          try { await Repo.addFace(memberId, code, 'learned'); enrolled.current.set(memberId, [...samples, code]) } catch { /* ignore */ }
        }
      }
    }, msg => { setPresent(p => { const c = new Set(p); c.delete(memberId); return c }); toast(msg) })
  }

  const onFace = (face: DetectedFace | null) => {
    if (stateRef.current.k !== 'scan' || searchingRef.current) return
    if (!face) { track.current = []; return }
    track.current.push(face.embedding)
    if (track.current.length < TRACK_FRAMES) return
    const code = average(track.current.slice(-TRACK_FRAMES))
    const m = matchCode(code, enrolled.current)
    if (m.memberId) {
      track.current = []
      if (autoRef.current && !data.value?.blocked.has(m.memberId) && m.sure && m.score >= AUTO_SCORE) confirm(m.memberId, code)
      else setState({ k: 'proposal', memberId: m.memberId, score: m.score, sure: m.sure, code, thumb: face.thumb })
    } else if (track.current.length >= UNKNOWN_FRAMES) {
      track.current = []
      setState({ k: 'unknown', code, thumb: face.thumb })
    }
  }

  return (
    <Screen title={t('live_attendance')} actions={<CameraSwitch useFront={useFront} set={setUseFront} />}>
      <RemoteContent remote={data}>{d => closed ? (
        <div class="center-box col gap12 tc">
          <Icon path={I.ErrorOutline} size={48} color="var(--error)" />
          <div>{t('window_closed_live')}</div>
          <button class="btn" onClick={back}>{t('back')}</button>
        </div>
      ) : <>
        {d.normalCloses && new Date() > d.normalCloses && <div class="banner" style={{ background: 'var(--secondary-c)' }}>{t('late_open')}</div>}
        {enrolled.current.size === 0 && <div class="banner" style={{ background: 'var(--secondary-c)' }}>{t('no_faces_enrolled')}</div>}
        {!photoFor && <CameraBox useFront={useFront} small={state.k !== 'scan'} onFace={onFace} />}
        {state.k === 'scan' && <div class="tc muted">{t('live_looking')}</div>}
        {state.k === 'proposal' && (() => {
          const m = d.byId.get(state.memberId)
          return (
            <div class="card" style={{ border: `2px solid ${state.sure ? 'var(--primary)' : 'var(--secondary)'}` }}>
              <div class="row center gap12">
                <FaceThumb src={state.thumb} />
                <div class="grow col">
                  <span class="label-l muted">{t('is_this')}</span>
                  <span class="title-l clamp2">{m?.full_name ?? '—'}</span>
                  <span class="body-s muted">{[memberNoLabel(m?.member_no), m?.age != null ? t('age_n', m.age) : null, m?.usrah_name].filter(Boolean).join(' · ')}</span>
                  <span class="label-m" style={{ color: state.sure ? 'var(--primary)' : 'var(--secondary)' }}>{t(state.sure ? 'match_high' : 'match_check')}</span>
                </div>
              </div>
              {present.has(state.memberId) && <div class="secondary" style={{ marginTop: 8 }}>{t('already_marked_today')}</div>}
              {d.blocked.has(state.memberId) && <div class="semibold" style={{ marginTop: 8, color: 'var(--error)' }}>{blockedText(state.memberId)}</div>}
              <div class="row gap8" style={{ marginTop: 10 }}>
                <button class="btn big grow" disabled={d.blocked.has(state.memberId)} onClick={() => confirm(state.memberId, state.code)}><Icon path={I.Check} />{t('confirm')}</button>
                <button class="btn outlined big grow" onClick={() => setSearching({ code: state.code, thumb: state.thumb })}><Icon path={I.Close} />{t('wrong_person')}</button>
              </div>
              <div class="tc"><button class="btn text" onClick={() => setState({ k: 'scan' })}>{t('skip')}</button></div>
            </div>
          )
        })()}
        {state.k === 'unknown' && (
          <div class="card" style={{ border: '2px solid var(--error)' }}>
            <div class="row center gap12">
              <FaceThumb src={state.thumb} />
              <Icon path={I.ErrorOutline} color="var(--error)" />
              <span class="semibold" style={{ color: 'var(--error)' }}>{t('live_unknown')}</span>
            </div>
            <div class="row gap8" style={{ marginTop: 10 }}>
              <button class="btn grow" onClick={() => setSearching({ code: state.code, thumb: state.thumb })}><Icon path={I.Search} />{t('search_and_mark')}</button>
              <button class="btn outlined grow" onClick={() => setState({ k: 'scan' })}>{t('skip')}</button>
            </div>
          </div>
        )}
        {state.k === 'done' && (
          <div class="banner big" style={{ background: `color-mix(in srgb, ${state.already ? 'var(--secondary)' : 'var(--primary)'} 14%, transparent)` }}>
            <Icon path={I.CheckCircle} size={32} color={state.already ? 'var(--secondary)' : 'var(--primary)'} />
            <span class="title-m" style={{ color: state.already ? 'var(--secondary)' : 'var(--primary)' }}>{t(state.already ? 'live_already' : 'live_marked', state.name)}</span>
          </div>
        )}
        <div class="banner tc title-m" style={{ background: 'var(--primary-c)', color: 'var(--on-primary-c)', justifyContent: 'center' }}>
          {t('present_count', present.size, d.members.length)}
        </div>
        <button class="btn outlined block" onClick={() => setSearching({ code: null })}><Icon path={I.Search} />{t('mark_by_search')}</button>
        <SwitchRow label={t('auto_confirm')} help={t('auto_confirm_help')} checked={autoConfirm} onChange={setAutoConfirm} />
        <div class="body-s muted">{t('live_tip')}</div>
        {searching && (
          <MemberSearchDialog members={d.members} present={present} blocked={d.blocked}
            onPick={m => {
              const { code, thumb } = searching
              setSearching(null)
              if (thumb || present.has(m.id)) confirm(m.id, code, { photo: thumb ?? null })
              else setPhotoFor(m)
            }}
            onDismiss={() => { setSearching(null); setState({ k: 'scan' }) }} />
        )}
        {photoFor && (
          <ManualMarkDialog name={photoFor.full_name} day={day} onClose={() => setPhotoFor(null)}
            onMark={photo => { const m = photoFor; setPhotoFor(null); confirm(m.id, null, { photo }) }} />
        )}
      </>}</RemoteContent>
    </Screen>
  )
}

/** Find a member by name, number, family code, phone, parent's phone or email. */
export function MemberSearchDialog({ members, present, blocked, onPick, onDismiss }: {
  members: MemberSummary[]; present: Set<string>; blocked?: Set<string>; onPick: (m: MemberSummary) => void; onDismiss: () => void
}) {
  const [q, setQ] = useState('')
  const s = q.trim(), sl = s.toLowerCase(), digits = q.replace(/\D/g, '')
  const shown = members.filter(m =>
    !s || m.full_name.toLowerCase().includes(sl) || (m.family_code ?? '').toLowerCase().includes(sl) ||
    (memberNoLabel(m.member_no) ?? '').toLowerCase().includes(sl) ||
    (digits.length > 0 && digits.length <= 4 && m.member_no === Number(digits)) ||
    (m.email ?? '').toLowerCase().includes(sl) ||
    (digits.length >= 4 && ((m.phone ?? '').replace(/\D/g, '').includes(digits) || (m.guardian_phone ?? '').replace(/\D/g, '').includes(digits))),
  ).slice(0, 40)
  return (
    <Dialog title={t('find_member')} onClose={onDismiss} actions={<button class="btn text" onClick={onDismiss}>{t('cancel')}</button>}>
      <Field value={q} onInput={setQ} placeholder={t('search_hint')} autoFocus />
      <div class="col" style={{ maxHeight: '50vh', overflowY: 'auto', marginTop: 8 }}>
        {shown.map(m => (
          <button class="list-row" disabled={blocked?.has(m.id)} style={blocked?.has(m.id) ? { opacity: 0.6 } : undefined} onClick={() => onPick(m)} key={m.id}>
            <span class="grow col" style={{ textAlign: 'start' }}>
              <span class="semibold clamp2">{m.full_name}</span>
              <span class="body-s muted">{[memberNoLabel(m.member_no), m.age != null ? t('age_n', m.age) : null, m.guardian_phone ?? m.phone].filter(Boolean).join(' · ')}</span>
              {blocked?.has(m.id) && <span class="label-s" style={{ color: 'var(--error)' }}>{blockedText(m.id)}</span>}
            </span>
            {present.has(m.id) && <Icon path={I.CheckCircle} color="var(--primary)" />}
          </button>
        ))}
      </div>
    </Dialog>
  )
}

// =====================================================================
// Guided face capture — 4 poses × 2 photos, taken automatically.
// =====================================================================
const PER_POSE = 2
const POSES = 4           // straight, one side, other side, chin up or down
const TOTAL = POSES * PER_POSE
const STRAIGHT_MAX = 10   // |yaw| below this = looking straight
const SIDE_MIN = 12       // |yaw| from here = turned enough
const SIDE_MAX = 32       // beyond this the face is too sideways
const TILT_MIN = 8        // chin up/down at least this much compared with the straight photos
const TILT_MAX = 25
const TILT_YAW_MAX = 15   // and not turned sideways
const SAMPLE_GAP_MS = 350

/** Feedback for the current frame, or null when the frame can be taken as a sample. */
function poseFeedback(pose: number, yaw: number, firstSide: number, tilt: number): Key | null {
  const a = Math.abs(yaw)
  if (pose === 0) return a < STRAIGHT_MAX ? null : 'q_look_straight'
  if (pose === 3) return a > TILT_YAW_MAX ? 'q_look_straight' : tilt < TILT_MIN ? 'q_tilt_more' : tilt > TILT_MAX ? 'q_too_far' : null
  const wanted = pose === 1 ? firstSide : -firstSide   // 0 = either side
  if (wanted !== 0 && a > 4 && Math.sign(yaw) !== wanted) return 'q_other_way'
  if (a < SIDE_MIN) return 'q_more'
  if (a > SIDE_MAX) return 'q_too_far'
  return null
}

/** One registration photo and the head position it was taken for. */
type Shot = { pose: number; face: DetectedFace }
/** The first head position that still needs photos (POSES = all done). */
const nextPose = (shots: Shot[]) => {
  for (let p = 0; p < POSES; p++) if (shots.filter(s => s.pose === p).length < PER_POSE) return p
  return POSES
}

/**
 * Camera + step-by-step instructions. When all photos are taken they are checked against each other:
 * photos that do not match the rest must be taken again (only those). When all agree, [onDone] gets the face codes.
 */
export function FaceCapture({ useFront, doneLabel, busy, onDone }: {
  useFront: boolean; doneLabel: string; busy: boolean; onDone: (codes: Float32Array[]) => void
}) {
  const [samples, setSamples] = useState<Shot[]>([])
  const [feedback, setFeedback] = useState<Key | null>(null)
  const [flash, setFlash] = useState(false)
  const ref = useRef({ samples, firstSide: 0, last: 0 })
  ref.current.samples = samples
  const pose = nextPose(samples)

  useEffect(() => {
    if (samples.length === 0) return
    setFlash(true)
    navigator.vibrate?.(40)
    const h = setTimeout(() => setFlash(false), 400)
    return () => clearTimeout(h)
  }, [samples.length])

  const onFace = (face: DetectedFace | null) => {
    const r = ref.current
    const p = nextPose(r.samples)
    if (r.samples.length >= TOTAL) return
    if (!face) { setFeedback(p === 0 ? 'live_looking' : 'q_too_far'); return }
    const straight = r.samples.filter(s => s.pose === 0)
    const tilt = straight.length ? Math.abs(face.pitch - straight.reduce((n, s) => n + s.face.pitch, 0) / straight.length) : 0
    const fb: Key | null = face.crowded ? 'q_one_person' : !face.eyes ? 'q_eyes'
      : face.brightness < MIN_BRIGHTNESS ? 'q_too_dark'
      : face.sharpness < MIN_SHARPNESS ? 'q_blurry' : poseFeedback(p, face.yaw, r.firstSide, tilt)
    setFeedback(fb)
    if (fb) return
    const now = Date.now()
    if (now - r.last < SAMPLE_GAP_MS) { setFeedback('q_hold'); return }
    // Only skip near-identical frames of the same pose.
    if (r.samples.some(s => s.pose === p && cosine(s.face.embedding, face.embedding) > 0.985)) { setFeedback('q_move_a_bit'); return }
    r.last = now
    if (p === 1 && r.firstSide === 0) r.firstSide = Math.sign(face.yaw)
    const next = [...r.samples, { pose: p, face }]
    r.samples = next
    setSamples(next)
  }

  const restart = () => { ref.current.firstSide = 0; setFeedback(null); setSamples([]) }
  if (samples.length >= TOTAL) return (
    <PhotoReview shots={samples} doneLabel={doneLabel} busy={busy} onDone={onDone} onRestart={restart}
      onRetake={again => {
        const keep = samples.filter(s => !again.has(s))
        if (!keep.some(s => s.pose === 1 || s.pose === 2)) ref.current.firstSide = 0
        setFeedback(null); setSamples(keep)
      }} />
  )

  const hint: Key = pose === 0 ? 'pose_straight' : pose === 1 ? 'pose_side_a' : pose === 2 ? 'pose_side_b' : 'pose_tilt'
  return (
    <div class="col gap12">
      <div class="row center jcenter">
        {Array.from({ length: POSES }, (_, i) => <span class={'stepper-dot' + (i === pose ? ' wide' : '') + (i <= pose ? ' on' : '')} />)}
      </div>
      <div class="tc label-l muted">{t('pose_step', pose + 1, POSES)}</div>
      <div class="tc title-m primary">{t(hint)}</div>
      <CameraBox useFront={useFront} minFraction={0.18} maxYaw={40} onFace={onFace}
        overlay={flash && <div class="flash"><Icon path={I.CheckCircle} size={72} color="rgba(255,255,255,.9)" /></div>} />
      <div class="tc title-s secondary">{t(feedback ?? 'q_hold')}</div>
      <Meter frac={samples.length / TOTAL} height={6} />
      <div class="body-s muted">{t('enroll_tip')}</div>
    </div>
  )
}

/** Shows the photos, marks the ones that do not match the rest, and lets the organizer mark others by hand. */
export function PhotoReview({ shots: taken, doneLabel, busy, onDone, onRetake, onRestart }: {
  shots: Shot[]; doneLabel: string; busy: boolean
  onDone: (codes: Float32Array[]) => void; onRetake: (again: Set<Shot>) => void; onRestart: () => void
}) {
  const [picked, setPicked] = useState<Set<Shot>>(new Set())
  const shots = [...taken].sort((a, b) => a.pose - b.pose)
  const odd = new Set([...oddPhotos(shots.map(s => s.face.embedding), shots.map(s => s.pose))].map(i => shots[i]))
  const again = new Set([...odd, ...picked])
  const mixed = odd.size > TOTAL / 2   // too many disagree to know which ones are right
  const toggle = (s: Shot) => setPicked(p => { const n = new Set(p); if (!n.delete(s)) n.add(s); return n })
  return (
    <div class="col gap12">
      <div class="card col center gap12" style={{ background: odd.size ? 'color-mix(in srgb, var(--error) 14%, var(--surface))' : 'var(--primary-c)' }}>
        <Icon path={odd.size ? I.ErrorOutline : I.CheckCircle} size={40} color={odd.size ? 'var(--error)' : 'var(--primary)'} />
        <div class="title-m tc">{mixed ? t('photos_mixed') : odd.size ? t('photos_odd', odd.size) : t('photos_ready')}</div>
        <div class="shots">
          {shots.map(s => (
            <button type="button" class={'shot' + (again.has(s) ? ' bad' : '')} disabled={busy || odd.has(s)} aria-pressed={again.has(s)}
              aria-label={t(again.has(s) ? 'retake_photo' : 'photo_tap_hint')} onClick={() => toggle(s)}>
              <FaceThumb src={s.face.thumb} size={56} />
              {again.has(s) && <span><Icon path={I.Close} color="#fff" /></span>}
            </button>
          ))}
        </div>
        {!mixed && <div class="body-s tc">{t('photo_tap_hint')}</div>}
      </div>
      {again.size === 0
        ? <button class="btn big block" disabled={busy} onClick={() => onDone(shots.map(s => s.face.embedding))}>{doneLabel}</button>
        : !mixed && <button class="btn big block" disabled={busy} onClick={() => onRetake(again)}>{t('retake_marked', again.size)}</button>}
      <button class="btn outlined block" disabled={busy} onClick={onRestart}>{t('retake')}</button>
    </div>
  )
}

/** "This face is already registered" — open the existing person or retake. */
export function DuplicateFaceDialog({ memberNo, name, onOpen, onRetake }: { memberNo?: number; name?: string; onOpen: () => void; onRetake: () => void }) {
  return (
    <Dialog title={t('dup_face_title')} icon={<Icon path={I.ErrorOutline} color="var(--error)" />} onClose={onRetake} actions={<>
      <button class="btn text" onClick={onRetake}>{t('retake')}</button>
      <button class="btn text" onClick={onOpen}>{t('open_existing')}</button>
    </>}>
      {t('dup_face_text', [memberNoLabel(memberNo), name].filter(Boolean).join(' · '))}
    </Dialog>
  )
}

/** Organizers: take a participant's face again (replaces the old codes). */
export function FaceEnrollScreen({ id }: { id: string }) {
  const [useFront, setUseFront] = useState(false)
  const [saving, setSaving] = useState(false)
  const [dup, setDup] = useState<ServerCheck | null>(null)
  const [round, setRound] = useState(0)
  const data = useRemote(() => Repo.profile(id).then(p => { if (!p) throw new Error('Member not found'); return p }), [id])

  const save = async (faces: Float32Array[]) => {
    setSaving(true)
    try {
      await Repo.replaceFaces(id, faces)
      toast(t('saved')); back()
    } catch (e) {
      const c = serverCheck(e)
      if (c?.code === 'DUPLICATE_FACE') setDup(c); else toast(errorText(e))
    } finally { setSaving(false) }
  }

  return (
    <Screen title={t('retake_face')} actions={<CameraSwitch useFront={useFront} set={setUseFront} />}>
      <RemoteContent remote={data}>{p => <>
        <div class="title-l">{[memberNoLabel(p.member_no), p.full_name].filter(Boolean).join(' · ')}</div>
        <div class="body-s muted">{t('retake_face_help')}</div>
        <FaceCapture key={round} useFront={useFront} doneLabel={t('save')} busy={saving} onDone={save} />
      </>}</RemoteContent>
      {dup && <DuplicateFaceDialog memberNo={dup.memberNo} name={dup.name} onOpen={() => { setDup(null); back() }} onRetake={() => { setDup(null); setRound(r => r + 1) }} />}
    </Screen>
  )
}

