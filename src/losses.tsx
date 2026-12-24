import { type ReactNode, useState } from 'react'
import { type Card, CARDS, facts, findCard } from '../shared/cards.ts'
import type { Monster, Player } from '../shared/game.ts'
import {
  fleeing,
  goesAlong,
  type Hit,
  itemsOf,
  levelsText,
  looters,
  payable,
  planLoss,
  type Row,
  sale,
  secondChance,
  shields,
  stealNeed,
  victims,
} from '../shared/losses.ts'
import { list, readSheet } from '../shared/rules.ts'
import { Modal, NumberField, Paid } from './parts.tsx'
import { useTable } from './useGame.ts'

type Close = { onClose: () => void }

const gold = (n: number) => `${n.toLocaleString('pt-BR')} de ouro`

/** O dado é de verdade, na mesa. Aqui só se diz quanto deu. */
function Die({ label, value, onPick }: { label: string; value?: number | null; onPick: (n: number) => void }) {
  return (
    <div className="die" role="group" aria-label={label}>
      {[1, 2, 3, 4, 5, 6].map((n) => (
        <button key={n} type="button" aria-pressed={value === n} aria-label={`${label}: ${n}`} onClick={() => onPick(n)}>
          {n}
        </button>
      ))}
    </div>
  )
}

function Picks({ cards, picked, onChange }: { cards: Card[]; picked: string[]; onChange: (ids: string[]) => void }) {
  return (
    <ul className="picks">
      {cards.map((c) => (
        <li key={c.id}>
          <label>
            <input
              type="checkbox"
              checked={picked.includes(c.id)}
              onChange={(e) => onChange(e.target.checked ? [...picked, c.id] : picked.filter((x) => x !== c.id))}
            />
            <img src={`/cards/${c.id}.webp`} alt="" />
            <span>
              {c.name}
              <small>{facts(c)}</small>
            </span>
          </label>
        </li>
      ))}
    </ul>
  )
}

/** Mostra o que a carta tira da pessoa, já calculado, e deixa a mesa corrigir antes de confirmar. */
export function LossForm(props: { player: Player; source: Card | undefined; monster?: Monster; label?: string; onApply: (hits: Hit[]) => void; children?: ReactNode }) {
  const { player: p, source, monster } = props
  const { state } = useTable()
  const [choice, setChoice] = useState(0)
  const [roll, setRoll] = useState<number | null>(null)
  const [levels, setLevels] = useState<number | null>(null)
  const [picked, setPicked] = useState<string[] | null>(null)
  const [safe, setSafe] = useState<string[]>([])
  const reset = () => (setLevels(null), setPicked(null))

  const plan = planLoss(state, p, source, { choice, roll, monster })
  const lose = levels ?? plan.levels
  const cards = picked ?? plan.marked
  const along = plan.death ? [] : goesAlong(p, cards, source?.loss.some((l) => l.troca))
  const open = plan.open.map((id) => findCard(id)!)
  const total = open.filter((c) => cards.includes(c.id)).reduce((a, c) => a + (c.gold ?? 0), 0)
  const count = cards.length + along.length
  const parts = [lose > 0 && levelsText(lose), count > 0 && `${count} ${count === 1 ? 'carta' : 'cartas'}`].filter((x) => typeof x === 'string')
  const summary = plan.death ? 'Confirmar a morte' : parts.length ? `Perder ${list(parts)}` : 'Seguir sem perder nada'
  // Enquanto falta escolher, o botão continua ali para a mesa, mas sem destaque.
  const ready = cards.length >= plan.need && total >= plan.gold
  const hits: Hit[] = plan.everyone
    ? state.players.filter((x) => !safe.includes(x.id)).map((x) => ({ playerId: x.id, levels: lose, cards: [], death: false }))
    : lose || count || plan.death || !props.label
      ? [{ playerId: p.id, levels: lose, cards, death: plan.death }]
      : []

  const heading = plan.need
    ? `Escolha ${plan.need} ${plan.need === 1 ? 'carta' : 'cartas'}`
    : plan.gold
      ? `Escolha itens que somem ${gold(plan.gold)}: por enquanto, ${total.toLocaleString('pt-BR')}`
      : plan.marked.length
        ? 'Sai da mesa'
        : 'Marque o que saiu da mesa'
  return (
    <div className="loss">
      {plan.choices.length > 0 && (
        <fieldset className="choices">
          <legend>{p.name} escolhe</legend>
          {plan.choices.map((name, i) => (
            <label key={name}>
              <input type="radio" name="choice" checked={choice === i} onChange={() => (setChoice(i), reset())} />
              <span>{name}</span>
            </label>
          ))}
        </fieldset>
      )}
      {(plan.die || roll !== null) && (
        <div className="field">
          <span className="field-label">{p.name} rola o dado da carta. Quanto deu?</span>
          <Die label="Dado da carta" value={roll} onPick={(n) => (setRoll(n), reset())} />
        </div>
      )}
      {plan.notes.map((n) => (
        <p key={n}>{n}</p>
      ))}
      {plan.death && (
        <div className="alert">
          <p>
            <strong>{p.name} morre.</strong> Ficam a raça, a classe, o nível e as Maldições.{' '}
            {open.length ? `Sai da mesa: ${list(open.map((c) => c.name))}.` : 'Não havia mais nada na mesa.'}
          </p>
          {plan.looted && state.players.length > 1 && <p>Saque, uma carta por pessoa, da mão ou da mesa de {p.name}: {looters(state, p)}.</p>}
          {!plan.looted && <p>Ninguém pode saquear.</p>}
          <p>No próximo turno, {p.name} começa comprando 4 cartas de cada baralho.</p>
        </div>
      )}
      {plan.everyone && (
        <fieldset className="choices">
          <legend>Quem perde</legend>
          {state.players.map((x) => (
            <label key={x.id}>
              <input
                type="checkbox"
                checked={!safe.includes(x.id)}
                onChange={(e) => setSafe(e.target.checked ? safe.filter((id) => id !== x.id) : [...safe, x.id])}
              />
              <span>{x.name}</span>
            </label>
          ))}
        </fieldset>
      )}
      {!plan.die && !plan.death && (plan.levels > 0 || levels !== null || !source) && (
        <NumberField label="Níveis a perder" value={lose} min={0} max={99} onChange={setLevels} />
      )}
      {!plan.die && !plan.death && open.length > 0 && (
        <div className="field">
          <span className="field-label">{heading}</span>
          <Picks cards={open} picked={cards} onChange={setPicked} />
          {along.length > 0 && <p>Vai junto: {list(along.map((c) => c.name))}.</p>}
        </div>
      )}
      <div className="row">
        {!plan.die && (
          <button type="button" className={ready ? 'primary' : undefined} onClick={() => props.onApply(hits)}>
            {props.label ?? summary}
          </button>
        )}
        {props.children}
      </div>
    </div>
  )
}

/** Aplica uma Maldição: a perda na hora ou a carta que fica na mesa. */
export function CurseForm({ player: p, card: c, door, onDone }: { player: Player; card: Card; door?: boolean; onDone: () => void }) {
  const { act } = useTable()
  const send = async (hits: Hit[], dodge = false) => {
    if ((await act({ type: 'curse', playerId: p.id, card: c.id, hits, dodge, door })).ok) onDone()
  }
  return (
    <>
      {shields(p).map((s) => (
        <p key={s} className="alert">
          {s}
        </p>
      ))}
      {c.lasts === 'combate' && <p>Vale no próximo combate, ou no atual se {p.name} já estiver lutando. Depois sai sozinha da ficha.</p>}
      <LossForm player={p} source={c} label={c.lasts ? 'Pôr na mesa' : undefined} onApply={(hits) => send(hits)}>
        {readSheet(p).races.includes('Orc') && p.level > 1 && (
          <button type="button" onClick={() => send([], true)}>
            Ignorar e perder 1 nível (Orc)
          </button>
        )}
      </LossForm>
    </>
  )
}

/** Um dado para cada monstro e cada pessoa, com a Coisa Ruim na hora em que ele pega. */
export function Fleeing() {
  const { state } = useTable()
  const rows = fleeing(state)
  const people = [...new Set(rows.map((r) => r.p))]
  return (
    <>
      {rows.length > 1 && <p>Um dado para cada monstro, na ordem que quiser. O que cada um tirar já vale para a próxima fuga.</p>}
      <div className="runs" data-many={people.length > 1 || undefined}>
        {people.map((p) => (
          <section key={p.id}>
            <h3>{p.name}</h3>
            <ul>
              {rows
                .filter((r) => r.p === p)
                .map((r) => (
                  <Run key={r.m.id} row={r} rows={rows} />
                ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  )
}

/** Única carta que ainda tira o monstro depois de falhar na Fuga: a Lâmpada Mágica, no próprio turno. */
const LAMP = CARDS.find((c) => c.way?.mesmo_fugindo)!

function Run({ row: r, rows }: { row: Row; rows: Row[] }) {
  const { state, act } = useTable()
  const [again, setAgain] = useState(false)
  const [open, setOpen] = useState(false)
  const { m, p, entry, status } = r
  const card = findCard(m.art)
  const roll = async (n: number | null, boost = 0) => {
    if ((await act({ type: 'flee.roll', playerId: p.id, monsterId: m.id, roll: n, boost })).ok) setAgain(false)
  }
  const suffer = async (hit: Hit) => {
    if ((await act({ type: 'flee.suffer', monsterId: m.id, hit })).ok) setOpen(false)
  }
  const { reroll, flight } = secondChance(rows, r)
  const cost = card?.fleeCost ?? 0
  const mine = state.combat?.playerId === p.id && (!state.turn || state.turn.playerId === p.id)
  const lamp = status === 'caught' && !again && mine && !state.players.some((x) => x.id !== p.id && x.cards.some((k) => k.card === LAMP.id))
  const rolled = entry?.roll == null ? '' : `tirou ${entry.roll}${entry.boost ? ` e somou ${entry.boost} no Voo` : ''}, `
  const asking = status === 'roll' || again
  const escaped = !!entry?.escaped && entry.hit == null
  const text = {
    roll: r.need > 6 ? 'nem o 6 basta sem ajuda de cartas.' : r.need <= 1 ? 'qualquer número serve.' : r.need === 6 ? 'precisa de 6.' : `precisa de ${r.need} ou mais.`,
    caught: rolled ? `${rolled}não escapou.` : 'não dá para Fugir.',
    cost: `${rolled || 'usou uma carta e '}escapou, mas este monstro cobra ${levelsText(cost)} mesmo assim.`,
    done: entry?.hit ? `${entry.hit}.` : `${rolled || 'usou uma carta e '}escapou.`,
    dead: 'já morreu, não precisa fugir.',
    safe: r.kind === 'auto' ? 'fuga automática.' : `não persegue ${p.name}.`,
  }[status]
  return (
    <li data-status={status}>
      {m.art && <img src={`/cards/${m.art}.webp`} alt="" />}
      <div>
        <p>
          <strong>{m.name}:</strong> {text}
        </p>
        {asking && <Die label={`Dado de ${p.name} contra ${m.name}`} onPick={(n) => roll(n)} />}
        {status === 'caught' && !again && reroll && <p>Halfling pode descartar uma carta e rolar de novo na primeira Fuga que falhar.</p>}
        <div className="row">
          {status === 'caught' && !again && (
            <button type="button" className="primary" onClick={() => setOpen(true)}>
              Coisa Ruim
            </button>
          )}
          {status === 'cost' && !again && (
            <button type="button" className="primary" onClick={() => suffer({ playerId: p.id, levels: cost, cards: [], death: false })}>
              Perder {levelsText(cost)}
            </button>
          )}
          {flight > 0 && !again && (
            <button type="button" onClick={() => roll(entry!.roll, flight)}>
              Voo: descartar {flight} {flight === 1 ? 'carta' : 'cartas'} e escapar
            </button>
          )}
          {lamp && (
            <button type="button" className="link" onClick={() => act({ type: 'monster.leave', id: m.id, way: LAMP.id })}>
              Usar {LAMP.name}
            </button>
          )}
          {entry?.roll != null && entry.hit == null && !again && status !== 'dead' && (
            <button type="button" className="link" onClick={() => setAgain(true)}>
              Rolar de novo
            </button>
          )}
          {(status === 'roll' || status === 'caught') && !escaped && (
            <button type="button" className="link" onClick={() => roll(null)}>
              Escapou com uma carta
            </button>
          )}
        </div>
      </div>
      {open && (
        <Modal title={`${m.name} pegou ${p.name}`} onClose={() => setOpen(false)}>
          {card?.bad && <p className="card-text">{card.bad}</p>}
          <LossForm player={p} source={card} monster={m} onApply={([hit]) => suffer(hit!)} />
        </Modal>
      )}
    </li>
  )
}

/** Troca itens por níveis: 1.000 de ouro cada, sem troco. */
export function SellDialog({ player: p, onClose }: Close & { player: Player }) {
  const { state, act } = useTable()
  const traded = itemsOf(p).filter((c) => state.turn?.traded.includes(c.id))
  const items = itemsOf(p).filter((c) => !traded.includes(c))
  const [picked, setPicked] = useState<string[]>([])
  const [extra, setExtra] = useState(0)
  const [twice, setTwice] = useState(true)
  const cards = items.filter((c) => picked.includes(c.id))
  const best = readSheet(p).races.includes('Halfling') && !state.turn?.doubled ? cards.toSorted((a, b) => (b.gold ?? 0) - (a.gold ?? 0)).find((c) => c.gold) : undefined
  const double = best && twice ? best.id : null
  const { gold: total, levels, capped } = sale(state, p, cards, extra, double)
  const last = p.level >= state.goal - 1
  const rest = total - levels * 1000
  const sell = async () => {
    if ((await act({ type: 'sell', playerId: p.id, cards: picked, extra, double })).ok) onClose()
  }
  return (
    <Modal
      title={`${p.name} vende itens`}
      onClose={onClose}
      onSubmit={sell}
      hint={gold(total)}
      actions={
        <button type="submit" className="primary" disabled={levels < 1}>
          {levels ? `Vender e subir ${levelsText(levels)}` : 'Vender'}
        </button>
      }
    >
      {last ? (
        <p className="alert">O nível {state.goal} só se ganha matando um monstro, então vender agora não faz subir.</p>
      ) : (
        <p>Só no seu turno. Cada 1.000 de ouro vale 1 nível, sem troco. O que você recebeu em troca só pode ser vendido no seu próximo turno.</p>
      )}
      {traded.length > 0 && <p>Veio de troca neste turno e só pode ser vendido no próximo: {list(traded.map((c) => c.name))}.</p>}
      {items.length > 0 && <Picks cards={items} picked={picked} onChange={setPicked} />}
      <NumberField label="Ouro de itens vendidos direto da mão" value={extra} min={0} max={20000} step={100} onChange={setExtra} />
      {best && (
        <label className="check">
          <input type="checkbox" checked={twice} onChange={(e) => setTwice(e.target.checked)} />
          <span>Vender {best.name} pelo dobro (Halfling, uma vez por turno)</span>
        </label>
      )}
      {levels > 0 && rest > 0 && (
        <p>{capped ? `Dá para subir só até o nível ${state.goal - 1}. ` : ''}Sobram {gold(rest)}, que se perdem.</p>
      )}
    </Modal>
  )
}

/** Roubo do Ladrão: escolhe o item, descarta uma carta e diz quanto deu o dado. */
export function StealDialog({ player: p, onClose }: Close & { player: Player }) {
  const { state, act } = useTable()
  const [item, setItem] = useState<string | null>(null)
  const [paid, setPaid] = useState<string | null>(null)
  const need = stealNeed(p)
  const wanted = findCard(item)
  const steal = async (roll: number) => {
    if (item && (await act({ type: 'steal', playerId: p.id, card: item, paid, roll })).ok) onClose()
  }
  return (
    <Modal title={`${p.name} tenta roubar`} onClose={onClose}>
      <p>Descarte uma carta e role o dado. Com {need} ou mais, o item é seu. Se falhar, perde 1 nível{p.level === 1 && ', mas no nível 1 não há o que perder'}.</p>
      {victims(state, p).map((v) => (
        <div key={v.p.id} className="field">
          <span className="field-label">Itens Pequenos de {v.p.name}</span>
          {v.why || !v.items.length ? (
            <p>{v.why || 'Nada que dê para roubar.'}</p>
          ) : (
            <Picks cards={v.items} picked={item ? [item] : []} onChange={(ids) => setItem(ids.at(-1) ?? null)} />
          )}
        </div>
      ))}
      {wanted?.text && <p className="alert">{wanted.text}</p>}
      {wanted && (
        <>
          <Paid label="Carta descartada" cards={payable(p, 'Ladrão')} value={paid} onChange={setPaid} />
          <div className="field">
            <span className="field-label">Quanto deu o dado por {wanted.name}?</span>
            <Die label="Dado do roubo" onPick={steal} />
          </div>
        </>
      )}
    </Modal>
  )
}
