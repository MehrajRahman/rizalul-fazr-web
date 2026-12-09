import { useState } from 'preact/hooks'
import { t } from '../i18n'
import * as Repo from '../data/repo'
import { Field, LanguageSwitcher } from '../ui/components'
import { Icon, WbTwilight } from '../ui/icons'
import { FamilyStatusScreen } from './CommunityScreens'

export function AuthScreen() {
  const [signUp, setSignUp] = useState(false)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [family, setFamily] = useState(false)

  if (family) return <FamilyStatusScreen onBack={() => setFamily(false)} />

  const valid = email.trim() !== '' && password.length >= 6 && (!signUp || name.trim() !== '')
  async function submit(e: Event) {
    e.preventDefault()
    if (!valid || busy) return
    setBusy(true); setMessage(null)
    try {
      if (signUp) { await Repo.signUp(name, email, password); setMessage(t('check_email')); setSignUp(false) }
      else await Repo.signIn(email, password)
    } catch (err) {
      setMessage((err as Error)?.message ?? String(err))
    }
    setBusy(false)
  }

  return (
    <div class="auth-bg">
      <div style={{ alignSelf: 'flex-end' }}><LanguageSwitcher /></div>
      <div style={{ height: 32 }} />
      <Icon path={WbTwilight} size={56} color="var(--secondary)" />
      <div class="primary semibold" style={{ fontSize: 28 }}>{t('app_name')}</div>
      <div class="muted tc">{t('tagline')}</div>
      <div style={{ height: 28 }} />
      <form class="card col gap12" style={{ maxWidth: 440, borderRadius: 24, padding: 20 }} onSubmit={submit}>
        <div class="title-l">{t(signUp ? 'sign_up' : 'sign_in')}</div>
        {signUp && <Field label={t('full_name')} value={name} onInput={setName} autocomplete="name" capitalize="words" />}
        <Field label={t('email')} value={email} onInput={setEmail} type="email" inputMode="email" autocomplete="email" capitalize="none" />
        <Field label={t('password')} value={password} onInput={setPassword} type="password"
          autocomplete={signUp ? 'new-password' : 'current-password'} help={signUp ? t('password_hint') : undefined} />
        {message && <div class="secondary body-s">{message}</div>}
        <button class="btn block" type="submit" disabled={!valid || busy}>
          {busy ? <span class="spinner small" /> : t(signUp ? 'sign_up' : 'sign_in')}
        </button>
        <button type="button" class="btn text" onClick={() => { setSignUp(!signUp); setMessage(null) }}>
          {t(signUp ? 'have_account' : 'no_account')}
        </button>
      </form>
      <div style={{ height: 16 }} />
      <button class="btn outlined block" style={{ maxWidth: 440 }} onClick={() => setFamily(true)}>{t('check_child_status')}</button>
      <div style={{ height: 24 }} />
      <div class="muted arabic tc" style={{ fontSize: 18 }} dir="rtl">{t('bismillah')}</div>
    </div>
  )
}
