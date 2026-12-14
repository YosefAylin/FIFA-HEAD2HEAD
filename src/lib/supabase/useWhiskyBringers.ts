'use client'

import { useCallback, useEffect, useState } from 'react'
import { hasSupabaseConfig } from '@/lib/supabase/client'
import {
  fetchWhiskyBringers,
  setWeekWhiskyBringers,
  subscribeToWhiskyBringers,
  type WhiskyBringerHistory,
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

  const setBringers = useCallback(async (weekKey: string, playerIds: string[]) => {
    const ids = [...new Set(playerIds)]
    setHistory((prev) => {
      const next = { ...prev }
      if (ids.length) next[weekKey] = ids
      else delete next[weekKey]
      return next
    })
    try {
      await setWeekWhiskyBringers(weekKey, ids)
    } catch {
      // settings table missing — keep the optimistic in-memory state
    }
  }, [])

  return { history, loading, setBringers }
}
