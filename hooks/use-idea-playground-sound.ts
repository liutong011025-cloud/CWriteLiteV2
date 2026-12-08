'use client'

import { useEffect, useState } from 'react'

const preferenceKey = 'cwrite-idea-playground-sound'
const clips = new Map<string, Promise<AudioBuffer>>()
let audioContext: AudioContext | null = null

function soundEnabled() {
  try { return localStorage.getItem(preferenceKey) !== 'off' } catch { return true }
}

function getAudioContext() {
  try {
    const Context = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (Context && (!audioContext || audioContext.state === 'closed')) audioContext = new Context()
    return audioContext
  } catch {
    return null
  }
}

export function prepareIdeaPlaygroundSound() {
  if (!soundEnabled()) return
  const context = getAudioContext()
  // Run from the village's entry click, while the browser grants a user gesture.
  if (context && context.state !== 'running') void context.resume().catch(() => {})
}

function loadClip(context: AudioContext, cue: string) {
  const cached = clips.get(cue)
  if (cached) return cached

  const pending = fetch(`/idea-playground/sounds/${cue}.mp3`)
    .then(response => {
      if (!response.ok) throw new Error('Door sound could not load.')
      return response.arrayBuffer()
    })
    .then(bytes => context.decodeAudioData(bytes))
    .catch(error => {
      clips.delete(cue)
      throw error
    })
  clips.set(cue, pending)
  return pending
}

export function useIdeaPlaygroundSound(cue: string | null, availableCues: readonly string[]) {
  const [enabled, setEnabled] = useState(true)

  useEffect(() => { setEnabled(soundEnabled()) }, [])

  useEffect(() => {
    if (!enabled || !soundEnabled()) return
    const context = audioContext ?? (navigator.userActivation?.hasBeenActive ? getAudioContext() : null)
    if (!context) return
    for (const id of availableCues) void loadClip(context, id).catch(() => {})
  }, [availableCues, enabled])

  useEffect(() => {
    if (!cue || !enabled || !soundEnabled()) return
    const context = getAudioContext()
    if (!context) return

    let cancelled = false
    let source: AudioBufferSourceNode | null = null
    let volume: GainNode | null = null

    function disconnect() {
      source?.disconnect()
      volume?.disconnect()
      source = null
      volume = null
    }

    function stop() {
      cancelled = true
      if (!source) return
      source.onended = null
      try { source.stop() } catch {}
      disconnect()
    }

    function handleVisibility() {
      if (document.hidden) stop()
    }

    const resumed = context.state === 'running' ? Promise.resolve() : context.resume()
    void Promise.all([loadClip(context, cue), resumed]).then(([buffer]) => {
      if (cancelled || document.hidden || context.state !== 'running' || !soundEnabled()) return
      source = context.createBufferSource()
      volume = context.createGain()
      source.buffer = buffer
      volume.gain.value = .78
      source.connect(volume).connect(context.destination)
      source.onended = disconnect
      source.start()
    }).catch(() => {})

    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      stop()
    }
  }, [cue, enabled])

  function toggle() {
    const next = !enabled
    try { localStorage.setItem(preferenceKey, next ? 'on' : 'off') } catch {}
    setEnabled(next)
    if (next) prepareIdeaPlaygroundSound()
  }

  return { enabled, toggle }
}
