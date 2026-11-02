import { Logger } from '@nestjs/common'

import { NotificationsRetentionWorker } from './notifications-retention.worker'

describe('NotificationsRetentionWorker', () => {
  let notificationsService: { purgeExpired: jest.Mock }
  let worker: NotificationsRetentionWorker

  beforeEach(() => {
    notificationsService = { purgeExpired: jest.fn().mockResolvedValue(0) }
    worker = new NotificationsRetentionWorker(notificationsService as never)
  })

  afterEach(() => jest.restoreAllMocks())

  it('запускает очистку', async () => {
    await worker.purgeExpiredNotifications()

    expect(notificationsService.purgeExpired).toHaveBeenCalledTimes(1)
  })

  it('ошибка базы не роняет сервер, а пишется в лог', async () => {
    const logError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined)
    notificationsService.purgeExpired.mockRejectedValue(new Error('db down'))

    await expect(worker.purgeExpiredNotifications()).resolves.toBeUndefined()
    expect(logError).toHaveBeenCalled()
  })
})
