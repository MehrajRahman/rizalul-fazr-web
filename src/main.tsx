import { render } from 'preact'
import './styles.css'
import { App } from './App'
import { startSession } from './data/store'
import { configured } from './data/repo'

if (configured) startSession()
render(<App />, document.getElementById('app')!)

// Offline cache for the app shell, Quran text and face models (after the first visit).
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => undefined) })
}
