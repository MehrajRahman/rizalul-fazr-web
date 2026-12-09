// Developer smoke test: renders the app as a fake super admin (no real sign-in) so every screen can be opened.
import { render } from 'preact'
import '../src/styles.css'
import { App } from '../src/App'
import { profile, session, usrah } from '../src/data/store'

session.value = 'in'
usrah.value = [{ id: 'u1', name: 'North', name_bn: 'উত্তর', area: 'Mirpur' }]
profile.value = {
  id: '00000000-0000-0000-0000-000000000001', full_name: 'Test Admin', is_active: true, access: 'super',
  user_id: '00000000-0000-0000-0000-000000000001', joined_at: '2026-12-01',
}
render(<App />, document.getElementById('app')!)
