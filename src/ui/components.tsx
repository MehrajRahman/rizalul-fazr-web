import type { ComponentChildren, JSX } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { lang, setLang, t } from '../i18n'
import type { Remote } from '../lib/hooks'
import { back } from '../lib/router'
import * as I from './icons'
import { Icon } from './icons'

type Kids = { children?: ComponentChildren }

/** Calm page header: big title, soft subtitle, optional action on the right. */
export function DawnHeader({ title, subtitle, trailing, children }: { title: string; subtitle?: string | null; trailing?: ComponentChildren } & Kids) {
  return (
    <header class="dawn-header">
      <div class="row center">
        <div class="grow">
          <h1 class="headline">{title}</h1>
          {subtitle && <div class="muted body-m">{subtitle}</div>}
        </div>
        {trailing}
      </div>
      {children}
    </header>
  )
}

export function TopBar({ title, onBack = back, actions }: { title: string; onBack?: (() => void) | null; actions?: ComponentChildren }) {
  return (
    <div class="topbar">
      {onBack && <button class="icon-btn" onClick={onBack} aria-label={t('back')}><Icon path={I.ArrowBack} /></button>}
      <div class="topbar-title">{title}</div>
      <div class="row">{actions}</div>
    </div>
  )
}

/** Screen with a top bar and scrolling content. */
export function Screen({ title, actions, onBack, children, pad = true }: { title: string; actions?: ComponentChildren; onBack?: (() => void) | null; pad?: boolean } & Kids) {
  return (
    <div class="screen">
      <TopBar title={title} actions={actions} onBack={onBack} />
      <div class={pad ? 'content col gap12' : ''}>{children}</div>
    </div>
  )
}

export function SectionTitle({ text, action }: { text: string; action?: ComponentChildren }) {
  return <div class="row center section-title"><div class="grow title-m">{text}</div>{action}</div>
}

export function Card({ children, onClick, class: cls, style }: { onClick?: () => void; class?: string; style?: JSX.CSSProperties } & Kids) {
  return onClick
    ? <button class={'card clickable ' + (cls ?? '')} style={style} onClick={onClick}>{children}</button>
    : <div class={'card ' + (cls ?? '')} style={style}>{children}</div>
}

/** A tappable row: icon, title, optional subtitle, chevron. */
export function NavRow({ icon, title, subtitle, onClick }: { icon: string; title: string; subtitle?: string | null; onClick: () => void }) {
  return (
    <button class="navrow" onClick={onClick}>
      <span class="navrow-icon"><Icon path={icon} size={22} /></span>
      <span class="grow col">
        <span class="title-s clamp2">{title}</span>
        {subtitle && <span class="muted body-s clamp2">{subtitle}</span>}
      </span>
      <Icon path={I.ChevronRight} color="var(--outline)" />
    </button>
  )
}

export function Pill({ text, color = 'var(--primary)' }: { text: string; color?: string }) {
  return <span class="pill" style={{ color, background: `color-mix(in srgb, ${color} 14%, transparent)` }}>{text}</span>
}

export function StatTile({ label, value, icon }: { label: string; value: string | number; icon?: string }) {
  return (
    <div class="stat grow">
      {icon && <Icon path={icon} size={20} color="var(--secondary)" />}
      <div class="stat-value">{value}</div>
      <div class="muted body-s">{label}</div>
    </div>
  )
}

export const Loading = () => <div class="center-box"><div class="spinner" /></div>
export const EmptyBox = ({ text }: { text: string }) => <div class="center-box muted">{text}</div>
export function ErrorBox({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div class="center-box col gap12">
      <div style={{ color: 'var(--error)' }}>{t('error_generic', message)}</div>
      <button class="btn" onClick={onRetry}>{t('retry')}</button>
    </div>
  )
}
export function RemoteContent<T>({ remote, children }: { remote: Remote<T>; children: (v: T) => ComponentChildren }) {
  if (remote.value !== undefined) return <>{children(remote.value)}</>
  if (remote.error) return <ErrorBox message={remote.error} onRetry={remote.reload} />
  return <Loading />
}

export function Chip({ selected, onClick, children, icon }: { selected: boolean; onClick: () => void; icon?: string } & Kids) {
  return (
    <button class={'chip' + (selected ? ' selected' : '')} onClick={onClick} aria-pressed={selected}>
      {icon ? <Icon path={icon} size={16} /> : selected ? <Icon path={I.Check} size={16} /> : null}
      {children}
    </button>
  )
}
export const ChipRow = ({ children, wrap }: { wrap?: boolean } & Kids) => <div class={wrap ? 'chiprow wrap' : 'chiprow'}>{children}</div>

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <label class="switch">
      <input type="checkbox" checked={checked} onChange={e => onChange((e.target as HTMLInputElement).checked)} aria-label={label} />
      <span class="slider" />
    </label>
  )
}
export function SwitchRow({ label, help, checked, onChange }: { label: string; help?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div class="row center gap8">
      <div class="grow col"><span class="semibold">{label}</span>{help && <span class="muted body-s">{help}</span>}</div>
      <Switch checked={checked} onChange={onChange} label={label} />
    </div>
  )
}

type FieldProps = {
  label?: string; value: string; onInput: (v: string) => void; type?: string; placeholder?: string
  multiline?: number; help?: string; error?: boolean; inputMode?: 'numeric' | 'tel' | 'email' | 'decimal' | 'url' | 'text'
  autocomplete?: string; capitalize?: 'words' | 'characters' | 'none'; maxLength?: number; dir?: 'rtl' | 'ltr' | 'auto'; autoFocus?: boolean
}
export function Field(p: FieldProps) {
  const common = {
    value: p.value, placeholder: p.placeholder ?? (p.label ? ' ' : undefined), maxLength: p.maxLength, dir: p.dir,
    onInput: (e: Event) => p.onInput((e.target as HTMLInputElement).value), autoFocus: p.autoFocus,
    autocapitalize: p.capitalize, class: p.error ? 'invalid' : undefined,
  }
  return (
    <label class="field">
      {p.label && <span class="field-label">{p.label}</span>}
      {p.multiline
        ? <textarea rows={p.multiline} {...common} />
        : <input type={p.type ?? 'text'} inputMode={p.inputMode} autoComplete={p.autocomplete} {...common} />}
      {p.help && <span class={'field-help' + (p.error ? ' err' : '')}>{p.help}</span>}
    </label>
  )
}

export function Dialog({ title, onClose, children, actions, icon }: { title?: string; onClose: () => void; actions?: ComponentChildren; icon?: ComponentChildren } & Kids) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div class="scrim" onClick={e => { if (e.target === e.currentTarget) onClose() }}>
      <div class="dialog" role="dialog" aria-modal="true">
        {icon && <div class="dialog-icon">{icon}</div>}
        {title && <div class="title-l dialog-title">{title}</div>}
        <div class="dialog-body">{children}</div>
        {actions && <div class="dialog-actions">{actions}</div>}
      </div>
    </div>
  )
}

export function ConfirmDelete({ onConfirm, onDismiss }: { onConfirm: () => void; onDismiss: () => void }) {
  return (
    <Dialog onClose={onDismiss} actions={<>
      <button class="btn text" onClick={onDismiss}>{t('cancel')}</button>
      <button class="btn text danger" onClick={() => { onDismiss(); onConfirm() }}>{t('delete')}</button>
    </>}>{t('confirm_delete')}</Dialog>
  )
}

export function LanguageSwitcher() {
  return (
    <div class="segmented" role="group">
      {(['en', 'bn'] as const).map(l => (
        <button class={lang.value === l ? 'on' : ''} onClick={() => setLang(l)}>{t(l === 'en' ? 'english' : 'bangla')}</button>
      ))}
    </div>
  )
}

export function Meter({ frac, height = 10 }: { frac: number; height?: number }) {
  return <div class="meter" style={{ height }}><div style={{ width: `${Math.min(1, Math.max(0, frac)) * 100}%` }} /></div>
}

/** Circular progress with the number in the middle. */
export function Ring({ value, total, size = 116 }: { value: number; total: number; size?: number }) {
  const [p, setP] = useState(0)
  const frac = total === 0 ? 0 : Math.min(1, value / total)
  useEffect(() => { const h = requestAnimationFrame(() => setP(frac)); return () => cancelAnimationFrame(h) }, [frac])
  const sw = size * 0.1, r = (size - sw) / 2, c = 2 * Math.PI * r
  return (
    <div class="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <defs><linearGradient id="ringg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--primary)" /><stop offset="1" stop-color="var(--secondary)" /></linearGradient></defs>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--surface-high)" stroke-width={sw} fill="none" />
        {p > 0 && <circle cx={size / 2} cy={size / 2} r={r} stroke="url(#ringg)" stroke-width={sw} fill="none" stroke-linecap="round"
          stroke-dasharray={`${c * p} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ transition: 'stroke-dasharray .9s ease' }} />}
      </svg>
      <div class="ring-text">
        <div style={{ fontSize: size * 0.26, fontWeight: 700, color: 'var(--primary)', lineHeight: 1 }}>{value}</div>
        <div class="muted label-m">/ {total}</div>
      </div>
    </div>
  )
}

export function ArabicText({ text, size = 22, color }: { text: string; size?: number; color?: string }) {
  return <div dir="rtl" class="arabic" style={{ fontSize: size, lineHeight: 1.7, color }}>{text}</div>
}
