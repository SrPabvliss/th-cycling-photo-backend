import { type HoldingRound, prizeHolding, prizeIdsWithHolder } from './raffle-holders'

const at = new Date('2031-04-05T20:00:00Z')
let seq = 0
const round = (kind: HoldingRound['kind'], extra: Partial<HoldingRound> = {}): HoldingRound => {
  seq++
  return {
    id: `r${seq}`,
    seq,
    kind,
    prizeId: 'p1',
    voidedAt: null,
    releasedAt: null,
    deadlineAt: kind === 'prize' ? at : null,
    ...extra,
  }
}

describe('prizeHolding', () => {
  beforeEach(() => {
    seq = 0
  })

  it('the standing prize round holds; alternates wait with their rank', () => {
    const rounds = [
      round('elimination', { prizeId: 'p1' }),
      round('prize'),
      round('alternate'),
      round('alternate'),
    ]
    const h = prizeHolding(rounds, 'p1')
    expect(h.holder?.id).toBe('r2')
    expect(h.holderRank).toBeNull()
    expect(h.waiting.map((w) => [w.round.id, w.rank])).toEqual([
      ['r3', 1],
      ['r4', 2],
    ])
    expect(h.alternateCount).toBe(2)
    expect(h.hasPrizeWinner).toBe(true)
  })

  it('after a release the promoted alternate holds and keeps its rank', () => {
    const rounds = [
      round('prize', { releasedAt: at }),
      round('alternate', { deadlineAt: at }),
      round('alternate'),
    ]
    const h = prizeHolding(rounds, 'p1')
    expect(h.holder?.id).toBe('r2')
    expect(h.holderRank).toBe(1)
    expect(h.waiting.map((w) => w.rank)).toEqual([2])
    expect(h.released.map((r) => r.id)).toEqual(['r1'])
    expect(h.hasPrizeWinner).toBe(false)
  })

  it('voided rounds do not count; nobody left means no holder', () => {
    const rounds = [
      round('prize', { voidedAt: at }),
      round('prize', { releasedAt: at }),
      round('alternate', { voidedAt: at }),
    ]
    const h = prizeHolding(rounds, 'p1')
    expect(h.holder).toBeNull()
    expect(h.alternateCount).toBe(0)
    expect(prizeIdsWithHolder(rounds)).toEqual([])
    expect(prizeIdsWithHolder([...rounds, round('prize', { prizeId: 'p2' })])).toEqual(['p2'])
  })
})
