/*
 * Loads the two models once (they are cached by the browser afterwards):
 *   • MediaPipe Face Landmarker — finds faces, eye centres (iris) and head angles;
 *   • MobileFaceNet via LiteRT.js — the same .tflite file the Android app uses.
 * Everything runs on the phone; no picture leaves it.
 */
import type { FaceLandmarker } from '@mediapipe/tasks-vision'
import { analyzeClosest, type DetectedFace, type FaceModel, type Frame, type RawFace } from './engine'

const BASE = import.meta.env.BASE_URL
const asset = (p: string) => new URL(BASE + p, location.href).toString()

let landmarkerP: Promise<FaceLandmarker> | null = null
let modelP: Promise<FaceModel> | null = null

export function loadLandmarker(): Promise<FaceLandmarker> {
  landmarkerP ??= (async () => {
    const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision')
    const files = await FilesetResolver.forVisionTasks(asset('mediapipe'))
    const make = (delegate: 'GPU' | 'CPU') => FaceLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: asset('models/face_landmarker.task'), delegate },
      runningMode: 'VIDEO',
      numFaces: 3,
      outputFacialTransformationMatrixes: true,
      minFaceDetectionConfidence: 0.5,
      minFacePresenceConfidence: 0.5,
    })
    try { return await make('GPU') } catch { return await make('CPU') }
  })().catch(e => { landmarkerP = null; throw e })
  return landmarkerP
}

export function loadFaceModel(): Promise<FaceModel> {
  modelP ??= (async () => {
    const lrt = await import('@litertjs/core')
    await lrt.loadLiteRt(asset('litert/'))
    const compiled = await lrt.loadAndCompile(asset('models/mobilefacenet.tflite'), { accelerator: 'wasm' })
    const size = 112
    // One model call at a time (the camera loop never overlaps, but be safe).
    let queue: Promise<unknown> = Promise.resolve()
    const model: FaceModel = {
      inputSize: size,
      run(input: Float32Array) {
        const job = queue.then(async () => {
          const t = new lrt.Tensor(input, [1, size, size, 3])
          try {
            const out = await compiled.run(t)
            try { return Float32Array.from(out[0].toTypedArray() as Float32Array) }
            finally { out.forEach(o => o.delete()) }
          } finally { t.delete() }
        })
        queue = job.catch(() => undefined)
        return job
      },
    }
    return model
  })().catch(e => { modelP = null; throw e })
  return modelP
}

/** Head angles (degrees) from MediaPipe's face transformation matrix (column-major 4×4). */
function angles(m: number[] | undefined): { yaw: number; roll: number; pitch: number } {
  if (!m || m.length < 16) return { yaw: 0, roll: 0, pitch: 0 }
  const r00 = m[0], r10 = m[1], r20 = m[2]
  const deg = 180 / Math.PI
  return {
    yaw: Math.asin(Math.max(-1, Math.min(1, -r20))) * deg,
    roll: Math.atan2(r10, r00) * deg,
    pitch: Math.atan2(m[6], m[10]) * deg,
  }
}

/** Iris centres: MediaPipe points 468 and 473 (the face model with iris refinement). */
const IRIS_A = 468, IRIS_B = 473

export type FrameAnalyzer = {
  /** Draws the current video frame, finds faces and returns the closest usable one (or null). */
  analyze(video: HTMLVideoElement, minFraction: number, maxYaw: number): Promise<DetectedFace | null>
}

export async function createAnalyzer(): Promise<FrameAnalyzer> {
  const [landmarker, model] = await Promise.all([loadLandmarker(), loadFaceModel()])
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  let lastTs = 0
  return {
    async analyze(video, minFraction, maxYaw) {
      const vw = video.videoWidth, vh = video.videoHeight
      if (!vw || !vh) return null
      // ~960 px on the long side, like the Android camera analysis (720×960)
      const k = Math.min(1, 960 / Math.max(vw, vh))
      const w = Math.round(vw * k), h = Math.round(vh * k)
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
      ctx.drawImage(video, 0, 0, w, h)   // raw camera frame: not mirrored
      let ts = performance.now()
      if (ts <= lastTs) ts = lastTs + 1
      lastTs = ts
      const res = landmarker.detectForVideo(canvas, ts)
      const faces: RawFace[] = res.faceLandmarks.map((lm, i) => {
        let minX = 1, minY = 1, maxX = 0, maxY = 0
        for (const p of lm) { if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x; if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y }
        const a = lm[IRIS_A], b = lm[IRIS_B]
        const { yaw, roll, pitch } = angles(res.facialTransformationMatrixes?.[i]?.data)
        return {
          left: minX * w, right: maxX * w, top: minY * h, bottom: maxY * h,
          eyeA: a ? { x: a.x * w, y: a.y * h } : null,
          eyeB: b ? { x: b.x * w, y: b.y * h } : null,
          yaw, roll, pitch,
        }
      })
      if (faces.length === 0) return null
      const frame: Frame = { width: w, height: h, rgba: ctx.getImageData(0, 0, w, h).data }
      return analyzeClosest(frame, faces, model, minFraction, maxYaw)
    },
  }
}

/** For tests: run the whole pipeline on a still image. */
export async function analyzeImage(img: HTMLImageElement | HTMLCanvasElement) {
  const [landmarker, model] = await Promise.all([loadLandmarker(), loadFaceModel()])
  const w = img.width, h = img.height
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const ctx = c.getContext('2d')!
  ctx.drawImage(img, 0, 0)
  const res = landmarker.detectForVideo(c, performance.now())
  return { res, model, frame: { width: w, height: h, rgba: ctx.getImageData(0, 0, w, h).data } as Frame }
}
