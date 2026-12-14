import { fetchSetting, subscribeToSettingChange, upsertSetting } from '@/lib/supabase/settings'

/**
 * Whisky exemptions, stored under one `settings` key and scoped to a week
 * (`{ week, player_ids, hidden_auto_ids }`) so last week's pardons never leak
 * forward. The latest gameweek's whisky bringer is exempt automatically; this
 * store also tracks extra players a human marked as פטור and auto-exempt
 * players the group toggled back on.
 */
export const WHISKY_EXEMPTIONS_KEY = 'whisky_exemptions'

interface StoredExemptions {
  week?: unknown
  player_ids?: unknown
  hidden_auto_ids?: unknown
}

export interface WhiskyExemptionIds {
  /** Players a human marked exempt this week. */
  playerIds: string[]
  /** Auto-exempt players a human explicitly turned off this week. */
  hiddenAutoIds: string[]
}

function toStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((id): id is string => typeof id === 'string')
    : []
}

function parseIds(value: Record<string, unknown> | null, weekKey: string): WhiskyExemptionIds {
  const stored = value as StoredExemptions | null
  if (!stored || stored.week !== weekKey) return { playerIds: [], hiddenAutoIds: [] }
  return {
    playerIds: toStringArray(stored.player_ids),
    hiddenAutoIds: toStringArray(stored.hidden_auto_ids),
  }
}

export async function fetchWhiskyExemptions(weekKey: string): Promise<WhiskyExemptionIds> {
  return parseIds(await fetchSetting(WHISKY_EXEMPTIONS_KEY), weekKey)
}

export async function setWhiskyExemptions(
  weekKey: string,
  ids: WhiskyExemptionIds
): Promise<void> {
  await upsertSetting(WHISKY_EXEMPTIONS_KEY, {
    week: weekKey,
    player_ids: [...new Set(ids.playerIds)],
    hidden_auto_ids: [...new Set(ids.hiddenAutoIds)],
  })
}

export async function setManualExemption(
  weekKey: string,
  playerId: string,
  exempt: boolean,
  isAuto = false
): Promise<WhiskyExemptionIds> {
  const current = await fetchWhiskyExemptions(weekKey)
  const next: WhiskyExemptionIds = exempt
    ? {
        playerIds: [...new Set([...current.playerIds, playerId])],
        hiddenAutoIds: current.hiddenAutoIds.filter((id) => id !== playerId),
      }
    : {
        playerIds: current.playerIds.filter((id) => id !== playerId),
        hiddenAutoIds: isAuto
          ? [...new Set([...current.hiddenAutoIds, playerId])]
          : current.hiddenAutoIds,
      }
  await setWhiskyExemptions(weekKey, next)
  return next
}

/** Subscribe to exemption changes. Returns an unsubscribe fn. */
export function subscribeToManualExemptions(
  weekKey: string,
  callback: (ids: WhiskyExemptionIds) => void
): () => void {
  return subscribeToSettingChange((row) => {
    if (row.key !== WHISKY_EXEMPTIONS_KEY) return
    callback(parseIds(row.value ?? null, weekKey))
  })
}
