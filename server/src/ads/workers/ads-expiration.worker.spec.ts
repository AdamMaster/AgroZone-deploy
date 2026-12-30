import { PushService } from '@/push/push.service'
import { MailService } from '@/libs/mail/mail.service'
import { PrismaService } from '@/prisma/prisma.service'
import { AdsExpirationWorker } from './ads-expiration.worker'

describe('Письмо об окончании размещения', () => {
  const ad = { id: 'a', title: 'Яблоки', expiryEmailDueAt: new Date(), user: { email: 'seller@example.com' } }
  const sendToUser = jest.fn()
  const updateMany = jest.fn()
  const findMany = jest.fn()
  const sendAdExpiredEmail = jest.fn()
  const worker = new AdsExpirationWorker(
    {
      ad: { updateMany, findMany, fields: { warningForExpiry: {} } },
      $executeRaw: jest.fn()
    } as unknown as PrismaService,
    { sendAdExpiredEmail } as unknown as MailService,
    { sendToUser } as unknown as PushService
  )

  beforeEach(() => {
    jest.resetAllMocks()
    updateMany.mockResolvedValue({ count: 1 })
    findMany.mockResolvedValue([]).mockResolvedValueOnce([ad])
  })

  it('отправляет письмо и снимает задание после успеха', async () => {
    await worker.handleExpiredAds()
    expect(sendAdExpiredEmail).toHaveBeenCalledWith(ad.user.email, ad.id, ad.title, null)
    expect(updateMany).toHaveBeenLastCalledWith({
      where: { id: ad.id, status: 'EXPIRED', expiryEmailDueAt: expect.any(Date) },
      data: { expiryEmailDueAt: null }
    })
  })

  it('предупреждает по обоим каналам и не повторяет письмо при сбое push', async () => {
    const warning = {
      ...ad,
      expiresAt: new Date('2027-01-29T14:12:00Z'),
      userId: 'u',
      warningEmailDueAt: new Date(),
      warningPushDueAt: new Date()
    }
    findMany
      .mockReset()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([warning])
      .mockResolvedValueOnce([warning])
    sendToUser.mockRejectedValueOnce(new Error('push'))
    await worker.handleExpiredAds()
    expect(sendAdExpiredEmail).toHaveBeenCalledWith(ad.user.email, ad.id, ad.title, warning.expiresAt)
    expect(sendToUser).toHaveBeenCalledWith('u', expect.objectContaining({ link: '/ads/a/my' }), {
      retryOnFailure: true
    })
    expect(updateMany).toHaveBeenCalledTimes(4)
    expect(updateMany.mock.calls[2][0].data).toEqual({ warningEmailDueAt: null })
  })

  it('оставляет задание при сбое почты', async () => {
    sendAdExpiredEmail.mockRejectedValueOnce(new Error('SMTP'))
    await worker.handleExpiredAds()
    expect(updateMany).toHaveBeenCalledTimes(2)
  })

  it('пропускает уже занятое задание', async () => {
    updateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 0 })
    await worker.handleExpiredAds()
    expect(sendAdExpiredEmail).not.toHaveBeenCalled()
  })

  it('пропускает владельца без почты', async () => {
    const withoutEmail = { ...ad, userId: 'u', user: { email: null }, expiryPushDueAt: new Date() }
    findMany
      .mockReset()
      .mockResolvedValue([])
      .mockResolvedValueOnce([withoutEmail])
      .mockResolvedValueOnce([withoutEmail])
    await worker.handleExpiredAds()
    expect(sendAdExpiredEmail).not.toHaveBeenCalled()
    expect(sendToUser).toHaveBeenCalledTimes(1)
    expect(updateMany).toHaveBeenCalledTimes(5)
  })
})
