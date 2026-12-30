import { Module } from '@nestjs/common'
import { AdsService } from './ads.service'
import { AdsController } from './ads.controller'
import { AdImportController } from './imports/ad-import.controller'
import { AdImportService } from './imports/ad-import.service'
import { PrismaService } from '@/prisma/prisma.service'
import { UserModule } from '@/user/user.module'
import { FileModule } from '../file/file.module'
import { AdStateMachineService } from './ad-state-machine.service'
import { BullModule } from '@nestjs/bullmq'
import { AdsExpirationWorker } from './workers/ads-expiration.worker'
import { AdsArchivePurgeWorker } from './workers/ads-archive-purge.worker'
import { AdsDraftCleanupWorker } from './workers/ads-draft-cleanup.worker'
import { AdViewsRollupWorker } from './workers/ad-views-rollup.worker'
import { AdPhoneRevealsRetentionWorker } from './workers/ad-phone-reveals-retention.worker'
import { CategoriesModule } from '@/categories/categories.module'
import { AuthModule } from '@/auth/auth.module'
import { NotificationsModule } from '@/notifications/notifications.module'
import { RedisModule } from '@/redis/redis.module'
import { GeocodeService } from './geocode.service'
import { MailModule } from '@/libs/mail/mail.module'
import { PushModule } from '@/push/push.module'

@Module({
  imports: [
    UserModule,
    FileModule,
    MailModule,
    PushModule,
    BullModule.registerQueue({
      name: 'ads'
    }),
    CategoriesModule,
    AuthModule,
    NotificationsModule,
    RedisModule
  ],
  controllers: [AdsController, AdImportController],
  providers: [
    AdImportService,
    AdsService,
    GeocodeService,
    PrismaService,
    AdStateMachineService,
    AdsExpirationWorker,
    AdsArchivePurgeWorker,
    AdsDraftCleanupWorker,
    AdViewsRollupWorker,
    AdPhoneRevealsRetentionWorker
  ],
  // Нужен SellerReportsModule для приостановки объявлений продавца.
  exports: [AdStateMachineService]
})
export class AdsModule {}
