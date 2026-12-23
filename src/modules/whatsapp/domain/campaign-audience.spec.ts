import { buildAudience } from './campaign-audience'

const none = () => ({
  optedOut: new Set<string>(),
  usersInCampaign: new Set<string>(),
  phonesInCampaign: new Set<string>(),
})
const person = (userId: string, phone: string | null, firstName: string | null = 'Ana') => ({
  userId,
  phone,
  firstName,
})

describe('buildAudience', () => {
  it('writes to mobiles in E.164, with the first name alone', () => {
    const { recipients } = buildAudience(
      [person('a', '+593 98 765 4321', ' maría  josé\n'), person('b', '+573001234567')],
      none(),
    )
    expect(recipients).toEqual([
      { userId: 'a', firstName: 'María', phone: '+593987654321', country: 'EC' },
      { userId: 'b', firstName: 'Ana', phone: '+573001234567', country: 'CO' },
    ])
  })

  it('says why each of the others is left out', () => {
    const known = {
      optedOut: new Set(['+593987654322']),
      usersInCampaign: new Set(['done']),
      phonesInCampaign: new Set(['+593987654323']),
    }
    const { recipients, skipped } = buildAudience(
      [
        person('first', '+593987654321'),
        person('same-phone', '+593987654321'),
        person('short', '+59309876543'),
        person('none', null),
        person('out', '+593987654322'),
        person('done', '+593987654324'),
        person('phone-done', '+593987654323'),
        person('us', '+12025550123'),
        person('nameless', '+593987654325', ' '),
      ],
      known,
    )
    expect(recipients.map((r) => r.userId)).toEqual(['first'])
    expect(Object.fromEntries(skipped.map((s) => [s.userId, s.reason]))).toEqual({
      'same-phone': 'duplicate_phone',
      short: 'invalid_phone',
      none: 'invalid_phone',
      out: 'opted_out',
      done: 'already_in_campaign',
      'phone-done': 'duplicate_phone',
      us: 'united_states',
      nameless: 'no_name',
    })
  })
})
