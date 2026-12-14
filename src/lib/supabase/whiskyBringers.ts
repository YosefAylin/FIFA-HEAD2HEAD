import { fetchSetting, subscribeToSettingChange, upsertSetting } from '@/lib/supabase/settings'
import { bestTies } from '@/lib/supabase/stats'
import { regularsOnly } from '@/lib/utils/playerHelpers'
import type { Player } from '@/lib/types/database'

/**
 * Manually tracked whisky bringers per week, split into two kinds:
 * - `mandatory`: the single player who owed a bottle from last week's loss
 *   (confirmed after the week: did they actually bring it?).
 * - `generous`: players who brought just because — the שולחן נדיב table.
 * Stored as `{ weeks: { [weekKey]: { mandatory?: { playerId, brought }, generous: string[] } } }`.
 */
export const WHISKY_BRINGERS_KEY = 'whisky_bringers'

export interface WhiskyBringerMandatory {
  playerId: string
  /** True once confirmed that the mandatory bringer actually brought the bottle. */
  brought: boolean
}

export interface WhiskyBringerWeek {
  mandatory?: WhiskyBringerMandatory
  generous: string[]
}

export type WhiskyBringerHistory = Record<string, WhiskyBringerWeek>

function toStringArray(value: unknown): string[] {
  if (typeof value === 'string') return value ? [value] : []
  if (!Array.isArray(value)) return []
  return [...new Set(value.filter((id): id is string => typeof id === 'string' && id.length > 0))]
}

function parseWeek(raw: unknown): WhiskyBringerWeek | null {
  // Legacy shape: a bare list of players per week (no mandatory/generous split).
  if (Array.isArray(raw) || typeof raw === 'string') {
    const ids = toStringArray(raw)
    return ids.length ? { generous: ids } : null
  }
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  const generous = toStringArray(obj.generous)
  let mandatory: WhiskyBringerMandatory | undefined
  if (obj.mandatory && typeof obj.mandatory === 'object' && !Array.isArray(obj.mandatory)) {
    const m = obj.mandatory as Record<string, unknown>
    if (typeof m.playerId === 'string' && m.playerId) {
      mandatory = { playerId: m.playerId, brought: m.brought === true }
    }
  }
  if (!mandatory && !generous.length) return null
  return { mandatory, generous }
}

function parseHistory(value: Record<string, unknown> | null): WhiskyBringerHistory {
  const weeks = value?.weeks
  if (!weeks || typeof weeks !== 'object' || Array.isArray(weeks)) return {}
  const history: WhiskyBringerHistory = {}
  for (const [week, raw] of Object.entries(weeks as Record<string, unknown>)) {
    const parsed = parseWeek(raw)
    if (parsed) history[week] = parsed
  }
  return history
}

export async function fetchWhiskyBringers(): Promise<WhiskyBringerHistory> {
  return parseHistory(await fetchSetting(WHISKY_BRINGERS_KEY))
}

async function saveHistory(history: WhiskyBringerHistory): Promise<WhiskyBringerHistory> {
  await upsertSetting(WHISKY_BRINGERS_KEY, { weeks: history })
  return history
}

function withWeek(history: WhiskyBringerHistory, weekKey: string, week: WhiskyBringerWeek): WhiskyBringerHistory {
  const next = { ...history }
  if (!week.mandatory && !week.generous.length) delete next[weekKey]
  else next[weekKey] = week
  return next
}

export async function setWeekGenerousBringers(
  weekKey: string,
  playerIds: string[]
): Promise<WhiskyBringerHistory> {
  const current = await fetchWhiskyBringers()
  const existing = current[weekKey]
  const week: WhiskyBringerWeek = {
    mandatory: existing?.mandatory,
    generous: [...new Set(playerIds)],
  }
  return saveHistory(withWeek(current, weekKey, week))
}

export async function setWeekMandatoryBringer(
  weekKey: string,
  playerId: string,
  brought: boolean
): Promise<WhiskyBringerHistory> {
  const current = await fetchWhiskyBringers()
  const existing = current[weekKey]
  const generous = brought
    ? (existing?.generous ?? []).filter((id) => id !== playerId)
    : (existing?.generous ?? [])
  const week: WhiskyBringerWeek = {
    mandatory: { playerId, brought },
    generous,
  }
  return saveHistory(withWeek(current, weekKey, week))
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

/** Active regulars who brought just because (שולחן נדיב), most generous first. */
export function generousWhiskyBringers(
  history: WhiskyBringerHistory,
  players: Player[]
): { playerId: string; name: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const week of Object.values(history)) {
    for (const playerId of week.generous) {
      counts.set(playerId, (counts.get(playerId) ?? 0) + 1)
    }
  }
  return regularsOnly(players)
    .filter((p) => p.is_active !== false)
    .map((p) => ({ playerId: p.id, name: p.name, count: counts.get(p.id) ?? 0 }))
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

/**
 * The active regular with the most confirmed mandatory whisky brings (tie-aware).
 * Guests and inactive players are ignored; null when nothing was confirmed.
 */
export function mostWhiskyBringers(
  history: WhiskyBringerHistory,
  players: Player[]
): WhiskyBringerRecord | null {
  const counts = new Map<string, number>()
  for (const week of Object.values(history)) {
    if (week.mandatory?.brought) {
      counts.set(week.mandatory.playerId, (counts.get(week.mandatory.playerId) ?? 0) + 1)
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
