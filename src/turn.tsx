import { useState } from 'react'
import { list } from '../shared/rules.ts'
import { alive, charity, nextPlayer, type Phase } from '../shared/turn.ts'
import { CurseFromDoor } from './cards.tsx'
import { MonsterPicker } from './dialogs.tsx'
import { Modal, PlayerChoice } from './parts.tsx'
import { useTable } from './useGame.ts'

type Close = { onClose: () => void }

const NOW: Record<Phase, string> = {
  inicio: 'vai abrir uma Porta',
  porta: 'não achou monstro atrás da Porta',
  combate: 'está em combate',
  saque: 'ainda pode Saquear a Sala',
  caridade: 'está terminando o turno',
}

/** De quem é a vez e o que dá para fazer agora. No celular, só quem joga vê os botões. */
export function TurnBox({ me, onFight }: { me?: string; onFight?: () => void }) {
  const { state, act } = useTable()
  const [dialog, setDialog] = useState<'monster' | 'curse' | 'fix' | null>(null)
  const t = state.turn
  const p = state.players.find((x) => x.id === t?.playerId)
  if (!t || !p) return null
  if (me && me !== p.id)
    return (
      <p className="turn waiting">
        <strong>Vez de {p.name}</strong>, que {NOW[t.phase]}.
      </p>
    )
  const step = (s: 'porta' | 'saquear' | 'passar') => act({ type: 'turn.step', step: s })
  const next = nextPlayer(state)
  const pass = (
    <button type="button" className={t.phase === 'caridade' ? 'primary' : undefined} onClick={() => step('passar')}>
      Passar a vez{next !== p && ` para ${next.name}`}
    </button>
  )
  const back = state.players.filter((x) => x !== p && !alive(x))
  return (
    <section className="turn">
      <header>
        <h2 role="status">{me ? 'Sua vez' : `Vez de ${p.name}`}</h2>
        <button type="button" className="link" onClick={() => setDialog('fix')}>
          Corrigir a vez
        </button>
      </header>
      {t.phase === 'inicio' && (
        <>
          {p.died === 'volta' && <p className="alert">{p.name} morreu e recomeça agora: compre 4 cartas de cada baralho e ponha em jogo o que quiser.</p>}
          <p>Arrume as cartas, troque ou venda itens. Depois abra uma Porta. O que saiu?</p>
          <div className="row">
            <button type="button" className="primary" onClick={() => setDialog('monster')}>
              Monstro
            </button>
            <button type="button" className="primary" onClick={() => setDialog('curse')}>
              Maldição
            </button>
            <button type="button" className="primary" onClick={() => step('porta')}>
              Outra carta
            </button>
          </div>
        </>
      )}
      {t.phase === 'porta' && (
        <>
          <p>Não era monstro. Enfrente um monstro da sua mão ou compre mais 1 carta de Porta, sem mostrar.</p>
          <div className="row">
            <button type="button" className="primary" onClick={() => setDialog('monster')}>
              Procurar Encrenca
            </button>
            <button type="button" className="primary" onClick={() => step('saquear')}>
              Saquear a Sala
            </button>
          </div>
        </>
      )}
      {t.phase === 'saque' && (
        <>
          {t.due && <p className="alert">{t.due}</p>}
          <p>O combate passou para outra pessoa, então {p.name} ainda pode Saquear a Sala.</p>
          <div className="row">
            <button type="button" className="primary" onClick={() => step('saquear')}>
              Saquear a Sala
            </button>
            {pass}
          </div>
        </>
      )}
      {t.phase === 'caridade' && (
        <>
          {t.due && <p className="alert">{t.due}</p>}
          <p>{charity(state, p)}</p>
          {back.length > 0 && <p>{list(back.map((x) => x.name))} volta quando a vez passar, sem cartas na mão.</p>}
          <div className="row">
            {pass}
            {t.treasures > 0 && (
              <button type="button" className="link" onClick={() => setDialog('monster')}>
                Jogaram Cavalo de Troia
              </button>
            )}
          </div>
        </>
      )}
      {dialog === 'fix' && <TurnDialog onClose={() => setDialog(null)} />}
      {dialog === 'curse' && <CurseFromDoor player={p} onClose={() => setDialog(null)} />}
      {dialog === 'monster' && (
        <MonsterPicker
          fighter={p.id}
          title={{ inicio: 'Qual monstro estava atrás da Porta?', porta: 'Procurar Encrenca', caridade: 'Monstro do Cavalo de Troia' }[t.phase as string]}
          onClose={() => {
            setDialog(null)
            onFight?.()
          }}
        />
      )}
    </section>
  )
}

/** Começa a marcar os turnos ou acerta quem joga, em que parte do turno e a ordem da mesa. */
export function TurnDialog({ onClose }: Close) {
  const { state, act } = useTable()
  const t = state.turn
  const [who, setWho] = useState(t?.playerId ?? null)
  const [phase, setPhase] = useState<Phase>(t && t.phase !== 'combate' ? t.phase : 'inicio')
  const [order, setOrder] = useState(() => state.players.map((p) => p.id))
  const send = async (action: Parameters<typeof act>[0]) => {
    if ((await act(action)).ok) onClose()
  }
  const up = (i: number) => setOrder((o) => o.with(i - 1, o[i]!).with(i, o[i - 1]!))
  const phases: [Phase, string][] = [
    ['inicio', 'Abrir uma Porta'],
    ['porta', 'Depois da Porta'],
    ['caridade', 'Caridade'],
  ]
  return (
    <Modal
      title={t ? 'Corrigir a vez' : 'Começar os turnos'}
      onClose={onClose}
      onSubmit={() => who && send({ type: 'turn.set', playerId: who, phase, order })}
      actions={
        <button type="submit" className="primary" disabled={!who}>
          {t ? 'Salvar' : 'Começar'}
        </button>
      }
    >
      <PlayerChoice legend={t ? 'De quem é a vez?' : 'Quem começa?'} players={state.players} value={who} onChange={setWho} />
      {t && (
        <fieldset className="choices">
          <legend>Parte do turno</legend>
          {phases.map(([k, name]) => (
            <label key={k}>
              <input type="radio" name="phase" checked={phase === k} onChange={() => setPhase(k)} />
              <span>{name}</span>
            </label>
          ))}
        </fieldset>
      )}
      {order.length > 2 && (
        <div className="field">
          <span className="field-label">Ordem da mesa, cada um à esquerda do anterior</span>
          <ol className="seats">
            {order.map((id, i) => {
              const name = state.players.find((p) => p.id === id)?.name
              return (
                <li key={id}>
                  <span>{name}</span>
                  <button type="button" disabled={i === 0} onClick={() => up(i)} aria-label={`Subir ${name}`}>
                    Subir
                  </button>
                </li>
              )
            })}
          </ol>
        </div>
      )}
      {t && (
        <button type="button" className="danger" onClick={() => send({ type: 'turn.stop' })}>
          Parar de marcar os turnos
        </button>
      )}
    </Modal>
  )
}
