import { describe, expect, it } from 'vitest'
import { generousWhiskyBringers, mostWhiskyBringers, type WhiskyBringerHistory } from './whiskyBringers'
import type { Player } from '@/lib/types/database'

function player(id: string, name: string, over: Partial<Player> = {}): Player {
  return {
    id,
    name,
    profile_picture_url: null,
    created_at: '2026-01-01T00:00:00Z',
    ...over,
  }
}

describe('mostWhiskyBringers', () => {
  const a = player('a', 'יוסף')
  const b = player('b', 'ספי')
  const c = player('c', 'אשגרה')
  const retired = player('d', 'מנש', { is_active: false })
  const guest = player('g', 'אורח', { is_guest: true })

  it('counts only confirmed mandatory bringers and ignores inactive players and guests', () => {
    const history: WhiskyBringerHistory = {
      'w1': { mandatory: { playerId: 'a', brought: true }, generous: ['b'] },
      'w2': { mandatory: { playerId: 'a', brought: false }, generous: [] },
      'w3': { mandatory: { playerId: 'b', brought: true }, generous: [] },
      'w4': { mandatory: { playerId: 'd', brought: true }, generous: [] },
      'w5': { mandatory: { playerId: 'g', brought: true }, generous: [] },
    }
    const record = mostWhiskyBringers(history, [a, b, c, retired, guest])
    expect(record).toMatchObject({ name: 'יוסף', count: 1, tie: ['ספי'] })
  })

  it('returns null when nothing was confirmed', () => {
    expect(mostWhiskyBringers({ w1: { generous: ['a'] } }, [a, b, c])).toBeNull()
  })
})

describe('generousWhiskyBringers', () => {
  it('counts generous bringers per week and ignores inactive players and guests', () => {
    const a = player('a', 'יוסף')
    const b = player('b', 'ספי')
    const retired = player('d', 'מנש', { is_active: false })
    const history: WhiskyBringerHistory = {
      w1: { generous: ['a', 'b'] },
      w2: { generous: ['a', 'd'] },
      w3: { mandatory: { playerId: 'b', brought: true }, generous: [] },
    }
    expect(generousWhiskyBringers(history, [a, b, retired])).toEqual([
      { playerId: 'a', name: 'יוסף', count: 2 },
      { playerId: 'b', name: 'ספי', count: 1 },
    ])
  })
})
