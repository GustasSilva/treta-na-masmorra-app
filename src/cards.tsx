import { type ReactNode, useState } from 'react'
import { type Card, CARDS, facts, type Kind } from '../shared/cards.ts'
import { cardValues, type Player, signed } from '../shared/game.ts'
import { limitFor, readSheet, tryCard, type Use } from '../shared/rules.ts'
import { CurseForm, SellDialog, StealDialog } from './losses.tsx'
import { cssVars, Modal, plain, PlayerChoice, Standee, TextField } from './parts.tsx'
import { useTable } from './useGame.ts'

type Close = { onClose: () => void }

const DUNGEON: Kind[] = ['monstro', 'ampliador', 'maldicao']
const HAND: Kind[] = ['raca', 'classe', 'item', 'uso_unico', 'suba_nivel', 'maldicao', 'especial']
const PLURALS: Record<Kind, string> = {
  raca: 'Raças',
  classe: 'Classes',
  item: 'Itens',
  uso_unico: 'Uso único',
  suba_nivel: 'Suba de nível',
  maldicao: 'Maldições',
  ampliador: 'Mudam o monstro',
  especial: 'Especiais',
  monstro: 'Monstros',
}

/** O número grande da carta, como está impresso no canto dela. */
function badge(c: Card) {
  if (c.kind === 'monstro') return `Nível ${c.level}`
  if (c.levels) return `${signed(c.levels)} ${c.levels === 1 ? 'nível' : 'níveis'}`
  if (c.bonus || Object.keys(c.bonusFor).length) return cardValues(c).map(signed).join(' ou ')
  return c.flee ? `Fugir ${signed(c.flee)}` : ''
}

/** Busca por nome, texto ou atributo, com filtro por tipo de carta. */
export function useCardSearch(cards: Card[]) {
  const [search, setSearch] = useState('')
  const [kind, setKind] = useState<Kind | null>(null)
  const kinds = [...new Set(cards.map((c) => c.kind))]
  const only = kind && kinds.includes(kind) ? kind : null
  const query = plain(search.trim())
  const byName = cards.filter((c) => plain(c.name).includes(query))
  const byText = cards.filter((c) => !byName.includes(c) && plain(`${facts(c)} ${c.text} ${c.bad}`).includes(query))
  const found = query ? [...byName, ...byText] : cards.filter((c) => !only || c.kind === only)
  const choose = (k: Kind | null) => {
    setKind(k)
    setSearch('')
  }
  const fields = (
    <>
      <TextField label="Qual carta?" value={search} max={40} placeholder="Nome ou texto da carta" onChange={setSearch} />
      {kinds.length > 1 && (
        <fieldset className="choices kinds">
          <legend>Tipo</legend>
          {[null, ...kinds].map((k) => (
            <label key={k ?? 'todos'}>
              <input type="radio" name="kind" checked={!query && only === k} onChange={() => choose(k)} />
              <span>
                {k ? PLURALS[k] : 'Todas'} <small>{k ? cards.filter((c) => c.kind === k).length : cards.length}</small>
              </span>
            </label>
          ))}
        </fieldset>
      )}
    </>
  )
  return { found, fields, count: `${found.length} ${found.length === 1 ? 'carta' : 'cartas'}` }
}

/** Com um jogador, marca os itens que essa pessoa não pode usar agora. */
export function CardGrid({ cards, onPick, player }: { cards: Card[]; onPick: (c: Card) => void; player?: Player }) {
  const { state } = useTable()
  if (!cards.length) return <p>Nenhuma carta com esse nome ou texto.</p>
  return (
    <ul className="deck">
      {cards.map((c) => {
        const owner = state.players.find((p) => p.cards.some((x) => x.card === c.id))
        const corner = badge(c)
        const why = player && c.kind === 'item' && owner !== player ? tryCard(player, c).why[0] : undefined
        return (
          <li key={c.id}>
            <button type="button" data-side={DUNGEON.includes(c.kind) ? undefined : 'party'} data-no={why ? '' : undefined} onClick={() => onPick(c)}>
              <img src={`/cards/${c.id}.webp`} alt="" loading="lazy" />
              {corner && <b>{corner}</b>}
              <span>
                {c.name}
                {owner && <small>com {owner.name}</small>}
                {why && <small className="why">{why}</small>}
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/** A carta aberta: desenho, o que está impresso nela e o que dá para fazer. */
export function CardDialog({ card: c, onClose, children }: Close & { card: Card; children?: ReactNode }) {
  return (
    <Modal title={c.name} onClose={onClose}>
      <div className="card-view">
        <img className="art" src={`/cards/${c.id}.webp`} alt="" />
        <div>
          {badge(c) && <b>{badge(c)}</b>}
          <p>{facts(c)}</p>
          {c.text && <p className="card-text">{c.text}</p>}
          {c.bad && (
            <p className="card-text">
              <strong>Coisa ruim:</strong> {c.bad}
            </p>
          )}
        </div>
      </div>
      {children}
    </Modal>
  )
}

function PlayerCardDialog({ player, card: c, door, onClose, onDone }: Close & { player: Player; card: Card; door?: boolean; onDone: () => void }) {
  const { state, act } = useTable()
  const owner = state.players.find((p) => p.cards.some((x) => x.card === c.id))
  const mine = owner?.id === player.id
  const line = (mine && readSheet(player).lines.find((l) => l.card.id === c.id)) || tryCard(player, c)
  // Se está guardada, o que interessa é o que aconteceria ao usar.
  const fit = line.use === 'off' ? tryCard(player, c) : line
  const item = c.kind === 'item'
  const fighting = !!state.combat && [state.combat.playerId, state.combat.helperId].includes(player.id)
  const same = c.kind === 'raca' || c.kind === 'classe' ? readSheet(player)[c.kind === 'raca' ? 'races' : 'classes'] : []
  const swapped = !mine && (c.kind === 'raca' || c.kind === 'classe') && same.length >= limitFor(player, c.kind) ? same[0] : undefined
  const unsure = !player.sex && (c.flipsSex || c.only === 'Homem' || c.only === 'Mulher' || 'Homem' in c.bonusFor || 'Mulher' in c.bonusFor)

  const run = async (action: Parameters<typeof act>[0]) => {
    if ((await act(action)).ok) onDone()
  }
  const play = (use: Use, swap = false) => run({ type: 'card.play', playerId: player.id, card: c.id, use, swap })
  const gain = fit.value ? ` com ${signed(fit.value)}` : ''
  const wearing = mine && line.counts
  const start = swapped ? `Trocar ${swapped} por ${c.name}` : owner && !mine ? `Pegar de ${owner.name}` : mine ? 'Usar' : 'Pôr na mesa'

  return (
    <CardDialog card={c} onClose={onClose}>
      {owner && !mine && <p>Esta carta está com {owner.name}.</p>}
      {swapped && <p>Para ficar com as duas, ponha antes a carta {c.kind === 'raca' ? 'Mestiço' : 'Super Munchkin'}.</p>}
      {line.use === 'forced' && <p className="alert">Está valendo mesmo sem poder: a mesa liberou.</p>}
      {!fit.counts && (
        <p className="alert">
          <strong>{player.name} não pode usar:</strong> {fit.why.join('; ')}.
        </p>
      )}
      {item && fighting && <p className="alert">Pela regra, não dá para trocar de item durante o combate.</p>}
      {unsure && (
        <div className="row">
          <span>O personagem de {player.name} {c.flipsSex && !mine ? 'era' : 'é'}</span>
          {(['Homem', 'Mulher'] as const).map((sex) => (
            <button key={sex} type="button" onClick={() => act({ type: 'player.sex', id: player.id, sex })}>
              {sex}
            </button>
          ))}
        </div>
      )}
      {c.kind === 'maldicao' && !owner ? (
        <CurseForm player={player} card={c} door={door} onDone={onDone} />
      ) : (
        <div className="row">
          {c.stealsLevel && (
            <PlayerChoice
              legend="De quem? Quem está no nível 1 não tem o que perder."
              players={state.players.filter((p) => p.id !== player.id && p.level > 1)}
              value={null}
              onChange={(victim) => run({ type: 'card.level', playerId: player.id, card: c.id, victim })}
            />
          )}
          {c.levels > 0 && !c.stealsLevel && (
            <button type="button" className="primary" onClick={() => run({ type: 'card.level', playerId: player.id, card: c.id })}>
              Usar e subir {c.levels} {c.levels === 1 ? 'nível' : 'níveis'}
            </button>
          )}
          {c.kind !== 'maldicao' && !wearing && (fit.counts || !item) && (!mine || line.use === 'off') && (
            <button type="button" className={c.levels > 0 ? undefined : 'primary'} onClick={() => play('auto')}>
              {start}
              {gain}
            </button>
          )}
          {!wearing && fit.blockers.length > 0 && (
            <button type="button" className="primary" onClick={() => play('auto', true)}>
              Usar no lugar de {fit.blockers.map((b) => b.name).join(' e ')}
            </button>
          )}
          {item && !mine && (
            <button type="button" onClick={() => play('off')}>
              Só carregar
            </button>
          )}
          {item && !wearing && !fit.counts && (
            <button type="button" onClick={() => play('forced')}>
              Usar mesmo assim
            </button>
          )}
          {item && wearing && (
            <button type="button" onClick={() => play('off')}>
              Parar de usar
            </button>
          )}
          {mine && (
            <button type="button" className="danger" onClick={() => run({ type: 'card.discard', playerId: player.id, card: c.id })}>
              Descartar
            </button>
          )}
        </div>
      )}
    </CardDialog>
  )
}

function CardPicker({ player, door, onClose }: Close & { player: Player; door?: boolean }) {
  const [open, setOpen] = useState<Card | null>(null)
  const [cards] = useState(() => CARDS.filter((c) => (door ? c.kind === 'maldicao' : HAND.includes(c.kind))))
  const { found, fields, count } = useCardSearch(cards)
  return (
    <Modal title={door ? `Qual Maldição caiu em ${player.name}?` : `Carta para ${player.name}`} wide onClose={onClose} hint={count}>
      {fields}
      <CardGrid cards={found} onPick={setOpen} player={player} />
      {open && <PlayerCardDialog player={player} card={open} door={door} onClose={() => setOpen(null)} onDone={onClose} />}
    </Modal>
  )
}

/** Maldição que saiu da Porta: depois dela, o turno segue. */
export const CurseFromDoor = (props: Close & { player: Player }) => <CardPicker {...props} door />

/** Todas as cartas dos dois baralhos, para consultar. */
export function CatalogDialog({ onClose }: Close) {
  const [open, setOpen] = useState<Card | null>(null)
  const { found, fields, count } = useCardSearch(CARDS)
  return (
    <Modal title="Todas as cartas" wide onClose={onClose} hint={count}>
      {fields}
      <CardGrid cards={found} onPick={setOpen} />
      {open && <CardDialog card={open} onClose={() => setOpen(null)} />}
    </Modal>
  )
}

/** O que a pessoa tem na mesa: raça, classe, itens e maldições. */
export function Hand({ player: p }: { player: Player }) {
  const [open, setOpen] = useState<Card | null>(null)
  const [adding, setAdding] = useState(false)
  const [selling, setSelling] = useState(false)
  const [stealing, setStealing] = useState(false)
  const { state } = useTable()
  const c = state.combat
  const cards = readSheet(p).lines.toSorted((a, b) => Number(b.counts) - Number(a.counts) || HAND.indexOf(a.card.kind) - HAND.indexOf(b.card.kind))
  return (
    <section className="hand">
      <header>
        <h2>Cartas na mesa</h2>
        <button type="button" onClick={() => setAdding(true)}>
          Adicionar carta
        </button>
      </header>
      {cards.length ? (
        <ul>
          {cards.map(({ card: c, value, counts, why }) => (
            <li key={c.id} data-no={counts ? undefined : ''}>
              <button type="button" onClick={() => setOpen(c)}>
                <img src={`/cards/${c.id}.webp`} alt="" />
                <span>
                  <strong>{c.name}</strong>
                  <small>{c.text || facts(c)}</small>
                  {!counts && <small className="why">Não conta: {why.join('; ')}</small>}
                </span>
                {value !== 0 && <b>{signed(value)}</b>}
              </button>
            </li>
          ))}
          {p.gear !== 0 && (
            <li className="extra">
              <span>Ajuste feito à mão no equipamento</span>
              <b>{signed(p.gear)}</b>
            </li>
          )}
        </ul>
      ) : (
        <p>Adicione a raça, a classe e os itens. O bônus de cada item entra sozinho no equipamento.</p>
      )}
      {!c && (!state.turn || state.turn.playerId === p.id) && (
        <button type="button" onClick={() => setSelling(true)}>
          Vender itens para subir de nível
        </button>
      )}
      {readSheet(p).classes.includes('Ladrão') && c?.playerId !== p.id && c?.helperId !== p.id && state.players.length > 1 && (
        <button type="button" onClick={() => setStealing(true)}>
          Roubar um item
        </button>
      )}
      {stealing && <StealDialog player={p} onClose={() => setStealing(false)} />}
      {selling && <SellDialog player={p} onClose={() => setSelling(false)} />}
      {adding && <CardPicker player={p} onClose={() => setAdding(false)} />}
      {open && <PlayerCardDialog player={p} card={open} onClose={() => setOpen(null)} onDone={() => setOpen(null)} />}
    </section>
  )
}

export function HandDialog({ player: p, onEdit, onClose }: Close & { player: Player; onEdit?: () => void }) {
  return (
    <Modal title={p.name} onClose={onClose}>
      <div className="owner" style={cssVars({ '--base': p.color })}>
        <Standee player={p} />
        <p>{p.note || 'Sem anotações.'}</p>
        {onEdit && (
          <button type="button" onClick={onEdit}>
            Editar ficha
          </button>
        )}
      </div>
      <Hand player={p} />
    </Modal>
  )
}

/** Raça e classe na mesa, seguidas do que a pessoa anotou. */
export function about(p: Player) {
  const { races, classes } = readSheet(p)
  return [...races, ...classes, p.note].filter(Boolean).join(', ')
}
