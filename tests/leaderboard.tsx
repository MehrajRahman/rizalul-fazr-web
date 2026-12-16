// Developer test: the leaderboard with made-up rows (no database). ?lang=bn for Bangla, ?me=0 to hide "you".
import { render } from 'preact'
import '../src/styles.css'
import { supa } from '../src/data/repo'
import { setLang } from '../src/i18n'
import { LeaderboardScreen } from '../src/screens/CommunityScreens'
import type { LeaderRow } from '../src/data/models'

const qs = new URLSearchParams(location.search)
if (qs.get('lang') === 'bn') setLang('bn')
const names = ['Abdullah Rahman', 'Yusuf Hasan', 'Ibrahim Khalil', 'Md. Tanvir Ahmed', 'Hamza Karim', 'Omar Faruk', 'Bilal Hossain',
  'Zayd Islam', 'Sakib Mahmud', 'Arif Chowdhury', 'Nabil Uddin', 'Rafi Sarker', 'Imran Ali', 'Fahim Kabir', 'Tariq Aziz']
const units = ['North', 'South', 'East']
const rows: LeaderRow[] = names.map((n, i) => ({
  rank: i + 1, member_id: 'm' + i, full_name: n, usrah_name: units[i % 3],
  month_days: Math.max(0, 16 - i - (i % 4 === 0 ? 0 : 1)), streak: Math.max(0, 12 - ((i * 5) % 13)), total: 40 - i * 2,
  is_me: qs.get('me') !== '0' && i === 6,
}))
;(supa as unknown as { rpc: () => Promise<unknown> }).rpc = async () => ({ data: rows, error: null })
render(<LeaderboardScreen />, document.getElementById('app')!)
