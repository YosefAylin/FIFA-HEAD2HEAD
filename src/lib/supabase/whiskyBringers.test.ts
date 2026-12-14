import { describe, expect, it } from 'vitest'
import { mostWhiskyBringers } from './whiskyBringers'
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

  it('counts manual weekly bringers and ignores inactive players and guests', () => {
    const history = {
      '2026-12-05': ['a', 'b'],
      '2026-12-12': ['a'],
      '2026-11-28': ['b'],
      '2026-11-21': ['d'],
      '2026-11-14': ['g'],
    }
    const record = mostWhiskyBringers(history, [a, b, c, retired, guest])
    expect(record).toMatchObject({ name: 'יוסף', count: 2, tie: ['ספי'] })
  })

  it('reports ties and returns null when nothing was manually recorded', () => {
    expect(mostWhiskyBringers({ w1: ['a'], w2: ['b'] }, [a, b, c])).toMatchObject({
      name: 'יוסף',
      count: 1,
      tie: ['ספי'],
    })
    expect(mostWhiskyBringers({}, [a, b, c])).toBeNull()
  })
})
