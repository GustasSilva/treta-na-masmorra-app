// Regras que o app aplica sozinho: quem pode usar cada item e o que muda conforme
// raça, classe e sexo de quem luta. Nada é gravado: tudo sai das cartas na mesa.
import { type Card, findCard, shortName } from './cards.ts'
import type { Combat, GameState, Monster, Player } from './game.ts'
import { chase } from './losses.ts'

export type Sex = 'Homem' | 'Mulher'
/** auto: conta se as regras deixarem. forced: conta mesmo assim. off: só carregado. */
export type Use = 'auto' | 'forced' | 'off'

export interface Line {
  card: Card
  use: Use
  counts: boolean
  value: number
  /** Por que não conta. */
  why: string[]
  /** Itens que ocupam o lugar deste, quando é só isso que impede. */
  blockers: Card[]
}

export interface Sheet {
  lines: Line[]
  races: string[]
  classes: string[]
  /** O que a pessoa é, para itens e para o que a favorece. */
  traits: Set<string>
  /** O que a pessoa é, para o que a prejudica. */
  hated: Set<string>
  equipment: number
  flee: number
}

export const list = (names: string[]) => (names.length < 2 ? names.join() : `${names.slice(0, -1).join(', ')} e ${names.at(-1)}`)
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)
const SEXES = ['Homem', 'Mulher']
const PLACES: Record<string, string> = { cabeca: 'a cabeça já está com', armadura: 'a armadura já é', calcado: 'os pés já estão com' }
const HANDS: Record<string, number> = { '1_mao': 1, '2_maos': 2 }

/** Quantas raças ou classes a pessoa pode ter. */
export const limitFor = (p: Player, kind: 'raca' | 'classe') =>
  p.cards.some((x) => findCard(x.card)?.name === (kind === 'raca' ? 'Mestiço' : 'Super Munchkin')) ? 2 : 1

export function readSheet(p: Player): Sheet {
  const all = p.cards.flatMap((x) => {
    const card = findCard(x.card)
    return card ? [{ card, use: x.use }] : []
  })
  const group = (kind: 'raca' | 'classe') => {
    const cards = all.filter((x) => x.card.kind === kind).slice(0, limitFor(p, kind))
    // Mestiço ou Super Munchkin com uma carta só: todas as vantagens, nenhuma desvantagem.
    return { cards: cards.map((x) => x.card), names: cards.map((x) => x.card.name), pure: limitFor(p, kind) === 1 || cards.length === 2 }
  }
  const race = group('raca')
  const job = group('classe')
  const posing = all.filter((x) => x.use !== 'off').flatMap((x) => x.card.actsAs ?? [])
  const always = [...(race.names.length ? [] : ['Humano']), ...posing, ...(p.sex ? [p.sex] : [])]
  const traits = new Set([...race.names, ...job.names, ...always])
  const hated = new Set([...(race.pure ? race.names : []), ...(job.pure ? job.names : []), ...always])

  const hands = 2 + 2 * all.filter((x) => x.card.slot === '-2_maos' && x.use !== 'off').length
  const worn: Card[] = []
  const lines = all.map(({ card: c, use }): Line => {
    const line: Line = { card: c, use, counts: true, value: 0, why: [], blockers: [] }
    if (c.kind === 'raca' || c.kind === 'classe') {
      if (![...race.cards, ...job.cards].includes(c))
        line.why.push(c.kind === 'raca' ? 'duas raças, só com Mestiço' : 'duas classes, só com Super Munchkin')
    } else if (c.name === 'Mestiço' && !race.names.length) line.why.push('precisa de uma carta de Raça junto')
    else if (c.name === 'Super Munchkin' && !job.names.length) line.why.push('precisa de uma carta de Classe junto')
    else if (use === 'off') line.why.push('guardada, sem usar')
    else if (use === 'auto' && c.kind === 'item') {
      if (c.only && !traits.has(c.only))
        line.why.push(SEXES.includes(c.only) && !p.sex ? `só para ${c.only}, e a ficha não diz se é homem ou mulher` : `só para ${c.only}`)
      if (c.not && hated.has(c.not)) line.why.push(`proibido para ${c.not}`)
      const ban = all.find((x) => x.card.bans && x.card.bans === c.slot)
      if (ban) line.why.push(`a Maldição ${shortName(ban.card)} não deixa`)
      if (!line.why.length) {
        const same = worn.find((w) => !c.stacks && !w.stacks && c.slot && c.slot in PLACES && w.slot === c.slot)
        if (same) {
          line.why.push(`${PLACES[c.slot!]} ${same.name}`)
          line.blockers.push(same)
        }
        const need = HANDS[c.slot ?? ''] ?? 0
        const holding = worn.filter((w) => HANDS[w.slot ?? ''])
        let free = hands - sum(holding.map((w) => HANDS[w.slot!]!))
        if (need > free) {
          line.why.push(`as mãos já estão com ${list(holding.map((w) => w.name))}`)
          for (const w of holding.toReversed()) {
            if (free >= need) break
            free += HANDS[w.slot!]!
            line.blockers.push(w)
          }
        }
        const big = worn.find((w) => w.big)
        if (c.big && big && !race.names.includes('Anão')) {
          line.why.push(`só dá para levar um item grande, e já tem ${big.name}`)
          if (!line.blockers.includes(big)) line.blockers.push(big)
        }
      }
      if (!line.why.length) worn.push(c)
    }
    line.counts = !line.why.length
    // Uso único só vale quando é jogado num combate.
    if (line.counts && c.kind !== 'uso_unico') line.value = Object.entries(c.bonusFor).find(([who]) => traits.has(who))?.[1] ?? c.bonus
    return line
  })
  // Um segundo item grande não pode nem ser carregado, a não ser por Anão ou com uma carta que deixe.
  const allowed = race.names.includes('Anão') ? Infinity : 1 + all.filter((x) => ['Escudeiro Fiel', 'Isso é Trapaça!'].includes(x.card.name)).length
  if (lines.filter((l) => l.card.big).length > allowed)
    for (const l of lines) if (l.card.big && l.use === 'off') l.why = ['só dá para levar um item grande: venda, troque ou dê um deles']
  for (const l of lines)
    if (l.card.enhances && l.use === 'auto' && !lines.some((x) => x.card.kind === 'item' && x.value > 0)) {
      l.why.push('precisa de um item em uso que dê bônus')
      l.counts = false
      l.value = 0
    }
  const counted = lines.filter((l) => l.counts)
  return {
    lines,
    races: race.names,
    classes: job.names,
    traits,
    hated,
    equipment: p.gear + sum(lines.map((l) => l.value)),
    flee: sum(counted.map((l) => l.card.flee)),
  }
}

/** Como a carta ficaria com essa pessoa, antes de ir para a mesa. */
export function tryCard(p: Player, c: Card): Line {
  const cards = [...p.cards.filter((x) => x.card !== c.id), { card: c.id, use: 'auto' as const }]
  return readSheet({ ...p, cards }).lines.at(-1)!
}

// --- combate ---

/** Mudança que sai das cartas. A mesa pode ignorar qualquer uma. */
export interface Auto {
  id: string
  target: string
  label: string
  value: number
}

export const fightersOf = (state: GameState, c: Combat) =>
  [c.playerId, c.helperId].flatMap((id) => state.players.find((p) => p.id === id) ?? [])

const namesOf = (players: Player[]) => list(players.map((p) => p.name))

export function autos(state: GameState): Auto[] {
  const c = state.combat
  if (!c) return []
  const team = fightersOf(state, c).map((p) => ({ p, sheet: readSheet(p) }))
  const foes = c.monsters.map((m) => ({ m, card: findCard(m.art) }))
  const found: Auto[] = []
  const add = (id: string, target: string, value: number, label: string) => {
    if (value && !c.ignored.includes(id)) found.push({ id, target, value, label })
  }
  for (const { m, card } of foes) {
    if (!card) continue
    for (const [who, value] of Object.entries(card.against)) {
      // Dois elfos contam uma vez só, como manda o livro de regras.
      const hit = team.filter(({ sheet }) => (value > 0 ? sheet.hated : sheet.traits).has(who)).map(({ p }) => p)
      const typed = c.bonuses.some((b) => b.target === m.id && b.label === `contra ${who}`)
      if (hit.length && !typed) add(`${m.id}:${who}`, m.id, value, `contra ${who} (${namesOf(hit)})`)
    }
    if (!c.helperId) add(`${m.id}:sozinho`, m.id, card.alone, 'contra quem luta sem ajuda')
    for (const b of c.bonuses) {
      const boosted = b.target === m.id && b.card ? card.boostedBy[b.label] : undefined
      if (boosted !== undefined) add(`${m.id}:${b.id}`, m.id, boosted - b.value, `${b.label} vale ${boosted} aqui`)
    }
    const allies = foes.filter((x) => x.card && card.alliesWith.includes(x.card.name))
    if (allies.length) {
      add(`${m.id}:junto`, m.id, 10, `junto com ${list(allies.map((x) => x.m.name))}`)
      for (const x of allies) add(`${x.m.id}:junto:${m.id}`, x.m.id, 10, `junto com ${m.name}`)
    }
  }
  for (const { p, sheet } of team)
    for (const l of sheet.lines) {
      const foe = foes.find((x) => x.card && x.card.name === l.card.uselessAgainst)
      if (foe) add(`${p.id}:${l.card.id}`, 'party', -l.value, `${l.card.name} não vale contra ${foe.m.name}`)
    }
  for (const b of c.bonuses) {
    const each = b.target === 'party' ? findCard(b.card)?.forEach : null
    if (!each) continue
    const n = team.filter(({ sheet }) => sheet.traits.has(each)).length
    add(`${b.id}:cada`, 'party', b.value * n - b.value, `${b.label}: ${n} ${each} no grupo`)
  }
  for (const { p, sheet } of team)
    for (const { card } of sheet.lines)
      if (card.armorOnly) {
        const rest = sum(sheet.lines.filter((l) => l.card.kind === 'item' && l.card.slot !== 'armadura').map((l) => l.value))
        add(`${p.id}:${card.id}`, 'party', -rest, `${shortName(card)}: só a armadura de ${p.name} conta`)
      }
  const extras = sum(found.filter((a) => a.target === 'party').map((a) => a.value))
  // "Só o nível conta" tira a ajuda, não o que atrapalha.
  const typed = sum(c.bonuses.filter((b) => b.target === 'party').map((b) => Math.max(0, b.value)))
  const onlyLevel = foes.find((x) => x.card?.onlyLevel)
  if (onlyLevel) add(`${onlyLevel.m.id}:nivel`, 'party', -(sum(team.map((x) => x.sheet.equipment)) + typed + extras), `${onlyLevel.m.name}: só o nível conta`)
  const noLevel = foes.find((x) => x.card?.noLevel)
  if (noLevel) add(`${noLevel.m.id}:sem-nivel`, 'party', -sum(team.map((x) => x.p.level)), `${noLevel.m.name}: o nível não conta`)
  for (const { p, sheet } of team) for (const { card } of sheet.lines) add(`${p.id}:${card.id}`, 'party', card.nextCombat, `${shortName(card)} (${p.name})`)
  return found
}

/** Poder de classe pago com cartas descartadas. */
export interface Power {
  key: string
  label: string
  /** O que cada carta descartada soma ao grupo. */
  per: number
  max: number
}

/** Poderes que alguém da mesa pode usar neste combate. */
export function powers(state: GameState): Power[] {
  const c = state.combat
  if (!c) return []
  const undead = c.monsters.some((m) => isUndead(c, m))
  const team = fightersOf(state, c)
  const own = team.flatMap((p): Power[] => {
    const { classes, lines } = readSheet(p)
    const hammer = lines.find((l) => l.counts && l.card.turnsUndead)
    return [
      ...(classes.includes('Guerreiro') ? [{ key: `furia:${p.id}`, label: `Fúria de ${p.name}`, per: 1, max: 3 }] : []),
      ...(undead && classes.includes('Clérigo') ? [{ key: `espantar:${p.id}`, label: `Espantar de ${p.name}`, per: 3, max: 3 }] : []),
      ...(undead && hammer ? [{ key: `martelo:${p.id}`, label: `${hammer.card.name} de ${p.name}`, per: 3, max: 3 }] : []),
    ]
  })
  if (c.monsters.some((m) => findCard(m.art)?.noStab)) return own
  const stabs = team
    .filter((p) => !readSheet(p).lines.some((l) => l.counts && l.card.noStab))
    .flatMap((victim) =>
      state.players
        .filter((p) => p !== victim && readSheet(p).classes.includes('Ladrão'))
        .map((thief) => ({ key: `apunhalar:${thief.id}:${victim.id}`, label: `${thief.name} apunhala ${victim.name}`, per: -2, max: 1 })),
    )
  return [...own, ...stabs]
}

/** Maldições de quem luta que mudam o combate, mas não a conta. */
export function teamNotices(state: GameState): string[] {
  const c = state.combat
  if (!c) return []
  const undead = c.monsters.some((m) => isUndead(c, m))
  return fightersOf(state, c).flatMap((p) =>
    readSheet(p).lines.flatMap(({ card }) => {
      if (card.combatNote) return `${shortName(card)}: ${card.combatNote === 'ninguém pode ajudar' ? `ninguém pode ajudar ${p.name}` : `${p.name} ${card.combatNote}`}.`
      return card.undeadNote && undead ? `${shortName(card)}: ${p.name} ${card.undeadNote}.` : []
    }),
  )
}

/** Quem faz o grupo vencer empates por ser Guerreiro. */
export function tieBreaker(state: GameState): Player | undefined {
  return state.combat ? fightersOf(state, state.combat).find((p) => readSheet(p).classes.includes('Guerreiro')) : undefined
}

export const isUndead = (c: Combat, m: Monster) =>
  !!findCard(m.art)?.undead || c.bonuses.some((b) => b.target === m.id && b.card && b.label === 'Morto-Vivo')

/** O que a mesa precisa saber deste monstro contra estas pessoas. */
export function notices(state: GameState, m: Monster): string[] {
  const c = state.combat!
  const card = findCard(m.art)
  const team = fightersOf(state, c)
  const out = team.flatMap((p) => {
    const { traits, classes } = readSheet(p)
    const own = Object.entries(card?.warns ?? {}).flatMap(([who, text]) => (traits.has(who) ? `${p.name} é ${who}: ${text}` : []))
    if (classes.includes('Clérigo') && isUndead(c, m)) own.push(`${p.name} é Clérigo: descarta até 3 cartas, +3 cada, em Bônus para o grupo`)
    return own
  })
  if (card?.noHelp && c.helperId) out.push('Pela carta, ninguém poderia ajudar')
  return out.map((t) => `${t}.`)
}

/** Quanto cada pessoa precisa tirar no dado para escapar. */
export function escapes(state: GameState, m: Monster): string {
  const all = fightersOf(state, state.combat!).map((p) => ({ p, ...chase(m, p) }))
  if (all.every((x) => x.kind === 'never')) return 'não dá para Fugir.'
  if (all.every((x) => x.kind === 'auto')) return 'automática.'
  return `${all
    .map(({ p, kind, need }) => {
      if (kind === 'free') return `não persegue ${p.name}`
      if (kind !== 'roll') return `${p.name} ${kind === 'auto' ? 'escapa' : 'não escapa'}`
      if (need > 6) return `${p.name} não escapa no dado`
      return need <= 1 ? `${p.name} com qualquer número` : `${p.name} com ${need}${need < 6 ? ' ou mais' : ''}`
    })
    .join(', ')}.`
}

/** Níveis de quem lutou numa vitória, com o motivo do que passa do impresso nos monstros. */
export function rewards(state: GameState, diff: number) {
  const c = state.combat!
  const [fighter, helper] = fightersOf(state, c)
  // Monstro morto por carta ou poder antes do fim também conta.
  const dead = c.out.filter((g) => g.playerId === c.playerId)
  const levels: Record<string, number> = { [c.playerId]: sum([...c.monsters.map((m) => m.reward), ...dead.map((g) => g.levels)]) }
  const why: string[] = []
  if (fighter && !helper && diff > 10 && readSheet(fighter).races.includes('Orc')) {
    levels[fighter.id]! += 1
    why.push(`${fighter.name} é Orc e venceu sem ajuda por mais de 10: +1 nível.`)
  }
  if (helper && readSheet(helper).races.includes('Elfo')) {
    levels[helper.id] = c.monsters.length + sum(dead.map((g) => g.kills))
    why.push(`${helper.name} é Elfo e ajudou: +1 nível por monstro.`)
  }
  return { levels, why }
}
