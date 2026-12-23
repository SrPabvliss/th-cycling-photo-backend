import { WhatsappCloudClient } from './whatsapp-cloud.client'

const recipient = { userId: 'u', firstName: 'Ana', phone: '+593987654321', country: 'EC' }

function client(answer: () => Promise<unknown>) {
  const http = jest.fn(answer)
  const sender = new WhatsappCloudClient(
    { apiVersion: 'v27.0', phoneNumberId: '123', accessToken: 'secret-token' },
    { name: 'recap_2026', language: 'es_EC', imageUrl: 'https://titantv.test/a.jpg' },
    http as never,
  )
  return { http, sender }
}
const answer = (status: number, body: unknown) => async () => ({
  ok: status < 400,
  status,
  json: async () => body,
})

describe('WhatsappCloudClient', () => {
  it('sends the template with the image, the name and our row id', async () => {
    const { http, sender } = client(answer(200, { messages: [{ id: 'wamid.1' }] }))
    await expect(sender.send(recipient, 'row-1')).resolves.toEqual({
      kind: 'accepted',
      messageId: 'wamid.1',
    })
    const [url, init] = http.mock.calls[0] as unknown as [string, { body: string }]
    expect(url).toBe('https://graph.facebook.com/v27.0/123/messages')
    expect(JSON.parse(init.body)).toMatchObject({
      to: '+593987654321',
      biz_opaque_callback_data: 'row-1',
      template: { name: 'recap_2026', language: { code: 'es_EC' } },
    })
  })

  it.each([
    ['temporary', 429, { error: { code: 130429, message: 'x' } }],
    ['temporary', 400, { error: { code: 131056, message: 'x' } }],
    ['rejected', 400, { error: { code: 131026, message: 'x' } }],
    ['unknown', 502, {}],
  ])('reads as %s an HTTP %i with %j', async (kind, status, body) => {
    const { sender } = client(answer(status, body))
    expect((await sender.send(recipient, 'row-1')).kind).toBe(kind)
  })

  it('does not know what happened when no answer comes', async () => {
    const { sender } = client(async () => {
      throw new Error('socket hang up')
    })
    expect((await sender.send(recipient, 'row-1')).kind).toBe('unknown')
  })
})
