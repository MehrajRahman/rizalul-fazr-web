import { useEffect, useRef, useState } from 'preact/hooks'
import { t } from '../i18n'
import { fmtDate } from '../lib/time'
import { Dialog } from './components'
import * as I from './icons'
import { Icon } from './icons'

const SIZE = 128            // pixels; enough to recognise a person, only a few KB
const MAX_CHARS = 6000      // about 4.5 KB

/** The middle square of the camera picture as a tiny JPEG (data URL). */
function tinyPhoto(v: HTMLVideoElement): string {
  const side = Math.min(v.videoWidth, v.videoHeight)
  const draw = (size: number, src: CanvasImageSource, sx: number, sy: number, s: number) => {
    const c = document.createElement('canvas')
    c.width = c.height = size
    const g = c.getContext('2d')!
    g.imageSmoothingQuality = 'high'
    g.drawImage(src, sx, sy, s, s, 0, 0, size, size)
    return c
  }
  // two steps: shrinking 8x at once looks jagged in some browsers
  const mid = draw(SIZE * 2, v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side)
  const out = draw(SIZE, mid, 0, 0, SIZE * 2)
  let url = ''
  for (const q of [0.65, 0.5, 0.35, 0.2]) { url = out.toDataURL('image/jpeg', q); if (url.length <= MAX_CHARS) break }
  return url
}

/** Marking someone by hand: take a tiny photo (kept 24 hours) or go on without one. */
export function ManualMarkDialog({ name, day, onMark, onClose }: { name: string; day: string; onMark: (photo: string | null) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [front, setFront] = useState(false)
  const [state, setState] = useState<'starting' | 'ready' | 'failed'>('starting')
  useEffect(() => {
    let stream: MediaStream | null = null, stopped = false
    setState('starting')
    ;(async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: front ? 'user' : 'environment', width: { ideal: 640 }, height: { ideal: 480 } } })
        if (stopped) { stream.getTracks().forEach(tr => tr.stop()); return }
        const v = video.current!
        v.srcObject = stream
        v.onloadeddata = () => { if (!stopped) setState('ready') }
        await v.play().catch(() => { /* muted + playsinline starts by itself */ })
      } catch { if (!stopped) setState('failed') }
    })()
    return () => { stopped = true; stream?.getTracks().forEach(tr => tr.stop()) }
  }, [front])

  return (
    <Dialog title={t('confirm_mark_title')} onClose={onClose} actions={<>
      <button class="btn text" onClick={onClose}>{t('cancel')}</button>
      <button class="btn text" onClick={() => onMark(null)}>{t('photo_skip')}</button>
    </>}>
      <div class="col gap10">
        <div>{t('confirm_mark', name, fmtDate(day))}</div>
        <div class="camera square">
          <video ref={video} class={front ? 'mirror' : ''} muted playsInline autoPlay />
          {state !== 'ready' && <div class="cam-msg">
            {state === 'starting' ? <><div class="spinner light" /><span>{t('camera_starting')}</span></> : <span>{t('photo_no_camera')}</span>}
          </div>}
          <button class="icon-btn cam-switch" aria-label={t('switch_camera')} onClick={() => setFront(!front)}><Icon path={I.Cameraswitch} color="#fff" /></button>
        </div>
        <button class="btn big block" disabled={state !== 'ready'} onClick={() => onMark(tinyPhoto(video.current!))}><Icon path={I.Camera} />{t('photo_take')}</button>
        <div class="body-s muted">{t('photo_note')}</div>
      </div>
    </Dialog>
  )
}
