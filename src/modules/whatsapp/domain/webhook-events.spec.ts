import { parseWhatsappWebhook } from './webhook-events'

const call = (value: unknown) => ({ entry: [{ changes: [{ field: 'messages', value }] }] })
const SEND_ID = '3f0c1f7e-6f0e-4a35-9a55-0c4f3f1c2b11'

describe('parseWhatsappWebhook', () => {
  it('reads a status with our row id and the reason of a failure', () => {
    const { statuses } = parseWhatsappWebhook(
      call({
        statuses: [
          { id: 'wamid.1', status: 'delivered', biz_opaque_callback_data: SEND_ID },
          { id: 'wamid.2', status: 'failed', errors: [{ code: 131049, title: 'Not delivered' }] },
        ],
      }),
    )
    expect(statuses).toEqual([
      {
        messageId: 'wamid.1',
        sendId: SEND_ID,
        status: 'delivered',
        errorCode: null,
        errorDetail: null,
      },
      {
        messageId: 'wamid.2',
        sendId: null,
        status: 'failed',
        errorCode: 131049,
        errorDetail: 'Not delivered',
      },
    ])
  })

  it.each(['BAJA', 'baja', ' Baja. ', '¡BAJA!'])('takes "%s" as asking for no more', (body) => {
    const message = { from: '593987654321', type: 'text', text: { body } }
    expect(parseWhatsappWebhook(call({ messages: [message] })).optOuts).toEqual(['+593987654321'])
  })

  it.each(['gracias', 'no me den de baja las fotos', ''])('does not take "%s" as such', (body) => {
    const message = { from: '593987654321', type: 'text', text: { body } }
    expect(parseWhatsappWebhook(call({ messages: [message] })).optOuts).toEqual([])
  })

  it.each([
    null,
    'x',
    {},
    { entry: 1 },
    call(null),
    call({ statuses: [{ id: 1 }, null] }),
  ])('skips what it does not know: %j', (body) => {
    expect(parseWhatsappWebhook(body)).toEqual({ statuses: [], optOuts: [] })
  })
})
