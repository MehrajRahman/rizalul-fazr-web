/*
 * Face recognition — the same steps as the Android and iPhone apps, so a face registered on
 * one device is recognised on the others:
 *   • the browser's face finder (MediaPipe) gives the face box, the two eye centres and the head angles;
 *   • the face is rotated so the eyes are level and scaled to a fixed eye distance (ArcFace 112×112 layout),
 *     its contrast stretched, and MobileFaceNet turns it into a 192-number face code (+ the mirrored face).
 * Photos are never stored or uploaded — only the face codes.
 * Mirrors composeApp/src/commonMain/.../face/FaceEngine.kt of the iPhone project.
 */

export type Pt = { x: number; y: number }

/** One face found by the face finder, in frame pixels. Angles in degrees. */
export type RawFace = {
  left: number; top: number; right: number; bottom: number
  eyeA: Pt | null; eyeB: Pt | null
  /** head turned left/right */
  yaw: number
  /** head tilted sideways */
  roll: number
  /** head tilted up/down */
  pitch: number
}

/** A camera frame: RGBA bytes, upright, not mirrored. */
export type Frame = { width: number; height: number; rgba: Uint8ClampedArray }

/** MobileFaceNet (run by LiteRT.js). */
export interface FaceModel {
  inputSize: number
  /** input = size*size*3 floats (RGB, -1…1) → raw face code */
  run(input: Float32Array): Promise<Float32Array>
}

export type DetectedFace = {
  /** small picture of the aligned face (data URL) */
  thumb: string
  embedding: Float32Array
  size: number
  yaw: number
  brightness: number
  sharpness: number
  /** both eyes were found (without them the face cannot be lined up properly) */
  eyes: boolean
  /** another face of similar size is in the picture */
  crowded: boolean
  /** how far the head is tilted up/down (degrees) */
  pitch: number
}

export type FaceMatch = { memberId: string | null; score: number; sure: boolean; second: number }

/** Cosine similarity needed for a confident match. */
export const SURE = 0.62
/** Below this a face is treated as unknown. */
export const MAYBE = 0.50
/** The best match must beat the second-best person by this much to be "sure". */
const MARGIN = 0.06
export const MIN_BRIGHTNESS = 45
export const MIN_SHARPNESS = 18
/** A registration photo must match its 2 closest sister photos at least this well (good ones score 0.70+). */
export const OWN_MIN = 0.60
/** …and at least one photo from another head position this well, so a pair of bad photos cannot vouch for itself. */
export const OWN_CROSS_MIN = 0.50

const BLACK = [0, 0, 0] as const

/** The single closest face that is roughly facing the camera, or null. */
export async function analyzeClosest(
  frame: Frame, faces: RawFace[], model: FaceModel, minFraction = 0.22, maxYaw = 22,
): Promise<DetectedFace | null> {
  const face = faces
    .filter(f => Math.abs(f.yaw) < maxYaw && Math.abs(f.roll) < 25)
    .reduce<RawFace | null>((best, f) => (!best || f.right - f.left > best.right - best.left ? f : best), null)
  if (!face) return null
  const width = face.right - face.left
  // Android measures against the portrait frame's width = the shorter side.
  if (width < Math.min(frame.width, frame.height) * minFraction) return null
  const size = model.inputSize
  const crop = alignedCrop(frame, face, size)
  const [bright, sharp] = quality(crop, size, size)
  return {
    thumb: toDataUrl(crop, size),
    embedding: await embed(model, crop, size),
    size: Math.round(width),
    yaw: face.yaw,
    brightness: bright,
    sharpness: sharp,
    eyes: face.eyeA != null && face.eyeB != null,
    crowded: faces.some(f => f !== face && f.right - f.left >= width * 0.6),
    pitch: face.pitch,
  }
}

// ------------------------------------------------------------------
// Alignment: eyes level, fixed eye distance (ArcFace-style 112×112 layout)
// ------------------------------------------------------------------
/** Returns size*size RGB bytes (3 per pixel). Outside the frame is black. */
export function alignedCrop(src: Frame, face: RawFace, size: number): Uint8Array {
  const k = size / 112
  const eyes = [face.eyeA, face.eyeB].filter((e): e is Pt => e != null).sort((a, b) => a.x - b.x)
  let cx: number, cy: number, angle: number, scale: number, ox: number, oy: number
  if (eyes.length === 2) {
    const [l, r] = eyes
    const dx = r.x - l.x, dy = r.y - l.y
    const dist = Math.max(Math.hypot(dx, dy), 1)
    angle = Math.atan2(dy, dx)
    scale = (35.2 * k) / dist
    cx = (l.x + r.x) / 2; cy = (l.y + r.y) / 2
    ox = 56 * k; oy = 51.6 * k
  } else {
    const side = Math.max(face.right - face.left, face.bottom - face.top) * 1.1
    scale = size / side
    cx = (face.left + face.right) / 2; cy = (face.top + face.bottom) / 2
    angle = (-face.roll * Math.PI) / 180
    ox = size / 2; oy = size / 2
  }
  const ca = Math.cos(angle), sa = Math.sin(angle)
  const out = new Uint8Array(size * size * 3)
  const w = src.width, h = src.height, px = src.rgba
  const at = (xx: number, yy: number, c: number) =>
    xx < 0 || yy < 0 || xx >= w || yy >= h ? BLACK[0] : px[(yy * w + xx) * 4 + c]
  let o = 0
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5 - ox) / scale
      const v = (y + 0.5 - oy) / scale
      const sx = cx + u * ca - v * sa - 0.5
      const sy = cy + u * sa + v * ca - 0.5
      const x0 = Math.floor(sx), y0 = Math.floor(sy)
      if (x0 < -1 || y0 < -1 || x0 >= w || y0 >= h) { out[o++] = 0; out[o++] = 0; out[o++] = 0; continue }
      const fx = sx - x0, fy = sy - y0
      for (let c = 0; c < 3; c++) {
        const a = at(x0, y0, c) * (1 - fx) + at(x0 + 1, y0, c) * fx
        const b = at(x0, y0 + 1, c) * (1 - fx) + at(x0 + 1, y0 + 1, c) * fx
        out[o++] = Math.min(255, Math.max(0, Math.trunc(a * (1 - fy) + b * fy + 0.5)))
      }
    }
  }
  return out
}

const lum = (px: Uint8Array, i: number) => 0.299 * px[i * 3] + 0.587 * px[i * 3 + 1] + 0.114 * px[i * 3 + 2]

/** Average brightness (0–255) and a simple sharpness score (variance of the Laplacian), centre of the face only. */
export function quality(px: Uint8Array, w: number, h: number): [number, number] {
  const g = new Float32Array(w * h)
  for (let i = 0; i < g.length; i++) g[i] = lum(px, i)
  let sum = 0, n = 0, lapSum = 0, lapSq = 0, ln = 0
  for (let y = Math.floor(h / 4); y < Math.floor((h * 3) / 4); y++) {
    for (let x = Math.floor(w / 4); x < Math.floor((w * 3) / 4); x++) {
      const v = g[y * w + x]; sum += v; n++
      const lap = 4 * v - g[(y - 1) * w + x] - g[(y + 1) * w + x] - g[y * w + x - 1] - g[y * w + x + 1]
      lapSum += lap; lapSq += lap * lap; ln++
    }
  }
  const mean = lapSum / ln
  return [sum / n, Math.sqrt(Math.max(lapSq / ln - mean * mean, 0))]
}

// ------------------------------------------------------------------
// Face code
// ------------------------------------------------------------------
export async function embed(model: FaceModel, px: Uint8Array, size: number): Promise<Float32Array> {
  const [lo, hi] = contrastRange(px)
  const a = await model.run(input(px, size, lo, hi, false))
  const b = await model.run(input(px, size, lo, hi, true))
  const s = new Float32Array(a.length)
  for (let i = 0; i < a.length; i++) s[i] = a[i] + b[i]
  return normalize(s)
}

/** 2nd–98th percentile of brightness, used to stretch dim or washed-out faces. */
function contrastRange(px: Uint8Array): [number, number] {
  const n = px.length / 3
  const hist = new Int32Array(256)
  for (let i = 0; i < n; i++) hist[Math.min(255, Math.max(0, Math.trunc(lum(px, i))))]++
  const pct = (q: number) => { let acc = 0; const target = n * q; for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= target) return i } return 255 }
  const lo = pct(0.02), hi = pct(0.98)
  return hi - lo < 40 ? [0, 255] : [lo, hi]   // don't over-stretch flat images
}

export function input(px: Uint8Array, s: number, lo: number, hi: number, mirror: boolean): Float32Array {
  const out = new Float32Array(s * s * 3)
  const scale = 255 / (hi - lo)
  let i = 0
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const p = (y * s + (mirror ? s - 1 - x : x)) * 3
      for (let c = 0; c < 3; c++) {
        const v = Math.min(255, Math.max(0, (px[p + c] - lo) * scale))
        out[i++] = (v - 127.5) / 128
      }
    }
  }
  return out
}

export function normalize(v: Float32Array): Float32Array {
  let n = 0
  for (let i = 0; i < v.length; i++) n += v[i] * v[i]
  n = Math.max(Math.sqrt(n), 1e-6)
  const out = new Float32Array(v.length)
  for (let i = 0; i < v.length; i++) out[i] = v[i] / n
  return out
}

/** Average of several face codes from consecutive frames (more stable than one frame). */
export function average(codes: Float32Array[]): Float32Array {
  const sum = new Float32Array(codes[0].length)
  for (const c of codes) for (let i = 0; i < c.length; i++) sum[i] += c[i]
  return normalize(sum)
}

export function cosine(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i] * b[i]
  return s
}

/**
 * Registration check: positions of the photos that do not look like the same person as the others
 * (bad frame, hidden face, or somebody else). `poses` is the head position of each photo.
 */
export function oddPhotos(codes: ArrayLike<number>[], poses: number[]): Set<number> {
  const odd = new Set<number>()
  codes.forEach((c, i) => {
    const sims = codes.map((o, j) => ({ j, s: cosine(c, o) })).filter(x => x.j !== i).sort((a, b) => b.s - a.s)
    const top = sims.slice(0, 2)
    const cross = sims.find(x => poses[x.j] !== poses[i])
    if ((top.length && top.reduce((n, x) => n + x.s, 0) / top.length < OWN_MIN) || (cross && cross.s < OWN_CROSS_MIN)) odd.add(i)
  })
  return odd
}

/** Best member for one face code. Each member's score is the average of their 2 closest samples. */
export function matchCode(code: Float32Array, enrolled: Map<string, Float32Array[]>): FaceMatch {
  const scores = [...enrolled.entries()].map(([id, embs]) => {
    const sims = embs.map(e => cosine(code, e)).sort((a, b) => b - a)
    return [id, sims.length >= 2 ? (sims[0] + sims[1]) / 2 : sims[0] ?? -1] as const
  }).sort((a, b) => b[1] - a[1])
  const best = scores[0]
  if (!best) return { memberId: null, score: 0, sure: false, second: 0 }
  const second = scores[1]?.[1] ?? 0
  if (best[1] < MAYBE) return { memberId: null, score: best[1], sure: false, second }
  return { memberId: best[0], score: best[1], sure: best[1] >= SURE && best[1] - second >= MARGIN, second }
}

function toDataUrl(rgb: Uint8Array, size: number): string {
  const c = document.createElement('canvas')
  c.width = size; c.height = size
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(size, size)
  for (let i = 0, j = 0; i < rgb.length; i += 3, j += 4) {
    img.data[j] = rgb[i]; img.data[j + 1] = rgb[i + 1]; img.data[j + 2] = rgb[i + 2]; img.data[j + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
  return c.toDataURL('image/jpeg', 0.8)
}
