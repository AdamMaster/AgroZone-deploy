'use client'

import { Combobox } from '@base-ui/react/combobox'
import { CheckIcon, ChevronDownIcon } from 'lucide-react'

import { Input, Label, ScrollArea } from '@/components/ui'

import type { IFlatCategory } from '@/shared/utils/categories'

const categoryLabel = (category: IFlatCategory) => category.path.join(' / ')
const normalize = (value: string) => value.toLocaleLowerCase('ru').replaceAll('ё', 'е')

interface Props {
  options: IFlatCategory[]
  value?: IFlatCategory
  onChange: (category: IFlatCategory) => void
}

export function CategoryCombobox({ options, value, onChange }: Props) {
  return (
    <Combobox.Root
      items={options}
      value={value ?? null}
      itemToStringLabel={categoryLabel}
      itemToStringValue={item => item.id}
      isItemEqualToValue={(item, selected) => item.id === selected.id}
      filter={(item, query) => {
        const terms = normalize(categoryLabel(item) + ' ' + item.searchTerms.join(' '))
        return normalize(query)
          .trim()
          .split(/\s+/)
          .every(word => terms.includes(word))
      }}
      onValueChange={item => {
        if (item) onChange(item)
      }}
    >
      <Combobox.Label render={<Label />}>Категория</Combobox.Label>
      <div className='relative min-w-0'>
        <Combobox.Input
          render={<Input className='pr-10' />}
          placeholder='Найти категорию'
          onFocus={event => event.currentTarget.select()}
        />
        <Combobox.Trigger
          aria-label='Показать категории'
          className='text-muted-foreground absolute inset-y-0 right-0 flex w-10 items-center justify-center'
        >
          <ChevronDownIcon className='size-4' />
        </Combobox.Trigger>
      </div>
      <Combobox.Portal>
        <Combobox.Positioner sideOffset={4} align='start' className='isolate z-110'>
          <Combobox.Popup className='bg-popover text-popover-foreground ring-foreground/10 w-(--anchor-width) max-w-[calc(100vw-2rem)] overflow-hidden rounded-lg p-1 shadow-md ring-1'>
            <Combobox.Empty className='text-muted-foreground px-3 py-2 text-sm empty:hidden'>
              Категории не найдены
            </Combobox.Empty>
            <ScrollArea className='max-h-[min(16rem,var(--available-height))] pr-2 [&>[data-slot=scroll-area-viewport]]:max-h-[inherit] [&>[data-slot=scroll-area-viewport]]:overscroll-contain'>
              <Combobox.List>
                {(item: IFlatCategory) => (
                  <Combobox.Item
                    key={item.id}
                    value={item}
                    className='data-highlighted:bg-accent relative flex cursor-default items-center gap-2 rounded-md px-3 py-2 text-sm outline-none'
                  >
                    <span className='flex-1 break-words'>{categoryLabel(item)}</span>
                    <Combobox.ItemIndicator>
                      <CheckIcon className='size-4' />
                    </Combobox.ItemIndicator>
                  </Combobox.Item>
                )}
              </Combobox.List>
            </ScrollArea>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  )
}
