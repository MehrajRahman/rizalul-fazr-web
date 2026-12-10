// Developer test (not part of the app): checks the web face pipeline. Open /tests/face-test.html in `npm run dev`.
import { loadFaceModel, analyzeImage } from '../src/face/runtime'
import { alignedCrop, cosine, embed, quality, type RawFace } from '../src/face/engine'

const out: Record<string, unknown> = {}
;(window as any).__result = null
try {
  // 1. Same input → same face code as the reference TFLite runtime (Android uses the same engine)
  const input = new Float32Array(await (await fetch('./fixtures/input.bin')).arrayBuffer())
  const ref = new Float32Array(await (await fetch('./fixtures/ref.bin')).arrayBuffer())
  const model = await loadFaceModel()
  const t0 = performance.now()
  const y = await model.run(input)
  out.modelMs = Math.round(performance.now() - t0)
  out.modelCosineToReference = cosine(y, ref)
  out.modelMaxAbsDiff = Math.max(...Array.from(y, (v, i) => Math.abs(v - ref[i])))

  // 2. Face finder on a sample portrait → aligned 112×112 crop (exported for a visual check)
  const img = new Image(); img.src = './fixtures/portrait.jpg'; await img.decode()
  const { res, frame } = await analyzeImage(img)
  out.faces = res.faceLandmarks.length
  const lm = res.faceLandmarks[0]
  const m = res.facialTransformationMatrixes?.[0]?.data
  out.matrix = m?.map(v => +v.toFixed(3))
  const w = frame.width, h = frame.height
  const face: RawFace = {
    left: Math.min(...lm.map(p => p.x)) * w, right: Math.max(...lm.map(p => p.x)) * w,
    top: Math.min(...lm.map(p => p.y)) * h, bottom: Math.max(...lm.map(p => p.y)) * h,
    eyeA: { x: lm[468].x * w, y: lm[468].y * h }, eyeB: { x: lm[473].x * w, y: lm[473].y * h }, yaw: 0, roll: 0, pitch: 0,
  }
  out.eyes = [face.eyeA, face.eyeB]
  out.box = [face.left, face.top, face.right, face.bottom].map(Math.round)
  const crop = alignedCrop(frame, face, 112)
  out.quality = quality(crop, 112, 112)
  const code = await embed(model, crop, 112)
  out.cropB64 = btoa(String.fromCharCode(...crop))
  out.code = Array.from(code)
} catch (e) {
  out.error = String((e as Error)?.stack ?? e)
}
document.getElementById('log')!.textContent = JSON.stringify({ ...out, cropB64: '…', code: '…' }, null, 1)
;(window as any).__result = out
