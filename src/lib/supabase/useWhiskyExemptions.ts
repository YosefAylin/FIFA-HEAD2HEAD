'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { hasSupabaseConfig } from '@/lib/supabase/client'
import { whiskyExemptPlayer, type WhiskyExemptPlayer } from '@/lib/supabase/standings'
import {
  fetchWhiskyExemptions,
  setManualExemption,
  subscribeToManualExemptions,
  type WhiskyExemptionIds,
} from '@/lib/supabase/whiskyExemptions'
import type { Match, Player } from '@/lib/types/database'

export interface WhiskyExemptionState {
  loading: boolean
  /** Latest gameweek's whisky bringer — exempt by default. */
  autoBringer: WhiskyExemptPlayer | null
  /** Players a human marked exempt this week. */
  manualIds: string[]
  /** Automatic + manual, ready for filtering the odds/vote. */
  exemptIds: Set<string>
  /** True when the exemption is automatic (the latest bringer). */
  isAuto: (playerId: string) => boolean
  toggle: (playerId: string, exempt: boolean) => Promise<void>
}

/**
 * The whisky-exemption store shared by the odds card and the survey: the
 * latest gameweek's bringer is exempt by default, plus any manual pardons
 * saved for the current week. Any player (including the auto one) can be
 * toggled on/off.
 */
export function useWhiskyExemptions(
  weekKey: string,
  players: Player[],
  matches: Match[]
): WhiskyExemptionState {
  const [stored, setStored] = useState<WhiskyExemptionIds>({
    playerIds: [],
    hiddenAutoIds: [],
  })
  const [loading, setLoading] = useState(true)

  const autoBringer = useMemo(() => whiskyExemptPlayer(players, matches), [players, matches])

  const refresh = useCallback(async () => {
    if (!hasSupabaseConfig()) {
      setLoading(false)
      return
    }
    try {
      setStored(await fetchWhiskyExemptions(weekKey))
    } catch {
      // settings table missing → no manual exemptions
      setStored({ playerIds: [], hiddenAutoIds: [] })
    } finally {
      setLoading(false)
    }
  }, [weekKey])

  useEffect(() => {
    void refresh()
    if (!hasSupabaseConfig()) return
    return subscribeToManualExemptions(weekKey, setStored)
  }, [refresh, weekKey])

  const toggle = useCallback(
    async (playerId: string, exempt: boolean) => {
      const isAuto = autoBringer?.playerId === playerId
      setStored((prev) => ({
        playerIds: exempt
          ? [...new Set([...prev.playerIds, playerId])]
          : prev.playerIds.filter((id) => id !== playerId),
        hiddenAutoIds: exempt
          ? prev.hiddenAutoIds.filter((id) => id !== playerId)
          : isAuto
            ? [...new Set([...prev.hiddenAutoIds, playerId])]
            : prev.hiddenAutoIds,
      }))
      try {
        await setManualExemption(weekKey, playerId, exempt, isAuto)
      } catch {
        // settings table missing — keep the optimistic in-memory state
      }
    },
    [weekKey, autoBringer]
  )

  const exemptIds = useMemo(() => {
    const ids = new Set(stored.playerIds)
    if (autoBringer && !stored.hiddenAutoIds.includes(autoBringer.playerId)) {
      ids.add(autoBringer.playerId)
    }
    return ids
  }, [autoBringer, stored])

  const isAuto = useCallback((playerId: string) => autoBringer?.playerId === playerId, [autoBringer])

  return {
    loading,
    autoBringer,
    manualIds: stored.playerIds,
    exemptIds,
    isAuto,
    toggle,
  }
}
