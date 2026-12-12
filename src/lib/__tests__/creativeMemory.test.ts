import { describe, it, expect, beforeEach } from 'vitest'
import {
  clearCreativeMoves,
  getRecentCreativeMoves,
  pickAntiAlgorithmDiscovery,
  pickNonRepeating,
  recordCreativeMove,
} from '../creativeMemory'

describe('creativeMemory (antialgorithm anti-repetition)', () => {
  beforeEach(() => {
    clearCreativeMoves()
  })

  it('picks only unused candidates when fresh options exist', () => {
    const candidates = ['a', 'b', 'c', 'd']
    const recent = ['a', 'b', 'c']
    const picked = pickNonRepeating(candidates, recent, (x) => x, () => 0.5)
    expect(picked).toBe('d')
  })

  it('falls back to the least-recently-used candidate when all are in recentKeys', () => {
    const candidates = ['a', 'b', 'c']
    // 'b' was used oldest, 'a' middle, 'c' most recently
    const recent = ['b', 'a', 'c']
    const picked = pickNonRepeating(candidates, recent, (x) => x, () => 0.9)
    expect(picked).toBe('b')
  })

  it('records and retrieves creative moves up to the history limit', () => {
    recordCreativeMove({
      backgroundId: 'bg-1',
      category: 'Mountains & Summits',
      motionType: 'kenburns-zoom',
    })
    recordCreativeMove({
      backgroundId: 'bg-2',
      category: 'Oceans & Waterfalls',
      motionType: 'kenburns-pan',
    })

    const moves = getRecentCreativeMoves()
    expect(moves).toHaveLength(2)
    expect(moves[0].backgroundId).toBe('bg-1')
    expect(moves[1].motionType).toBe('kenburns-pan')
  })

  it('avoids repeating consecutive backgrounds and motions in pickAntiAlgorithmDiscovery', () => {
    const first = pickAntiAlgorithmDiscovery(() => 0.1)
    const second = pickAntiAlgorithmDiscovery(() => 0.1)
    const third = pickAntiAlgorithmDiscovery(() => 0.1)

    expect(second.background.id).not.toBe(first.background.id)
    expect(second.motionType).not.toBe(first.motionType)
    expect(third.background.id).not.toBe(second.background.id)
    expect(third.motionType).not.toBe(second.motionType)
  })
})
