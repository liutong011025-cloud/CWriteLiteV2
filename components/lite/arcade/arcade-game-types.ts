export type ArcadeLevel = 0 | 1
export type ArcadeSlot = 0 | 1 | 2
export type ArcadeEffect = 'launch' | 'pop' | 'tap'

export type ArcadeGameProps = {
  level: ArcadeLevel
  paused: boolean
  onCollect: (slot: ArcadeSlot) => void
  onComplete: () => void
  onEffect?: (effect: ArcadeEffect) => void
}
