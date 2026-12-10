// Developer test: the registration photo check. Open /tests/photos.html?case=good|one|pair|mixed (&lang via app settings).
import { render } from 'preact'
import '../src/styles.css'
import { PhotoReview } from '../src/screens/FaceScreens'
import { cosine, normalize, oddPhotos } from '../src/face/engine'

const rnd = () => normalize(Float32Array.from({ length: 192 }, () => Math.sqrt(-2 * Math.log(Math.random() || 1e-9)) * Math.cos(6.283 * Math.random())))
/** a code that matches `a` with similarity c */
const near = (a: Float32Array, c: number) => {
  const r = rnd(), d = cosine(a, r), o = normalize(r.map((v, i) => v - d * a[i]))
  return normalize(a.map((v, i) => v * c + o[i] * Math.sqrt(1 - c * c)))
}
const poses = [0, 0, 1, 1, 2, 2, 3, 3]
const person = (me = rnd()) => poses.map(() => near(me, 0.88))       // photos match each other ~0.77, like the weakest good ones
const cases = {
  good: () => person(),
  one: () => { const p = person(); p[3] = near(p[0], 0.35); return p },                    // like RF-0004
  pair: () => { const p = person(); const o = near(p[0], 0.4); p[4] = near(o, 0.97); p[5] = near(o, 0.97); return p }, // two matching photos of somebody else
  mixed: () => { const a = [rnd(), rnd(), rnd(), rnd()]; return poses.map(p => near(a[p], 0.97)) },
}
const want = { good: [], one: [3], pair: [4, 5], mixed: [0, 1, 2, 3, 4, 5, 6, 7] }
const result: Record<string, string> = {}
for (const k of Object.keys(cases) as (keyof typeof cases)[]) {
  let ok = 0
  for (let i = 0; i < 1000; i++) if ([...oddPhotos(cases[k](), poses)].join() === want[k].join()) ok++
  result[k] = ok + '/1000'
}
document.title = JSON.stringify(result)
const k = (new URLSearchParams(location.search).get('case') ?? 'good') as keyof typeof cases
const img = new Image(); img.src = './fixtures/portrait.jpg'; await img.decode()
const shots = cases[k]().map((embedding, i) => {
  const c = document.createElement('canvas'); c.width = c.height = 112
  const x = c.getContext('2d')!; const s = Math.min(img.width, img.height); x.drawImage(img, 0, 0, s, s, 0, 0, 112, 112)
  return { pose: poses[i], face: { thumb: c.toDataURL(), embedding, size: 200, yaw: 0, brightness: 120, sharpness: 40, eyes: true, crowded: false, pitch: 0 } }
})
render(<div class="content"><PhotoReview shots={shots} doneLabel="Save" busy={false} onDone={() => { document.title = 'saved' }}
  onRetake={a => { document.title = 'retake ' + a.size }} onRestart={() => { document.title = 'restart' }} /></div>, document.getElementById('app')!)
