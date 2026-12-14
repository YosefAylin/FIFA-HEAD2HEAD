import { describe, expect, it } from 'vitest'
import { computeCareerRecords, computeFunFacts, computePlayerStats, outcomesForPlayer } from './stats'
import type { Match, Player } from '@/lib/types/database'

function player(id: string, name: string): Player {
  return { id, name, profile_picture_url: null, created_at: '2026-01-01T00:00:00Z' }
}

const a = player('a', 'יוסף')
const b = player('b', 'ספי')
const c = player('c', 'אשגרה')
const players = [a, b, c]

function match(
  id: string,
  home: string,
  away: string,
  hs: number,
  as: number,
  createdAt: string
): Match {
  return {
    id,
    game_mode: '1v1',
    home_player_1_id: home,
    home_player_2_id: null,
    home_score: hs,
    home_team_name: null,
    away_player_1_id: away,
    away_player_2_id: null,
    away_score: as,
    away_team_name: null,
    week_start_date: createdAt.slice(0, 10),
    created_at: createdAt,
    deleted_at: null,
  }
}

describe('outcomesForPlayer', () => {
  it('orders by full created_at, not the shared week_start_date', () => {
    // Feed arrives newest-first; two matches share a week but differ in time.
    const matches = [
      match('m4', 'a', 'b', 0, 1, '2026-08-15T20:00:00Z'),
      match('m3', 'a', 'b', 2, 0, '2026-08-15T18:00:00Z'),
      match('m2', 'a', 'b', 2, 0, '2026-08-08T20:00:00Z'),
      match('m1', 'a', 'b', 2, 0, '2026-08-08T18:00:00Z'),
    ]
    const outcomes = outcomesForPlayer(matches, 'a')
    expect(outcomes.map((o) => o.result)).toEqual(['W', 'W', 'W', 'L'])
  })
})

describe('computeCareerRecords.currentWinStreak', () => {
  it('anchors on the player’s most recent match, not the first-seen match', () => {
    // Chronologically יוסף wins three then loses his latest. The feed is
    // newest-first, so a naive (un-sorted) read would wrongly see a 3-run.
    const matches = [
      match('m4', 'a', 'b', 0, 1, '2026-08-15T20:00:00Z'),
      match('m3', 'a', 'b', 2, 0, '2026-08-15T19:00:00Z'),
      match('m2', 'a', 'b', 2, 0, '2026-08-15T18:00:00Z'),
      match('m1', 'a', 'b', 2, 0, '2026-08-15T17:00:00Z'),
    ]
    expect(computePlayerStats(matches, 'a').currentStreak).toBe('L')
    expect(computeCareerRecords(matches, players).currentWinStreak).toBeNull()
  })

  it('reports the longest active run, ignoring one-off wins', () => {
    const matches = [
      match('m1', 'a', 'b', 0, 1, '2026-08-15T17:00:00Z'), // יוסף loses first
      match('m2', 'a', 'b', 2, 0, '2026-08-15T18:00:00Z'),
      match('m3', 'a', 'b', 2, 0, '2026-08-15T19:00:00Z'),
      match('m4', 'a', 'b', 2, 0, '2026-08-15T20:00:00Z'),
    ]
    const record = computeCareerRecords(matches, players).currentWinStreak
    expect(record?.name).toBe('יוסף')
    expect(record?.length).toBe(3)
  })

  it('ignores a single win (not a streak)', () => {
    const matches = [match('m1', 'a', 'b', 2, 0, '2026-08-15T18:00:00Z')]
    expect(computeCareerRecords(matches, players).currentWinStreak).toBeNull()
  })
})

describe('computeFunFacts', () => {
  it('uses only the most recent gameweek for the facts', () => {
    const matches = [
      // Older week — big numbers that must not leak into this week's facts.
      match('m1', 'a', 'b', 9, 0, '2026-08-08T18:00:00Z'),
      match('m2', 'b', 'c', 2, 2, '2026-08-08T19:00:00Z'),
      // Latest week.
      match('m3', 'a', 'b', 4, 3, '2026-08-15T18:00:00Z'),
      match('m4', 'b', 'c', 0, 2, '2026-08-15T19:00:00Z'),
    ]
    const facts = computeFunFacts(matches, players)
    const titles = facts.map((f) => f.title)
    expect(titles).toContain('מלך השערים')
    expect(titles).toContain('המשחק המטורף')
    const scorer = facts.find((f) => f.title === 'מלך השערים')
    expect(scorer?.holder).toBe('יוסף')
    expect(scorer?.detail).toBe('4 שערים') // ignoring the 9-goal game from the older week
    const wild = facts.find((f) => f.title === 'המשחק המטורף')
    expect(wild?.detail).toBe('7 שערים') // 4-3 in the latest week, not the 9-0
  })

  it('returns an empty list with no matches', () => {
    expect(computeFunFacts([], players)).toEqual([])
  })
})

describe('computeCareerRecords active players only', () => {
  it('ignores inactive regulars when crowning all-time records', () => {
    const retired: Player = { ...player('d', 'מנש'), is_active: false }
    const activePlayers = [a, b]
    const matches = [
      match('m1', 'd', 'a', 5, 0, '2026-08-08T18:00:00Z'),
      match('m2', 'd', 'a', 5, 0, '2026-08-08T19:00:00Z'),
      match('m3', 'b', 'a', 2, 0, '2026-08-08T20:00:00Z'),
    ]
    const records = computeCareerRecords(matches, [...activePlayers, retired])
    expect(records.overallChampion?.name).toBe('ספי')
    expect(records.worstRatio?.name).toBe('יוסף') // not the retired 5-0 winner
    expect(records.worstRatio?.winPercentage).toBe(0)
    expect(records.bestRatio?.name).toBe('יוסף')
  })
})
