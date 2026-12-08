export const arcadeCardPacks = {
  'river-crossing': {
    title: 'River Crossing',
    levels: [
      [
        {"id":"river-backwards","term":"What if the river flowed backwards?","meaning":"Imagine how a change in the setting could change what your characters do.","example":"What if the river flowed backwards and carried our raft home?","kind":"Story idea"},
        {"id":"river-misty-bank","term":"a misty riverbank","meaning":"A river’s edge with thin clouds hanging close to the ground.","example":"We could only see a little lantern on the misty riverbank.","kind":"Place"},
        {"id":"river-rushing-water","term":"rushing water","meaning":"Water moving fast enough to make a loud sound.","example":"The rushing water drowned out our footsteps.","kind":"Senses"},
      ],
      [
        {"id":"river-hopping-stones","term":"What if the stepping stones moved?","meaning":"Ask what would happen if an everyday object behaved in an unexpected way.","example":"What if the stepping stones moved every time we looked away?","kind":"Story idea"},
        {"id":"river-slippery-log","term":"a slippery log","meaning":"A piece of wood that is hard to stand on because its surface is wet or smooth.","example":"I bent my knees to balance on the slippery log.","kind":"Place"},
        {"id":"river-under-foot","term":"beneath my feet","meaning":"Describe something directly below where a character is standing.","example":"Beneath my feet, the wooden raft rocked from side to side.","kind":"Place"},
      ],
    ],
  },
  'star-rescue': {
    title: 'Star Stack',
    levels: [
      [
        {"id":"star-all-right","term":"Are you all right?","meaning":"Ask someone if they are safe or need help.","example":"“Are you all right?” asked Tia, reaching for her friend’s hand.","kind":"Dialogue"},
        {"id":"star-dodge","term":"dodge","meaning":"Move quickly to one side to avoid something.","example":"I dodged a rolling toolbox and reached the control panel.","kind":"Action"},
        {"id":"star-hold-on","term":"Hold on!","meaning":"Tell someone to wait or to keep holding something tightly.","example":"“Hold on!” said Jun. “I’m pulling you back to the platform.”","kind":"Dialogue"},
      ],
      [
        {"id":"star-another-way","term":"We should look for another way.","meaning":"Suggest trying a different route or plan.","example":"“We should look for another way,” Maya said when the door jammed.","kind":"Dialogue"},
        {"id":"star-flickered","term":"flickered","meaning":"Shone unsteadily, fading and brightening again very quickly.","example":"The lights flickered as the last crate slid open.","kind":"Senses"},
        {"id":"star-thanks-waiting","term":"Thank you for waiting.","meaning":"Tell someone you are grateful they stayed until you were ready.","example":"“Thank you for waiting,” I said as we reached the rescue gate.","kind":"Dialogue"},
      ],
    ],
  },
  'bubble-pop': {
    title: 'Bubble Pop',
    levels: [
      [
        {"id":"bubble-actions","term":"Actions speak louder than words.","meaning":"What someone does can tell you more than what they say.","example":"I knew Bo cared when he stopped to tie my broken shoe.","kind":"Proverb"},
        {"id":"bubble-quiet-mouse","term":"as quiet as a mouse","meaning":"Describe someone or something making very little sound.","example":"Nia was as quiet as a mouse as she slipped past the sleeping cat.","kind":"Description"},
        {"id":"bubble-look-leap","term":"Look before you leap.","meaning":"Think about what might happen before you make a decision.","example":"I checked how deep the puddle was before jumping. Look before you leap!","kind":"Proverb"},
      ],
      [
        {"id":"bubble-stitch-time","term":"A stitch in time saves nine.","meaning":"Fix a small problem early before it becomes much harder to solve.","example":"I repaired the tiny tear in my bag before it grew bigger.","kind":"Proverb"},
        {"id":"bubble-soft-whisper","term":"soft as a whisper","meaning":"Describe something with a very gentle touch or sound.","example":"The first snowflake landed on my sleeve, soft as a whisper.","kind":"Description"},
        {"id":"bubble-drifted-away","term":"drifted away","meaning":"Moved away gently and slowly without being pushed or steered.","example":"The last bubble drifted away on the evening breeze.","kind":"Action"},
      ],
    ],
  },
} as const

export const arcadePhraseCards = [
  {"id":"phrase-when","term":"When …","meaning":"Show when something happened.","example":"When the tide went out, a silver shell appeared.","kind":"Sentence pattern"},
  {"id":"phrase-while","term":"While …","meaning":"Show two things happening at the same time.","example":"While I crossed the bridge, a crab hid under the rocks.","kind":"Sentence pattern"},
  {"id":"phrase-if","term":"If …","meaning":"Show what might happen if something is true.","example":"If we follow the footprints, we might find the lost key.","kind":"Sentence pattern"},
] as const

export type ArcadeGameId = keyof typeof arcadeCardPacks
export type ArcadeCard = (typeof arcadeCardPacks)[ArcadeGameId]['levels'][number][number] | (typeof arcadePhraseCards)[number]
export type ArcadeCardId = ArcadeCard['id']

export const arcadeProgressVersion = {
  'river-crossing': 1,
  'star-rescue': 2,
  'bubble-pop': 2,
} as const satisfies Record<ArcadeGameId, number>

export const arcadeCards: readonly ArcadeCard[] = [
  ...arcadePhraseCards,
  ...Object.values(arcadeCardPacks).flatMap<ArcadeCard>(pack => [...pack.levels[0], ...pack.levels[1]]),
]
