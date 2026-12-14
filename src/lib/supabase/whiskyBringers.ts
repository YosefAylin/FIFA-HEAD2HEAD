import { fetchSetting, subscribeToSettingChange, upsertSetting } from '@/lib/supabase/settings'
import { bestTies } from '@/lib/supabase/stats'
import { regularsOnly } from '@/lib/utils/playerHelpers'
import type { Player } from '@/lib/types/database'

/**
 * Manually recorded whisky bringers, any number per week (`{ weeks: { week:
 * player_id[] } }`). Kept separate from the rule-derived auto exemption: only
 * entries saved here count toward the "most whisky bringers" record.
 */
export const WHISKY_BRINGERS_KEY = 'whisky_bringers'

/** Map of week key (Saturday YYYY-MM-DD) → player ids who brought the whisky. */
export type WhiskyBringerHistory = Record<string, string[]>

function toStringArray(value: unknown): string[] {
  if (typeof value === 'string') return value ? [value] : []
  if (!Array.isArray(value)) return []
  return [...new Set(value.filter((id): id is string => typeof id === 'string' && id.length > 0))]
}

function parseHistory(value: Record<string, unknown> | null): WhiskyBringerHistory {
  const weeks = value?.weeks
  if (!weeks || typeof weeks !== 'object' || Array.isArray(weeks)) return {}
  const history: WhiskyBringerHistory = {}
  for (const [week, raw] of Object.entries(weeks as Record<string, unknown>)) {
    const ids = toStringArray(raw)
    if (ids.length) history[week] = ids
  }
  return history
}

export async function fetchWhiskyBringers(): Promise<WhiskyBringerHistory> {
  return parseHistory(await fetchSetting(WHISKY_BRINGERS_KEY))
}

export async function setWeekWhiskyBringers(
  weekKey: string,
  playerIds: string[]
): Promise<WhiskyBringerHistory> {
  const current = await fetchWhiskyBringers()
  const next = { ...current }
  const ids = [...new Set(playerIds)]
  if (ids.length) next[weekKey] = ids
  else delete next[weekKey]
  await upsertSetting(WHISKY_BRINGERS_KEY, { weeks: next })
  return next
}

/** Subscribe to manual whisky-bringer changes. Returns an unsubscribe fn. */
export function subscribeToWhiskyBringers(
  callback: (history: WhiskyBringerHistory) => void
): () => void {
  return subscribeToSettingChange((row) => {
    if (row.key !== WHISKY_BRINGERS_KEY) return
    callback(parseHistory(row.value ?? null))
  })
}

export interface WhiskyBringerRecord {
  name: string
  count: number
  tie?: string[]
}

/**
 * The active regular with the most manually recorded whisky brings (tie-aware).
 * Guests and inactive players are ignored; null when no manual entries exist.
 */
export function mostWhiskyBringers(
  history: WhiskyBringerHistory,
  players: Player[]
): WhiskyBringerRecord | null {
  const counts = new Map<string, number>()
  for (const ids of Object.values(history)) {
    for (const playerId of ids) {
      counts.set(playerId, (counts.get(playerId) ?? 0) + 1)
    }
  }
  const entries = regularsOnly(players)
    .filter((p) => p.is_active !== false)
    .map((p) => ({ name: p.name, value: counts.get(p.id) ?? 0 }))
    .filter((e) => e.value > 0)
    .sort((a, b) => b.value - a.value)
  if (!entries.length) return null
  const top = bestTies(entries)!
  return { name: top.name, count: top.value, tie: top.tie }
}
