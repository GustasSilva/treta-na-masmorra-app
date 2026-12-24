import { useState } from 'react'
import { type Card, CARDS, findCard, MONSTERS } from '../shared/cards.ts'
import { type Monster, type MonsterInput, type Outcome, PARTY, type Player, signed, totals } from '../shared/game.ts'
import { prize } from '../shared/exits.ts'
import { fleeing, unresolved } from '../shared/losses.ts'
import { autos, powers, rewards, type Sex, teamNotices } from '../shared/rules.ts'
import { CardDialog, CardGrid, useCardSearch } from './cards.tsx'
import { CardPower } from './exits.tsx'
import { Fleeing } from './losses.tsx'
import { ColorField, FigureField, History, Modal, NumberField, plain, PlayerChoice, SexField, TextField, useFreeLook } from './parts.tsx'
import { useTable } from './useGame.ts'

type Close = { onClose: () => void }

export function PlayerDialog({ player, onClose }: Close & { player?: Player }) {
  const { act } = useTable()
  const free = useFreeLook()
  const [name, setName] = useState(player?.name ?? '')
  const [color, setColor] = useState(player?.color ?? free.color)
  const [figure, setFigure] = useState(player?.figure ?? free.figure)
  const [sex, setSex] = useState<Sex | null>(player?.sex ?? null)
  const [note, setNote] = useState(player?.note ?? '')
  const save = async () => {
    const r = await act(player ? { type: 'player.edit', id: player.id, name, figure, color, sex, note } : { type: 'player.add', name, figure, color, sex })
    if (r.ok) onClose()
  }
  return (
    <Modal
      title={player ? `Editar ${player.name}` : 'Adicionar jogador'}
      onClose={onClose}
      onSubmit={save}
      actions={
        <button type="submit" className="primary">
          {player ? 'Salvar' : 'Adicionar'}
        </button>
      }
    >
      <TextField label="Nome" value={name} max={16} onChange={setName} />
      {player && <TextField label="Lembretes" value={note} max={120} placeholder="Ex.: devo um tesouro para a Bia" onChange={setNote} />}
      <SexField value={sex} onChange={setSex} />
      <FigureField value={figure} onChange={setFigure} except={player?.id} />
      <ColorField value={color} onChange={setColor} />
      {player && (
        <>
          <button
            type="button"
            className="danger"
            onClick={async () => (await act({ type: 'player.remove', id: player.id })).ok && onClose()}
          >
            Remover {player.name} da partida
          </button>
        </>
      )}
    </Modal>
  )
}

const RANGES = [
  [1, 5],
  [6, 10],
  [11, 15],
  [16, 20],
] as const
const within = (c: Card, r: readonly [number, number]) => c.level >= r[0] && c.level <= r[1]

/** Escolhe a carta pelo desenho. Abre o combate ou, se já houver um, coloca mais um monstro nele. */
export function MonsterPicker({ fighter, swap, title, onClose }: Close & { fighter?: string; swap?: Monster; title?: string }) {
  const { state, act } = useTable()
  const [starting] = useState(!state.combat)
  const [who, setWho] = useState(fighter ?? null)
  const [search, setSearch] = useState('')
  const [manual, setManual] = useState(false)
  const [range, setRange] = useState<(typeof RANGES)[number] | null>(null)
  const query = plain(search.trim())
  // Quem digita quer achar a carta em qualquer nível, então a busca ignora a faixa.
  const found = MONSTERS.filter((c) => (!query ? !range || within(c, range) : /^\d+$/.test(query) ? c.level === Number(query) : plain(c.name).includes(query)))
  const count = `${found.length} ${found.length === 1 ? 'monstro' : 'monstros'}`

  const put = async (monster: MonsterInput) => {
    if (starting && !who) return
    const r = await act(
      swap
        ? { type: 'monster.swap', id: swap.id, card: CARDS.find((c) => c.swaps)!.id, monster }
        : starting
          ? { type: 'combat.start', playerId: who!, monster }
          : { type: 'monster.add', monster },
    )
    if (r.ok) onClose()
  }
  const pick = ({ id, name, level, reward, treasures, text }: Card) => put({ art: id, name, level, reward, treasures, effect: text })

  if (manual) return <MonsterForm title="Monstro fora da lista" submit="Colocar no combate" onSubmit={put} onClose={() => setManual(false)} />
  return (
    <Modal title={title ?? (starting ? 'Começar combate' : 'Mais um monstro')} wide onClose={onClose} hint={count}>
      {starting && !fighter && <PlayerChoice legend="Quem vai lutar?" players={state.players} value={who} onChange={setWho} />}
      <div className="finder">
        <TextField label="Qual monstro?" value={search} max={40} placeholder="Nome ou nível" onChange={setSearch} />
        <button type="button" disabled={starting && !who} onClick={() => setManual(true)}>
          Não está na lista
        </button>
      </div>
      <fieldset className="choices ranges">
        <legend>Nível</legend>
        <label>
          <input type="radio" name="range" checked={!query && !range} onChange={() => (setRange(null), setSearch(''))} />
          <span>
            Todos <small>{MONSTERS.length}</small>
          </span>
        </label>
        {RANGES.map((r) => (
          <label key={r[0]}>
            <input type="radio" name="range" checked={!query && range === r} onChange={() => (setRange(r), setSearch(''))} />
            <span>
              {r[0]} a {r[1]} <small>{MONSTERS.filter((c) => within(c, r)).length}</small>
            </span>
          </label>
        ))}
      </fieldset>
      <ul className="deck">
        {found.map((c) => (
          <li key={c.id}>
            <button type="button" disabled={starting && !who} onClick={() => pick(c)} aria-label={`${c.name}, nível ${c.level}`}>
              <img src={`/cards/${c.id}.webp`} alt="" />
              <b>Nível {c.level}</b>
              <span>{c.name}</span>
            </button>
          </li>
        ))}
      </ul>
      {found.length === 0 && <p>Nenhuma carta do Munchkin ou do Munchkin 2 com esse nome ou nível.</p>}
    </Modal>
  )
}

export function MonsterEditor({ monster, onClose }: Close & { monster: Monster }) {
  const { act } = useTable()
  const save = async (m: MonsterInput) => {
    if ((await act({ type: 'monster.edit', id: monster.id, monster: m })).ok) onClose()
  }
  return <MonsterForm title={monster.name} submit="Salvar" initial={monster} onSubmit={save} onClose={onClose} />
}

const EMPTY: MonsterInput = { art: null, name: '', level: 1, effect: '', reward: 1, treasures: 1 }

function MonsterForm(props: Close & { title: string; submit: string; initial?: MonsterInput; onSubmit: (m: MonsterInput) => void }) {
  const [m, setM] = useState<MonsterInput>({ ...(props.initial ?? EMPTY) })
  const set = (part: Partial<MonsterInput>) => setM((old) => ({ ...old, ...part }))
  return (
    <Modal
      title={props.title}
      onClose={props.onClose}
      onSubmit={() => props.onSubmit(m)}
      actions={
        <button type="submit" className="primary">
          {props.submit}
        </button>
      }
    >
      <TextField
        label="O que a mesa precisa lembrar"
        value={m.effect}
        max={400}
        long
        placeholder="Ex.: não persegue quem está no nível 4 ou menos"
        onChange={(effect) => set({ effect })}
      />
      <TextField label="Nome" value={m.name} max={60} onChange={(name) => set({ name })} />
      <NumberField label="Nível do monstro" value={m.level} min={0} max={99} onChange={(level) => set({ level })} />
      <div className="pair">
        <NumberField label="Níveis que dá" value={m.reward} min={0} max={9} onChange={(reward) => set({ reward })} />
        <NumberField label="Tesouros" value={m.treasures} min={0} max={20} onChange={(treasures) => set({ treasures })} />
      </div>
    </Modal>
  )
}

export function HelperDialog({ onClose }: Close) {
  const { state, act } = useTable()
  const c = state.combat
  if (!c) return null
  const others = state.players.filter((p) => p.id !== c.playerId)
  const call = async (playerId: string) => {
    if ((await act({ type: 'combat.helper', playerId })).ok) onClose()
  }
  return (
    <Modal title="Chamar ajuda" onClose={onClose}>
      <PlayerChoice legend="Quem vai ajudar?" players={others} value={c.helperId} onChange={call} />
    </Modal>
  )
}

export function HistoryDialog({ onClose }: Close) {
  return (
    <Modal title="Histórico" onClose={onClose}>
      <History />
    </Modal>
  )
}

const QUICK = [1, 2, 3, 5, 10, -1, -2, -3, -5, -10]

/** Cartas que criam um segundo monstro em vez de só mudar o primeiro. */
const COPIES = ['Amiguinho', 'Mamãe']

/** Um valor avulso ou uma carta do baralho, sempre para um alvo só. */
export function BonusDialog({ target: initial, onSwap, onClose }: Close & { target: string; onSwap: (m: Monster) => void }) {
  const { state, act } = useTable()
  const [target, setTarget] = useState(initial)
  const [label, setLabel] = useState('')
  const [other, setOther] = useState(4)
  const [open, setOpen] = useState<Card | null>(null)
  const c = state.combat
  const party = target === PARTY
  const { found, fields, count } = useCardSearch(
    CARDS.filter((x) => x.kind === 'uso_unico' || (x.kind === 'especial' && !x.bonus) || (x.kind === 'ampliador' && !party)),
  )
  if (!c) return null
  const targets = [{ id: PARTY, name: 'Grupo' }, ...c.monsters]
  const name = targets.find((t) => t.id === target)?.name ?? 'Grupo'
  // O que já está valendo sozinho não aparece de novo aqui.
  const active = autos(state).map((a) => a.id)
  const against = Object.entries(findCard(c.monsters.find((m) => m.id === target)?.art)?.against ?? {}).filter(([who]) => !active.includes(`${target}:${who}`))
  const add = async (value: number, from = label) => {
    if ((await act({ type: 'bonus.add', target, label: from, value })).ok) onClose()
  }
  const usePower = async (key: string, cards: number) => {
    if ((await act({ type: 'power', key, cards })).ok) onClose()
  }
  const play = async (card: Card) => {
    if ((await act({ type: 'bonus.card', target, card: card.id })).ok) onClose()
  }
  return (
    <Modal title={`Bônus para ${name}`} wide onClose={onClose} hint={count}>
      <div className="give">
        <div>
          <fieldset className="choices">
            <legend>Quem recebe</legend>
            {targets.map((t) => (
              <label key={t.id}>
                <input type="radio" name="target" checked={target === t.id} onChange={() => setTarget(t.id)} />
                <span>{t.name}</span>
              </label>
            ))}
          </fieldset>
          {against.length > 0 && (
            <div className="field">
              <span className="field-label">Escrito na carta do monstro</span>
              <div className="row">
                {against.map(([who, v]) => (
                  <button key={who} type="button" className="primary" onClick={() => add(v, `contra ${who}`)}>
                    {signed(v)} contra {who}
                  </button>
                ))}
              </div>
            </div>
          )}
          {party && powers(state).length > 0 && (
            <div className="field">
              <span className="field-label">Poderes de classe: quantas cartas foram descartadas?</span>
              {powers(state).map((w) => {
                const used = c.bonuses.find((b) => b.power === w.key)
                return (
                  <div key={w.key} className="row power">
                    <span>
                      {w.label} <small>{w.max > 1 ? `${signed(w.per)} por carta` : 'com 1 carta, uma vez só'}</small>
                    </span>
                    {Array.from({ length: w.max }, (_, i) => i + 1).map((n) => (
                      <button key={n} type="button" aria-pressed={used?.value === n * w.per} aria-label={`${w.label}: ${n}`} onClick={() => usePower(w.key, n)}>
                        {w.max > 1 ? n : signed(w.per)}
                      </button>
                    ))}
                  </div>
                )
              })}
            </div>
          )}
          <div className="field">
            <span className="field-label">Toque no valor para aplicar</span>
            <div className="quick">
              {QUICK.map((v) => (
                <button key={v} type="button" className={v > 0 ? 'primary' : undefined} onClick={() => add(v)}>
                  {signed(v)}
                </button>
              ))}
            </div>
          </div>
          <details>
            <summary>Outro valor ou de onde vem</summary>
            <TextField label="De onde vem" value={label} max={40} placeholder="Ex.: ajuda do Beto" onChange={setLabel} />
            <div className="other">
              <NumberField label="Outro valor" value={other} min={-99} max={99} onChange={setOther} />
              <button type="button" disabled={other === 0} onClick={() => add(other)}>
                Aplicar {signed(other)}
              </button>
            </div>
          </details>
        </div>
        <div>
          <h3>Ou use uma carta</h3>
          {fields}
          <CardGrid cards={found} onPick={setOpen} />
        </div>
      </div>
      {open && (
        <CardDialog card={open} onClose={() => setOpen(null)}>
          {COPIES.includes(open.name) && <p>Coloque a cópia por “Mais um monstro” e use esta carta nela.</p>}
          {c.bonuses.some((b) => b.card === open.id) ? (
            <p>Esta carta já está neste combate.</p>
          ) : (
            <>
              {(open.bonus !== 0 || open.kind === 'ampliador' || !(open.way || open.swaps || open.transfers)) && (
                <div className="row">
                  <button type="button" className="primary" onClick={() => play(open)}>
                    Usar em {name}
                    {open.bonus !== 0 && ` com ${signed(open.bonus)}`}
                  </button>
                </div>
              )}
              <CardPower card={open} onSwap={onSwap} onDone={onClose} />
            </>
          )}
        </CardDialog>
      )}
    </Modal>
  )
}

export function EndCombatDialog({ winning, onClose }: Close & { winning: boolean }) {
  const { state, act } = useTable()
  const c = state.combat
  const earned = c ? rewards(state, totals(state)!.diff) : { levels: {}, why: [] }
  const left = unresolved(fleeing(state))
  const suggest = (o: Outcome): Record<string, number> => (o === 'win' ? earned.levels : {})
  const [outcome, setOutcome] = useState<Outcome>(winning ? 'win' : 'lose')
  const [levels, setLevels] = useState(() => suggest(winning ? 'win' : 'lose'))
  if (!c) return null
  const fighters = [c.playerId, c.helperId].map((id) => state.players.find((p) => p.id === id)).filter((p) => p !== undefined)
  const pick = (o: Outcome) => {
    setOutcome(o)
    setLevels(suggest(o))
  }
  const end = async (o: Outcome) => {
    const r = await act({
      type: 'combat.end',
      outcome: o,
      levels: fighters.map((p) => ({ playerId: p.id, delta: levels[p.id] ?? 0 })),
    })
    if (r.ok) onClose()
  }
  return (
    <Modal
      title="Encerrar combate"
      wide={outcome === 'lose' && fighters.length > 1}
      onClose={onClose}
      hint={outcome === 'lose' && left ? `Falta resolver ${left}` : undefined}
      onSubmit={() => end(outcome)}
      actions={
        <button type="submit" className="primary">
          Encerrar combate
        </button>
      }
    >
      <fieldset className="choices">
        <legend>Como terminou</legend>
        <label>
          <input type="radio" name="outcome" checked={outcome === 'win'} onChange={() => pick('win')} />
          <span>Vitória</span>
        </label>
        <label>
          <input type="radio" name="outcome" checked={outcome === 'lose'} onChange={() => pick('lose')} />
          <span>Fuga</span>
        </label>
      </fieldset>
      {outcome === 'lose' && <Fleeing />}
      {outcome === 'win' &&
        fighters.map((p) => (
          <NumberField
            key={p.id}
            label={`Níveis para ${p.name}`}
            value={levels[p.id] ?? 0}
            min={-9}
            max={9}
            onChange={(n) => setLevels((l) => ({ ...l, [p.id]: n }))}
          />
        ))}
      {outcome === 'win' && earned.why.map((w) => <p key={w}>{w}</p>)}
      {outcome === 'win' &&
        teamNotices(state).map((n) => (
          <p key={n} className="alert">
            {n}
          </p>
        ))}
      {outcome === 'win' && <p>{prize(state, true).text || 'Nenhum Tesouro a comprar.'}</p>}
      {outcome === 'lose' && c.out.some((g) => g.playerId === c.playerId && (g.treasures || g.each)) && (
        <p>Quem foge perde também o que os monstros que já saíram tinham deixado.</p>
      )}
      <button type="button" className="danger" onClick={() => end('cancel')}>
        Cancelar o combate sem mudar níveis
      </button>
    </Modal>
  )
}

export function NewGameDialog({ onClose }: Close) {
  const { state, newGame } = useTable()
  const [goal, setGoal] = useState(state.goal)
  const [keep, setKeep] = useState(true)
  return (
    <Modal
      title="Nova partida"
      onClose={onClose}
      onSubmit={async () => (await newGame(goal, keep)).ok && onClose()}
      actions={
        <button type="submit" className="primary">
          Começar nova partida
        </button>
      }
    >
      <p>A partida atual sai da tela e não dá para voltar a ela pelo Desfazer.</p>
      <NumberField label="Nível da vitória" value={goal} min={2} max={30} onChange={setGoal} />
      <label className="check">
        <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
        <span>Manter os mesmos jogadores, todos no nível 1</span>
      </label>
    </Modal>
  )
}
