import { useLayoutEffect, useRef, useState } from 'react'
import { type Card, findCard } from '../shared/cards.ts'
import {
  type Bonus,
  type Combat as CombatState,
  equipment,
  type Monster,
  monsterLoot,
  monsterTotal,
  PARTY,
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
import { clash } from './motion.ts'
import { cssVars, MonsterArt, Standee } from './parts.tsx'
import { useTable } from './useGame.ts'

export function verdict(t: NonNullable<ReturnType<typeof totals>>) {
  if (t.winning) return t.diff === 0 ? 'Empate, e o grupo vence' : `Vencendo por ${t.diff}`
  return t.missing === 1 ? 'Falta 1 para vencer' : `Faltam ${t.missing} para vencer`
}

/** Até onde vai a luz da tocha: ela avança e recua conforme a força do grupo. */
function frontier(party: number, monsters: number) {
  const share = Math.max(party, 0) / Math.max(Math.max(party, 0) + Math.max(monsters, 0), 1)
  return Math.round(24 + share * 52)
}

/** `ending` mostra a última cena do combate que acabou, sem botões. */
export function Combat({ me, ending }: { me?: string; ending?: 'win' | 'lose' }) {
  const { state, event, act } = useTable()
  const [dialog, setDialog] = useState<{ bonus: string } | { edit: Monster } | { exit: Monster } | { swap: Monster } | 'monster' | 'helper' | 'end' | null>(null)
  const arena = useRef<HTMLElement>(null)
  const n = event?.n ?? 0
  const seen = useRef(n)
  useLayoutEffect(() => {
    if (!event || seen.current === n || !arena.current) return
    seen.current = n
    clash(arena.current, event.before, state)
  }, [event, n, state])
  const c = state.combat
  const t = totals(state)
  if (!c || !t) return null
  const fighter = state.players.find((p) => p.id === c.playerId)!
  const helper = state.players.find((p) => p.id === c.helperId)
  const team = helper ? [fighter, helper] : [fighter]
  const close = () => setDialog(null)
  const rules = autos(state)
  const warrior = tieBreaker(state)
  const alerts = teamNotices(state)
  const many = c.monsters.length > 1

  return (
    <section
      ref={arena}
      className={c.monsters.length > 2 ? 'arena crowd' : 'arena'}
      style={cssVars({ '--split': `${frontier(t.party, t.monsters)}%` })}
      data-foes={c.monsters.length}
      data-ending={ending}
      inert={!!ending}
      aria-label="Combate"
    >
      <div className="floor" aria-hidden="true" />
      <div className="score" data-winning={t.winning || undefined}>
        <div className="clash">
          <Force label="Grupo" value={t.party} />
          <Force label="Monstros" value={t.monsters} />
          <div className="sign" key={String(t.winning)}>
            <strong role="status" className={ending ? undefined : t.winning ? 'win' : 'lose'}>
              {ending ? (ending === 'win' ? 'Vitória!' : 'Pernas, para que te quero!') : verdict(t)}
            </strong>
          </div>
        </div>
        <button type="button" className="primary large" onClick={() => setDialog('end')}>
          {t.winning ? 'Encerrar combate' : 'Fugir ou encerrar'}
        </button>
      </div>

      <div className="party">
        {alerts.length > 0 && (
          <div className="news">
            {alerts.map((a) => (
              <p key={a} className="alert">
                {a}
              </p>
            ))}
          </div>
        )}
        <ul className="fighters">
          {team.map((p) => (
            <li key={p.id}>
              <Standee player={p} named />
            </li>
          ))}
        </ul>
        <div className="deal">
          <ul className="bonuses">
            {helper ? (
              team.map((p) => (
                <li key={p.id} className="own" title={`Nível ${p.level}, equipamento ${signed(equipment(p))}`}>
                  <b>{strength(p)}</b>
                  <span>{p.name}</span>
                  {p === helper && (
                    <button type="button" className="drop" aria-label={`Dispensar a ajuda de ${p.name}`} onClick={() => act({ type: 'combat.helper', playerId: null })}>
                      ×
                    </button>
                  )}
                </li>
              ))
            ) : (
              <>
                <li className="own">
                  <b>{fighter.level}</b>
                  <span>nível</span>
                </li>
                {equipment(fighter) !== 0 && (
                  <li className="own">
                    <b>{signed(equipment(fighter))}</b>
                    <span>equipamento</span>
                  </li>
                )}
              </>
            )}
            {t.ties && t.diff <= 0 && (
              <li className="auto">
                <span>{warrior ? `${warrior.name} é Guerreiro: vence empate` : 'O grupo vence empate'}</span>
                <button type="button" className="drop" aria-label="Ignorar a vitória no empate" onClick={() => act({ type: 'combat.ties', on: false })}>
                  ×
                </button>
              </li>
            )}
            <Bonuses list={c.bonuses.filter((b) => b.target === PARTY)} rules={rules.filter((r) => r.target === PARTY)} />
          </ul>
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
          </div>
        </div>
      </div>

      <div className="lair">
        {c.out.length > 0 && (
          <div className="news">
            {c.out.map((g, i) => (
              <p key={i} className="alert">
                Fora do combate: {g.name}
                {g.levels || g.treasures || g.each
                  ? `. ${[g.levels && levelsText(g.levels), g.treasures + g.each && treasuresText(g.treasures + g.each)].filter(Boolean).join(' e ')} ${g.playerId === c.playerId ? 'quando os outros forem vencidos' : `para ${state.players.find((p) => p.id === g.playerId)?.name} no fim`}.`
                  : ', sem deixar nada.'}
              </p>
            ))}
          </div>
        )}
        <ul className="foes">
          {c.monsters.map((m) => (
            <Foe
              key={m.id}
              monster={m}
              combat={c}
              many={many}
              rules={rules.filter((r) => r.target === m.id)}
              onBonus={() => setDialog({ bonus: m.id })}
              onEdit={() => setDialog({ edit: m })}
              onExit={() => setDialog({ exit: m })}
            />
          ))}
        </ul>
        <button type="button" className="more" onClick={() => setDialog('monster')}>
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

/** O total de um lado. Quando muda, um estouro de quadrinho mostra de quanto foi. */
function Force({ label, value }: { label: string; value: number }) {
  const [last, setLast] = useState({ value, delta: 0, n: 0 })
  if (last.value !== value) setLast({ value, delta: value - last.value, n: last.n + 1 })
  return (
    <div className="force">
      <b key={`total ${value}`} aria-label={`${label}: ${value}`}>
        {value}
      </b>
      {last.delta !== 0 && (
        <i key={`mudou ${last.n}`} aria-hidden="true">
          <span>{signed(last.delta)}</span>
        </i>
      )}
    </div>
  )
}

function Foe(props: {
  monster: Monster
  combat: CombatState
  many: boolean
  rules: Auto[]
  onBonus: () => void
  onEdit: () => void
  onExit: () => void
}) {
  const { state } = useTable()
  const { monster: m, combat, many } = props
  const printed = findCard(m.art)
  const { own, each } = monsterLoot(state, m)
  return (
    <li className="foe" data-monster={m.id} style={cssVars({ '--big': 0.76 + Math.min(m.level, 20) * 0.012 })}>
      <div className="scene">
        <span className="standee">
          <MonsterArt art={m.art} name={m.name} />
          <span className="base" />
          {many && (
            <span className="gem">
              <b aria-label={`Força de ${m.name}: ${monsterTotal(state, m)}`}>{monsterTotal(state, m)}</b>
            </span>
          )}
        </span>
        <div className="plate">
          <h3>{m.name}</h3>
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
          <footer>
            <p>
              Dá {levelsText(m.reward)} e {treasuresText(own || each).toLowerCase()}
              {each > 0 && (own ? ` mais ${each} para cada pessoa da mesa` : ' para cada pessoa da mesa')}
              {isUndead(combat, m) && '. Morto-vivo'}
            </p>
            <span>
              <button type="button" className="link" onClick={props.onEdit} aria-label={`Anotar efeito de ${m.name}`}>
                {m.effect ? 'Editar' : 'Anotar'}
              </button>
              <button type="button" className="link" onClick={props.onExit} aria-label={`Tirar ${m.name} do combate`}>
                Tirar
              </button>
            </span>
          </footer>
        </div>
      </div>
      <div className="deal">
        <ul className="bonuses">
          <li className="own">
            <b>{m.level}</b>
            <span>nível</span>
          </li>
          <Bonuses list={combat.bonuses.filter((b) => b.target === m.id)} rules={props.rules} />
        </ul>
        <button type="button" className="primary" onClick={props.onBonus} aria-label={`Bônus para ${m.name}`}>
          Bônus{!many && ' para o monstro'}
        </button>
      </div>
    </li>
  )
}

/** Bônus postos pela mesa e, tracejados, os que o app aplicou pelas cartas. */
function Bonuses({ list, rules }: { list: Bonus[]; rules: Auto[] }) {
  const { act } = useTable()
  const [open, setOpen] = useState<Card | null>(null)
  return (
    <>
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
    </>
  )
}
