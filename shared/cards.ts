// As cartas dos dois baralhos. Os dados ficam em shared/deck; o id de cada carta é o nome do desenho em public/cards.
import base from './deck/munchkin-base.json' with { type: 'json' }
import two from './deck/munchkin-2.json' with { type: 'json' }

export type Kind = 'monstro' | 'ampliador' | 'raca' | 'classe' | 'item' | 'uso_unico' | 'suba_nivel' | 'maldicao' | 'especial'

/** Uma perda escrita na carta, com as mesmas chaves dos arquivos em shared/deck. */
export interface Loss {
  /** Nome da alternativa, quando a carta diz "ou". */
  nome?: string
  niveis?: number
  /** Níveis no lugar dos de cima para quem é assim. */
  por?: Record<string, number>
  /** Níveis que se somam para quem é assim. */
  soma?: Record<string, number>
  dobra_com?: string
  /** Cair para o nível 1 ou para o menor da mesa. */
  nivel?: '1' | 'menor'
  /** Quem foi pego rola o dado para saber quanto perde. */
  dado?: 'niveis' | 'itens' | 'mao'
  morte_ate?: number
  morte?: boolean
  exceto?: string
  sem_saque?: boolean
  /** Lugares do corpo: sai o que estiver em uso ali. */
  usando?: string[]
  cartas?: string[]
  itens?: 'todos' | 'grandes' | 'pequenos' | 'classe' | 'raca' | 'maior'
  tipo?: ('raca' | 'classe')[]
  escolhe?: number
  de?: 'itens' | 'grandes' | 'pequenos' | 'pocoes' | 'raca' | 'classe'
  ouro?: number
  /** Níveis perdidos por quem não tem o que a carta pede. */
  senao?: number
  todos?: boolean
  /** Outra carta toma o lugar da que sai. */
  troca?: boolean
  /** O que se resolve com as cartas da mão, fora do app. */
  mao?: string
}

/** Jeito de tirar um monstro do combate sem vencê-lo na força, com as mesmas chaves dos arquivos em shared/deck. */
export interface Way {
  /** {quem} vira o nome de quem está lutando e permite isso. */
  nome?: string
  /** Basta uma pessoa do grupo ser assim, usar o item citado ou ter mudado de sexo. */
  quem?: string[]
  usando?: string
  mudou_sexo?: boolean
  /** Não vale se alguém do grupo for assim. */
  exceto?: string
  /** Só serve para estes monstros. */
  contra?: string[]
  /** O que fica: o Tesouro do monstro, nada, só em certos casos ou uma quantidade fixa. */
  tesouros: 'todos' | 'nenhum' | 'se_unico' | 'se_sobrar_outro' | number
  /** Conta como matar: dá nível. */
  mata?: boolean
  /** Tira todos os monstros de uma vez. */
  combate_inteiro?: boolean
  mesmo_fugindo?: boolean
  /** Não vale se uma destas cartas já estiver no combate. */
  nao_com?: string[]
  paga_ouro?: number
  paga_carta?: string
  /** Bônus que fica com quem estava lutando. */
  ganha?: number
  nota?: string
}

/** Uma carta física: cópias com desenhos diferentes são cartas diferentes. */
export interface Card {
  id: string
  name: string
  kind: Kind
  set: 'Munchkin' | 'Munchkin 2'
  text: string
  /** Bônus fixo e, em algumas cartas, outro valor para quem é de certa raça ou sexo. */
  bonus: number
  bonusFor: Record<string, number>
  flee: number
  /** Só monstros. */
  level: number
  reward: number
  treasures: number
  undead: boolean
  against: Record<string, number>
  bad: string
  /** Só cartas que mudam o monstro. */
  extraTreasures: number | 'none'
  /** Só cartas de subir de nível. */
  levels: number
  /** Só tesouros. */
  gold: number | null
  slot: string | null
  big: boolean
  only: string | null
  not: string | null
  /** Vai por cima de outro item do mesmo lugar. */
  stacks: boolean
  /** Só vale junto de um item em uso que dê bônus. */
  enhances: boolean
  actsAs: string | null
  uselessAgainst: string | null
  /** O bônus vale uma vez para cada participante assim. */
  forEach: string | null
  /** Regras próprias de alguns monstros. */
  onlyLevel: boolean
  noLevel: boolean
  noHelp: boolean
  alone: number
  boostedBy: Record<string, number>
  alliesWith: string[]
  escape: 'nunca' | 'sempre' | null
  ignores: number
  ignoresExcept: string | null
  warns: Record<string, string>
  /** Coisa Ruim ou Maldição: alternativas do que se perde. */
  loss: Loss[]
  /** Níveis que o monstro cobra de quem foge, mesmo escapando. */
  fleeCost: number
  /** Maldição que fica na mesa: sempre, ou até o fim do próximo combate. */
  lasts: 'sempre' | 'combate' | null
  leavesWith: string | null
  endsWithDeath: boolean
  flipsSex: boolean
  nextCombat: number
  armorOnly: boolean
  /** Lugar do corpo que a Maldição impede de usar. */
  bans: string | null
  combatNote: string
  undeadNote: string
  /** Muda todas as rolagens de dado. */
  dice: number
  shield: string
  noStab: boolean
  /** Espanta mortos-vivos como um Clérigo. */
  turnsUndead: boolean
  way: Way | null
  /** O combate passa para outra pessoa. */
  transfers: boolean
  /** Troca um monstro do combate por outro. */
  swaps: boolean
  stealsLevel: boolean
  /** Tesouros a mais para cada participante assim. */
  lootFor: Record<string, number>
  /** O Tesouro impresso é para cada pessoa da mesa. */
  lootForAll: boolean
  handLimit: number
}

interface Raw {
  nome: string
  nome_curto?: string
  tipo: string
  efeito?: string | null
  bonus?: number | null
  bonus_por?: Record<string, number>
  mod_fuga?: number
  nivel?: number
  niveis_ganhos?: number
  tesouros?: number
  morto_vivo?: boolean
  bonus_contra?: Record<string, number>
  coisa_ruim?: string | null
  tesouros_extra?: number | null
  sem_tesouro?: boolean
  niveis?: number
  ouro?: number | null
  slot?: string | null
  grande?: boolean
  so_para?: string | null
  proibido_para?: string | null
  acumula?: boolean
  melhora_item?: boolean
  vale_como?: string
  nao_vale_contra?: string
  por_participante?: string
  so_nivel?: boolean
  sem_nivel?: boolean
  sem_ajuda?: boolean
  bonus_sozinho?: number
  bonus_com?: Record<string, number>
  soma_com?: string[]
  fuga?: 'nunca' | 'sempre'
  ignora_ate_nivel?: number | null
  ignora_exceto?: string
  aviso_para?: Record<string, string>
  perde?: Loss[]
  custo_fuga?: number
  dura?: 'sempre' | 'combate'
  sai_com?: string
  acaba_com_morte?: boolean
  troca_sexo?: boolean
  proximo_combate?: number
  so_armadura?: boolean
  impede?: string
  aviso_combate?: string
  aviso_morto_vivo?: string
  mod_dado?: number
  protege?: string
  sem_apunhalar?: boolean
  espanta?: boolean
  saida?: Way
  passa_combate?: boolean
  troca_monstro?: boolean
  rouba_nivel?: boolean
  tesouro_extra_para?: Record<string, number>
  tesouro_para_todos?: boolean
  limite_mao?: number
  imagens: string[]
}

const read = (deck: unknown, set: Card['set']): Card[] =>
  (deck as { cartas: Raw[] }).cartas.flatMap((c) =>
    c.imagens.map((id) => ({
      id,
      name: c.nome_curto ?? c.nome,
      kind: c.tipo as Kind,
      set,
      text: c.efeito ?? '',
      bonus: c.bonus ?? 0,
      bonusFor: c.bonus_por ?? {},
      flee: c.mod_fuga ?? 0,
      level: c.nivel ?? 0,
      reward: c.niveis_ganhos ?? 0,
      treasures: c.tesouros ?? 0,
      undead: c.morto_vivo ?? false,
      against: c.bonus_contra ?? {},
      bad: c.coisa_ruim ?? '',
      extraTreasures: c.sem_tesouro ? 'none' : (c.tesouros_extra ?? 0),
      levels: c.niveis ?? 0,
      gold: c.ouro ?? null,
      slot: c.slot ?? null,
      big: c.grande ?? false,
      only: c.so_para ?? null,
      not: c.proibido_para ?? null,
      stacks: c.acumula ?? false,
      enhances: c.melhora_item ?? false,
      actsAs: c.vale_como ?? null,
      uselessAgainst: c.nao_vale_contra ?? null,
      forEach: c.por_participante ?? null,
      onlyLevel: c.so_nivel ?? false,
      noLevel: c.sem_nivel ?? false,
      noHelp: c.sem_ajuda ?? false,
      alone: c.bonus_sozinho ?? 0,
      boostedBy: c.bonus_com ?? {},
      alliesWith: c.soma_com ?? [],
      escape: c.fuga ?? null,
      ignores: c.ignora_ate_nivel ?? 0,
      ignoresExcept: c.ignora_exceto ?? null,
      warns: c.aviso_para ?? {},
      loss: c.perde ?? [],
      fleeCost: c.custo_fuga ?? 0,
      lasts: c.dura ?? null,
      leavesWith: c.sai_com ?? null,
      endsWithDeath: c.acaba_com_morte ?? false,
      flipsSex: c.troca_sexo ?? false,
      nextCombat: c.proximo_combate ?? 0,
      armorOnly: c.so_armadura ?? false,
      bans: c.impede ?? null,
      combatNote: c.aviso_combate ?? '',
      undeadNote: c.aviso_morto_vivo ?? '',
      dice: c.mod_dado ?? 0,
      shield: c.protege ?? '',
      noStab: c.sem_apunhalar ?? false,
      turnsUndead: c.espanta ?? false,
      way: c.saida ?? null,
      transfers: c.passa_combate ?? false,
      swaps: c.troca_monstro ?? false,
      stealsLevel: c.rouba_nivel ?? false,
      lootFor: c.tesouro_extra_para ?? {},
      lootForAll: c.tesouro_para_todos ?? false,
      handLimit: c.limite_mao ?? 0,
    })),
  )

const ORDER: Kind[] = ['raca', 'classe', 'item', 'uso_unico', 'suba_nivel', 'maldicao', 'ampliador', 'especial', 'monstro']

export const CARDS: Card[] = [...read(base, 'Munchkin'), ...read(two, 'Munchkin 2')].sort(
  (a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.level - b.level || a.name.localeCompare(b.name, 'pt-BR'),
)
const byId = new Map(CARDS.map((c) => [c.id, c]))
export const findCard = (id: unknown) => byId.get(id as string)

/** "Maldição! Fedido" vira "Fedido". */
export const shortName = (c: Card) => c.name.replace('Maldição! ', '')

export const MONSTERS = CARDS.filter((c) => c.kind === 'monstro')

export const KIND_NAMES: Record<Kind, string> = {
  monstro: 'Monstro',
  ampliador: 'Muda o monstro',
  raca: 'Raça',
  classe: 'Classe',
  item: 'Item',
  uso_unico: 'Uso único',
  suba_nivel: 'Suba de nível',
  maldicao: 'Maldição',
  especial: 'Especial',
}

const SLOTS: Record<string, string> = {
  '0_maos': 'não ocupa mão',
  '1_mao': '1 mão',
  '2_maos': '2 mãos',
  '-2_maos': 'dá mais 2 mãos',
  cabeca: 'cabeça',
  armadura: 'armadura',
  calcado: 'calçado',
}

/** O que está impresso na carta além do texto, em uma linha. */
export function facts(c: Card): string {
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
  const list: (string | false | null | undefined)[] =
    c.kind === 'monstro'
      ? [`nível ${c.level}`, `dá ${plural(c.reward, 'nível', 'níveis')} e ${plural(c.treasures, 'tesouro', 'tesouros')}`, c.undead && 'morto-vivo']
      : [
          c.slot && SLOTS[c.slot],
          c.big && 'item grande',
          c.only && `só para ${c.only}`,
          c.not && `proibido para ${c.not}`,
          (c.kind === 'item' || c.kind === 'uso_unico') && (c.gold ? `${c.gold.toLocaleString('pt-BR')} de ouro` : 'sem valor em ouro'),
        ]
  return [KIND_NAMES[c.kind], ...list.filter(Boolean)].join(', ')
}

/** Figuras de jogador. A ordem define qual é sugerida primeiro. */
export const FIGURES: { id: string; name: string }[] = [
  { id: 'm023', name: 'Guerreira' },
  { id: 'b081', name: 'Guerreiro viking' },
  { id: 'm036', name: 'Maga' },
  { id: 'b075', name: 'Ladrão de preto' },
  { id: 'b064', name: 'Anã' },
  { id: 'b069', name: 'Elfo' },
  { id: 'm024', name: 'Clérigo de armadura' },
  { id: 'm028', name: 'Orc' },
  { id: 'b083', name: 'Guerreira de escudo amarelo' },
  { id: 'b060', name: 'Mago de espada' },
  { id: 'b078', name: 'Elfa' },
  { id: 'b067', name: 'Anão' },
  { id: 'm033', name: 'Halfling mascarado' },
  { id: 'm103', name: 'Super munchkin de machado' },
  { id: 'b085', name: 'Guerreiro de armadura' },
  { id: 'b074', name: 'Ladra' },
  { id: 'b071', name: 'Mago de vermelho' },
  { id: 'm053', name: 'Mestiço' },
  { id: 'b073', name: 'Halfling de coque' },
  { id: 'b024', name: 'Super munchkin de serra' },
  { id: 'b082', name: 'Clérigo' },
  { id: 'm038', name: 'Elfa dançarina' },
  { id: 'm031', name: 'Orc de lança' },
  { id: 'b076', name: 'Halfling' },
  { id: 'b070', name: 'Elfo cavaleiro' },
  { id: 'm034', name: 'Ladrão' },
  { id: 'b068', name: 'Anão de escudo' },
  { id: 'b072', name: 'Mago aprendiz' },
]
