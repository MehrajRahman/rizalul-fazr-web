import { useState } from 'preact/hooks'
import { t } from '../i18n'
import * as Repo from '../data/repo'
import { Field, LanguageSwitcher } from '../ui/components'
import { ChevronRight, FamilyRestroom, Icon, WbTwilight } from '../ui/icons'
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
      <div class="auth-lang"><LanguageSwitcher /></div>
      <div class="auth-inner">
        <div class="auth-bismillah quran" dir="rtl">{t('bismillah')}</div>
        <div class="auth-logo"><Icon path={WbTwilight} size={48} color="var(--secondary)" /></div>
        <div class="auth-title">{t('app_name')}</div>
        <div class="auth-ar quran" dir="rtl">{t('app_name_ar')}</div>
        <div class="muted tc body-m" style={{ marginTop: 6 }}>{t('tagline')}</div>

        <form class="auth-card" onSubmit={submit}>
          <div class="title-l bold">{t(signUp ? 'sign_up' : 'sign_in')}</div>
          {signUp && <Field label={t('full_name')} value={name} onInput={setName} autocomplete="name" capitalize="words" />}
          <Field label={t('email')} value={email} onInput={setEmail} type="email" inputMode="email" autocomplete="email" capitalize="none" />
          <Field label={t('password')} value={password} onInput={setPassword} type="password"
            autocomplete={signUp ? 'new-password' : 'current-password'} help={signUp ? t('password_hint') : undefined} />
          {message && <div class="auth-msg">{message}</div>}
          <button class="btn block" type="submit" disabled={!valid || busy}>
            {busy ? <span class="spinner small light" /> : t(signUp ? 'sign_up' : 'sign_in')}
          </button>
          <button type="button" class="btn text auth-link" onClick={() => { setSignUp(!signUp); setMessage(null) }}>
            <span>{t(signUp ? 'have_account' : 'no_account')}</span>
          </button>
        </form>

        <button class="auth-family" onClick={() => setFamily(true)}>
          <span class="navrow-icon"><Icon path={FamilyRestroom} size={22} /></span>
          <span class="grow col">
            <span class="semibold">{t('check_child_status')}</span>
            <span class="body-s muted">{t('family_status_sub')}</span>
          </span>
          <Icon path={ChevronRight} color="var(--outline)" class="chev" />
        </button>

        <div class="auth-verse">
          <div class="ar quran" dir="rtl">إِنَّ قُرْءَانَ ٱلْفَجْرِ كَانَ مَشْهُودًا</div>
          <div class="tr">{t('fajr_verse')}</div>
        </div>
      </div>
    </div>
  )
}
