import { type Card, FIGURES, findCard, MONSTERS, shortName } from './cards.ts'
import { exits, type Gone, noLoot, prize, running } from './exits.ts'
import { type Escape, escapeKey, fleeing, goesAlong, type Hit, isItem, lostInDeath, payable, sale, stealNeed, victims } from './losses.ts'
import { autos, fightersOf, limitFor, list, powers, readSheet, rewards, type Sex, tieBreaker, tryCard, type Use } from './rules.ts'
import { alive, newTurn, nextPlayer, type Phase, PHASES, type Turn } from './turn.ts'

// Estado da partida e as ações que o mudam. O que depende de raça, classe e sexo
// é calculado em rules.ts; o resto dos efeitos é texto para a mesa decidir.

export const COLORS = ['#c8321f', '#e08a00', '#1b7f4b', '#6b3fa0', '#0b7285', '#b0307a', '#5c4a1f', '#2b2f3a'] as const

export const PARTY = 'party'
export const MAX_PLAYERS = 8

export interface Player {
  id: string
  name: string
  /** Id do desenho que representa a pessoa. */
  figure: string
  color: string
  sex: Sex | null
  level: number
  /** Bônus somado à mão, além das cartas na mesa. */
  gear: number
  cards: PlayedCard[]
  note: string
  /** agora: fora do jogo até a vez passar. volta: compra 4 cartas de cada baralho quando for a sua vez. */
  died: 'agora' | 'volta' | null
  changedSex: boolean
}

export interface PlayedCard {
  card: string
  use: Use
}

export interface Monster {
  id: string
  /** Id do desenho, ou null para um monstro fora da lista. */
  art: string | null
  name: string
  level: number
  effect: string
  /** Níveis e tesouros que a carta promete. Servem de sugestão no fim do combate. */
  reward: number
  treasures: number
}

export interface Bonus {
  id: string
  /** PARTY ou o id de um monstro. */
  target: string
  label: string
  value: number
  card: string | null
  /** Tesouros a mais ou a menos se o monstro for derrotado. */
  treasures: number | 'none'
  /** Poder de classe que gerou o bônus. */
  power: string | null
}

export interface Combat {
  playerId: string
  helperId: string | null
  /** null: vale a regra do Guerreiro. */
  winsTies: boolean | null
  monsters: Monster[]
  bonuses: Bonus[]
  /** Regras automáticas que a mesa mandou ignorar neste combate. */
  ignored: string[]
  /** Fuga de cada pessoa contra cada monstro. */
  flee: Record<string, Escape>
  /** Monstros que já saíram e o que deixaram para quem vencer o resto. */
  out: Gone[]
  /** Parte do turno para onde voltar se o combate for cancelado. */
  from: Phase
}

export interface GameState {
  goal: number
  players: Player[]
  combat: Combat | null
  /** null: a mesa não está marcando os turnos. */
  turn: Turn | null
}

export type MonsterInput = Omit<Monster, 'id'>
export type Outcome = 'win' | 'lose' | 'cancel'

export type Action =
  | { type: 'player.add'; name: string; figure: string; color: string; sex: Sex | null }
  | { type: 'player.edit'; id: string; name: string; figure: string; color: string; sex: Sex | null; note: string }
  | { type: 'player.sex'; id: string; sex: Sex }
  | { type: 'player.remove'; id: string }
  | { type: 'player.level'; id: string; delta: number }
  | { type: 'player.gear'; id: string; delta: number }
  | { type: 'card.play'; playerId: string; card: string; use: Use; swap?: boolean }
  | { type: 'card.discard'; playerId: string; card: string }
  | { type: 'card.level'; playerId: string; card: string; victim?: string }
  | { type: 'steal'; playerId: string; card: string; paid: string | null; roll: number }
  | { type: 'sell'; playerId: string; cards: string[]; extra: number; double: string | null }
  | { type: 'curse'; playerId: string; card: string; hits: Hit[]; dodge?: boolean; door?: boolean }
  | { type: 'flee.roll'; playerId: string; monsterId: string; roll: number | null; boost?: number }
  | { type: 'flee.suffer'; monsterId: string; hit: Hit }
  | { type: 'power'; key: string; cards: number }
  | { type: 'combat.start'; playerId: string; monster: MonsterInput }
  | { type: 'combat.helper'; playerId: string | null }
  | { type: 'combat.ties'; on: boolean }
  | { type: 'combat.end'; outcome: Outcome; levels: { playerId: string; delta: number }[] }
  | { type: 'monster.add'; monster: MonsterInput }
  | { type: 'monster.edit'; id: string; monster: MonsterInput }
  | { type: 'monster.remove'; id: string }
  | { type: 'monster.leave'; id: string; way: string; paid?: string | null }
  | { type: 'monster.swap'; id: string; card: string; monster: MonsterInput }
  | { type: 'combat.transfer'; playerId: string; card: string }
  | { type: 'turn.set'; playerId: string; phase: Phase; order?: string[] }
  | { type: 'turn.step'; step: 'porta' | 'saquear' | 'passar' }
  | { type: 'turn.stop' }
  | { type: 'rule.ignore'; id: string }
  | { type: 'bonus.add'; target: string; label: string; value: number }
  | { type: 'bonus.card'; target: string; card: string }
  | { type: 'bonus.remove'; id: string }

/** Erro com mensagem pronta para mostrar a quem está jogando. */
export class GameError extends Error {}

export interface Change {
  state: GameState
  label: string
  createdId?: string
}

export function newGame(goal = 10, players: Player[] = []): GameState {
  return { goal, players: players.map((p) => ({ ...p, level: 1, gear: 0, cards: [], note: '', died: null, changedSex: false })), combat: null, turn: null }
}

/** Completa partidas salvas por versões anteriores. */
export function upgrade(state: GameState): GameState {
  state.players.forEach((p, i) => {
    p.figure ??= FIGURES[i % FIGURES.length]!.id
    p.sex ??= null
    p.died ??= null
    p.changedSex ??= false
    p.cards = (p.cards ?? []).map((c) => ({ card: c.card, use: c.use ?? 'auto' }))
  })
  state.turn ??= null
  if (state.combat) {
    state.combat.ignored ??= []
    state.combat.out ??= []
    state.combat.from ??= 'inicio'
    state.combat.flee ??= {}
    state.combat.winsTies ||= null
  }
  state.combat?.monsters.forEach((m) => (m.art ??= null))
  state.combat?.bonuses.forEach((b) => {
    b.card ??= null
    b.treasures ??= 0
    b.power ??= null
  })
  return state
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)

export const signed = (n: number) => (n > 0 ? `+${n}` : String(n))
export const equipment = (p: Player) => readSheet(p).equipment
export const strength = (p: Player) => p.level + equipment(p)
export const flee = (p: Player) => readSheet(p).flee

/** Bônus somados à mão, cartas usadas e regras automáticas para um alvo. */
const bonusesFor = (state: GameState, target: string) =>
  sum([...state.combat!.bonuses, ...autos(state)].filter((b) => b.target === target).map((b) => b.value))

export const monsterTotal = (state: GameState, m: Monster) => m.level + bonusesFor(state, m.id)

export const treasuresText = (n: number) => `${n} ${n === 1 ? 'Tesouro' : 'Tesouros'}`

/** Tesouros prometidos pelas cartas: para quem luta e para cada pessoa da mesa. Quem reduz (Bebê) deixa pelo menos 1. */
export function monsterLoot(state: GameState, m: Monster): { own: number; each: number } {
  const c = state.combat!
  const card = findCard(m.art)
  const extras = c.bonuses.filter((b) => b.target === m.id).map((b) => b.treasures)
  if (extras.includes('none')) return { own: 0, each: 0 }
  const team = fightersOf(state, c).map((p) => readSheet(p).traits)
  const liked = sum(Object.entries(card?.lootFor ?? {}).map(([who, n]) => n * team.filter((t) => t.has(who)).length))
  const printed = card?.lootForAll ? 0 : m.treasures
  return { own: Math.max(Math.min(1, printed), printed + sum(extras as number[])) + liked, each: card?.lootForAll ? m.treasures : 0 }
}
export function loot(state: GameState) {
  const all = state.combat!.monsters.map((m) => monsterLoot(state, m))
  return { own: sum(all.map((x) => x.own)), each: sum(all.map((x) => x.each)) }
}

/** Valores que a carta pode ter: o normal e o de quem se encaixa nela (ex.: +3 para Elfos). */
export const cardValues = (c: Card) => [...new Set([c.bonus, ...Object.values(c.bonusFor)])]

export function totals(state: GameState) {
  const c = state.combat
  if (!c) return null
  const fighters = state.players.filter((p) => p.id === c.playerId || p.id === c.helperId)
  const party = sum(fighters.map(strength)) + bonusesFor(state, PARTY)
  const monsters = sum(c.monsters.map((m) => monsterTotal(state, m)))
  const ties = c.winsTies ?? !!tieBreaker(state)
  const diff = party - monsters
  const winning = diff > 0 || (diff === 0 && ties)
  return { party, monsters, diff, winning, ties, missing: winning ? 0 : -diff + (ties ? 0 : 1) }
}

// --- validação: as ações chegam pela rede, então nada é presumido ---

function text(v: unknown, max: number, what: string, required = false): string {
  if (typeof v !== 'string') throw new GameError(`${what}: texto inválido.`)
  const t = v.replace(/\s+/g, ' ').trim().slice(0, max)
  if (required && !t) throw new GameError(`Preencha: ${what.toLowerCase()}.`)
  return t
}

function int(v: unknown, min: number, max: number, what: string): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max)
    throw new GameError(`${what}: use um número inteiro entre ${min} e ${max}.`)
  return v
}

function color(v: unknown): string {
  if (!(COLORS as readonly unknown[]).includes(v)) throw new GameError('Escolha uma das cores da lista.')
  return v as string
}

function figure(v: unknown): string {
  if (!FIGURES.some((f) => f.id === v)) throw new GameError('Escolha uma das figuras da lista.')
  return v as string
}

function sex(v: unknown): Sex | null {
  if (v !== null && v !== undefined && v !== 'Homem' && v !== 'Mulher') throw new GameError('Escolha homem ou mulher.')
  return v ?? null
}

function monsterInput(v: unknown): MonsterInput {
  const m = (v ?? {}) as Record<string, unknown>
  const art = m.art ?? null
  if (art !== null && !MONSTERS.some((c) => c.id === art)) throw new GameError('Esse desenho não existe.')
  return {
    art: art as string | null,
    name: text(m.name, 60, 'Nome do monstro') || 'Monstro',
    level: int(m.level, 0, 99, 'Nível do monstro'),
    effect: text(m.effect, 400, 'Efeito'),
    reward: int(m.reward, 0, 9, 'Níveis ganhos'),
    treasures: int(m.treasures, 0, 20, 'Tesouros'),
  }
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

/** Aplica uma ação. Devolve null quando ela não muda nada (ex.: baixar do nível 1). */
export function apply(prev: GameState, action: Action, newId: () => string): Change | null {
  const state = structuredClone(prev)
  const player = (id: unknown) => {
    const p = state.players.find((x) => x.id === id)
    if (!p) throw new GameError('Esse jogador não está mais na partida.')
    return p
  }
  const combat = () => {
    if (!state.combat) throw new GameError('O combate já foi encerrado.')
    return state.combat
  }
  const monster = (id: unknown) => {
    const m = combat().monsters.find((x) => x.id === id)
    if (!m) throw new GameError('Esse monstro não está mais no combate.')
    return m
  }
  const card = (id: unknown) => {
    const c = findCard(id)
    if (!c) throw new GameError('Essa carta não existe na lista.')
    return c
  }
  const holder = (id: string) => state.players.find((p) => p.cards.some((c) => c.card === id))
  const drop = (id: string) => {
    for (const p of state.players) p.cards = p.cards.filter((c) => c.card !== id)
  }
  /** Tira da pessoa o que ela confirmou ter perdido e diz o que mudou. */
  const suffer = (hit: Hit, swap = false): string => {
    const p = player(hit?.playerId)
    const lost = int(hit.levels, 0, 99, 'Níveis perdidos')
    if (!Array.isArray(hit.cards) || typeof hit.death !== 'boolean') throw new GameError('Perda inválida.')
    const ids = hit.death ? lostInDeath(p).map((c) => c.id) : [...new Set(hit.cards)]
    const cards = [...ids.map(card), ...(hit.death ? [] : goesAlong(p, ids, swap))]
    for (const c of cards) if (holder(c.id) !== p) throw new GameError(`${c.name} não está mais com ${p.name}.`)
    for (const c of cards) drop(c.id)
    const before = p.level
    p.level = Math.max(1, before - lost)
    if (hit.death) {
      p.gear = 0
      if (state.turn) p.died = 'agora'
      // Fora de um combate, a morte de quem joga encerra o turno.
      if (state.turn?.playerId === p.id && !state.combat) Object.assign(state.turn, { phase: 'caridade', due: '', treasures: 0 })
    }
    const parts = [
      hit.death && 'morreu',
      p.level !== before && `foi do nível ${before} para o ${p.level}`,
      cards.length > 0 && `perdeu ${list(cards.map((c) => c.name))}`,
    ].filter((x) => typeof x === 'string')
    return `${p.name} ${parts.join(' e ') || 'não perdeu nada'}`
  }
  /** Quem luta e o monstro de quem está fugindo. */
  const runner = (playerId: unknown, monsterId: unknown) => {
    const m = monster(monsterId)
    const row = fleeing(state).find((r) => r.m.id === m.id && r.p.id === playerId)
    if (!row) throw new GameError('Só quem está no combate precisa fugir.')
    if (row.status === 'dead') throw new GameError(`${row.p.name} já morreu e não precisa mais fugir.`)
    if (row.entry?.hit != null) throw new GameError(`A fuga de ${row.p.name} já foi resolvida. Use o Desfazer para mudar.`)
    return row
  }
  const present = (p: Player) => {
    if (!alive(p)) throw new GameError(`${p.name} morreu e só volta quando a vez passar.`)
  }
  /** Quem morreu volta quando outra pessoa começa a jogar. */
  const rise = () => {
    for (const x of state.players) if (x.died === 'agora') x.died = 'volta'
  }
  /** Sobe a pessoa e conta a mudança, se houve. */
  const raise = (p: Player, delta: number): string[] => {
    const level = clamp(p.level + delta, 1, state.goal)
    const told = level === p.level ? [] : [`${p.name} ${p.level} para ${level}`]
    p.level = level
    return told
  }
  /** Tira as Maldições de "próximo combate" de quem lutou, menos as que a mesa mandou ignorar. */
  const expire = (p: Player): string[] => {
    const over = p.cards.map((x) => findCard(x.card)!).filter((x) => x?.lasts === 'combate' && !combat().ignored.includes(`${p.id}:${x.id}`))
    for (const x of over) drop(x.id)
    return over.length ? [`${list(over.map(shortName))} (${p.name})`] : []
  }
  /** Fecha o combate: o que comprar, as Maldições que acabam aqui e a parte seguinte do turno. */
  const finish = (won: boolean, told: string[]): string => {
    const c = combat()
    const team = fightersOf(state, c)
    // Quem passou o combate adiante recebe agora os níveis do que já tinha matado.
    for (const g of c.out) if (g.playerId !== c.playerId && g.levels) told.push(...raise(player(g.playerId), g.levels))
    const { text, treasures } = prize(state, won)
    const ended = team.flatMap(expire)
    const turn = state.turn
    if (turn) {
      // No Cavalo de Troia, o Tesouro do combate anterior continua a comprar.
      Object.assign(turn, { phase: turn.playerId === c.playerId ? 'caridade' : 'saque', due: `${turn.due} ${text}`.trim(), treasures })
    }
    state.combat = null
    return (told.length ? `. Níveis: ${told.join(', ')}` : '') + (text ? `. ${text.replace(/\.$/, '')}` : '') + (ended.length ? `. Acabou: ${ended.join(', ')}` : '')
  }
  /** Tira os monstros da mesa com tudo que estava neles. */
  const clear = (gone: Monster[]) => {
    const c = combat()
    const ids = gone.map((m) => m.id)
    c.monsters = c.monsters.filter((m) => !ids.includes(m.id))
    c.bonuses = c.bonuses.filter((b) => !ids.includes(b.target))
    for (const key of Object.keys(c.flee)) if (ids.some((id) => key.startsWith(`${id}:`))) delete c.flee[key]
  }
  const uniqueName = (name: string, except?: string) => {
    if (state.players.some((p) => p.id !== except && p.name.toLowerCase() === name.toLowerCase()))
      throw new GameError(`Já existe alguém chamado ${name} na partida.`)
    return name
  }

  switch (action.type) {
    case 'player.add': {
      if (state.players.length >= MAX_PLAYERS) throw new GameError(`A mesa aceita até ${MAX_PLAYERS} jogadores.`)
      const name = uniqueName(text(action.name, 16, 'Nome', true))
      const p: Player = {
        id: newId(),
        name,
        figure: figure(action.figure),
        color: color(action.color),
        sex: sex(action.sex),
        level: 1,
        gear: 0,
        cards: [],
        note: '',
        died: null,
        changedSex: false,
      }
      state.players.push(p)
      return { state, label: `${name} entrou na partida`, createdId: p.id }
    }
    case 'player.edit': {
      const p = player(action.id)
      const next = {
        name: uniqueName(text(action.name, 16, 'Nome', true), p.id),
        figure: figure(action.figure),
        color: color(action.color),
        sex: sex(action.sex),
        note: text(action.note, 120, 'Anotação'),
      }
      if ((Object.keys(next) as (keyof typeof next)[]).every((k) => next[k] === p[k])) return null
      const label =
        next.name !== p.name
          ? `${p.name} agora se chama ${next.name}`
          : next.note !== p.note
            ? `${p.name} anotou: ${next.note || 'nada'}`
            : next.sex !== p.sex
              ? `${p.name}: personagem ${next.sex?.toLowerCase() ?? 'sem sexo definido'}`
              : `${p.name} trocou de figura`
      Object.assign(p, next)
      return { state, label }
    }
    case 'player.sex': {
      const p = player(action.id)
      const next = sex(action.sex)
      if (next === p.sex) return null
      p.sex = next
      return { state, label: `${p.name}: personagem ${next?.toLowerCase()}` }
    }
    case 'player.remove': {
      const p = player(action.id)
      const c = state.combat
      if (c?.playerId === p.id) throw new GameError(`${p.name} está em combate. Encerre o combate antes de remover.`)
      if (c && (state.turn?.playerId === p.id || c.out.some((g) => g.playerId === p.id))) throw new GameError(`${p.name} ainda depende deste combate. Encerre o combate antes de remover.`)
      if (c?.helperId === p.id) c.helperId = null
      if (state.turn?.playerId === p.id) {
        const to = nextPlayer(state)
        state.turn = to === p ? null : newTurn(to.id)
        rise()
      }
      state.players = state.players.filter((x) => x.id !== p.id)
      return { state, label: `${p.name} saiu da partida` }
    }
    case 'player.level': {
      const p = player(action.id)
      const level = clamp(p.level + int(action.delta, -99, 99, 'Nível'), 1, state.goal)
      if (level === p.level) return null
      const label = `${p.name} ${level > p.level ? 'subiu' : 'caiu'} do nível ${p.level} para o ${level}`
      p.level = level
      return { state, label }
    }
    case 'player.gear': {
      const p = player(action.id)
      const before = equipment(p)
      const after = clamp(before + int(action.delta, -99, 99, 'Equipamento'), -20, 99)
      if (after === before) return null
      p.gear += after - before
      return { state, label: `Equipamento de ${p.name}: ${signed(before)} para ${signed(after)}` }
    }
    case 'card.play': {
      const p = player(action.playerId)
      const c = card(action.card)
      if (c.kind === 'monstro' || c.kind === 'ampliador') throw new GameError(`${c.name} é usada no combate, não fica com um jogador.`)
      if (!['auto', 'forced', 'off'].includes(action.use)) throw new GameError('Jeito de usar a carta inválido.')
      const from = holder(c.id)
      const mine = from === p ? p.cards.find((x) => x.card === c.id)! : null
      const out: string[] = []
      if (!mine && (c.kind === 'raca' || c.kind === 'classe')) {
        const same = p.cards.map((x) => findCard(x.card)!).filter((x) => x.kind === c.kind)
        if (same.some((x) => x.name === c.name)) throw new GameError(`${p.name} já tem a carta ${c.name}.`)
        // Sem Mestiço ou Super Munchkin, a carta nova toma o lugar da antiga.
        for (const old of same.slice(0, Math.max(0, same.length + 1 - limitFor(p, c.kind)))) {
          drop(old.id)
          out.push(old.name)
        }
      }
      if (action.swap === true) {
        const off = tryCard(p, c).blockers.map((x) => x.id)
        for (const x of p.cards) if (off.includes(x.card)) x.use = 'off'
      }
      if (mine) {
        if (mine.use === action.use && !action.swap) throw new GameError(`${c.name} já está com ${p.name}.`)
        mine.use = action.use
        // Quem volta a ser usado cede a vez a quem já estava em uso.
        if (action.use === 'auto') p.cards = [...p.cards.filter((x) => x !== mine), mine]
      } else {
        present(p)
        drop(c.id)
        p.cards.push({ card: c.id, use: action.use })
        if (from && state.turn?.playerId === p.id) state.turn.traded.push(c.id)
      }
      const line = readSheet(p).lines.find((l) => l.card.id === c.id)!
      const how = line.counts ? (line.value ? ` (${signed(line.value)})` : '') : ', sem usar'
      if (mine) return { state, label: line.counts ? `${p.name} passou a usar ${c.name}${how}` : `${p.name} deixou de usar ${c.name}` }
      if (out.length) return { state, label: `${p.name} trocou ${out.join(' e ')} por ${c.name}` }
      return { state, label: `${from ? `${p.name} pegou ${c.name} de ${from.name}` : `${p.name} pôs ${c.name} na mesa`}${how}` }
    }
    case 'card.discard': {
      const p = player(action.playerId)
      const c = card(action.card)
      if (holder(c.id) !== p) throw new GameError(`${c.name} não está mais com ${p.name}.`)
      drop(c.id)
      return { state, label: `${p.name} descartou ${c.name}` }
    }
    case 'card.level': {
      const p = player(action.playerId)
      const c = card(action.card)
      if (!c.levels) throw new GameError(`${c.name} não é uma carta de subir de nível.`)
      const level = p.level + c.levels
      if (level >= state.goal) throw new GameError(`O nível ${state.goal} só se ganha matando um monstro.`)
      present(p)
      if (c.stealsLevel) {
        const v = player(action.victim)
        if (v === p) throw new GameError('Escolha outra pessoa para perder o nível.')
        if (v.level === 1) throw new GameError(`${v.name} está no nível 1 e não tem o que perder.`)
        v.level -= 1
        p.level = level
        drop(c.id)
        return { state, label: `${p.name} roubou 1 nível de ${v.name}: ${p.name} foi para o ${level} e ${v.name} para o ${v.level}` }
      }
      p.level = level
      drop(c.id)
      return { state, label: `${p.name} usou ${c.name} e subiu para o nível ${level}` }
    }
    case 'steal': {
      const p = player(action.playerId)
      const c = card(action.card)
      present(p)
      if (!readSheet(p).classes.includes('Ladrão')) throw new GameError('Só Ladrão pode roubar itens.')
      if (state.combat && fightersOf(state, state.combat).includes(p)) throw new GameError(`${p.name} está em combate e não pode roubar.`)
      const victim = victims(state, p).find((v) => v.p === holder(c.id))
      if (!victim) throw new GameError(`${c.name} não está mais com outra pessoa.`)
      if (victim.why) throw new GameError(victim.why)
      if (!victim.items.includes(c)) throw new GameError('Só dá para roubar um item Pequeno.')
      const roll = int(action.roll, 1, 6, 'Dado')
      if (action.paid !== null && !payable(p, 'Ladrão').some((x) => x.id === action.paid)) throw new GameError('Essa carta não pode ser descartada para roubar.')
      const works = roll >= stealNeed(p)
      const along = works ? goesAlong(victim.p, [c.id]) : []
      if (action.paid !== null) suffer({ playerId: p.id, levels: 0, cards: [action.paid], death: false })
      const cost = action.paid ? ` (descartou ${card(action.paid).name})` : ''
      if (!works) {
        const fell = p.level > 1
        if (fell) p.level -= 1
        return { state, label: `${p.name} tirou ${roll} e não roubou ${c.name} de ${victim.p.name}${cost}: ${fell ? `foi para o nível ${p.level}` : 'continua no nível 1'}` }
      }
      drop(c.id)
      p.cards.push({ card: c.id, use: 'auto' })
      for (const x of along) {
        drop(x.id)
        // ...da Morte! acompanha o item roubado.
        if (x.enhances) p.cards.push({ card: x.id, use: 'auto' })
      }
      return { state, label: `${p.name} tirou ${roll} e roubou ${c.name} de ${victim.p.name}${cost}` }
    }
    case 'sell': {
      const p = player(action.playerId)
      const turn = state.turn
      if (state.combat) throw new GameError('Durante um combate não dá para vender itens.')
      present(p)
      if (turn && turn.playerId !== p.id) throw new GameError(`Só dá para vender itens no próprio turno, e a vez é de ${player(turn.playerId).name}.`)
      if (!Array.isArray(action.cards)) throw new GameError('Escolha o que vender.')
      const cards = [...new Set(action.cards)].map(card)
      for (const c of cards) {
        if (holder(c.id) !== p) throw new GameError(`${c.name} não está mais com ${p.name}.`)
        if (!isItem(c)) throw new GameError(`${c.name} não é um item, então não pode ser vendida.`)
        if (turn?.traded.includes(c.id)) throw new GameError(`${c.name} veio de uma troca neste turno: só pode ser vendida no próximo.`)
      }
      if (action.double !== null) {
        if (!readSheet(p).races.includes('Halfling')) throw new GameError('Só Halfling vende um item pelo dobro.')
        if (!cards.some((c) => c.id === action.double)) throw new GameError('O item pelo dobro precisa estar na venda.')
        if (turn?.doubled) throw new GameError(`${p.name} já vendeu um item pelo dobro neste turno.`)
      }
      if (p.level >= state.goal - 1) throw new GameError(`O nível ${state.goal} só se ganha matando um monstro.`)
      const { gold, levels } = sale(state, p, cards, int(action.extra, 0, 99999, 'Ouro da mão'), action.double)
      if (levels < 1) throw new GameError('A venda precisa somar pelo menos 1.000 de ouro.')
      for (const c of cards) drop(c.id)
      if (turn && action.double !== null) turn.doubled = true
      p.level += levels
      const what = [...cards.map((c) => c.name), ...(action.extra ? ['itens da mão'] : [])]
      return { state, label: `${p.name} vendeu ${list(what)} por ${gold.toLocaleString('pt-BR')} e subiu para o nível ${p.level}` }
    }
    case 'curse': {
      const p = player(action.playerId)
      const c = card(action.card)
      if (c.kind !== 'maldicao') throw new GameError(`${c.name} não é uma Maldição.`)
      if (holder(c.id)) throw new GameError(`${c.name} já está com ${holder(c.id)!.name}.`)
      // Saiu da Porta: não era monstro, então o turno segue.
      if (action.door === true && state.turn?.playerId === p.id && state.turn.phase === 'inicio') state.turn.phase = 'porta'
      if (action.dodge === true) {
        if (!readSheet(p).races.includes('Orc')) throw new GameError('Só Orc pode ignorar uma Maldição perdendo 1 nível.')
        if (p.level === 1) throw new GameError('No nível 1 o Orc não pode ignorar a Maldição.')
        p.level -= 1
        return { state, label: `${p.name} é Orc e ignorou ${c.name}: foi para o nível ${p.level}` }
      }
      if (!Array.isArray(action.hits) || action.hits.length > MAX_PLAYERS) throw new GameError('Perda inválida.')
      const told = action.hits.map((h) => suffer(h, c.loss.some((l) => l.troca)))
      if (c.lasts) p.cards.push({ card: c.id, use: 'auto' })
      if (c.flipsSex && p.sex) {
        p.sex = p.sex === 'Homem' ? 'Mulher' : 'Homem'
        p.changedSex = true
        told.unshift(`${p.name} agora é ${p.sex.toLowerCase()}`)
      }
      return { state, label: told.length ? `${c.name}: ${told.join('; ')}` : `${c.name} em ${p.name}` }
    }
    case 'flee.roll': {
      const { m, p, kind, need } = runner(action.playerId, action.monsterId)
      const boost = int(action.boost ?? 0, 0, 3, 'Cartas do Voo')
      if (boost && !readSheet(p).classes.includes('Mago')) throw new GameError('Só Mago usa o Voo.')
      const put = (escaped: boolean) => (combat().flee[escapeKey(m, p)] = { roll: action.roll, boost, escaped, hit: null, died: false })
      if (action.roll === null) {
        put(true)
        return { state, label: `${p.name} escapou de ${m.name} com uma carta` }
      }
      const roll = int(action.roll, 1, 6, 'Dado')
      if (kind !== 'roll') throw new GameError(kind === 'never' ? `De ${m.name} não dá para Fugir.` : `${p.name} não precisa do dado contra ${m.name}.`)
      const { escaped } = put(roll + boost >= need)
      const spell = boost ? `, descartou ${boost} ${boost === 1 ? 'carta' : 'cartas'} no Voo` : ''
      return { state, label: `${p.name} tirou ${roll} contra ${m.name}${spell} e ${escaped ? 'escapou' : 'não escapou'}` }
    }
    case 'flee.suffer': {
      const { m, p, status, entry } = runner(action.hit?.playerId, action.monsterId)
      if (status !== 'caught' && status !== 'cost') throw new GameError(`${m.name} não pegou ${p.name}.`)
      const told = suffer(action.hit)
      combat().flee[escapeKey(m, p)] = { roll: null, boost: 0, escaped: false, ...entry, hit: told, died: action.hit.death }
      return { state, label: `${m.name}: ${told}` }
    }
    case 'power': {
      const c = combat()
      const w = powers(state).find((x) => x.key === action.key)
      if (!w) throw new GameError('Esse poder não pode ser usado agora.')
      const cards = int(action.cards, 0, w.max, 'Cartas descartadas')
      const old = c.bonuses.find((b) => b.power === w.key)
      const value = cards * w.per
      if ((old?.value ?? 0) === value) return null
      c.bonuses = c.bonuses.filter((b) => b !== old)
      if (!cards) return { state, label: `${w.label}: cancelado` }
      c.bonuses.push({ id: newId(), target: PARTY, label: w.label, value, card: null, treasures: 0, power: w.key })
      return { state, label: `${w.label}: ${signed(value)} para o grupo (${cards} ${cards === 1 ? 'carta' : 'cartas'})` }
    }
    case 'combat.start': {
      if (state.combat) throw new GameError('Já existe um combate em andamento.')
      const p = player(action.playerId)
      const turn = state.turn
      if (turn && turn.playerId !== p.id) throw new GameError(`A vez é de ${player(turn.playerId).name}. Passe a vez antes de ${p.name} lutar.`)
      present(p)
      const m: Monster = { id: newId(), ...monsterInput(action.monster) }
      const from = turn?.phase ?? 'inicio'
      state.combat = { playerId: p.id, helperId: null, winsTies: null, monsters: [m], bonuses: [], ignored: [], flee: {}, out: [], from }
      if (turn) turn.phase = 'combate'
      const how = turn && from === 'inicio' ? 'abriu a Porta e ' : turn && from === 'porta' ? 'procurou encrenca e ' : ''
      return { state, label: `${p.name} ${how}enfrenta ${m.name} (nível ${m.level})`, createdId: m.id }
    }
    case 'combat.helper': {
      const c = combat()
      // Quem sai leva junto os poderes que usou, a punhalada que levou e a fuga que rolou.
      const leave = () => {
        const id = c.helperId
        c.helperId = null
        if (!id) return
        c.bonuses = c.bonuses.filter((b) => !b.power?.endsWith(`:${id}`))
        for (const key of Object.keys(c.flee)) if (key.endsWith(`:${id}`)) delete c.flee[key]
      }
      if (action.playerId === null) {
        if (!c.helperId) return null
        const old = player(c.helperId)
        leave()
        return { state, label: `${old.name} deixou de ajudar` }
      }
      const p = player(action.playerId)
      if (p.id === c.playerId) throw new GameError(`${p.name} já é quem está lutando.`)
      if (p.id === c.helperId) return null
      present(p)
      leave()
      c.helperId = p.id
      return { state, label: `${p.name} entrou para ajudar` }
    }
    case 'combat.ties': {
      const c = combat()
      if (typeof action.on !== 'boolean') throw new GameError('Opção de empate inválida.')
      if ((c.winsTies ?? !!tieBreaker(state)) === action.on) return null
      c.winsTies = action.on
      return { state, label: action.on ? 'O grupo passa a vencer empates' : 'O grupo deixa de vencer empates' }
    }
    case 'combat.end': {
      const c = combat()
      const ids = [c.playerId, c.helperId]
      const { outcome } = action
      if (!['win', 'lose', 'cancel'].includes(outcome) || !Array.isArray(action.levels)) throw new GameError('Resultado do combate inválido.')
      const names = c.monsters.map((m) => m.name).join(' e ')
      if (outcome === 'cancel') {
        if (state.turn) state.turn.phase = c.from
        state.combat = null
        return { state, label: `Combate com ${names} cancelado` }
      }
      const parts: string[] = []
      for (const l of action.levels) {
        if (!ids.includes(l?.playerId)) throw new GameError('Só quem lutou muda de nível no fim do combate.')
        parts.push(...raise(player(l.playerId), int(l.delta, -99, 99, 'Níveis')))
      }
      const what = outcome === 'win' ? 'Vitória contra' : running(state) ? 'Fim da fuga de' : 'Derrota para'
      return { state, label: `${what} ${names}${finish(outcome === 'win', parts)}` }
    }
    case 'combat.transfer': {
      const c = combat()
      const used = card(action.card)
      const p = player(action.playerId)
      const old = player(c.playerId)
      if (!used.transfers) throw new GameError(`${used.name} não passa o combate para outra pessoa.`)
      if (p === old) throw new GameError(`${p.name} já é quem está lutando.`)
      if (running(state)) throw new GameError('Só dava para passar o combate antes de começar a Fugir.')
      present(p)
      // Quem assume pede ajuda de novo. Saem os poderes e as punhaladas de quem lutava.
      // Para quem passou adiante, este combate já contou como o "próximo".
      if (noLoot(old)) for (const g of c.out) if (g.playerId === old.id) g.treasures = 0
      const ended = expire(old)
      c.playerId = p.id
      c.helperId = null
      c.winsTies = null
      c.bonuses = c.bonuses.filter((b) => !b.power)
      drop(used.id)
      return { state, label: `${used.name}: o combate passou de ${old.name} para ${p.name}${ended.length ? `. Acabou: ${ended.join(', ')}` : ''}` }
    }
    case 'monster.add': {
      const c = combat()
      if (c.monsters.length >= 6) throw new GameError('O combate aceita até 6 monstros.')
      const m: Monster = { id: newId(), ...monsterInput(action.monster) }
      c.monsters.push(m)
      return { state, label: `${m.name} (nível ${m.level}) entrou no combate`, createdId: m.id }
    }
    case 'monster.edit': {
      const m = monster(action.id)
      const next = monsterInput(action.monster)
      if ((Object.keys(next) as (keyof MonsterInput)[]).every((k) => next[k] === m[k])) return null
      const label =
        next.level !== m.level
          ? `${next.name}: nível ${m.level} para ${next.level}`
          : next.effect !== m.effect
            ? `Efeito de ${next.name}: ${next.effect || 'nenhum'}`
            : `${next.name} foi corrigido`
      Object.assign(m, next)
      return { state, label }
    }
    case 'monster.remove': {
      const c = combat()
      const m = monster(action.id)
      if (c.monsters.length === 1) throw new GameError('É o último monstro. Encerre o combate em vez de removê-lo.')
      clear([m])
      return { state, label: `${m.name} saiu do combate` }
    }
    case 'monster.leave': {
      const c = combat()
      const m = monster(action.id)
      const x = exits(state, m).find((e) => e.key === action.way)
      if (!x) throw new GameError(`Esse jeito de tirar ${m.name} não vale agora.`)
      if (x.blocked) throw new GameError(x.blocked)
      const paid = action.paid ?? null
      if (paid !== null && !x.pay?.some((k) => k.id === paid)) throw new GameError('Essa carta não serve para isso.')
      const gone = x.all ? [...c.monsters] : [m]
      const names = list(gone.map((g) => g.name))
      // Quem já começou a fugir perdeu o que os outros monstros tinham deixado.
      if (running(state)) c.out = c.out.filter((g) => g.playerId !== c.playerId)
      // Poção da Amizade: "Nenhum Tesouro é ganho" vale para o combate inteiro.
      if (x.all && x.card?.way?.tesouros === 'nenhum') for (const g of c.out) Object.assign(g, { treasures: 0, each: 0 })
      c.out.push({ name: names, playerId: c.playerId, treasures: x.treasures, each: x.each, levels: x.kills ? m.reward : 0, kills: x.kills ? 1 : 0 })
      if (paid !== null) suffer({ playerId: holder(paid)!.id, levels: 0, cards: [paid], death: false })
      if (x.card) drop(x.card.id)
      player(c.playerId).gear += x.gear
      clear(gone)
      const what = `${x.label}: ${names} ${x.kills ? 'morreu' : 'fora do combate'}`
      if (c.monsters.length) {
        const left = x.treasures + x.each
        return { state, label: `${what}${left ? ` e deixa ${treasuresText(left)} se o grupo vencer o resto` : ''}` }
      }
      const parts = Object.entries(rewards(state, 0).levels).flatMap(([id, n]) => raise(player(id), n))
      return { state, label: `${what}. O combate acabou${finish(true, parts)}` }
    }
    case 'monster.swap': {
      const c = combat()
      const m = monster(action.id)
      const used = card(action.card)
      if (!used.swaps) throw new GameError(`${used.name} não troca um monstro por outro.`)
      if (running(state)) throw new GameError('Só dava para trocar o monstro antes de começar a Fugir.')
      const next: Monster = { id: newId(), ...monsterInput(action.monster) }
      c.monsters.splice(c.monsters.indexOf(m), 0, next)
      clear([m])
      drop(used.id)
      return { state, label: `${used.name}: ${m.name} deu lugar a ${next.name} (nível ${next.level})`, createdId: next.id }
    }
    case 'turn.set': {
      if (state.combat) throw new GameError('Encerre o combate antes de mexer na vez.')
      const p = player(action.playerId)
      if (!Object.hasOwn(PHASES, action.phase) || action.phase === 'combate') throw new GameError('Escolha uma parte do turno.')
      const order = action.order ?? state.players.map((x) => x.id)
      if (!Array.isArray(order) || order.length !== state.players.length || new Set(order).size !== order.length) throw new GameError('A ordem precisa ter cada pessoa da mesa uma vez.')
      const seats = order.map(player)
      const moved = seats.some((x, i) => x !== state.players[i])
      const was = state.turn
      if (was?.playerId === p.id && was.phase === action.phase && !moved) return null
      state.players = seats
      // Mudar só a ordem da mesa não mexe no que falta comprar.
      const kept = was?.playerId === p.id ? { doubled: was.doubled, traded: was.traded } : {}
      if (was?.playerId !== p.id || was.phase !== action.phase) state.turn = { ...newTurn(p.id, action.phase), ...kept }
      if (was && was.playerId !== p.id) rise()
      if (!was) return { state, label: `Turnos: ${p.name} começa` }
      if (was.playerId === p.id && was.phase === action.phase) return { state, label: `Ordem da mesa: ${list(seats.map((x) => x.name))}` }
      return { state, label: `Vez corrigida: ${p.name}, ${PHASES[action.phase]}` }
    }
    case 'turn.step': {
      const t = state.turn
      if (!t) throw new GameError('A mesa não está marcando os turnos.')
      if (state.combat) throw new GameError('Encerre o combate antes de seguir com o turno.')
      const p = player(t.playerId)
      if (action.step === 'porta') {
        if (t.phase !== 'inicio') throw new GameError(`${p.name} já abriu a Porta neste turno.`)
        t.phase = 'porta'
        return { state, label: `${p.name} abriu a Porta, e não era monstro` }
      }
      if (action.step === 'saquear') {
        if (t.phase !== 'porta' && t.phase !== 'saque') throw new GameError('Só dá para Saquear a Sala depois de abrir a Porta e não achar monstro.')
        Object.assign(t, { phase: 'caridade', due: `${t.due} ${p.name} compra 1 carta de Porta, sem mostrar.`.trim(), treasures: 0 })
        return { state, label: `${p.name} saqueou a sala: 1 carta de Porta, sem mostrar` }
      }
      if (action.step !== 'passar') throw new GameError('Passo do turno inválido.')
      if (t.phase !== 'caridade' && t.phase !== 'saque') throw new GameError(`Antes de passar a vez, ${p.name} precisa ${t.phase === 'inicio' ? 'abrir uma Porta' : 'Procurar Encrenca ou Saquear a Sala'}.`)
      const to = nextPlayer(state)
      if (p.died === 'volta') p.died = null
      rise()
      state.turn = newTurn(to.id)
      return { state, label: `Vez de ${to.name}` }
    }
    case 'turn.stop': {
      if (!state.turn) return null
      if (state.combat) throw new GameError('Encerre o combate antes de mexer na vez.')
      state.turn = null
      for (const x of state.players) x.died = null
      return { state, label: 'A mesa parou de marcar os turnos' }
    }
    case 'rule.ignore': {
      const c = combat()
      const rule = autos(state).find((a) => a.id === action.id)
      if (!rule) throw new GameError('Essa regra não está valendo mais.')
      c.ignored.push(rule.id)
      return { state, label: `A mesa ignorou ${signed(rule.value)} ${rule.label}` }
    }
    case 'bonus.card': {
      const c = combat()
      const used = card(action.card)
      const onParty = action.target === PARTY
      if (!['uso_unico', 'ampliador', 'especial'].includes(used.kind)) throw new GameError(`${used.name} não é uma carta de combate.`)
      if (onParty && used.kind === 'ampliador') throw new GameError(`${used.name} só vale para um monstro.`)
      if (c.bonuses.some((b) => b.card === used.id)) throw new GameError(`${used.name} já está neste combate.`)
      const who = onParty ? 'o grupo' : monster(action.target).name
      const b: Bonus = {
        id: newId(),
        target: action.target,
        label: used.name,
        value: used.bonus,
        card: used.id,
        treasures: onParty ? 0 : used.extraTreasures,
        power: null,
      }
      c.bonuses.push(b)
      drop(used.id)
      return { state, label: b.value ? `${used.name}: ${signed(b.value)} para ${who}` : `${used.name} usada em ${who}`, createdId: b.id }
    }
    case 'bonus.add': {
      const c = combat()
      if (c.bonuses.length >= 60) throw new GameError('Bônus demais neste combate. Remova algum antes.')
      const amount = int(action.value, -99, 99, 'Bônus')
      if (amount === 0) throw new GameError('O bônus precisa ser diferente de zero.')
      const who = action.target === PARTY ? 'o grupo' : monster(action.target).name
      const b: Bonus = {
        id: newId(),
        target: action.target,
        label: text(action.label, 40, 'Descrição'),
        value: amount,
        card: null,
        treasures: 0,
        power: null,
      }
      c.bonuses.push(b)
      return { state, label: `${signed(amount)} para ${who}${b.label ? ` (${b.label})` : ''}`, createdId: b.id }
    }
    case 'bonus.remove': {
      const c = combat()
      const b = c.bonuses.find((x) => x.id === action.id)
      if (!b) throw new GameError('Esse bônus já foi removido.')
      c.bonuses = c.bonuses.filter((x) => x !== b)
      const who = b.target === PARTY ? 'do grupo' : `de ${monster(b.target).name}`
      return { state, label: `Removido ${[b.value ? signed(b.value) : '', who, b.label && `(${b.label})`].filter(Boolean).join(' ')}` }
    }
    default:
      throw new GameError('Ação desconhecida.')
  }
}
