import { AppException } from '@shared/domain'
import {
  assertEditable,
  assertRunnable,
  DEFAULT_LIVE_STAGE,
  deriveListState,
  deriveRaffleStatus,
} from './raffle-state'

const keyOf = (fn: () => void): string | undefined => {
  try {
    fn()
  } catch (error) {
    return (error as AppException).messageKey
  }
  return undefined
}

describe('raffle state', () => {
  const at = new Date('2031-03-31T20:00:00Z')

  it('status: closed wins over frozen, frozen means in progress, else ready', () => {
    expect(deriveRaffleStatus({ frozenAt: at, closedAt: at })).toBe('closed')
    expect(deriveRaffleStatus({ frozenAt: at, closedAt: null })).toBe('in_progress')
    expect(deriveRaffleStatus({ frozenAt: null, closedAt: null })).toBe('ready')
  })

  it('list state turns complete when the last day ends in Ecuador, frozen once frozen', () => {
    const r = { frozenAt: null, paidTo: '2026-12-25' }
    expect(deriveListState(r, new Date('2026-12-25T23:59:59-05:00'))).toBe('updating')
    expect(deriveListState(r, new Date('2026-12-26T00:00:00-05:00'))).toBe('complete')
    expect(deriveListState({ ...r, frozenAt: at }, new Date('2026-12-01T00:00:00-05:00'))).toBe(
      'frozen',
    )
  })

  it('editing is refused when closed first, then when frozen', () => {
    expect(keyOf(() => assertEditable({ frozenAt: at, closedAt: at }))).toBe('raffle.closed')
    expect(keyOf(() => assertEditable({ frozenAt: at, closedAt: null }))).toBe('raffle.frozen')
    expect(keyOf(() => assertEditable({ frozenAt: null, closedAt: null }))).toBeUndefined()
  })

  it('running is refused only when closed', () => {
    expect(keyOf(() => assertRunnable({ closedAt: at }))).toBe('raffle.closed')
    expect(keyOf(() => assertRunnable({ closedAt: null }))).toBeUndefined()
  })

  it('default stage is a rehearsal elimination on the first prize', () => {
    expect(DEFAULT_LIVE_STAGE('p1')).toEqual({
      mode: 'rehearsal',
      prizeId: 'p1',
      kind: 'elimination',
      showWinners: false,
      resultRoundId: null,
    })
  })
})
