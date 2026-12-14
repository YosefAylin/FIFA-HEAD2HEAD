'use client'

import { useCallback, useEffect, useState } from 'react'
import { hasSupabaseConfig } from '@/lib/supabase/client'
import {
  fetchWhiskyBringers,
  setWeekGenerousBringers,
  setWeekMandatoryBringer,
  subscribeToWhiskyBringers,
  type WhiskyBringerHistory,
  type WhiskyBringerWeek,
} from '@/lib/supabase/whiskyBringers'

/** Manual per-week whisky bringer list, shared by the records board editor. */
export function useWhiskyBringers() {
  const [history, setHistory] = useState<WhiskyBringerHistory>({})
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    if (!hasSupabaseConfig()) {
      setLoading(false)
      return
    }
    try {
      setHistory(await fetchWhiskyBringers())
    } catch {
      // settings table missing → no manual bringers
      setHistory({})
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
    if (!hasSupabaseConfig()) return
    return subscribeToWhiskyBringers(setHistory)
  }, [refresh])

  const updateLocal = useCallback(
    (weekKey: string, update: (week: WhiskyBringerWeek) => WhiskyBringerWeek) => {
      setHistory((prev) => {
        const current: WhiskyBringerWeek = prev[weekKey] ?? { generous: [] }
        const nextWeek = update({ ...current, generous: [...current.generous] })
        const next = { ...prev }
        if (!nextWeek.mandatory && !nextWeek.generous.length) delete next[weekKey]
        else next[weekKey] = nextWeek
        return next
      })
    },
    []
  )

  const setGenerous = useCallback(
    async (weekKey: string, playerIds: string[]) => {
      const ids = [...new Set(playerIds)]
      updateLocal(weekKey, (week) => ({ ...week, generous: ids }))
      try {
        await setWeekGenerousBringers(weekKey, ids)
      } catch {
        // settings table missing — keep the optimistic in-memory state
      }
    },
    [updateLocal]
  )

  const setMandatory = useCallback(
    async (weekKey: string, playerId: string, brought: boolean) => {
      updateLocal(weekKey, (week) => ({
        mandatory: { playerId, brought },
        generous: brought ? week.generous.filter((id) => id !== playerId) : week.generous,
      }))
      try {
        await setWeekMandatoryBringer(weekKey, playerId, brought)
      } catch {
        // settings table missing — keep the optimistic in-memory state
      }
    },
    [updateLocal]
  )

  return { history, loading, setGenerous, setMandatory }
}
