'use client'

import { useSearchParams } from 'next/navigation'

import { Heading, Skeleton, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui'

import { useMediaQuery } from '@/shared/hooks'

import { ImportWorkspace } from '../../ad-imports/import-workspace'
import { useDealerFeed } from '../hooks'
import { DealerFeedPreviewSection } from './dealer-feed-preview-section'
import { DealerFeedStatusBadge } from './dealer-feed-status-badge'
import { DealerFeedSyncSection } from './dealer-feed-sync-section'
import { DealerFeedTariffSection } from './dealer-feed-tariff-section'
import { DealerSubscriptionStatusHandler } from './dealer-subscription-status-handler'
import { SubmitDealerFeedForm } from './submit-dealer-feed-form'

export const ContentDealerFeeds = () => {
  const search = useSearchParams()
  const canUseWorkspace = useMediaQuery('(min-width: 768px)')
  return (
    <>
      <Heading level={2} className='mb-5'>
        Массовое размещение
      </Heading>
      <DealerSubscriptionStatusHandler />
      <p className='text-muted-foreground md:hidden'>Для массового размещения откройте сайт на компьютере.</p>
      {canUseWorkspace && (
        <Tabs defaultValue={search.has('subscription') ? 'xml' : 'manual'} className='w-full min-w-0 gap-5'>
          <TabsList className='w-fit' variant='line'>
            <TabsTrigger className='m-0 h-8 py-0 data-active:shadow-sm' value='manual'>
              Таблица
            </TabsTrigger>
            <TabsTrigger className='m-0 h-8 py-0 data-active:shadow-sm' value='xml'>
              Автозагрузка XML
            </TabsTrigger>
          </TabsList>
          <TabsContent value='manual' keepMounted>
            <ImportWorkspace />
          </TabsContent>
          <TabsContent value='xml'>
            <XmlFeed />
          </TabsContent>
        </Tabs>
      )}
    </>
  )
}

function XmlFeed() {
  const { dealerFeed, isLoading } = useDealerFeed()

  return (
    <div>
      {isLoading && <Skeleton className='h-48 w-full max-w-2xl rounded-xl' />}

      {!isLoading && !dealerFeed && (
        <div className='max-w-xl'>
          <p className='mb-4 text-sm text-gray-600'>
            Подключите ссылку на XML-фид с вашими объявлениями — вместо того чтобы добавлять их вручную по одному, мы
            будем обновлять каталог по расписанию. Для синхронизации нужны одобрение администратора и оплаченный тариф.
          </p>
          <SubmitDealerFeedForm submitLabel='Отправить на проверку' />
        </div>
      )}

      {!isLoading && dealerFeed && (
        <div className='flex max-w-2xl flex-col gap-4'>
          <div className='rounded-xl bg-gray-50 p-6'>
            <div className='mb-2 flex items-center gap-2'>
              <Heading level={4} className='font-medium'>
                Статус фида
              </Heading>
              <DealerFeedStatusBadge status={dealerFeed.status} />
            </div>

            <p className='mb-4 truncate text-sm text-gray-500'>{dealerFeed.url}</p>

            {dealerFeed.status === 'REJECTED' && dealerFeed.rejectionReason && (
              <p className='mb-4 text-sm text-red-600'>Причина отклонения: {dealerFeed.rejectionReason}</p>
            )}

            <details className='text-sm'>
              <summary className='text-primary cursor-pointer'>Изменить ссылку на фид</summary>
              <div className='mt-3'>
                <SubmitDealerFeedForm currentUrl={dealerFeed.url} submitLabel='Сохранить и отправить на проверку' />
                <p className='mt-2 text-xs text-gray-500'>
                  Смена ссылки заново отправит фид на проверку администратором.
                </p>
              </div>
            </details>
          </div>

          {dealerFeed.status === 'APPROVED' && (
            <>
              <DealerFeedTariffSection dealerFeed={dealerFeed} />
              <DealerFeedSyncSection dealerFeed={dealerFeed} />
            </>
          )}

          <DealerFeedPreviewSection />
        </div>
      )}
    </div>
  )
}
