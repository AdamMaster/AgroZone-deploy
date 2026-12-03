import Image from 'next/image'
import Link from 'next/link'

import { AdminNav } from '@/components/features/admin/components'

export default function AdminLayout({
  children
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <div className='bg-mist-900'>
      <div className='flex min-h-screen flex-col sm:grid sm:grid-cols-[280px_1fr]'>
        <div className='border-r border-mist-800 pt-6'>
          <Link href='/' className='mb-4 block px-4 sm:px-4.5'>
            <Image src='/images/logo-white.svg' alt='Logo' width={110} height={32} />
          </Link>
          <AdminNav />
        </div>
        <div className='relative w-full bg-mist-800/30 px-4 sm:px-6'>{children}</div>
      </div>
    </div>
  )
}
