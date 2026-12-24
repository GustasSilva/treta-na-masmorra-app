// O que a Fuga, a Coisa Ruim e as Maldições tiram de cada pessoa.
// O app só propõe a perda: a mesa confere, corrige se quiser e confirma.
import { type Card, findCard } from './cards.ts'
import type { GameState, Monster, Player } from './game.ts'
import { fightersOf, list, readSheet } from './rules.ts'

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)
export const levelsText = (n: number) => `${n} ${n === 1 ? 'nível' : 'níveis'}`

export const isItem = (c: Card) => c.kind === 'item' || c.kind === 'uso_unico'
export const itemsOf = (p: Player) => readSheet(p).lines.map((l) => l.card).filter(isItem)

/** O que a pessoa confirma ter perdido. */
export interface Hit {
  playerId: string
  levels: number
  cards: string[]
  death: boolean
}

export interface Plan {
  /** Alternativas à escolha da pessoa, quando a carta diz "ou". */
  choices: string[]
  /** Falta dizer quanto deu o dado. */
  die: boolean
  levels: number
  death: boolean
  looted: boolean
  /** Cartas da mesa que saem com certeza. */
  marked: string[]
  /** Cartas entre as quais a pessoa escolhe. */
  open: string[]
  need: number
  gold: number
  everyone: boolean
  notes: string[]
}

/** Na morte ficam raça, classe, Mestiço, Super Munchkin e maldições. O resto se perde. */
export const lostInDeath = (p: Player) =>
  readSheet(p)
    .lines.map((l) => l.card)
    .filter((c) => (c.kind === 'maldicao' ? c.endsWithDeath : c.kind !== 'raca' && c.kind !== 'classe' && c.name !== 'Mestiço' && c.name !== 'Super Munchkin'))

/** Cartas que saem junto: a lanterna sem o elmo, o Mestiço sem a raça, a galinha com o que está na cabeça. */
export function goesAlong(p: Player, lost: string[], swap = false): Card[] {
  const { lines } = readSheet(p)
  const gone = lines.filter((l) => lost.includes(l.card.id))
  const left = lines.filter((l) => !lost.includes(l.card.id))
  const base = (slot: string | null) => (l: (typeof lines)[number]) => l.counts && l.card.slot === slot && !l.card.stacks
  const alone = (kind: Card['kind']) => !swap && gone.some((l) => l.card.kind === kind) && !left.some((l) => l.card.kind === kind)
  return left
    .map((l) => l.card)
    .filter(
      (c) =>
        (c.stacks && gone.some(base(c.slot)) && !left.some(base(c.slot))) ||
        (c.leavesWith && gone.some((l) => l.counts && l.card.slot === c.leavesWith)) ||
        (c.name === 'Mestiço' && alone('raca')) ||
        (c.name === 'Super Munchkin' && alone('classe')) ||
        (c.enhances && gone.some((l) => l.card.kind === 'item' && l.value > 0) && !left.some((l) => l.card.kind === 'item' && l.value > 0)) ||
        (c.name === 'Isso é Trapaça!' && gone.some((l) => isItem(l.card)) && !left.some((l) => isItem(l.card))),
    )
}

interface Given {
  choice?: number
  roll?: number | null
  /** De quem a pessoa estava fugindo. Sem monstro, a perda vem de uma Maldição. */
  monster?: Monster
  /** Escapou, mas este monstro cobra níveis de quem foge. */
  escaped?: boolean
}

/** O que a carta manda perder, lido para esta pessoa. */
export function planLoss(state: GameState, p: Player, source: Card | undefined, given: Given = {}): Plan {
  const { lines, traits, hated, races, classes } = readSheet(p)
  const items = itemsOf(p)
  const ids = (cards: Card[]) => cards.map((c) => c.id)
  const out: Plan = { choices: [], die: false, levels: 0, death: false, looted: true, marked: [], open: [], need: 0, gold: 0, everyone: false, notes: [] }
  const done = () => {
    out.levels = Math.min(out.levels, p.level - 1)
    out.open = [...new Set([...out.marked, ...out.open])]
    return out
  }

  if (given.monster && source?.fleeCost) {
    out.levels += source.fleeCost
    out.notes.push(`Fugir deste monstro já custa ${levelsText(source.fleeCost)}, mesmo escapando.`)
  }
  if (given.escaped) return done()
  if (!source) {
    out.open = ids(items)
    out.notes.push('Monstro fora da lista: diga o que a pessoa perdeu.')
    return done()
  }
  const l = source.loss[given.choice ?? 0]
  if (!l) return done()
  if (source.loss.length > 1) out.choices = source.loss.map((x) => x.nome ?? '')
  out.everyone = l.todos ?? false

  let levels = l.niveis ?? 0
  for (const [who, n] of Object.entries(l.por ?? {})) if (hated.has(who)) levels = n
  levels += sum(Object.entries(l.soma ?? {}).map(([who, n]) => (hated.has(who) ? n : 0)))
  if (l.dobra_com && given.monster && state.combat?.bonuses.some((b) => b.target === given.monster!.id && b.card && b.label === l.dobra_com)) levels *= 2
  if (l.nivel) levels = p.level - (l.nivel === 'menor' ? Math.min(...state.players.map((x) => x.level)) : 1)

  if (l.dado) {
    if (given.roll == null) {
      out.die = true
      return done()
    }
    const change = sum(lines.filter((x) => x.counts).map((x) => x.card.dice))
    const value = Math.max(0, given.roll + change)
    if (change) out.notes.push(`Com a Galinha na Cabeça, o ${given.roll} vale ${value}.`)
    if (l.morte_ate && value <= l.morte_ate) out.death = true
    else if (l.dado === 'niveis') levels += value
    else if (l.dado === 'mao') out.notes.push(`Descarte ${value} ${value === 1 ? 'carta' : 'cartas'} da mão.`)
    else out.notes.push(`Perca ${value} ${value === 1 ? 'item ou carta' : 'itens ou cartas'} da mão, à sua escolha. Marque os itens que saíram da mesa.`)
  }
  if (l.morte) {
    if (l.exceto && traits.has(l.exceto)) {
      out.marked.push(...ids(lines.map((x) => x.card).filter((c) => c.name === l.exceto)))
      out.notes.push(`${p.name} é ${l.exceto}: em vez de morrer, só perde a carta de ${l.exceto}.`)
    } else out.death = true
  }
  if (out.death) {
    out.marked = ids(lostInDeath(p))
    out.looted = !l.sem_saque
    out.levels += levels
    return done()
  }

  const pool = (from?: string): Card[] => {
    if (from === 'raca' || from === 'classe') return lines.map((x) => x.card).filter((c) => c.kind === from)
    if (from === 'pequenos') return items.filter((c) => !c.big)
    if (from === 'grandes') return items.filter((c) => c.big)
    if (from === 'pocoes') return items.filter((c) => c.name.startsWith('Poção'))
    return from ? items : []
  }
  if (l.usando) {
    out.marked.push(...ids(lines.filter((x) => x.counts && x.card.slot && l.usando!.includes(x.card.slot)).map((x) => x.card)))
    out.marked.push(...ids(lines.map((x) => x.card).filter((c) => c.leavesWith && l.usando!.includes(c.leavesWith))))
  }
  // Com "usando", as cartas citadas também precisam estar em uso.
  if (l.cartas) out.marked.push(...lines.filter((x) => l.cartas!.includes(x.card.id) && (!l.usando || x.counts)).map((x) => x.card.id))
  if (l.tipo) out.marked.push(...l.tipo.flatMap((kind) => ids(pool(kind))))
  if (l.itens === 'raca' || l.itens === 'classe') {
    const mine = l.itens === 'classe' ? classes : races.length ? races : ['Humano']
    out.marked.push(...lines.filter((x) => x.value > 0 && mine.some((who) => x.card.only === who || who in x.card.bonusFor)).map((x) => x.card.id))
  } else if (l.itens === 'maior') {
    const used = lines.filter((x) => x.card.kind === 'item' && x.value > 0)
    const best = used.filter((x) => x.value === Math.max(...used.map((u) => u.value))).map((x) => x.card)
    if (best.length > 1) {
      out.open = ids(best)
      out.need = 1
    } else out.marked.push(...ids(best))
  } else if (l.itens) out.marked.push(...ids(pool(l.itens)))
  if (l.ouro) {
    if (sum(items.map((c) => c.gold ?? 0)) < l.ouro) out.marked.push(...ids(items))
    else out.gold = l.ouro
  }
  const from = pool(l.de)
  if (l.escolhe && from.length <= l.escolhe) out.marked.push(...ids(from))
  else {
    out.open.push(...ids(from))
    out.need ||= l.escolhe ?? 0
  }
  if (l.senao && !out.marked.length && !out.open.length) {
    levels += l.senao
    out.notes.push(`${p.name} não tem o que a carta pede, então perde ${levelsText(l.senao)}.`)
  }
  out.levels += levels
  if (l.mao) out.notes.push(l.mao)
  if (out.levels && p.level === 1 && !out.everyone) out.notes.push(`${p.name} já está no nível 1, que é o mínimo.`)
  else if (!out.levels && !out.open.length && !out.marked.length && !out.notes.length) out.notes.push(`${p.name} não tem o que perder com esta carta.`)
  return done()
}

/** Ordem do saque: do maior nível para o menor, com empate no dado. */
export function looters(state: GameState, p: Player): string {
  const others = state.players.filter((x) => x.id !== p.id)
  const levels = [...new Set(others.map((x) => x.level))].sort((a, b) => b - a)
  return levels
    .map((n) => {
      const here = others.filter((x) => x.level === n).map((x) => x.name)
      return `${list(here)} (nível ${n}${here.length > 1 ? ', empate no dado' : ''})`
    })
    .join(', depois ')
}

/** O que protege a pessoa de uma Maldição, para a mesa decidir se vale agora. */
export const shields = (p: Player) =>
  readSheet(p).lines.flatMap(({ card, counts }) =>
    card.shield && (counts || card.kind === 'uso_unico') ? `${p.name} tem ${card.name}: ${card.shield}.` : [],
  )

// --- fuga ---

export interface Escape {
  /** null: escapou com uma carta, sem dado. */
  roll: number | null
  /** Cartas que o Mago descartou no Voo. */
  boost: number
  escaped: boolean
  /** O que perdeu, depois de resolvido. */
  hit: string | null
  died: boolean
}

export const escapeKey = (m: Monster, p: Player) => `${m.id}:${p.id}`

/** Se o monstro persegue a pessoa e quanto ela precisa tirar no dado. */
export function chase(m: Monster, p: Player): { kind: 'free' | 'auto' | 'never' | 'roll'; need: number } {
  const card = findCard(m.art)
  const sheet = readSheet(p)
  const need = 5 - sheet.flee - (card?.flee ?? 0)
  if (card && p.level <= card.ignores && !(card.ignoresExcept && sheet.traits.has(card.ignoresExcept))) return { kind: 'free', need }
  return { kind: card?.escape === 'nunca' ? 'never' : card?.escape === 'sempre' ? 'auto' : 'roll', need }
}

export interface Row {
  m: Monster
  p: Player
  need: number
  kind: ReturnType<typeof chase>['kind']
  entry: Escape | undefined
  /** roll: falta o dado. caught: falta a Coisa Ruim. cost: escapou, mas paga níveis. */
  status: 'roll' | 'caught' | 'cost' | 'done' | 'safe' | 'dead'
}

/** Cada pessoa rola uma vez para cada monstro. Quem morre não precisa fugir do resto. */
export function fleeing(state: GameState): Row[] {
  const c = state.combat
  if (!c) return []
  return fightersOf(state, c).flatMap((p) => {
    const dead = c.monsters.some((m) => c.flee[escapeKey(m, p)]?.died)
    return c.monsters.map((m): Row => {
      const entry = c.flee[escapeKey(m, p)]
      const { kind, need } = chase(m, p)
      const row = { m, p, kind, need, entry }
      if (entry?.hit != null) return { ...row, status: 'done' }
      if (dead) return { ...row, status: 'dead' }
      if (entry) return { ...row, status: !entry.escaped ? 'caught' : findCard(m.art)?.fleeCost ? 'cost' : 'done' }
      return { ...row, status: kind === 'roll' ? 'roll' : kind === 'never' ? 'caught' : 'safe' }
    })
  })
}

/** Quanto falta resolver na fuga. */
export const unresolved = (rows: Row[]) => rows.filter((r) => r.status === 'roll' || r.status === 'caught' || r.status === 'cost').length

/** O que diz a carta de quem foi pego: tentar de novo ou completar o dado. */
export function secondChance(rows: Row[], r: Row): { reroll: boolean; flight: number } {
  if (r.status !== 'caught' || r.entry?.roll == null) return { reroll: false, flight: 0 }
  const { races, classes } = readSheet(r.p)
  const first = !rows.some((x) => x.m.id !== r.m.id && x.p.id === r.p.id && x.entry && !x.entry.escaped)
  const missing = r.need - r.entry.roll
  return { reroll: races.includes('Halfling') && first, flight: classes.includes('Mago') && missing <= 3 ? missing : 0 }
}

// --- venda ---

export const GOLD_PER_LEVEL = 1000

/** Venda de itens: 1.000 de ouro por nível, sem troco e sem dar o nível da vitória. */
export function sale(state: GameState, p: Player, cards: Card[], extra: number, double: string | null) {
  const gold = extra + sum(cards.map((c) => (c.gold ?? 0) * (c.id === double ? 2 : 1)))
  const worth = Math.floor(gold / GOLD_PER_LEVEL)
  const levels = Math.min(worth, Math.max(0, state.goal - 1 - p.level))
  return { gold, levels, capped: worth > levels }
}

// --- roubo ---

/** Cartas da mesa que a pessoa pode descartar para pagar um poder, menos a da própria classe. */
export const payable = (p: Player, job: string) =>
  readSheet(p)
    .lines.map((l) => l.card)
    .filter((c) => c.kind !== 'maldicao' && !(c.kind === 'classe' && c.name === job))

/** Quanto o Ladrão precisa tirar no dado: 4, mais o que a Galinha na Cabeça tira. */
export const stealNeed = (p: Player) => 4 - sum(readSheet(p).lines.filter((l) => l.counts).map((l) => l.card.dice))

/** De quem dá para roubar: só itens Pequenos, e ninguém rouba de quem está lutando. */
export function victims(state: GameState, thief: Player): { p: Player; items: Card[]; why: string }[] {
  const busy = state.combat ? fightersOf(state, state.combat) : []
  return state.players
    .filter((p) => p !== thief)
    .map((p) => {
      const guard = readSheet(p).lines.find((l) => l.counts && l.card.noStab)
      const why = busy.includes(p) ? `${p.name} está em combate.` : guard ? `${p.name} usa ${guard.card.name}: Ladrões não podem roubar.` : ''
      return { p, items: itemsOf(p).filter((c) => !c.big), why }
    })
}
