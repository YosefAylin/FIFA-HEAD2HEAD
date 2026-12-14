import { describe, expect, it } from 'vitest'
import {
  buildPlayerTournamentHistory,
  groupStandingsRows,
  lastPlayerTournament,
  mandatoryBringerForWeek,
  playerMatchesInDay,
  whiskyExemptPlayer,
} from './standings'
import type { Match, Player, StandingsRow } from '@/lib/types/database'

function row(over: Partial<StandingsRow> = {}): StandingsRow {
  return {
    player_id: 'a',
    player_name: 'יוסף',
    profile_picture_url: null,
    day_key: '2026-08-15',
    matches_played: 4,
    wins: 2,
    draws: 0,
    losses: 2,
    goals_for: 6,
    goals_against: 6,
    win_percentage: 50,
    goal_difference: 0,
    points: 6,
    ...over,
  }
}

describe('groupStandingsRows', () => {
  it('buckets rows with an identical tie key (points/losses/win%/goal diff)', () => {
    const rows = [
      row({ player_id: 'a', points: 9, losses: 1, win_percentage: 80, goal_difference: 5 }),
      row({ player_id: 'b', points: 9, losses: 1, win_percentage: 80, goal_difference: 5 }),
      row({ player_id: 'c', points: 9, losses: 2, win_percentage: 70, goal_difference: 5 }),
      row({ player_id: 'd', points: 6, losses: 1, win_percentage: 80, goal_difference: -2 }),
    ]
    const groups = groupStandingsRows(rows)
    expect(groups).toHaveLength(3)
    expect(groups[0].primary.player_id).toBe('a')
    expect(groups[0].tied.map((t) => t.player_id)).toEqual(['b'])
    expect(groups[1].primary.player_id).toBe('c')
    expect(groups[1].tied).toEqual([])
    expect(groups[2].primary.player_id).toBe('d')
  })

  it('keeps a single row as its own group with no ties', () => {
    const groups = groupStandingsRows([row()])
    expect(groups).toHaveLength(1)
    expect(groups[0].tied).toEqual([])
  })

  it('builds a 3-way tie group', () => {
    const rows = [
      row({ player_id: 'a', points: 6 }),
      row({ player_id: 'b', points: 6 }),
      row({ player_id: 'c', points: 6 }),
    ]
    const [only] = groupStandingsRows(rows)
    expect(only.tied.map((t) => t.player_id)).toEqual(['b', 'c'])
  })
})

function player(over: Partial<Player> = {}): Player {
  return {
    id: 'p1',
    name: 'יוסף',
    profile_picture_url: null,
    created_at: '2026-01-01T00:00:00Z',
    ...over,
  }
}

function match(over: Partial<Match> = {}): Match {
  return {
    id: 'm1',
    game_mode: '1v1',
    home_player_1_id: 'p1',
    home_player_2_id: null,
    home_score: 3,
    home_team_name: null,
    away_player_1_id: 'p2',
    away_player_2_id: null,
    away_score: 1,
    away_team_name: null,
    week_start_date: '2026-08-15',
    created_at: '2026-08-15T18:00:00Z',
    deleted_at: null,
    ...over,
  }
}

describe('buildPlayerTournamentHistory', () => {
  it('returns one row per played day, newest first, with that day’s stats', () => {
    const matches = [
      match({ id: 'a', home_score: 3, away_score: 1, created_at: '2026-08-15T18:00:00Z' }),
      match({ id: 'b', home_score: 0, away_score: 2, created_at: '2026-08-15T20:00:00Z' }),
      match({ id: 'c', home_score: 1, away_score: 1, created_at: '2026-08-22T18:00:00Z' }),
    ]
    const rows = buildPlayerTournamentHistory(player(), matches)
    expect(rows.map((r) => r.day_key)).toEqual(['2026-08-22', '2026-08-15'])
    expect(rows[0]).toMatchObject({ matches_played: 1, wins: 0, draws: 1, losses: 0, points: 1 })
    expect(rows[1]).toMatchObject({
      matches_played: 2,
      wins: 1,
      draws: 0,
      losses: 1,
      goals_for: 3,
      goals_against: 3,
      goal_difference: 0,
      points: 3,
    })
  })

  it('omits days the player did not play', () => {
    const matches = [
      match({ id: 'a', home_player_1_id: 'p2', created_at: '2026-08-15T18:00:00Z' }),
      match({ id: 'b', created_at: '2026-08-22T18:00:00Z' }),
    ]
    const rows = buildPlayerTournamentHistory(player(), matches)
    expect(rows.map((r) => r.day_key)).toEqual(['2026-08-22'])
  })

  it('returns an empty list for a player with no matches', () => {
    expect(buildPlayerTournamentHistory(player(), [])).toEqual([])
  })
})

describe('lastPlayerTournament', () => {
  const roster: Player[] = [
    player({ id: 'p1', name: 'יוסף' }),
    player({ id: 'p2', name: 'ספי' }),
    player({ id: 'p3', name: 'דני' }),
  ]

  it('reports the most recent tournament and the player’s placement', () => {
    const matches = [
      match({ id: 'a', home_player_1_id: 'p1', away_player_1_id: 'p2', home_score: 1, away_score: 3, created_at: '2026-08-15T18:00:00Z' }),
      match({ id: 'b', home_player_1_id: 'p1', away_player_1_id: 'p3', home_score: 2, away_score: 0, created_at: '2026-08-22T18:00:00Z' }),
    ]
    const result = lastPlayerTournament(roster[0], roster, matches)
    expect(result).not.toBeNull()
    expect(result!.dayKey).toBe('2026-08-22')
    expect(result!.rank).toBe(1)
    expect(result!.fieldSize).toBe(2)
    expect(result!.row).toMatchObject({ wins: 1, points: 3 })
  })

  it('shares a rank between tied players', () => {
    const matches = [
      match({ id: 'a', home_player_1_id: 'p1', away_player_1_id: 'p2', home_score: 2, away_score: 2, created_at: '2026-08-22T18:00:00Z' }),
    ]
    const result = lastPlayerTournament(roster[0], roster, matches)
    expect(result!.rank).toBe(1)
    expect(result!.fieldSize).toBe(2)
  })

  it('returns null when the player never played', () => {
    expect(lastPlayerTournament(roster[2], roster, [])).toBeNull()
  })
})

describe('playerMatchesInDay', () => {
  const roster: Player[] = [
    player({ id: 'p1', name: 'יוסף' }),
    player({ id: 'p2', name: 'ספי' }),
    player({ id: 'p3', name: 'דני' }),
  ]

  it('lists the player’s scorelines for the day, oldest first, with the result', () => {
    const matches = [
      match({ id: 'a', home_player_1_id: 'p1', away_player_1_id: 'p2', home_score: 3, away_score: 1, created_at: '2026-08-22T18:00:00Z' }),
      match({ id: 'b', home_player_1_id: 'p3', away_player_1_id: 'p1', home_score: 2, away_score: 2, created_at: '2026-08-22T20:00:00Z' }),
      match({ id: 'c', home_player_1_id: 'p2', away_player_1_id: 'p3', home_score: 0, away_score: 1, created_at: '2026-08-22T21:00:00Z' }),
    ]
    const lines = playerMatchesInDay(matches, roster, 'p1', '2026-08-22')
    expect(lines.map((l) => l.matchId)).toEqual(['a', 'b'])
    expect(lines[0]).toMatchObject({ opponents: 'ספי', goalsFor: 3, goalsAgainst: 1, result: 'W' })
    expect(lines[1]).toMatchObject({ opponents: 'דני', goalsFor: 2, goalsAgainst: 2, result: 'D' })
  })

  it('joins both opponents in 2v2 and reads the player’s own side', () => {
    const matches = [
      match({
        id: 'a',
        game_mode: '2v2',
        home_player_1_id: 'p1',
        home_player_2_id: 'p3',
        away_player_1_id: 'p2',
        away_player_2_id: 'p4',
        home_score: 0,
        away_score: 5,
        created_at: '2026-08-22T18:00:00Z',
      }),
    ]
    const withP4 = [...roster, player({ id: 'p4', name: 'רון' })]
    const lines = playerMatchesInDay(matches, withP4, 'p1', '2026-08-22')
    expect(lines[0]).toMatchObject({ opponents: 'ספי ורון', goalsFor: 0, goalsAgainst: 5, result: 'L' })
  })

  it('returns an empty list for a day the player did not play', () => {
    expect(playerMatchesInDay([], roster, 'p1', '2026-08-22')).toEqual([])
  })
})
describe('whiskyExemptPlayer', () => {
  const roster: Player[] = [
    player({ id: 'p1', name: 'יוסף' }),
    player({ id: 'p2', name: 'ספי' }),
    player({ id: 'p3', name: 'אשגרה' }),
    player({ id: 'g1', name: 'אורח א' , is_guest: true }),
    player({ id: 'g2', name: 'אורח ב' , is_guest: true }),
  ]

  const week = (weekKey: string, loserId: string) => {
    const [top, middle] = ['p1', 'p2', 'p3'].filter((id) => id !== loserId)
    return [
      match({ id: `${weekKey}-1`, week_start_date: weekKey, home_player_1_id: top, away_player_1_id: loserId, home_score: 2, away_score: 0 }),
      match({ id: `${weekKey}-2`, week_start_date: weekKey, home_player_1_id: top, away_player_1_id: middle, home_score: 2, away_score: 0 }),
      match({ id: `${weekKey}-3`, week_start_date: weekKey, home_player_1_id: middle, away_player_1_id: loserId, home_score: 1, away_score: 0 }),
    ]
  }

  it('returns the last-place regular of the newest week, ignoring guests', () => {
    const matches = [
      ...week('2026-08-15', 'p1'),
      ...week('2026-08-22', 'p3'),
      // Guest loses heavily but guests never carry the bottle.
      match({ id: 'g', week_start_date: '2026-08-22', home_player_1_id: 'g1', away_player_1_id: 'p3', home_score: 5, away_score: 0 }),
    ]
    const exempt = whiskyExemptPlayer(roster, matches)
    expect(exempt).toMatchObject({ weekKey: '2026-08-22', playerId: 'p3', repeatLast: false })
  })

  it('picks second-to-last when the same player was last the previous week too', () => {
    const matches = [...week('2026-08-15', 'p3'), ...week('2026-08-22', 'p3')]
    const exempt = whiskyExemptPlayer(roster, matches)
    expect(exempt).toMatchObject({ weekKey: '2026-08-22', playerId: 'p2', repeatLast: true })
  })

  it('ignores deleted matches and returns null before any result', () => {
    const deleted = match({ id: 'a', deleted_at: '2026-08-22T20:00:00Z' })
    expect(whiskyExemptPlayer(roster, [deleted])).toBeNull()
    expect(whiskyExemptPlayer(roster, [])).toBeNull()
  })

  it('returns null when only guests played', () => {
    const matches = [
      match({ id: 'a', home_player_1_id: 'g1', away_player_1_id: 'g2', home_score: 1, away_score: 0, created_at: '2026-08-22T18:00:00Z' }),
    ]
    expect(whiskyExemptPlayer(roster, matches)).toBeNull()
  })
})

describe('mandatoryBringerForWeek', () => {
  const roster: Player[] = [
    player({ id: 'p1', name: 'יוסף' }),
    player({ id: 'p2', name: 'ספי' }),
    player({ id: 'p3', name: 'אשגרה' }),
  ]

  const week = (weekKey: string, loserId: string) => {
    const [top, middle] = ['p1', 'p2', 'p3'].filter((id) => id !== loserId)
    return [
      match({ id: `${weekKey}-1`, week_start_date: weekKey, home_player_1_id: top, away_player_1_id: loserId, home_score: 2, away_score: 0 }),
      match({ id: `${weekKey}-2`, week_start_date: weekKey, home_player_1_id: top, away_player_1_id: middle, home_score: 2, away_score: 0 }),
      match({ id: `${weekKey}-3`, week_start_date: weekKey, home_player_1_id: middle, away_player_1_id: loserId, home_score: 1, away_score: 0 }),
    ]
  }

  it('picks last week’s loser for the target week', () => {
    const matches = [...week('2026-08-15', 'p1'), ...week('2026-08-22', 'p3')]
    expect(mandatoryBringerForWeek('2026-08-29', roster, matches)).toMatchObject({
      weekKey: '2026-08-22',
      playerId: 'p3',
      repeatLast: false,
    })
  })

  it('picks second-to-last when the same player lost last week and the week before', () => {
    const matches = [...week('2026-08-15', 'p3'), ...week('2026-08-22', 'p3')]
    expect(mandatoryBringerForWeek('2026-08-29', roster, matches)).toMatchObject({
      weekKey: '2026-08-22',
      playerId: 'p2',
      repeatLast: true,
    })
  })

  it('only uses weeks before the target week, and returns null before any earlier week', () => {
    const matches = [...week('2026-08-15', 'p1'), ...week('2026-08-22', 'p3')]
    expect(mandatoryBringerForWeek('2026-08-15', roster, matches)).toBeNull()
    expect(mandatoryBringerForWeek('2026-08-22', roster, matches)).toMatchObject({
      weekKey: '2026-08-15',
      playerId: 'p1',
    })
  })
})
