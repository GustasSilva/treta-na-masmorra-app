import { useEffect, useState } from 'react'
import { equipment, type Player, signed, strength } from '../shared/game.ts'
import type { SessionInfo } from '../shared/protocol.ts'
import { about, CatalogDialog, HandDialog } from './cards.tsx'
import { Combat } from './Combat.tsx'
import { HistoryDialog, MonsterPicker, NewGameDialog, PlayerDialog } from './dialogs.tsx'
import { cssVars, History, Modal, Notice, Stairs, Standee, Stepper, UndoButton } from './parts.tsx'
import { TurnBox, TurnDialog } from './turn.tsx'
import { TableContext, useGame, useTable } from './useGame.ts'

export function Panel({ session }: { session: SessionInfo }) {
  const { table, notice } = useGame(session.code, 'Painel')
  useAwakeScreen()
  if (!table) return null
  return (
    <TableContext value={table}>
      <Board session={session} />
      <Notice notice={notice} online={table.online} />
    </TableContext>
  )
}

/** Impede o notebook de apagar a tela no meio da partida. Só funciona em localhost ou HTTPS. */
function useAwakeScreen() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined
    const hold = async () => {
      if (document.visibilityState !== 'visible') return
      lock = await navigator.wakeLock?.request('screen').catch(() => undefined)
    }
    void hold()
    document.addEventListener('visibilitychange', hold)
    return () => {
      document.removeEventListener('visibilitychange', hold)
      void lock?.release()
    }
  }, [])
}

const list = new Intl.ListFormat('pt-BR', { type: 'conjunction' })

function headline(players: Player[], goal: number) {
  const top = Math.max(...players.map((p) => p.level))
  const ahead = players.filter((p) => p.level === top)
  const names = list.format(ahead.map((p) => p.name))
  if (top >= goal) return `${names} ${ahead.length > 1 ? 'chegaram' : 'chegou'} ao nível ${goal}!`
  if (ahead.length === players.length) return players.length > 1 ? `Todo mundo no nível ${top}` : `${names} no nível ${top}`
  return ahead.length > 2 ? `Empate na frente, no nível ${top}` : `${names} na frente, no nível ${top}`
}

function Board({ session }: { session: SessionInfo }) {
  const { state } = useTable()
  const [dialog, setDialog] = useState<'add' | 'fight' | 'turns' | 'invite' | 'new' | 'history' | 'cards' | { sheet: string } | { edit: Player } | null>(null)
  const close = () => setDialog(null)
  const empty = state.players.length === 0
  const won = state.players.some((p) => p.level >= state.goal)
  const sheet = dialog && typeof dialog === 'object' && 'sheet' in dialog ? state.players.find((p) => p.id === dialog.sheet) : null

  return (
    <div className="panel">
      <header className="bar">
        <h1>Treta na Masmorra</h1>
        <nav>
          <span className="narrow">
            <UndoButton detail />
            <button type="button" onClick={() => setDialog('history')}>
              Histórico
            </button>
          </span>
          <button type="button" onClick={() => setDialog('cards')}>
            Cartas
          </button>
          {!empty && (
            <button type="button" onClick={() => setDialog('invite')}>
              Convidar
            </button>
          )}
          <button type="button" onClick={() => setDialog('add')}>
            Adicionar jogador
          </button>
          <button type="button" onClick={() => setDialog('new')}>
            Nova partida
          </button>
        </nav>
      </header>

      {state.combat ? (
        <Combat />
      ) : (
        <main className="climb">
          {empty ? (
            <Invite session={session} />
          ) : (
            <div className="headline">
              {state.turn && !won ? (
                <TurnBox />
              ) : (
                <>
                  <h2 role="status">{headline(state.players, state.goal)}</h2>
                  <div className="row">
                    <button type="button" className="primary large" onClick={() => setDialog('fight')}>
                      Começar combate
                    </button>
                    {!won && state.players.length > 1 && (
                      <button type="button" onClick={() => setDialog('turns')}>
                        Marcar os turnos
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
          <Stairs />
        </main>
      )}

      <aside className="rail" aria-label="Histórico">
        <div>
          <header>
            <h2>Histórico</h2>
            <UndoButton />
          </header>
          <History />
        </div>
      </aside>

      {!empty && (
        <ul className="dock" style={cssVars({ '--players': state.players.length })}>
          {state.players.map((p) => (
            <PlayerCard key={p.id} player={p} onOpen={() => setDialog({ sheet: p.id })} />
          ))}
        </ul>
      )}

      {dialog === 'add' && <PlayerDialog onClose={close} />}
      {dialog === 'fight' && <MonsterPicker fighter={state.turn?.playerId} onClose={close} />}
      {dialog === 'turns' && <TurnDialog onClose={close} />}
      {dialog === 'new' && <NewGameDialog onClose={close} />}
      {dialog === 'history' && <HistoryDialog onClose={close} />}
      {dialog === 'invite' && (
        <Modal title="Entrar pelo celular" onClose={close}>
          <Invite session={session} />
        </Modal>
      )}
      {dialog === 'cards' && <CatalogDialog onClose={close} />}
      {sheet && <HandDialog player={sheet} onEdit={() => setDialog({ edit: sheet })} onClose={close} />}
      {dialog && typeof dialog === 'object' && 'edit' in dialog && <PlayerDialog player={dialog.edit} onClose={close} />}
    </div>
  )
}

function PlayerCard({ player: p, onOpen }: { player: Player; onOpen: () => void }) {
  const { state, act } = useTable()
  return (
    <li className="paper" data-turn={state.turn?.playerId === p.id || undefined} style={cssVars({ '--base': p.color })}>
      <button type="button" className="who-is" onClick={onOpen} aria-label={`Abrir ficha de ${p.name}`}>
        <Standee player={p} />
        <span>
          <strong>{p.name}</strong>
          <small title={about(p)}>{about(p) || 'Abrir ficha'}</small>
        </span>
        <output>
          <b>{strength(p)}</b>
          <small>Força</small>
        </output>
      </button>
      {p.cards.length > 0 && (
        <button type="button" className="spread" onClick={onOpen} aria-label={`Cartas de ${p.name}`}>
          {p.cards.map((x) => (
            <img key={x.card} src={`/cards/${x.card}.webp`} alt="" />
          ))}
        </button>
      )}
      <div className="stats">
        <Stepper label="Nível" value={p.level} min={1} max={state.goal} onChange={(delta) => act({ type: 'player.level', id: p.id, delta })} />
        <Stepper
          label="Equipamento"
          value={equipment(p)}
          min={-20}
          max={99}
          format={signed}
          onChange={(delta) => act({ type: 'player.gear', id: p.id, delta })}
        />
      </div>
    </li>
  )
}

function Invite({ session }: { session: SessionInfo }) {
  const [pick, setPick] = useState(0)
  const link = session.links[pick]
  if (!link) return <p>O notebook está sem rede. Conecte-o ao mesmo Wi-Fi dos celulares e recarregue a página.</p>
  return (
    <div className="invite">
      <img src={`data:image/svg+xml;utf8,${encodeURIComponent(link.qr)}`} alt={`QR code para ${link.url}`} />
      <div>
        <h2>Aponte a câmera do celular</h2>
        <p>O celular precisa estar na mesma rede deste computador. Sem câmera, digite o endereço:</p>
        <code>{link.url}</code>
        {session.links.length > 1 && (
          <label className="field">
            Não abriu? Tente outra rede
            <select value={pick} onChange={(e) => setPick(Number(e.target.value))}>
              {session.links.map((l, i) => (
                <option key={l.url} value={i}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    </div>
  )
}
