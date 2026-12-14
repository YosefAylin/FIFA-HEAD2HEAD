import type { Match, Player } from '@/lib/types/database'
import { rosterBanterLines, type BanterLine } from '@/lib/data/roster'
import { regularsOnly } from '@/lib/utils/playerHelpers'

export type Result = 'W' | 'D' | 'L'

/** A player's outcome in a single match. */
export interface PlayerOutcome {
  matchId: string
  weekStart: string
  result: Result
  gf: number
  ga: number
  won: boolean
  drew: boolean
  lost: boolean
}

interface Side {
  p1: string | null
  p2: string | null
  score: number
  otherScore: number
}

function sideOf(match: Match, playerId: string): 'home' | 'away' | null {
  const home: Side = { p1: match.home_player_1_id, p2: match.home_player_2_id, score: match.home_score, otherScore: match.away_score }
  const away: Side = { p1: match.away_player_1_id, p2: match.away_player_2_id, score: match.away_score, otherScore: match.home_score }
  if (home.p1 === playerId || home.p2 === playerId) return 'home'
  if (away.p1 === playerId || away.p2 === playerId) return 'away'
  return null
}

function outcomeOf(side: 'home' | 'away', match: Match): PlayerOutcome {
  const homeScore = match.home_score
  const awayScore = match.away_score
  const gf = side === 'home' ? homeScore : awayScore
  const ga = side === 'home' ? awayScore : homeScore
  const won = gf > ga
  const drew = gf === ga
  const lost = gf < ga
  return {
    matchId: match.id,
    weekStart: match.week_start_date,
    result: won ? 'W' : drew ? 'D' : 'L',
    gf,
    ga,
    won,
    drew,
    lost,
  }
}

/**
 * A player's per-match outcomes, oldest first. Sorted by the full `created_at`
 * timestamp — NOT `week_start_date`, which is shared by every match in a week
 * and (since the live feed arrives newest-first) would leave within-week order
 * reversed, mis-counting streaks/form that cross a week boundary.
 */
export function outcomesForPlayer(matches: Match[], playerId: string): PlayerOutcome[] {
  return matches
    .filter((m) => sideOf(m, playerId) !== null)
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((m) => outcomeOf(sideOf(m, playerId)!, m))
}

export interface PlayerStats {
  playerId: string
  matches: number
  wins: number
  draws: number
  losses: number
  goalsFor: number
  goalsAgainst: number
  goalDifference: number
  points: number
  winPercentage: number
  currentStreak: string // e.g. "WWL"
  currentGoalDrought: number // matches since last goal (0 = scored last match)
  form: string // last up-to-5 results
}

export function computePlayerStats(matches: Match[], playerId: string): PlayerStats {
  const outcomes = outcomesForPlayer(matches, playerId)
  const wins = outcomes.filter((o) => o.won).length
  const draws = outcomes.filter((o) => o.drew).length
  const losses = outcomes.filter((o) => o.lost).length
  const goalsFor = outcomes.reduce((s, o) => s + o.gf, 0)
  const goalsAgainst = outcomes.reduce((s, o) => s + o.ga, 0)
  const points = wins * 3 + draws
  const winPercentage = outcomes.length ? (wins / outcomes.length) * 100 : 0

  // Current streak: walk back from most recent while result repeats.
  const currentStreak = (() => {
    if (!outcomes.length) return ''
    let streak = outcomes[outcomes.length - 1].result
    for (let i = outcomes.length - 2; i >= 0; i--) {
      if (outcomes[i].result === outcomes[outcomes.length - 1].result) streak += outcomes[i].result
      else break
    }
    return streak
  })()

  // Goal drought: count matches since the last one where the player scored.
  const currentGoalDrought = (() => {
    let drought = 0
    for (let i = outcomes.length - 1; i >= 0; i--) {
      if (outcomes[i].gf > 0) break
      drought++
    }
    return drought
  })()

  const form = outcomes
    .slice(-5)
    .map((o) => o.result)
    .join('')

  return {
    playerId,
    matches: outcomes.length,
    wins,
    draws,
    losses,
    goalsFor,
    goalsAgainst,
    goalDifference: goalsFor - goalsAgainst,
    points,
    winPercentage,
    currentStreak,
    currentGoalDrought,
    form,
  }
}

export interface HeadToHead {
  meetings: number
  aWins: number
  bWins: number
  draws: number
  aGoals: number
  bGoals: number
  recent: Match[]
}

/** Head-to-head between two players (they must be on opposite sides). */
export function computeHeadToHead(matches: Match[], playerA: string, playerB: string): HeadToHead {
  const meetings = matches.filter((m) => {
    const sideA = sideOf(m, playerA)
    const sideB = sideOf(m, playerB)
    return sideA !== null && sideB !== null && sideA !== sideB
  })
  let aWins = 0
  let bWins = 0
  let draws = 0
  let aGoals = 0
  let bGoals = 0
  for (const m of meetings) {
    const aSide = sideOf(m, playerA)!
    const aOutcome = outcomeOf(aSide, m)
    if (aOutcome.won) aWins++
    else if (aOutcome.drew) draws++
    else bWins++
    const bSide = sideOf(m, playerB)!
    const bOutcome = outcomeOf(bSide, m)
    aGoals += aOutcome.gf
    bGoals += bOutcome.gf
  }
  return { meetings: meetings.length, aWins, bWins, draws, aGoals, bGoals, recent: meetings.slice(0, 8) }
}

/**
 * Given a list of `{ name, value }`, return the leader plus every OTHER name
 * sharing that same top value. Empty input → null. Used so a tied record
 * renders "A = B" instead of a lone winner.
 */
export function bestTies(
  entries: { name: string; value: number }[]
): { name: string; value: number; tie?: string[] } | null {
  if (!entries.length) return null
  const top = entries[0]
  const tie = entries.filter((e) => e.value === top.value).map((e) => e.name)
  return tie.length > 1 ? { ...top, tie: tie.filter((n) => n !== top.name) } : top
}

export interface CareerRecords {
  /** The longest CURRENTLY-ACTIVE win streak — the hot hand right now. */
  currentWinStreak: { name: string; length: number; tie?: string[] } | null
  /** Best all-time win ratio (min 3 matches), tiebreak more games. */
  bestRatio: { name: string; winPercentage: number; wins: number; matches: number; tie?: string[] } | null
  /** Most losses by one player all-time. */
  mostLosses: { name: string; losses: number; tie?: string[] } | null
  /** Longest run of consecutive losses by one player. */
  longestLossStreak: { name: string; length: number; tie?: string[] } | null
  /** Longest run without a win (losses + draws) by one player. */
  longestWinlessStreak: { name: string; length: number; tie?: string[] } | null
  /** All-time #1 by points (tiebreak goal difference) — the trophy cabinet. */
  overallChampion: { name: string; points: number; goalDifference: number; matches: number; tie?: string[] } | null
}

/**
 * All-time career records, derived purely from the match data. Used by the
 * /records trophy cabinet. Records are null-safe so the board can degrade
 * gracefully before any matches exist.
 */
export function computeCareerRecords(matches: Match[], players: Player[]): CareerRecords {
  // Career records are all-time: guests and inactive players are excluded.
  const regulars = regularsOnly(players).filter((p) => p.is_active !== false)

  const active = matches.filter((m) => !m.deleted_at)

  // Longest consecutive streak matching a predicate (win, loss, winless).
  const bestRun = (outcomes: PlayerOutcome[], keep: (o: PlayerOutcome) => boolean): number => {
    let run = 0
    let best = 0
    for (const o of outcomes) {
      if (keep(o)) {
        run++
        if (run > best) best = run
      } else {
        run = 0
      }
    }
    return best
  }

  // Longest consecutive-loss streak per player (tie-aware).
  const lossRuns = regulars
    .map((p) => ({ p, best: bestRun(outcomesForPlayer(active, p.id), (o) => o.lost) }))
    .filter((r) => r.best > 0)
    .sort((a, b) => b.best - a.best)
    .map((r) => ({ name: r.p.name, value: r.best }))
  const longestLossStreak = lossRuns.length
    ? { ...bestTies(lossRuns)!, length: lossRuns[0].value }
    : null

  // Longest run without a win (losses + draws) per player (tie-aware).
  const winlessRuns = regulars
    .map((p) => ({ p, best: bestRun(outcomesForPlayer(active, p.id), (o) => !o.won) }))
    .filter((r) => r.best > 0)
    .sort((a, b) => b.best - a.best)
    .map((r) => ({ name: r.p.name, value: r.best }))
  const longestWinlessStreak = winlessRuns.length
    ? { ...bestTies(winlessRuns)!, length: winlessRuns[0].value }
    : null

  // All-time leader in losses (tie-aware).
  const statRows = regulars
    .map((p) => ({ p, s: computePlayerStats(active, p.id) }))
    .filter((r) => r.s.matches > 0)

  // The hot hand right now: the longest streak of wins a player is currently
  // sitting on (their most recent matches), needing at least two in a row.
  const streakCands = statRows
    .filter((r) => r.s.currentStreak.startsWith('W') && r.s.currentStreak.length >= 2)
    .map((r) => ({ name: r.p.name, value: r.s.currentStreak.length }))
    .sort((a, b) => b.value - a.value)
  const currentWinStreak = streakCands.length
    ? { ...bestTies(streakCands)!, length: streakCands[0].value }
    : null

  // Most losses: `bestTies` expects the entries sorted best-first.
  const lossEntries = statRows
    .filter((r) => r.s.losses > 0)
    .sort((a, b) => b.s.losses - a.s.losses)
    .map((r) => ({ name: r.p.name, value: r.s.losses }))
  const mostLossesRaw = bestTies(lossEntries)
  const mostLosses = mostLossesRaw
    ? { name: mostLossesRaw.name, losses: mostLossesRaw.value, tie: mostLossesRaw.tie }
    : null

  // Best all-time win ratio (needs a real sample — at least 3 games).
  const ratioSorted = statRows
    .filter((r) => r.s.matches >= 3)
    .slice()
    .sort((a, b) => b.s.winPercentage - a.s.winPercentage || b.s.matches - a.s.matches)
  const ratioTie = ratioSorted.length
    ? bestTies(ratioSorted.map((r) => ({ name: r.p.name, value: r.s.winPercentage })))
    : null
  const bestRatio = ratioSorted.length
    ? {
        name: ratioSorted[0].p.name,
        winPercentage: ratioSorted[0].s.winPercentage,
        wins: ratioSorted[0].s.wins,
        matches: ratioSorted[0].s.matches,
        tie: ratioTie?.tie,
      }
    : null

  // All-time #1 by points, tiebreak fewer losses then win% (football rule).
  const ranked = statRows
    .slice()
    .sort(
      (a, b) =>
        b.s.points - a.s.points ||
        a.s.losses - b.s.losses ||
        b.s.winPercentage - a.s.winPercentage ||
        b.s.goalDifference - a.s.goalDifference
    )
  const top = ranked[0]
  const championTie = ranked
    .filter(
      (r) =>
        r.s.points === top?.s.points &&
        r.s.losses === top?.s.losses &&
        r.s.winPercentage === top?.s.winPercentage
    )
    .map((r) => r.p.name)
  const overallChampion: CareerRecords['overallChampion'] = top
    ? {
        name: top.p.name,
        points: top.s.points,
        goalDifference: top.s.goalDifference,
        matches: top.s.matches,
        tie: championTie.length > 1 ? championTie.filter((n) => n !== top.p.name) : undefined,
      }
    : null

  return {
    currentWinStreak,
    bestRatio,
    mostLosses,
    longestLossStreak,
    longestWinlessStreak,
    overallChampion,
  }
}

export interface FunFact {
  emoji: string
  title: string
  /** Primary line — usually the player (or the scoreline for a match fact). */
  holder: string
  /** Small secondary value, e.g. "12 שערים". */
  detail: string
}

/**
 * Playful trivia from the most recent gameweek's matches — the lighter
 * counterweight to the serious career records. Null-safe: facts only appear
 * once there is data to back them.
 */
export function computeFunFacts(matches: Match[], players: Player[]): FunFact[] {
  const active = matches.filter((m) => !m.deleted_at)
  const latestWeek = active.reduce(
    (latest, m) => (m.week_start_date > latest ? m.week_start_date : latest),
    ''
  )
  const weekMatches = active.filter((m) => m.week_start_date === latestWeek)
  const regulars = regularsOnly(players)
  const byId = new Map(players.map((p) => [p.id, p]))
  const nameOf = (id: string | null) => byId.get(id ?? '')?.name ?? '?'

  const stats = regulars
    .map((p) => ({ p, s: computePlayerStats(weekMatches, p.id) }))
    .filter((r) => r.s.matches > 0)

  const top = (pick: (s: PlayerStats) => number) =>
    stats.slice().sort((a, b) => pick(b.s) - pick(a.s))[0]

  const facts: FunFact[] = []

  const scorer = top((s) => s.goalsFor)
  if (scorer && scorer.s.goalsFor > 0)
    facts.push({ emoji: '🎯', title: 'מלך השערים', holder: scorer.p.name, detail: `${scorer.s.goalsFor} שערים` })

  const sieve = top((s) => s.goalsAgainst)
  if (sieve && sieve.s.goalsAgainst > 0)
    facts.push({ emoji: '🥅', title: 'שער פתוח', holder: sieve.p.name, detail: `${sieve.s.goalsAgainst} ספיגות` })

  const drawKing = top((s) => s.draws)
  if (drawKing && drawKing.s.draws > 0)
    facts.push({ emoji: '🤝', title: 'מלך התיקו', holder: drawKing.p.name, detail: `${drawKing.s.draws} תיקו` })

  const drought = top((s) => s.currentGoalDrought)
  if (drought && drought.s.currentGoalDrought >= 3)
    facts.push({
      emoji: '🧊',
      title: 'בצורת שערים',
      holder: drought.p.name,
      detail: `${drought.s.currentGoalDrought} משחקים בלי שער`,
    })

  const hot = stats
    .filter((r) => r.s.currentStreak.startsWith('W') && r.s.currentStreak.length >= 2)
    .sort((a, b) => b.s.currentStreak.length - a.s.currentStreak.length)[0]
  if (hot)
    facts.push({ emoji: '🔥', title: 'ברצף', holder: hot.p.name, detail: `${hot.s.currentStreak.length} ניצחונות` })

  const wild = weekMatches
    .slice()
    .sort((a, b) => b.home_score + b.away_score - (a.home_score + a.away_score))[0]
  if (wild && wild.home_score + wild.away_score > 0)
    facts.push({
      emoji: '💥',
      title: 'המשחק המטורף',
      holder: `${nameOf(wild.home_player_1_id)} ${wild.home_score}-${wild.away_score} ${nameOf(wild.away_player_1_id)}`,
      detail: `${wild.home_score + wild.away_score} שערים`,
    })

  return facts
}

export interface FunBadge {
  emoji: string
  title: string
  detail: string
}

export const BADGES: Record<string, FunBadge> = {
  king: { emoji: '👑', title: 'מלך הקובה', detail: 'הכי הרבה ניצחונות' },
  goals: { emoji: '🎯', title: 'פצצה', detail: 'הכי הרבה שערים' },
  loser: { emoji: '😅', title: 'קורבן הקובה', detail: 'הכי הרבה הפסדים' },
  draws: { emoji: '🤝', title: 'מלך התיקו', detail: 'הכי הרבה תיקו' },
  hot: { emoji: '🔥', title: 'לוהט', detail: 'רצף ניצחונות פעיל' },
  drought: { emoji: '🥶', title: 'בצורת שערים', detail: 'לא כובש כבר כמה משחקים' },
  goalie: { emoji: '🥅', title: 'שער פתוח', detail: 'הכי הרבה ספיגות' },
  legend: { emoji: '⭐', title: 'אגדה', detail: 'אחוז ניצחונות מרשים' },
  fan: { emoji: '🍿', title: 'חבר של שחקנים', detail: 'מחכה למשחק הבא' },
}

/**
 * Assigns fun/humor badges to every player from live stats.
 * One badge per player, deterministic.
 */
export function assignBadges(
  players: Player[],
  stats: Map<string, PlayerStats>
): Map<string, FunBadge> {
  const result = new Map<string, FunBadge>()

  const top = (pick: (s: PlayerStats) => number, tiebreak: (s: PlayerStats) => number) =>
    [...stats.values()].sort(
      (a, b) => pick(b) - pick(a) || tiebreak(b) - tiebreak(a)
    )[0]

  const mostWins = top((s) => s.wins, (s) => s.points)
  const mostGoals = top((s) => s.goalsFor, (s) => s.wins)
  const mostLosses = top((s) => s.losses, (s) => -s.points)
  const mostDraws = top((s) => s.draws, (s) => s.matches)
  const mostConceded = top((s) => s.goalsAgainst, (s) => -s.points)

  for (const player of players) {
    const s = stats.get(player.id)
    if (!s || s.matches === 0) {
      result.set(player.id, BADGES.fan)
      continue
    }

    if (s.wins > 0 && mostWins && mostWins.playerId === player.id && s.wins === mostWins.wins) {
      result.set(player.id, BADGES.king)
    } else if (s.goalsFor > 0 && mostGoals && mostGoals.playerId === player.id && s.goalsFor === mostGoals.goalsFor) {
      result.set(player.id, BADGES.goals)
    } else if (s.losses > 0 && mostLosses && mostLosses.playerId === player.id && s.losses === mostLosses.losses) {
      result.set(player.id, BADGES.loser)
    } else if (s.draws > 0 && mostDraws && mostDraws.playerId === player.id && s.draws === mostDraws.draws) {
      result.set(player.id, BADGES.draws)
    } else if (s.goalsAgainst > 0 && mostConceded && mostConceded.playerId === player.id && s.goalsAgainst === mostConceded.goalsAgainst) {
      result.set(player.id, BADGES.goalie)
    } else if (s.currentGoalDrought >= 3) {
      result.set(player.id, BADGES.drought)
    } else if (s.currentStreak.startsWith('W') && s.currentStreak.length >= 3) {
      result.set(player.id, BADGES.hot)
    } else if (s.winPercentage >= 60 && s.matches >= 3) {
      result.set(player.id, BADGES.legend)
    } else {
      result.set(player.id, BADGES.fan)
    }
  }
  return result
}

/**
 * Rotating group banter lines — authored per-member from the WhatsApp export
 * (the `lines` on each roster entry). The home page card and the AI bot merge
 * these with the group's `fun_sentences` (`BANTER_LINES` from the DB).
 */
export const BANTER_PHRASES: BanterLine[] = rosterBanterLines()

