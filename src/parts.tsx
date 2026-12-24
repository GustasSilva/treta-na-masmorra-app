import { type CSSProperties, type FormEvent, type ReactNode, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { type Card, FIGURES } from '../shared/cards.ts'
import { COLORS, type Player } from '../shared/game.ts'
import type { Sex } from '../shared/rules.ts'
import { climb, hop } from './motion.ts'
import { useTable } from './useGame.ts'

/** Texto sem acento nem maiúscula, para busca. */
export const plain = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export const cssVars = (v: Record<`--${string}`, string | number>) => v as CSSProperties

/** Figura de papelão: o desenho encaixado numa base da cor da pessoa. */
export function Standee({ player, named }: { player: Player; named?: boolean }) {
  return (
    <span className="standee" style={cssVars({ '--base': player.color })} title={player.name}>
      <img src={`/cards/${player.figure}.webp`} alt={named ? '' : player.name} draggable={false} />
      <span className="base">{named && <span>{player.name}</span>}</span>
    </span>
  )
}

export function MonsterArt({ art, name }: { art: string | null; name: string }) {
  return art ? <img className="art" src={`/cards/${art}.webp`} alt={name} draggable={false} /> : <span className="art unknown">?</span>
}

/** A escadaria: um degrau por nível. Degrau com mais gente fica mais largo. */
export function Stairs() {
  const { state, event } = useTable()
  const ref = useRef<HTMLOListElement>(null)
  const n = event?.n
  // Só uma mudança nova move as figuras. Desfazer e reabrir a página mostram direto o resultado.
  useLayoutEffect(() => {
    if (!event || !ref.current) return
    climb(ref.current, event.before, state)
    const turn = state.turn?.playerId
    if (turn && turn !== event.before.turn?.playerId) hop(ref.current.querySelector(`[data-player="${turn}"] .standee`))
  }, [n])
  const steps = Array.from({ length: state.goal }, (_, i) => state.players.filter((p) => p.level === i + 1))
  const columns = steps.map((here) => `${1 + 0.85 * (Math.max(here.length, 1) - 1)}fr`).join(' ')
  return (
    <ol ref={ref} className="stairs" style={{ gridTemplateColumns: columns }} aria-label="Nível de cada jogador">
      {steps.map((here, i) => (
        <li key={i} style={cssVars({ '--rise': i / (state.goal - 1), '--row': Math.max(here.length, 1) })}>
          <div className="standing">
            {here.map((p) => (
              <div key={p.id} data-player={p.id} data-turn={state.turn?.playerId === p.id || undefined}>
                <Standee player={p} named />
              </div>
            ))}
          </div>
          <div className="riser">{i + 1}</div>
        </li>
      ))}
    </ol>
  )
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

/** Junta toques seguidos numa mudança só: cinco toques em + viram um item no histórico. */
export function Stepper(props: {
  label: string
  value: number
  min: number
  max: number
  onChange: (delta: number) => Promise<unknown>
  format?: (n: number) => string
  size?: 'big'
}) {
  const { label, value, min, max, onChange, format = String, size } = props
  const [extra, setExtra] = useState(0)
  const queued = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const commit = useRef(onChange)
  useEffect(() => {
    commit.current = onChange
  })
  const flush = useCallback(async () => {
    clearTimeout(timer.current)
    const delta = queued.current
    if (!delta) return
    queued.current = 0
    await commit.current(delta)
    setExtra((x) => x - delta)
  }, [])
  useEffect(() => () => void flush(), [flush])

  const shown = clamp(value + extra, min, max)
  const tap = (d: number) => {
    const real = clamp(shown + d, min, max) - shown
    if (!real) return
    queued.current += real
    setExtra((x) => x + real)
    clearTimeout(timer.current)
    timer.current = setTimeout(flush, 450)
  }
  return (
    <div className={size === 'big' ? 'stepper big' : 'stepper'} role="group" aria-label={label}>
      <button type="button" onClick={() => tap(-1)} disabled={shown <= min} aria-label={`Diminuir ${label.toLowerCase()}`}>
        −
      </button>
      <output>
        <b key={shown}>{format(shown)}</b>
        <small>{label}</small>
      </output>
      <button type="button" onClick={() => tap(1)} disabled={shown >= max} aria-label={`Aumentar ${label.toLowerCase()}`}>
        +
      </button>
    </div>
  )
}

export function NumberField(props: { label: string; value: number; min: number; max: number; step?: number; onChange: (n: number) => void }) {
  const { label, value, min, max, step = 1, onChange } = props
  const id = useId()
  const [typed, setTyped] = useState<string | null>(null)
  return (
    <div className="field number">
      <label htmlFor={id}>{label}</label>
      <div>
        <button type="button" onClick={() => onChange(clamp(value - step, min, max))} aria-label={`Diminuir ${label.toLowerCase()}`}>
          −
        </button>
        <input
          id={id}
          type="number"
          min={min}
          max={max}
          value={typed ?? value}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            setTyped(e.target.value)
            const n = Number.parseInt(e.target.value, 10)
            if (!Number.isNaN(n)) onChange(clamp(n, min, max))
          }}
          onBlur={() => setTyped(null)}
        />
        <button type="button" onClick={() => onChange(clamp(value + step, min, max))} aria-label={`Aumentar ${label.toLowerCase()}`}>
          +
        </button>
      </div>
    </div>
  )
}

export function TextField(props: {
  label: string
  value: string
  max: number
  placeholder?: string
  long?: boolean
  onChange: (v: string) => void
}) {
  const id = useId()
  const common = {
    id,
    value: props.value,
    maxLength: props.max,
    placeholder: props.placeholder,
    autoComplete: 'off',
    onChange: (e: { target: { value: string } }) => props.onChange(e.target.value),
  }
  return (
    <div className="field">
      <label htmlFor={id}>{props.label}</label>
      {props.long ? <textarea rows={3} {...common} /> : <input type="text" {...common} />}
    </div>
  )
}

export function ColorField({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  const { state } = useTable()
  const names = ['Vermelho', 'Laranja', 'Verde', 'Roxo', 'Azul-petróleo', 'Rosa', 'Marrom', 'Grafite']
  return (
    <fieldset className="colors">
      <legend>Cor da ficha</legend>
      {COLORS.map((c, i) => {
        const owner = state.players.find((p) => p.color === c)
        return (
          <label key={c} title={owner ? `${names[i]}, já usada por ${owner.name}` : names[i]}>
            <input type="radio" name="color" checked={value === c} onChange={() => onChange(c)} aria-label={names[i]} />
            <span style={{ background: c }} data-taken={(owner && value !== c) || undefined} />
          </label>
        )
      })}
    </fieldset>
  )
}

export function SexField({ value, onChange }: { value: Sex | null; onChange: (s: Sex) => void }) {
  return (
    <fieldset className="choices">
      <legend>Personagem</legend>
      {(['Homem', 'Mulher'] as const).map((s) => (
        <label key={s}>
          <input type="radio" name="sex" checked={value === s} onChange={() => onChange(s)} />
          <span>{s}</span>
        </label>
      ))}
    </fieldset>
  )
}

export function FigureField({ value, onChange, except }: { value: string; onChange: (id: string) => void; except?: string }) {
  const { state } = useTable()
  return (
    <fieldset className="figures">
      <legend>Figura</legend>
      <div>
        {FIGURES.map((f) => {
          const owner = state.players.find((p) => p.figure === f.id && p.id !== except)
          return (
            <label key={f.id} title={owner ? `${f.name}, já usada por ${owner.name}` : f.name}>
              <input type="radio" name="figure" checked={value === f.id} onChange={() => onChange(f.id)} aria-label={f.name} />
              <span data-taken={(owner && value !== f.id) || undefined}>
                <img src={`/cards/${f.id}.webp`} alt="" />
              </span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

/** Primeira figura e primeira cor que ninguém está usando. */
export function useFreeLook() {
  const { state } = useTable()
  return {
    figure: (FIGURES.find((f) => !state.players.some((p) => p.figure === f.id)) ?? FIGURES[0]!).id,
    color: COLORS.find((c) => !state.players.some((p) => p.color === c)) ?? COLORS[0],
  }
}

/** Qual carta foi descartada ou dada: uma da mão, que o app não vê, ou uma da mesa. */
export function Paid({ label, cards, value, onChange }: { label: string; cards: Card[]; value: string | null; onChange: (id: string | null) => void }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">Uma da mão</option>
        {cards.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}, da mesa
          </option>
        ))}
      </select>
    </label>
  )
}

export function PlayerChoice(props: { legend: string; players: Player[]; value: string | null; onChange: (id: string) => void }) {
  return (
    <fieldset className="people">
      <legend>{props.legend}</legend>
      <div>
        {props.players.map((p) => (
          <label key={p.id}>
            <input type="radio" name="person" checked={props.value === p.id} onChange={() => props.onChange(p.id)} aria-label={p.name} />
            <Standee player={p} named />
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function Modal(props: { title: string; wide?: boolean; onClose: () => void; onSubmit?: () => void; children: ReactNode; actions?: ReactNode; hint?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const title = useId()
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    // No celular, focar a busca abriria o teclado por cima da lista.
    if (matchMedia('(pointer: coarse)').matches) heading.current?.focus()
    return () => d.close()
  }, [])
  const submit = (e: FormEvent) => {
    e.preventDefault()
    // Uma janela aberta por outra não pode enviar a de trás.
    e.stopPropagation()
    props.onSubmit?.()
  }
  return createPortal(
    <dialog
      ref={ref}
      className={props.wide ? 'paper wide' : 'paper'}
      aria-labelledby={title}
      onCancel={(e) => {
        e.preventDefault()
        props.onClose()
      }}
      onPointerDown={(e) => e.target === ref.current && props.onClose()}
    >
      <form onSubmit={submit}>
        <h2 id={title} ref={heading} tabIndex={-1}>
          {props.title}
        </h2>
        {props.children}
        <footer>
          <button type="button" onClick={props.onClose}>
            {props.actions ? 'Voltar' : 'Fechar'}
          </button>
          {props.hint && <p role="status">{props.hint}</p>}
          {props.actions}
        </footer>
      </form>
    </dialog>,
    document.body,
  )
}

export function UndoButton({ detail }: { detail?: boolean }) {
  const { undoable, undo } = useTable()
  const [busy, setBusy] = useState(false)
  return (
    <button
      type="button"
      className="undo"
      disabled={!undoable || busy}
      title={undoable ? `Desfazer: ${undoable.label}` : 'Nada para desfazer'}
      onClick={async () => {
        setBusy(true)
        await undo()
        setBusy(false)
      }}
    >
      Desfazer
      {detail && undoable && <small>{undoable.label}</small>}
    </button>
  )
}

export function History() {
  const { history } = useTable()
  const now = history.find((h) => !h.undone)
  return (
    <ol className="history">
      {history.map((h) => (
        <li key={h.id} className={h.undone ? 'undone' : h === now ? 'now' : undefined}>
          <time dateTime={h.at}>{new Date(h.at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</time>
          <span>
            {h.undone ? <s>{h.label}</s> : h.label}
            <small>{h.undone ? `${h.actor}, desfeito` : h.actor}</small>
          </span>
        </li>
      ))}
    </ol>
  )
}

export function Notice({ notice, online }: { notice: { text: string; bad: boolean; n: number } | null; online: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  // Reabre a cada aviso para ficar por cima da janela que estiver aberta.
  useEffect(() => {
    const el = ref.current!
    if (el.matches(':popover-open')) el.hidePopover()
    if (notice || !online) el.showPopover()
  }, [notice, online])
  return (
    <div ref={ref} popover="manual" className="notices" role="status">
      {!online && <p className="bad">Sem conexão com o notebook. Tentando de novo…</p>}
      {notice && (
        <p key={notice.n} className={notice.bad ? 'bad' : undefined}>
          {notice.text}
        </p>
      )}
    </div>
  )
}
