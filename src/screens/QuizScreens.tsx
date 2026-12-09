import { useState } from 'preact/hooks'
import { t } from '../i18n'
import * as Repo from '../data/repo'
import type { QuizResult } from '../data/models'
import { poster } from '../data/store'
import { act, toast, useRemote } from '../lib/hooks'
import { back, navigate, R } from '../lib/router'
import { fmtDate } from '../lib/time'
import { Card, ConfirmDelete, EmptyBox, Field, Pill, RemoteContent, Screen } from '../ui/components'
import * as I from '../ui/icons'
import { Icon } from '../ui/icons'

// =====================================================================
// Quiz list (inside the Learn tab)
// =====================================================================
export function QuizList() {
  const data = useRemote(async () => { const [qz, mine] = await Promise.all([Repo.quizzes(), Repo.myQuizScores()]); return { qz, mine } })
  return (
    <RemoteContent remote={data}>{({ qz, mine }) => qz.length === 0 ? <EmptyBox text={t('no_quizzes')} /> : (
      <div class="col gap12" style={{ padding: '12px 16px 96px' }}>
        {qz.map(q => {
          const a = mine.get(q.id)
          return (
            <Card onClick={() => navigate(R.quiz(q.id))} key={q.id}>
              <div class="row center gap8"><Icon path={I.Quiz} color="var(--secondary)" /><div class="title-m grow">{q.title}</div></div>
              {q.description?.trim() && <div class="body-m" style={{ marginTop: 4 }}>{q.description}</div>}
              <div class="row center" style={{ marginTop: 8 }}>
                {a ? <Pill text={t('your_score', a.score, a.total)} /> : <Pill text={t('not_taken')} color="var(--secondary)" />}
                <div class="grow" />
                <span class="label-s muted">{fmtDate(q.created_at)}</span>
              </div>
            </Card>
          )
        })}
      </div>
    )}</RemoteContent>
  )
}

// =====================================================================
// Take a quiz / review my answers
// =====================================================================
export function QuizScreen({ id }: { id: string }) {
  const canPost = poster.value
  const [chosen, setChosen] = useState<Record<number, number>>({})
  const [result, setResult] = useState<QuizResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const data = useRemote(async () => {
    const [quiz, questions, previous] = await Promise.all([Repo.quiz(id), Repo.quizQuestions(id), Repo.quizResult(id)])
    setResult(previous)
    return { quiz, questions }
  }, [id])

  return (
    <Screen title={t('quizzes')} actions={canPost && <>
      <button class="icon-btn" onClick={() => navigate(R.quizResults(id))} aria-label={t('results')}><Icon path={I.Leaderboard} /></button>
      <button class="icon-btn" onClick={() => setConfirmDelete(true)} aria-label={t('delete')}><Icon path={I.Delete} /></button>
    </>}>
      <RemoteContent remote={data}>{({ quiz, questions }) => {
        const r = result
        return <>
          <div>
            <div class="headline">{quiz.title}</div>
            {quiz.description?.trim() && <div class="body-m">{quiz.description}</div>}
            <div style={{ height: 6 }} />
            {r ? <div class="title-l primary bold">{t('your_score', r.score, r.total)}</div>
              : <div class="muted">{t('questions_n', questions.length)}</div>}
          </div>
          {questions.map((q, qi) => (
            <Card key={q.id}>
              <div class="label-l secondary">{t('question', qi + 1)}</div>
              <div class="title-m">{q.question}</div>
              <div style={{ height: 6 }} />
              {q.options.map((opt, oi) => {
                if (!r) return (
                  <label class="row center gap8" style={{ padding: '6px 0', cursor: 'pointer' }}>
                    <input type="radio" class="radio" name={q.id} checked={chosen[qi] === oi} onChange={() => setChosen(c => ({ ...c, [qi]: oi }))} />
                    <span>{opt}</span>
                  </label>
                )
                const isCorrect = r.correct[qi] === oi, isMine = r.answers[qi] === oi
                const color = isCorrect ? 'var(--good)' : isMine ? 'var(--error)' : undefined
                return (
                  <div class="row center gap8" style={{ padding: '4px 0' }}>
                    {isCorrect ? <Icon path={I.CheckCircle} size={22} color="var(--good)" /> : isMine ? <Icon path={I.Cancel} size={22} color="var(--error)" /> : <span style={{ width: 22 }} />}
                    <span style={{ color, fontWeight: isCorrect || isMine ? 600 : 400 }}>{opt}</span>
                  </div>
                )
              })}
            </Card>
          ))}
          {!r && questions.length > 0 && <>
            <div class="body-s muted">{t('answer_all')}</div>
            <button class="btn block" disabled={busy || Object.keys(chosen).length !== questions.length} onClick={() => {
              setBusy(true)
              act(async () => {
                try { setResult(await Repo.submitQuiz(id, questions.map((_, i) => chosen[i]))) } finally { setBusy(false) }
              })
            }}>{t('submit')}</button>
          </>}
        </>
      }}</RemoteContent>
      {confirmDelete && <ConfirmDelete onDismiss={() => setConfirmDelete(false)} onConfirm={() => act(async () => { await Repo.deleteQuiz(id); back() })} />}
    </Screen>
  )
}

// =====================================================================
// Organizer: create a quiz
// =====================================================================
type Draft = { text: string; options: string[]; correct: number }
const newDraft = (): Draft => ({ text: '', options: ['', '', '', ''], correct: 0 })

/** (question, non-empty options, correct index among them) or null if incomplete. */
function build(d: Draft): [string, string[], number] | null {
  if (!d.text.trim()) return null
  const filled = d.options.map((v, i) => ({ v, i })).filter(o => o.v.trim())
  const correctPos = filled.findIndex(o => o.i === d.correct)
  if (filled.length < 2 || correctPos < 0) return null
  return [d.text, filled.map(o => o.v.trim()), correctPos]
}

export function QuizFormScreen() {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [drafts, setDrafts] = useState<Draft[]>([newDraft()])
  const [busy, setBusy] = useState(false)
  const update = (i: number, d: Partial<Draft>) => setDrafts(ds => ds.map((x, j) => (j === i ? { ...x, ...d } : x)))
  const built = drafts.map(build)
  return (
    <Screen title={t('new_quiz')}>
      <Field label={t('title')} value={title} onInput={setTitle} />
      <Field label={t('description')} value={description} onInput={setDescription} multiline={2} />
      <div class="body-s muted">{t('correct_hint')}</div>
      {drafts.map((d, qi) => (
        <Card>
          <div class="row center">
            <div class="label-l secondary grow">{t('question', qi + 1)}</div>
            {drafts.length > 1 && <button class="btn text" onClick={() => setDrafts(ds => ds.filter((_, j) => j !== qi))}>{t('remove')}</button>}
          </div>
          <Field value={d.text} onInput={v => update(qi, { text: v })} multiline={2} />
          <div class="col gap6" style={{ marginTop: 6 }}>
            {d.options.map((opt, oi) => (
              <div class="row center gap8">
                <input type="radio" class="radio" name={'c' + qi} checked={d.correct === oi} onChange={() => update(qi, { correct: oi })} />
                <div class="grow"><Field value={opt} placeholder={t('option_n', oi + 1)} onInput={v => update(qi, { options: d.options.map((o, j) => (j === oi ? v : o)) })} /></div>
              </div>
            ))}
          </div>
        </Card>
      ))}
      <button class="btn outlined block" onClick={() => setDrafts(ds => [...ds, newDraft()])}><Icon path={I.Add} />{t('add_question')}</button>
      <button class="btn block" disabled={busy || !title.trim() || built.some(b => !b)} onClick={() => {
        setBusy(true)
        act(async () => {
          try { await Repo.createQuiz(title, description, built as [string, string[], number][]); toast(t('saved')); back() }
          finally { setBusy(false) }
        })
      }}>{t('save')}</button>
    </Screen>
  )
}

// =====================================================================
// Organizer: quiz results
// =====================================================================
export function QuizResultsScreen({ id }: { id: string }) {
  const data = useRemote(() => Repo.quizAttempts(id), [id])
  return (
    <Screen title={t('results')}>
      <RemoteContent remote={data}>{rows => rows.length === 0 ? <EmptyBox text={t('no_results')} /> : <>
        {rows.map(a => (
          <Card key={a.member_id}>
            <div class="row center">
              <div class="grow col"><span class="semibold">{a.profiles?.full_name ?? '—'}</span><span class="body-s muted">{fmtDate(a.submitted_at)}</span></div>
              <Pill text={`${a.score} / ${a.total}`} />
            </div>
          </Card>
        ))}
      </>}</RemoteContent>
    </Screen>
  )
}
