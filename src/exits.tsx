import { useState } from 'react'
import { type Card, CARDS } from '../shared/cards.ts'
import { type Exit, exits, running } from '../shared/exits.ts'
import { type Monster, treasuresText } from '../shared/game.ts'
import { levelsText } from '../shared/losses.ts'
import { Paid, PlayerChoice, Modal } from './parts.tsx'
import { useTable } from './useGame.ts'

type Close = { onClose: () => void }

function outcome(x: Exit, m: Monster) {
  const left = [x.treasures && treasuresText(x.treasures), x.each && `${treasuresText(x.each)} para cada pessoa da mesa`].filter((t) => typeof t === 'string')
  if (x.kills) return `Conta como matar: ${levelsText(m.reward)} e ${left.join(' e ')}.`
  return left.length ? `Deixa ${left.join(' e ')}, sem nível.` : 'Sem Tesouro e sem nível.'
}

/** Um jeito de tirar o monstro. O toque já vale; o que custa uma carta pergunta antes qual foi. */
function Way({ exit: x, monster: m, onDone }: { exit: Exit; monster: Monster; onDone: () => void }) {
  const { act } = useTable()
  const [paid, setPaid] = useState<string | null>(null)
  const leave = async () => {
    if ((await act({ type: 'monster.leave', id: m.id, way: x.key, paid })).ok) onDone()
  }
  return (
    <li>
      <button type="button" disabled={!!x.blocked} onClick={leave}>
        {x.card && <img src={`/cards/${x.card.id}.webp`} alt="" />}
        <span>
          <strong>{x.label}</strong>
          <small>
            {x.all && 'Tira todos os monstros. '}
            {outcome(x, m)} {x.note}
          </small>
          {x.blocked && <small className="why">{x.blocked}</small>}
        </span>
      </button>
      {x.pay && x.pay.length > 0 && !x.blocked && <Paid label="Carta dada" cards={x.pay} value={paid} onChange={setPaid} />}
    </li>
  )
}

const SWAP = CARDS.find((c) => c.swaps)!

export function ExitDialog({ monster: m, onSwap, onClose }: Close & { monster: Monster; onSwap: () => void }) {
  const { state, act } = useTable()
  const all = exits(state, m)
  const several = (state.combat?.monsters.length ?? 0) > 1
  const byCard = all.filter((x) => x.card)
  const table = all.filter((x) => x.key === 'com-tesouro' || x.key === 'sem-tesouro')
  const own = all.filter((x) => !byCard.includes(x) && !table.includes(x))
  const group = (title: string, list: Exit[]) =>
    list.length > 0 && (
      <section>
        <h3>{title}</h3>
        <ul className="ways">
          {list.map((x) => (
            <Way key={x.key} exit={x} monster={m} onDone={onClose} />
          ))}
        </ul>
      </section>
    )
  return (
    <Modal title={`Tirar ${m.name} do combate`} onClose={onClose}>
      <p>
        {several
          ? 'O que ele deixar só vem depois de vencer os outros. Quem fugir perde tudo.'
          : 'É o único monstro, então o combate acaba na hora.'}
      </p>
      {group('Quem está lutando pode', own)}
      {group('Com uma carta', byCard)}
      <ul className="ways">
        <li>
          <button type="button" disabled={running(state)} onClick={onSwap}>
            <img src={`/cards/${SWAP.id}.webp`} alt="" />
            <span>
              <strong>{SWAP.name}</strong>
              <small>Troca por um monstro da mão. Saem também as cartas que mudavam este.</small>
            </span>
          </button>
        </li>
      </ul>
      {group('De outro jeito', table)}
      {several && (
        <button
          type="button"
          className="danger"
          onClick={async () => {
            if ((await act({ type: 'monster.remove', id: m.id })).ok) onClose()
          }}
        >
          Foi posto por engano: só remover
        </button>
      )}
    </Modal>
  )
}

/** O que uma carta de combate faz além de somar: tirar, trocar ou passar o monstro adiante. */
export function CardPower({ card, onSwap, onDone }: { card: Card; onSwap: (m: Monster) => void; onDone: () => void }) {
  const { state, act } = useTable()
  const c = state.combat
  if (!c) return null
  if (card.transfers)
    return (
      <PlayerChoice
        legend="Quem assume o combate?"
        players={state.players.filter((p) => p.id !== c.playerId)}
        value={null}
        onChange={async (playerId) => {
          if ((await act({ type: 'combat.transfer', playerId, card: card.id })).ok) onDone()
        }}
      />
    )
  if (card.swaps)
    return (
      <div className="row">
        {c.monsters.map((m) => (
          <button key={m.id} type="button" className="primary" onClick={() => onSwap(m)}>
            Trocar {m.name}
          </button>
        ))}
      </div>
    )
  if (!card.way) return null
  const ways = c.monsters.flatMap((m) => exits(state, m).flatMap((x) => (x.key === card.id ? { m, x } : [])))
  return (
    <ul className="ways">
      {(card.way.combate_inteiro ? ways.slice(0, 1) : ways).map(({ m, x }) => (
        <Way key={m.id} exit={{ ...x, card: null, label: x.all ? 'Tirar todos os monstros' : `${x.kills ? 'Matar' : 'Tirar'} ${m.name}` }} monster={m} onDone={onDone} />
      ))}
    </ul>
  )
}
