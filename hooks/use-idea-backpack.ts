'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '@/components/lite/common'
import { arcadeCardPacks, type ArcadeGameId } from '@/lib/arcade-cards'
import { arcadeGameIds, mazeCardPacks, type ArcadeUnlockedLevels, type BackpackCard, type BackpackCardId } from '@/lib/backpack-cards'

const initialArcadeLevels = Object.fromEntries(arcadeGameIds.map(game => [game, 0])) as ArcadeUnlockedLevels

type BackpackState = {
  userId: string | null
  saved: string[]
  pending: BackpackCardId[]
  failed: BackpackCardId[]
  unlockedLevel: number
  arcadeUnlockedLevels: ArcadeUnlockedLevels
  load: 'idle' | 'loading' | 'ready' | 'error'
}

function emptyBackpack(userId: string | null): BackpackState {
  return { userId, saved: [], pending: [], failed: [], unlockedLevel: 0, arcadeUnlockedLevels: { ...initialArcadeLevels }, load: 'idle' }
}

function returnedBackpack(response: { collectedIds?: unknown; unlockedLevel?: unknown; arcadeUnlockedLevels?: unknown }) {
  if (!Array.isArray(response.collectedIds)) throw new Error('Package cards were not loaded.')
  const { unlockedLevel, arcadeUnlockedLevels: progress } = response
  if (typeof unlockedLevel !== 'number' || !Number.isInteger(unlockedLevel) || unlockedLevel < 0 || unlockedLevel >= mazeCardPacks.length) {
    throw new Error('Maze progress was not loaded.')
  }
  const arcadeUnlockedLevels = { ...initialArcadeLevels }
  if (progress !== undefined) {
    if (!progress || typeof progress !== 'object') throw new Error('Game progress was not loaded.')
    const levels = progress as Record<string, unknown>
    for (const game of arcadeGameIds) {
      const level = levels[game]
      if (typeof level !== 'number' || !Number.isInteger(level) || level < 0 || level >= arcadeCardPacks[game].levels.length) {
        throw new Error('Game progress was not loaded.')
      }
      arcadeUnlockedLevels[game] = level
    }
  }
  return { ids: response.collectedIds.filter((id): id is string => typeof id === 'string'), unlockedLevel, arcadeUnlockedLevels }
}

function mergeBackpack(current: BackpackState, response: ReturnType<typeof returnedBackpack>): BackpackState {
  const arcadeUnlockedLevels = { ...current.arcadeUnlockedLevels }
  for (const game of arcadeGameIds) {
    arcadeUnlockedLevels[game] = Math.max(arcadeUnlockedLevels[game], response.arcadeUnlockedLevels[game])
  }
  return {
    ...current,
    saved: [...new Set([...current.saved, ...response.ids])],
    failed: current.failed.filter(id => !response.ids.includes(id)),
    unlockedLevel: Math.max(current.unlockedLevel, response.unlockedLevel),
    arcadeUnlockedLevels,
  }
}

export function useIdeaBackpack(userId: string | null, active: boolean) {
  const [state, setState] = useState<BackpackState>(() => emptyBackpack(userId))
  const account = useRef(userId)
  const requests = useMemo(() => ({
    load: false,
    cards: new Map<BackpackCardId, Promise<boolean>>(),
    failed: new Set<BackpackCardId>(),
  }), [userId])
  const backpack = state.userId === userId ? state : emptyBackpack(userId)

  const update = useCallback((change: (current: BackpackState) => BackpackState) => {
    setState(current => current.userId === userId ? change(current) : current)
  }, [userId])

  useEffect(() => {
    account.current = userId
    setState(current => current.userId === userId ? current : emptyBackpack(userId))
  }, [userId])

  const load = useCallback(async () => {
    if (!userId || requests.load) return
    requests.load = true
    update(current => ({ ...current, load: 'loading' }))
    try {
      const response = returnedBackpack(await api('/api/idea-backpack'))
      for (const id of requests.failed) if (response.ids.includes(id)) requests.failed.delete(id)
      update(current => ({ ...mergeBackpack(current, response), load: 'ready' }))
    } catch {
      update(current => ({ ...current, load: 'error' }))
    } finally {
      requests.load = false
    }
  }, [requests, update, userId])

  useEffect(() => {
    if (active && backpack.load === 'idle') void load()
  }, [active, backpack.load, load])

  const collect = useCallback((id: BackpackCardId) => {
    if (!userId || account.current !== userId) return Promise.resolve(false)
    const pending = requests.cards.get(id)
    if (pending) return pending
    if (backpack.saved.includes(id)) return Promise.resolve(true)
    requests.failed.delete(id)
    update(current => ({
      ...current,
      pending: [...current.pending, id],
      failed: current.failed.filter(card => card !== id),
    }))
    const save = (async () => {
      try {
        const response = returnedBackpack(await api('/api/idea-backpack', { id }))
        if (!response.ids.includes(id)) throw new Error('The card was not saved.')
        for (const card of requests.failed) if (response.ids.includes(card)) requests.failed.delete(card)
        update(current => ({
          ...mergeBackpack(current, response),
          pending: current.pending.filter(card => card !== id),
        }))
        return true
      } catch {
        requests.failed.add(id)
        update(current => ({
          ...current,
          pending: current.pending.filter(card => card !== id),
          failed: current.saved.includes(id) ? current.failed : [...current.failed, id],
        }))
        return false
      } finally {
        requests.cards.delete(id)
      }
    })()
    requests.cards.set(id, save)
    return save
  }, [backpack.saved, requests, update, userId])

  const settleCardSaves = useCallback(async (cards: readonly BackpackCard[]) => {
    // A finish may immediately follow the final pickup while its save is still in flight.
    await Promise.all(cards.map(async card => {
      await requests.cards.get(card.id)
      if (requests.failed.has(card.id) && !await collect(card.id)) {
        throw new Error('Some cards are waiting to be saved.')
      }
    }))
  }, [collect, requests])

  const completeLevel = useCallback(async (id: string) => {
    const pack = mazeCardPacks.find(level => level.id === id)
    if (!userId || account.current !== userId || !pack) throw new Error('Maze progress could not be saved.')
    await settleCardSaves(pack.cards)
    if (account.current !== userId) throw new Error('Maze progress could not be saved.')

    const response = returnedBackpack(await api('/api/idea-backpack', { completeLevel: pack.id }))
    update(current => mergeBackpack(current, response))
    return response.unlockedLevel
  }, [settleCardSaves, update, userId])

  const completeArcadeLevel = useCallback(async (game: ArcadeGameId, level: number) => {
    const cards = arcadeCardPacks[game].levels[level]
    if (!userId || account.current !== userId || !cards) throw new Error('Game progress could not be saved.')
    await settleCardSaves(cards)
    if (account.current !== userId) throw new Error('Game progress could not be saved.')

    const response = returnedBackpack(await api('/api/idea-backpack', { completeArcadeLevel: { game, level } }))
    update(current => mergeBackpack(current, response))
    return response.arcadeUnlockedLevels[game]
  }, [settleCardSaves, update, userId])

  function retry() {
    if (backpack.load === 'error') void load()
    for (const id of backpack.failed) void collect(id)
  }

  return {
    collectedIds: [...new Set([...backpack.saved, ...backpack.pending, ...backpack.failed])],
    unlockedLevel: backpack.unlockedLevel,
    arcadeUnlockedLevels: backpack.arcadeUnlockedLevels,
    loading: backpack.load === 'idle' || backpack.load === 'loading',
    loadFailed: backpack.load === 'error',
    saveFailed: backpack.failed.length > 0,
    collect,
    completeLevel,
    completeArcadeLevel,
    retry,
  }
}
