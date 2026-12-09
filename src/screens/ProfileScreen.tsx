import { useState } from 'preact/hooks'
import { lang, t } from '../i18n'
import * as Repo from '../data/repo'
import { levelOf, usrahName } from '../data/models'
import { profile, refresh, signOut, usrah } from '../data/store'
import { act, toast, useRemote } from '../lib/hooks'
import { navigate, R } from '../lib/router'
import { fmtDate } from '../lib/time'
import { Card, Chip, ChipRow, EmptyBox, Field, LanguageSwitcher, NavRow, RemoteContent, Screen, SectionTitle } from '../ui/components'
import * as I from '../ui/icons'
import { Icon } from '../ui/icons'
import { accessLabel } from './AccessScreens'
import { HudurRow } from './MajalisScreens'

export function ProfileScreen() {
  const p = profile.value!
  const [name, setName] = useState(p.full_name)
  const [phone, setPhone] = useState(p.phone ?? '')
  const [interests, setInterests] = useState(p.interests ?? '')
  const [usrahId, setUsrahId] = useState<string | null>(p.usrah_id ?? null)
  const [busy, setBusy] = useState(false)
  const history = useRemote(() => Repo.hudurHistory())

  return (
    <Screen title={t('nav_profile')} actions={
      <button class="icon-btn" aria-label={t('sign_out')} onClick={signOut}><Icon path={I.Logout} /></button>
    }>
      <div>
        <div class="secondary">{accessLabel(levelOf(p))}</div>
        {p.joined_at && <div class="body-s">{t('joined', fmtDate(p.joined_at))}</div>}
      </div>
      <Card>
        <div class="label-l">{t('language')}</div>
        <div style={{ height: 6 }} />
        <LanguageSwitcher />
      </Card>
      <NavRow icon={I.Schedule} title={t('prayer_times')} onClick={() => navigate(R.prayer)} />
      <Card>
        <div class="col gap8">
          <Field label={t('full_name')} value={name} onInput={setName} autocomplete="name" />
          <Field label={t('phone')} value={phone} onInput={setPhone} type="tel" inputMode="tel" autocomplete="tel" />
          <Field label={t('interests')} value={interests} onInput={setInterests} multiline={2} />
          <div class="label-l">{t('usrah')}</div>
          <ChipRow wrap>
            <Chip selected={usrahId == null} onClick={() => setUsrahId(null)}>{t('none')}</Chip>
            {usrah.value.map(u => <Chip selected={usrahId === u.id} onClick={() => setUsrahId(u.id)}>{usrahName(u, lang.value)}</Chip>)}
          </ChipRow>
          <button class="btn block" disabled={!name.trim() || busy} onClick={() => {
            setBusy(true)
            act(async () => {
              try { await Repo.updateMyProfile(name, phone, usrahId, interests); await refresh(); toast(t('saved')) } finally { setBusy(false) }
            })
          }}>{t('save')}</button>
        </div>
      </Card>
      <SectionTitle text={t('hudur_history')} />
      <div class="row center gap6 body-s muted"><Icon path={I.Lock} size={18} /><span>{t('privacy_note')}</span></div>
      <RemoteContent remote={history}>{list => list.length === 0 ? <EmptyBox text="—" /> : (
        <div class="col gap8">{list.map(h => <HudurRow h={h} />)}</div>
      )}</RemoteContent>
    </Screen>
  )
}
