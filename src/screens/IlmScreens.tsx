import { useEffect, useState } from 'preact/hooks'
import { lang, t } from '../i18n'
import * as Repo from '../data/repo'
import { ILM_KINDS, ilmText, type Ilan, type Ilm } from '../data/models'
import { poster } from '../data/store'
import { act, toast, useRemote } from '../lib/hooks'
import { back, navigate, R } from '../lib/router'
import { fmtDate, isoDay } from '../lib/time'
import { isNewNotice, Prefs } from '../lib/prefs'
import { ArabicText, Card, Chip, ChipRow, ConfirmDelete, DawnHeader, EmptyBox, Field, Pill, RemoteContent, Screen, SwitchRow } from '../ui/components'
import * as I from '../ui/icons'
import { Icon } from '../ui/icons'
import { QuizList } from './QuizScreens'
import { QuranIndex } from './QuranScreens'

export const ilmKindLabel = (k: string) => t(k === 'hadith' ? 'ilm_hadith' : k === 'maqalah' ? 'ilm_maqalah' : 'ilm_ayah')

const TAB_KEY = 'rf_ilm_tab'

// =====================================================================
// 'Ilm — learning hub: Quran · Read · Quizzes
// =====================================================================
export function IlmScreen() {
  const canPost = poster.value
  const [tab, setTabS] = useState(() => Number(sessionStorage.getItem(TAB_KEY) ?? 0))
  const setTab = (n: number) => { sessionStorage.setItem(TAB_KEY, String(n)); setTabS(n) }
  const [kind, setKind] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<Ilm | null>(null)
  const data = useRemote(() => Repo.ilm(kind), [kind])

  return (
    <div>
      <DawnHeader title={t('nav_ilm')} subtitle={t('tagline')} />
      <div class="tabs">
        {(['quran', 'read', 'quizzes'] as const).map((k, i) => <button class={tab === i ? 'on' : ''} onClick={() => setTab(i)}>{t(k)}</button>)}
      </div>
      {tab === 0 && <QuranIndex />}
      {tab === 2 && <QuizList />}
      {tab === 1 && <>
        <div class="px16" style={{ padding: '8px 16px' }}>
          <ChipRow>
            <Chip selected={kind == null} onClick={() => setKind(null)}>{t('all')}</Chip>
            {ILM_KINDS.map(k => <Chip selected={kind === k} onClick={() => setKind(k)}>{ilmKindLabel(k)}</Chip>)}
          </ChipRow>
        </div>
        <RemoteContent remote={data}>{list => list.length === 0 ? <EmptyBox text={t('no_ilm')} /> : (
          <div class="col gap12" style={{ padding: '4px 16px 96px' }}>
            {list.map(item => (
              <Card key={item.id}>
                <div class="row center">
                  <Pill text={ilmKindLabel(item.kind)} color="var(--secondary)" />
                  <div class="grow" />
                  {canPost && <button class="icon-btn" onClick={() => setDeleting(item)} aria-label={t('delete')}><Icon path={I.Delete} size={20} color="var(--muted)" /></button>}
                </div>
                {item.title.trim() && <div class="title-m" style={{ marginTop: 6 }}>{item.title}</div>}
                {item.arabic_text?.trim() && <div style={{ marginTop: 8 }}><ArabicText text={item.arabic_text} color="var(--primary)" /></div>}
                {ilmText(item, lang.value) && <div class="body-l pre" style={{ marginTop: 8 }}>{ilmText(item, lang.value)}</div>}
                {item.reference && <div class="label-m muted" style={{ marginTop: 6 }}>— {item.reference}</div>}
              </Card>
            ))}
          </div>
        )}</RemoteContent>
      </>}
      {canPost && tab > 0 && (
        <button class="fab" onClick={() => navigate(tab === 1 ? R.ilmForm : R.quizForm)} aria-label={t(tab === 1 ? 'new_ilm' : 'new_quiz')}>
          <Icon path={I.Add} />
        </button>
      )}
      {deleting && <ConfirmDelete onDismiss={() => setDeleting(null)} onConfirm={() => act(async () => { await Repo.deleteIlm(deleting.id); data.reload() })} />}
    </div>
  )
}

export function IlmFormScreen() {
  const [kind, setKind] = useState('ayah')
  const [title, setTitle] = useState('')
  const [arabic, setArabic] = useState('')
  const [en, setEn] = useState('')
  const [bn, setBn] = useState('')
  const [reference, setReference] = useState('')
  const [publishOn, setPublishOn] = useState(isoDay(new Date()))
  const [busy, setBusy] = useState(false)
  return (
    <Screen title={t('new_ilm')}>
      <ChipRow wrap>{ILM_KINDS.map(k => <Chip selected={kind === k} onClick={() => setKind(k)}>{ilmKindLabel(k)}</Chip>)}</ChipRow>
      <Field label={t('title')} value={title} onInput={setTitle} />
      <Field label={t('arabic_text')} value={arabic} onInput={setArabic} multiline={2} dir="rtl" />
      <Field label={t('text_en')} value={en} onInput={setEn} multiline={2} />
      <Field label={t('text_bn')} value={bn} onInput={setBn} multiline={2} />
      <Field label={t('reference')} value={reference} onInput={setReference} />
      <Field label={t('publish_on')} value={publishOn} onInput={setPublishOn} type="date" />
      <button class="btn block" disabled={busy || !(en.trim() || bn.trim() || arabic.trim())} onClick={() => {
        setBusy(true)
        act(async () => {
          try { await Repo.addIlm(kind, title, arabic, en, bn, reference, publishOn); toast(t('saved')); back() }
          finally { setBusy(false) }
        })
      }}>{t('save')}</button>
    </Screen>
  )
}

// =====================================================================
// I'lanat — notices
// =====================================================================
export function IlanatScreen() {
  const canPost = poster.value
  const [deleting, setDeleting] = useState<Ilan | null>(null)
  const data = useRemote(() => Repo.ilanat())
  const [seenBefore] = useState(() => Prefs.noticesSeenAt)   // what was seen before this visit, so the "New" labels stay while reading
  useEffect(() => {
    const newest = data.value?.map(i => i.created_at ?? '').sort().pop()
    if (newest && (!Prefs.noticesSeenAt || newest > Prefs.noticesSeenAt)) Prefs.noticesSeenAt = newest
  }, [data.value])
  return (
    <Screen title={t('nav_ilanat')} pad={false}>
      <RemoteContent remote={data}>{list => list.length === 0 ? <EmptyBox text={t('no_ilanat')} /> : (
        <div class="col gap12" style={{ padding: '16px 16px 96px' }}>
          {list.map(ilan => (
            <Card key={ilan.id}>
              <div class="row center gap8">
                <Icon path={ilan.pinned ? I.PushPin : I.Campaign} color="var(--secondary)" />
                <div class="title-m grow">{ilan.title}</div>
                {isNewNotice(ilan.created_at, seenBefore) && <Pill text={t('notice_new_pill')} color="var(--error)" />}
                {canPost && <button class="icon-btn" onClick={() => setDeleting(ilan)} aria-label={t('delete')}><Icon path={I.Delete} size={20} color="var(--muted)" /></button>}
              </div>
              <div class="body-m pre" style={{ marginTop: 6 }}>{ilan.body}</div>
              <div class="label-s muted" style={{ marginTop: 6 }}>{fmtDate(ilan.created_at)}</div>
            </Card>
          ))}
        </div>
      )}</RemoteContent>
      {canPost && <button class="fab low" onClick={() => navigate(R.ilanForm)} aria-label={t('new_ilan')}><Icon path={I.Add} /></button>}
      {deleting && <ConfirmDelete onDismiss={() => setDeleting(null)} onConfirm={() => act(async () => { await Repo.deleteIlan(deleting.id); data.reload() })} />}
    </Screen>
  )
}

export function IlanFormScreen() {
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [pinned, setPinned] = useState(false)
  const [busy, setBusy] = useState(false)
  return (
    <Screen title={t('new_ilan')}>
      <Field label={t('title')} value={title} onInput={setTitle} />
      <Field label={t('body')} value={body} onInput={setBody} multiline={5} />
      <SwitchRow label={t('pinned')} checked={pinned} onChange={setPinned} />
      <button class="btn block" disabled={busy || !title.trim()} onClick={() => {
        setBusy(true)
        act(async () => {
          try { await Repo.addIlan(title, body, pinned); toast(t('saved')); back() }
          finally { setBusy(false) }
        })
      }}>{t('save')}</button>
    </Screen>
  )
}
