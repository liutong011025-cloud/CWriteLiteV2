'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

type Note = readonly [frequency: number, offset: number, length: number]

const effects = {
  start: [[392, 0, .06], [523, .055, .075]],
  card: [[523, 0, .075], [659, .065, .075], [784, .13, .15]],
  caught: [[294, 0, .11], [220, .09, .105], [147, .175, .16]],
  clear: [[523, 0, .07], [659, .07, .07], [784, .14, .08], [1047, .22, .19]],
  launch: [[392, 0, .07], [659, .038, .055]],
  pop: [[349, 0, .08], [698, .022, .09]],
  tap: [[262, 0, .075]],
} satisfies Record<string, Note[]>

export function useWordMazeSound() {
  const [enabled, setEnabled] = useState(true)
  const enabledRef = useRef(true)
  const audio = useRef<AudioContext | null>(null)

  useEffect(() => {
    try { enabledRef.current = localStorage.getItem('cwrite-word-maze-sound') !== 'off' } catch {}
    setEnabled(enabledRef.current)
    return () => {
      void audio.current?.close().catch(() => {})
      audio.current = null
    }
  }, [])

  const unlock = useCallback(() => {
    if (!enabledRef.current) return
    try {
      const Context = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (Context && !audio.current) audio.current = new Context()
      if (audio.current?.state === 'suspended') void audio.current.resume().catch(() => {})
    } catch {
      // The maze remains playable when the browser blocks audio.
    }
  }, [])

  const play = useCallback((effect: keyof typeof effects) => {
    if (!enabledRef.current) return
    const context = audio.current
    if (context?.state !== 'running') return
    for (const [frequency, offset, length] of effects[effect]) {
      const oscillator = context.createOscillator()
      const volume = context.createGain()
      const start = context.currentTime + offset
      const bubbleSound = effect === 'launch' || effect === 'pop' || effect === 'tap'
      oscillator.type = effect === 'caught' || bubbleSound ? 'triangle' : 'square'
      oscillator.frequency.value = frequency
      volume.gain.setValueAtTime(.001, start)
      volume.gain.exponentialRampToValueAtTime(bubbleSound ? .048 : .035, start + .009)
      volume.gain.exponentialRampToValueAtTime(.001, start + length)
      oscillator.connect(volume)
      volume.connect(context.destination)
      oscillator.onended = () => {
        oscillator.disconnect()
        volume.disconnect()
      }
      oscillator.start(start)
      oscillator.stop(start + length)
    }
  }, [])

  const toggle = () => {
    const next = !enabledRef.current
    enabledRef.current = next
    setEnabled(next)
    try { localStorage.setItem('cwrite-word-maze-sound', next ? 'on' : 'off') } catch {}
    if (next) unlock()
    else if (audio.current?.state === 'running') void audio.current.suspend().catch(() => {})
  }

  return { enabled, unlock, play, toggle }
}
