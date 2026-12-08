import { arcadeCards, arcadeCardPacks, type ArcadeCard, type ArcadeGameId } from './arcade-cards'

const gardenTrailCards = [
  {
    id: 'race-towards',
    term: 'race towards',
    meaning: 'Move very quickly towards a person or place.',
    example: 'Mina raced towards the gate before it swung shut.',
    kind: 'Action',
  },
  {
    id: 'take-a-deep-breath',
    term: 'take a deep breath',
    meaning: 'Breathe in a lot of air, often to calm yourself.',
    example: 'I took a deep breath and stepped onto the stage.',
    kind: 'Action',
  },
  {
    id: 'feel-relieved',
    term: 'feel relieved',
    meaning: 'Feel better when a worry or problem is over.',
    example: 'Sam felt relieved when his little dog came running home.',
    kind: 'Feeling',
  },
  {
    id: 'peer-through',
    term: 'peer through',
    meaning: 'Look carefully through something when it is hard to see.',
    example: 'Asha peered through the fog and saw a tiny light.',
    kind: 'Action',
  },
  {
    id: 'without-warning',
    term: 'without warning',
    meaning: 'Use this when something happens suddenly and nobody expects it.',
    example: 'Without warning, the lanterns began to float.',
    kind: 'Story link',
  },
  {
    id: 'after-a-while',
    term: 'after a while',
    meaning: 'Show that some time has passed before the next thing happens.',
    example: 'After a while, the rain stopped and we heard birds again.',
    kind: 'Story link',
  },
] as const

export const mazeCardPacks = [
  {
    id: 'garden-trail',
    title: 'Garden Trail',
    description: 'Describe how characters move, feel and react when something changes.',
    cards: gardenTrailCards,
  },
  {
    id: 'seaside-tunnels',
    title: 'Seaside Tunnels',
    description: 'Help readers picture where a scene happens and what a character senses there.',
    cards: [
      {
        id: 'the-scent-of',
        term: 'the scent of',
        meaning: 'Name a smell and what it comes from.',
        example: 'The scent of seaweed drifted in from the shore.',
        kind: 'Senses',
      },
      {
        id: 'glimmer-in-the-dark',
        term: 'glimmer in the dark',
        meaning: 'Give off a faint light when everything around you is dark.',
        example: 'Strange blue shells glimmered in the dark.',
        kind: 'Senses',
      },
      {
        id: 'a-faint-rustle',
        term: 'a faint rustle',
        meaning: 'A very quiet sound made when something thin, such as grass or paper, moves.',
        example: 'I heard a faint rustle in the grass and stopped walking.',
        kind: 'Senses',
      },
      {
        id: 'on-the-far-side-of',
        term: 'on the far side of',
        meaning: 'Describe a place across something from where you are.',
        example: 'A red boat waited on the far side of the pool.',
        kind: 'Place',
      },
      {
        id: 'beneath-the-surface',
        term: 'beneath the surface',
        meaning: 'Describe something below the top of the water.',
        example: 'Beneath the surface, a silver fish flicked its tail.',
        kind: 'Place',
      },
      {
        id: 'wade-through',
        term: 'wade through',
        meaning: 'Walk through water that is low enough for your feet to touch the ground.',
        example: 'We waded through the water with our boots in our hands.',
        kind: 'Action',
      },
    ],
  },
  {
    id: 'lantern-town',
    title: 'Lantern Town',
    description: 'Give your characters ways to ask, suggest, disagree, thank and apologise.',
    cards: [
      {
        id: 'could-you-give-me-a-hand',
        term: 'Could you give me a hand?',
        meaning: 'Ask someone to help you.',
        example: '“Could you give me a hand? This box is heavier than it looks.”',
        kind: 'Dialogue',
      },
      {
        id: 'what-do-you-think',
        term: 'What do you think?',
        meaning: 'Ask another person to tell you their opinion.',
        example: '“We could hang the lantern here. What do you think?”',
        kind: 'Dialogue',
      },
      {
        id: 'id-rather',
        term: 'I’d rather …',
        meaning: 'Say which thing you would prefer to do.',
        example: '“I’d rather wait here until the others catch up.”',
        kind: 'Dialogue',
      },
      {
        id: 'lets-try',
        term: 'Let’s try …',
        meaning: 'Suggest something you could do together.',
        example: '“Let’s try turning the key the other way.”',
        kind: 'Dialogue',
      },
      {
        id: 'im-sorry-for',
        term: 'I’m sorry for …',
        meaning: 'Apologise for something you did and name what it was.',
        example: '“I’m sorry for leaving without you.”',
        kind: 'Dialogue',
      },
      {
        id: 'thank-you-for',
        term: 'Thank you for …',
        meaning: 'Show someone you are grateful and name what they did.',
        example: '“Thank you for saving a seat for me.”',
        kind: 'Dialogue',
      },
    ],
  },
  {
    id: 'star-observatory',
    title: 'Star Observatory',
    description: 'Link the events in a story and try a question that opens up a new ending.',
    cards: [
      {
        id: 'just-as',
        term: 'just as …',
        meaning: 'Show that two things happen at almost the same moment.',
        example: 'Just as I reached the ladder, the lights went out.',
        kind: 'Story link',
      },
      {
        id: 'by-the-time',
        term: 'by the time …',
        meaning: 'Show that something has already happened or changed when another event occurs.',
        example: 'By the time we opened the dome, the meteor shower had ended.',
        kind: 'Story link',
      },
      {
        id: 'little-did-know',
        term: 'little did … know',
        meaning: 'Hint that a character does not know something surprising that the reader will discover.',
        example: 'Little did Maya know that her telescope pointed at a secret door.',
        kind: 'Story link',
      },
      {
        id: 'as-soon-as',
        term: 'as soon as …',
        meaning: 'Show that one thing happens right after another.',
        example: 'As soon as I moved the telescope, a message appeared on the wall.',
        kind: 'Story link',
      },
      {
        id: 'what-if',
        term: 'What if …?',
        meaning: 'Ask what could happen if something in your story changed.',
        example: 'What if a distant star blinked back every time you waved?',
        kind: 'Story idea',
      },
      {
        id: 'from-that-moment-on',
        term: 'from that moment on',
        meaning: 'Show how things are different after an important event.',
        example: 'From that moment on, we looked for a message in every shooting star.',
        kind: 'Story link',
      },
    ],
  },
] as const

type MazeCard = (typeof mazeCardPacks)[number]['cards'][number]
export type BackpackCard = MazeCard | ArcadeCard
export type BackpackCardId = BackpackCard['id']

export const mazeCards: readonly MazeCard[] = mazeCardPacks.flatMap<MazeCard>(pack => pack.cards)
export const backpackCards: readonly BackpackCard[] = [...mazeCards, ...arcadeCards]
export const arcadeGameIds = Object.keys(arcadeCardPacks) as ArcadeGameId[]
export type ArcadeUnlockedLevels = Record<ArcadeGameId, number>

export function backpackCardImage(id: BackpackCardId) {
  const folder = mazeCards.some(card => card.id === id) ? '/word-maze/cards' : '/idea-playground/cards'
  return `${folder}/${id}.webp`
}

