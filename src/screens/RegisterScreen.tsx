import { useState } from 'preact/hooks'
import { lang, t, type Key } from '../i18n'
import * as Repo from '../data/repo'
import { memberNoLabel, serverCheck, usrahName, type RegisterResult, type ServerCheck } from '../data/models'
import { usrah } from '../data/store'
import { errorText, toast, useRemote } from '../lib/hooks'
import { openWhatsApp } from '../lib/prefs'
import { back, navigate, R } from '../lib/router'
import { Card, Chip, ChipRow, Dialog, Field, SectionTitle, TopBar } from '../ui/components'
import * as I from '../ui/icons'
import { Icon } from '../ui/icons'
import { DuplicateFaceDialog, FaceCapture } from './FaceScreens'

const normName = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()
const phoneKey = (s?: string | null) => (s ?? '').replace(/\D/g, '').slice(-10)

function checkMessage(c: ServerCheck): string {
  const m: Record<string, Key> = {
    NAME_REQUIRED: 'need_name', AGE_REQUIRED: 'need_age', GUARDIAN_REQUIRED: 'need_guardian', PHONE_REQUIRED: 'need_phone', FACE_REQUIRED: 'need_face',
  }
  return m[c.code] ? t(m[c.code]) : t('dup_person_text', [memberNoLabel(c.memberNo), c.name].filter(Boolean).join(' · ') || '—')
}

// =====================================================================
// Register a Rizalul Fajr participant: details → face → done
// Every field marked * is required. The face can be left for later if it cannot be saved; duplicates are refused by the database.
// =====================================================================
export function RegisterParticipantScreen() {
  const [step, setStep] = useState(0)   // 0 details, 1 face, 2 done
  const [name, setName] = useState('')
  const [age, setAge] = useState('')
  const [phone, setPhone] = useState('')
  const [guardian, setGuardian] = useState('')
  const [guardianPhone, setGuardianPhone] = useState('')
  const [notes, setNotes] = useState('')
  const [usrahId, setUsrahId] = useState<string | null>(null)
  const [consent, setConsent] = useState(false)
  const [useFront, setUseFront] = useState(false)
  const [busy, setBusy] = useState(false)
  const [round, setRound] = useState(0)
  const [dupFace, setDupFace] = useState<ServerCheck | null>(null)
  const [problem, setProblem] = useState<ServerCheck | null>(null)
  const [lookAlike, setLookAlike] = useState<ServerCheck | null>(null)   // who the refused face looked like
  const [askNoFace, setAskNoFace] = useState(false)
  const [withoutFace, setWithoutFace] = useState(false)
  const [result, setResult] = useState<RegisterResult | null>(null)
  // Already registered participants, for an early "same person?" warning while typing.
  const existing = useRemote(() => Repo.participants().catch(() => []))

  const reset = () => {
    setName(''); setAge(''); setPhone(''); setGuardian(''); setGuardianPhone(''); setNotes(''); setUsrahId(null); setConsent(false)
    setResult(null); setLookAlike(null); setStep(0); setRound(r => r + 1); existing.reload(); window.scrollTo(0, 0)
  }

  /** No faces = register now, add the face later. */
  const submit = async (faces: Float32Array[]) => {
    setBusy(true)
    const noFaceNote = faces.length ? '' : 'Registered without face' + (lookAlike ? ` (looked like ${memberNoLabel(lookAlike.memberNo)})` : '')
    try {
      const r = await Repo.registerParticipant({
        full_name: name.trim(), age: Number(age) || null, phone: phone.trim() || null,
        guardian_name: guardian.trim(), guardian_phone: guardianPhone.trim(), usrah_id: usrahId, notes: [notes.trim(), noFaceNote].filter(Boolean).join('\n') || null,
      }, faces)
      setWithoutFace(faces.length === 0); setResult(r); setStep(2); window.scrollTo(0, 0)
    } catch (e) {
      const c = serverCheck(e)
      if (c?.code === 'DUPLICATE_FACE') { setDupFace(c); setLookAlike(c) }
      else if (c) { setProblem(c); setStep(0); setRound(r => r + 1) }
      else toast(errorText(e))
    } finally { setBusy(false) }
  }

  const digits = phoneKey(guardianPhone)
  const ageNum = Number(age) || null
  const sameName = (existing.value ?? []).filter(m => name.trim() && normName(m.full_name) === normName(name))
  const samePerson = sameName.find(m => phoneKey(m.guardian_phone) === digits && digits.length === 10)
  const ready = name.trim().length >= 3 && ageNum != null && ageNum >= 4 && ageNum <= 30 && !!guardian.trim() && digits.length === 10 && consent && !samePerson

  return (
    <div class="screen">
      <TopBar title={t('register_participant')} onBack={() => (step === 1 ? setStep(0) : back())}
        actions={step === 1 && <button class="icon-btn" aria-label={t('switch_camera')} onClick={() => setUseFront(!useFront)}><Icon path={I.Cameraswitch} /></button>} />
      <div class="content col gap12">
        <Stepper step={step} />
        {step === 0 && <>
          <Field label={t('full_name') + ' *'} value={name} onInput={setName} capitalize="words" autocomplete="off" />
          <Field label={t('age') + ' *'} value={age} inputMode="numeric" onInput={v => setAge(v.replace(/\D/g, '').slice(0, 2))}
            error={!!age && (ageNum == null || ageNum < 4 || ageNum > 30)} />
          <SectionTitle text={t('guardian')} />
          <Field label={t('guardian_name') + ' *'} value={guardian} onInput={setGuardian} capitalize="words" autocomplete="off" />
          <Field label={t('guardian_phone') + ' *'} value={guardianPhone} onInput={setGuardianPhone} type="tel" inputMode="tel"
            error={!!guardianPhone && digits.length < 10} help={t('guardian_phone_help')} />
          <Field label={t('phone_own')} value={phone} onInput={setPhone} type="tel" inputMode="tel" />
          {usrah.value.length > 0 && <>
            <div class="label-l">{t('usrah')}</div>
            <ChipRow wrap>
              <Chip selected={usrahId == null} onClick={() => setUsrahId(null)}>{t('none')}</Chip>
              {usrah.value.map(u => <Chip selected={usrahId === u.id} onClick={() => setUsrahId(u.id)}>{usrahName(u, lang.value)}</Chip>)}
            </ChipRow>
          </>}
          <Field label={t('notes')} value={notes} onInput={setNotes} multiline={2} />
          {sameName.length > 0 && (() => {
            const color = samePerson ? 'var(--error)' : 'var(--secondary)'
            return (
              <div class="card" style={{ background: `color-mix(in srgb, ${color} 12%, transparent)`, border: 'none' }}>
                <div class="row center gap8"><Icon path={I.WarningAmber} color={color} /><span class="semibold" style={{ color }}>{t(samePerson ? 'dup_person_title' : 'similar_name_title')}</span></div>
                {sameName.slice(0, 3).map(m => (
                  <div class="row center gap8">
                    <span class="grow body-s">{[memberNoLabel(m.member_no), m.full_name, m.guardian_phone].filter(Boolean).join(' · ')}</span>
                    <button class="btn text" onClick={() => navigate(R.member(m.id))}>{t('open')}</button>
                  </div>
                ))}
              </div>
            )
          })()}
          <div class="card" style={{ background: 'var(--secondary-c)', border: 'none' }}>
            <div class="body-s">{t('face_privacy')}</div>
            <label class="row center gap8" style={{ marginTop: 8, cursor: 'pointer' }}>
              <input type="checkbox" class="checkbox" checked={consent} onChange={e => setConsent((e.target as HTMLInputElement).checked)} />
              <span class="body-m">{t('face_consent')}</span>
            </label>
          </div>
          <button class="btn big block" disabled={!ready} onClick={() => { setStep(1); window.scrollTo(0, 0) }}>{t('next_take_face')}</button>
          {!ready && <div class="body-s muted">{t('all_required')}</div>}
        </>}

        {step === 1 && <>
          <Card>
            <div class="title-m">{name.trim()}</div>
            <div class="body-s muted">{[ageNum != null ? t('age_n', ageNum) : null, guardian.trim(), guardianPhone.trim()].filter(Boolean).join(' · ')}</div>
          </Card>
          <FaceCapture key={round} useFront={useFront} doneLabel={t('register_now')} busy={busy} onDone={submit} />
          <button class="btn text block" disabled={busy} onClick={() => setAskNoFace(true)}>{t('register_no_face')}</button>
        </>}

        {step === 2 && result && (() => {
          const code = result.family_code ?? ''
          const label = memberNoLabel(result.member_no) ?? ''
          return (
            <div class="col center gap12 tc">
              <div class="row center jcenter" style={{ width: 84, height: 84, borderRadius: '50%', background: 'var(--primary-c)', marginTop: 8 }}>
                <Icon path={I.CheckCircle} size={52} color="var(--primary)" />
              </div>
              <div class="title-l">{t('registered_ok')}</div>
              <div class="title-m">{name.trim()}</div>
              {withoutFace && <div class="body-m" style={{ color: 'var(--error)' }}>{t('no_face_saved')}</div>}
              <div class="big-code">{label}</div>
              <div class="body-s muted">{t('member_no_help')}</div>
              <Card style={{ width: '100%' }}>
                <div class="label-l muted">{t('family_code')}</div>
                <div class="mono bold secondary" style={{ fontSize: 26 }}>{code}</div>
                <div class="body-s muted">{t('family_code_help')}</div>
              </Card>
              <button class="btn block" onClick={() => openWhatsApp(guardianPhone, t('wa_registered', name.trim(), label, code))}><Icon path={I.Share} size={18} />{t('send_to_guardian')}</button>
              <button class="btn outlined block" onClick={reset}>{t('register_another')}</button>
              <button class="btn text" onClick={back}>{t('done')}</button>
            </div>
          )
        })()}
      </div>

      {dupFace && <DuplicateFaceDialog memberNo={dupFace.memberNo} name={dupFace.name}
        onOpen={() => {
          const c = dupFace; setDupFace(null)
          const m = (existing.value ?? []).find(x => x.member_no === c.memberNo)
          if (m) navigate(R.member(m.id))
        }}
        onRetake={() => { setDupFace(null); setRound(r => r + 1) }} />}
      {askNoFace && (
        <Dialog title={t('register_no_face')} icon={<Icon path={I.WarningAmber} color="var(--error)" />} onClose={() => setAskNoFace(false)} actions={<>
          <button class="btn text" onClick={() => setAskNoFace(false)}>{t('cancel')}</button>
          <button class="btn text" onClick={() => { setAskNoFace(false); submit([]) }}>{t('register_now')}</button>
        </>}>
          {lookAlike && <div class="semibold" style={{ color: 'var(--error)', marginBottom: 10 }}>{t('no_face_lookalike', [memberNoLabel(lookAlike.memberNo), lookAlike.name].filter(Boolean).join(' · '))}</div>}
          {t('no_face_confirm')}
        </Dialog>
      )}
      {problem && (
        <Dialog title={t(problem.code === 'DUPLICATE_PERSON' ? 'dup_person_title' : 'check_details')} icon={<Icon path={I.WarningAmber} color="var(--error)" />}
          onClose={() => setProblem(null)} actions={<button class="btn text" onClick={() => setProblem(null)}>{t('ok')}</button>}>
          {checkMessage(problem)}
        </Dialog>
      )}
    </div>
  )
}

/** Three dots: Details · Face · Done. */
function Stepper({ step }: { step: number }) {
  const labels: Key[] = ['step_details', 'step_face', 'step_done']
  return (
    <div class="row center">
      {labels.map((l, i) => <>
        <span class="row center jcenter label-m" style={{ width: 26, height: 26, borderRadius: '50%', flex: 'none', background: i <= step ? 'var(--primary)' : 'var(--surface-high)', color: i <= step ? 'var(--on-primary)' : 'var(--muted)' }}>{i + 1}</span>
        <span class="label-l" style={{ marginLeft: 6, color: i === step ? 'var(--on-bg)' : 'var(--muted)' }}>{t(l)}</span>
        {i < labels.length - 1 && <span class="grow" style={{ height: 2, margin: '0 8px', background: i < step ? 'var(--primary)' : 'var(--surface-high)' }} />}
      </>)}
    </div>
  )
}
