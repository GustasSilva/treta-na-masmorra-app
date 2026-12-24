import { useState } from 'react'
import { type Card, findCard } from '../shared/cards.ts'
import {
  type Bonus,
  type Combat as CombatState,
  equipment,
  type Monster,
  monsterLoot,
  monsterTotal,
  PARTY,
  type Player,
  signed,
  strength,
  totals,
  treasuresText,
} from '../shared/game.ts'
import { levelsText } from '../shared/losses.ts'
import { type Auto, autos, escapes, isUndead, notices, teamNotices, tieBreaker } from '../shared/rules.ts'
import { CardDialog } from './cards.tsx'
import { BonusDialog, EndCombatDialog, HelperDialog, MonsterEditor, MonsterPicker } from './dialogs.tsx'
import { ExitDialog } from './exits.tsx'
import { cssVars, MonsterArt, Standee } from './parts.tsx'
import { useTable } from './useGame.ts'

export function verdict(t: NonNullable<ReturnType<typeof totals>>) {
  if (t.winning) return t.diff === 0 ? 'Empate, e o grupo vence' : `Vencendo por ${t.diff}`
  return t.missing === 1 ? 'Falta 1 para vencer' : `Faltam ${t.missing} para vencer`
}

/** Quanto da tela é do grupo: a fronteira anda conforme a força, sem espremer dois monstros lado a lado. */
function frontier(party: number, monsters: number, foes: number) {
  const share = Math.max(party, 0) / Math.max(Math.max(party, 0) + Math.max(monsters, 0), 1)
  return Math.round(Math.min(foes > 1 ? 40 : 54, Math.max(38, share * 100)))
}

export function Combat({ me }: { me?: string }) {
  const { state, act } = useTable()
  const [dialog, setDialog] = useState<{ bonus: string } | { edit: Monster } | { exit: Monster } | { swap: Monster } | 'monster' | 'helper' | 'end' | null>(null)
  const c = state.combat
  const t = totals(state)
  if (!c || !t) return null
  const fighter = state.players.find((p) => p.id === c.playerId)!
  const helper = state.players.find((p) => p.id === c.helperId)
  const close = () => setDialog(null)
  const rules = autos(state)
  const warrior = tieBreaker(state)

  return (
    <section className="arena" style={cssVars({ '--split': `${frontier(t.party, t.monsters, c.monsters.length)}%` })} aria-label="Combate">
      <div className="score">
        <b aria-label={`Grupo: ${t.party}`}>{t.party}</b>
        <div className="sign">
          <strong role="status" className={t.winning ? 'win' : 'lose'}>
            {verdict(t)}
          </strong>
          <button type="button" className="primary" onClick={() => setDialog('end')}>
            {t.winning ? 'Encerrar combate' : 'Fugir ou encerrar'}
          </button>
        </div>
        <b aria-label={`Monstros: ${t.monsters}`}>{t.monsters}</b>
      </div>

      <div className="party">
        <ul className="fighters">
          <Fighter player={fighter} />
          {helper && <Fighter player={helper} />}
        </ul>
        {teamNotices(state).map((n) => (
          <p key={n} className="alert">
            {n}
          </p>
        ))}
        <Bonuses list={c.bonuses.filter((b) => b.target === PARTY)} rules={rules.filter((r) => r.target === PARTY)} />
        <div className="row">
          <button type="button" className="primary" onClick={() => setDialog({ bonus: PARTY })}>
            Bônus para o grupo
          </button>
          {!helper && me && me !== c.playerId && (
            <button type="button" onClick={() => act({ type: 'combat.helper', playerId: me })}>
              Ajudar {fighter.name}
            </button>
          )}
          {!helper && (!me || me === c.playerId) && state.players.length > 1 && (
            <button type="button" onClick={() => setDialog('helper')}>
              Chamar ajuda
            </button>
          )}
          {helper && (
            <button type="button" className="link" onClick={() => act({ type: 'combat.helper', playerId: null })}>
              Dispensar ajuda
            </button>
          )}
        </div>
        <label className="check">
          <input type="checkbox" checked={t.ties} onChange={(e) => act({ type: 'combat.ties', on: e.target.checked })} />
          <span>O grupo vence empates{warrior && t.ties && ` (${warrior.name} é Guerreiro)`}</span>
        </label>
      </div>

      <div className="lair">
        <ul className="foes" data-many={c.monsters.length > 1 || undefined}>
          {c.monsters.map((m) => (
            <Foe
              key={m.id}
              monster={m}
              combat={c}
              rules={rules.filter((r) => r.target === m.id)}
              onBonus={() => setDialog({ bonus: m.id })}
              onEdit={() => setDialog({ edit: m })}
              onExit={() => setDialog({ exit: m })}
            />
          ))}
        </ul>
        {c.out.map((g, i) => (
          <p key={i}>
            Fora do combate: {g.name}
            {g.levels || g.treasures || g.each
              ? `. ${[g.levels && levelsText(g.levels), g.treasures + g.each && treasuresText(g.treasures + g.each)].filter(Boolean).join(' e ')} ${g.playerId === c.playerId ? 'quando os outros forem vencidos' : `para ${state.players.find((p) => p.id === g.playerId)?.name} no fim`}.`
              : ', sem deixar nada.'}
          </p>
        ))}
        <button type="button" onClick={() => setDialog('monster')}>
          Mais um monstro
        </button>
      </div>

      {dialog === 'monster' && <MonsterPicker onClose={close} />}
      {dialog === 'helper' && <HelperDialog onClose={close} />}
      {dialog === 'end' && <EndCombatDialog winning={t.winning} onClose={close} />}
      {dialog && typeof dialog === 'object' && 'bonus' in dialog && (
        <BonusDialog target={dialog.bonus} onSwap={(m) => setDialog({ swap: m })} onClose={close} />
      )}
      {dialog && typeof dialog === 'object' && 'exit' in dialog && (
        <ExitDialog monster={dialog.exit} onSwap={() => setDialog({ swap: dialog.exit })} onClose={close} />
      )}
      {dialog && typeof dialog === 'object' && 'swap' in dialog && (
        <MonsterPicker swap={dialog.swap} title={`Ilusão: o que entra no lugar de ${dialog.swap.name}?`} onClose={close} />
      )}
      {dialog && typeof dialog === 'object' && 'edit' in dialog && <MonsterEditor monster={dialog.edit} onClose={close} />}
    </section>
  )
}

function Fighter({ player }: { player: Player }) {
  return (
    <li>
      <Standee player={player} named />
      <p>
        <b>{strength(player)}</b> nível {player.level}, equipamento {signed(equipment(player))}
      </p>
    </li>
  )
}

function Foe(props: { monster: Monster; combat: CombatState; rules: Auto[]; onBonus: () => void; onEdit: () => void; onExit: () => void }) {
  const { state } = useTable()
  const { monster: m, combat } = props
  const total = monsterTotal(state, m)
  const printed = findCard(m.art)
  const { own, each } = monsterLoot(state, m)
  return (
    <li className="foe">
      <MonsterArt art={m.art} name={m.name} />
      <div className="name">
        <h3>{m.name}</h3>
        <p>
          <b>{total}</b> nível {m.level}, dá {levelsText(m.reward)} e {treasuresText(own || each).toLowerCase()}
          {each > 0 && (own ? ` mais ${each} para cada pessoa da mesa` : ' para cada pessoa da mesa')}
          {isUndead(combat, m) && ', morto-vivo'}
        </p>
      </div>
      <div className="body">
        <div className="effect">
          {notices(state, m).map((n) => (
            <p key={n} className="alert">
              {n}
            </p>
          ))}
          {m.effect && <p className="rule">{m.effect}</p>}
          {printed?.bad && (
            <p>
              <strong>Coisa ruim:</strong> {printed.bad}
            </p>
          )}
          <p>
            <strong>Fuga:</strong> {escapes(state, m)}
          </p>
        </div>
        <Bonuses list={combat.bonuses.filter((b) => b.target === m.id)} rules={props.rules} />
        <div className="row">
          <button type="button" className="primary" onClick={props.onBonus} aria-label={`Bônus para ${m.name}`}>
            Bônus
          </button>
          <button type="button" onClick={props.onEdit} aria-label={`Anotar efeito de ${m.name}`}>
            {m.effect ? 'Editar' : 'Anotar'}
          </button>
          <button type="button" className="link" onClick={props.onExit} aria-label={`Tirar ${m.name} do combate`}>
            Tirar
          </button>
        </div>
      </div>
    </li>
  )
}

/** Bônus postos pela mesa e, tracejados, os que o app aplicou pelas cartas. */
function Bonuses({ list, rules }: { list: Bonus[]; rules: Auto[] }) {
  const { act } = useTable()
  const [open, setOpen] = useState<Card | null>(null)
  if (!list.length && !rules.length) return null
  return (
    <ul className="bonuses">
      {rules.map((r) => (
        <li key={r.id} className="auto">
          <b>{signed(r.value)}</b>
          <span>{r.label}</span>
          <button type="button" className="drop" aria-label={`Ignorar ${signed(r.value)} ${r.label}`} onClick={() => act({ type: 'rule.ignore', id: r.id })}>
            ×
          </button>
        </li>
      ))}
      {list.map((b) => (
        <li key={b.id}>
          {b.card ? (
            <button type="button" className="used" onClick={() => setOpen(findCard(b.card)!)}>
              <img src={`/cards/${b.card}.webp`} alt="" />
              {b.value !== 0 && <b>{signed(b.value)}</b>}
              <span>{b.label}</span>
            </button>
          ) : (
            <>
              <b>{signed(b.value)}</b>
              {b.label && <span>{b.label}</span>}
            </>
          )}
          <button type="button" className="drop" aria-label={`Remover ${signed(b.value)} ${b.label}`} onClick={() => act({ type: 'bonus.remove', id: b.id })}>
            ×
          </button>
        </li>
      ))}
      {open && <CardDialog card={open} onClose={() => setOpen(null)} />}
    </ul>
  )
}
