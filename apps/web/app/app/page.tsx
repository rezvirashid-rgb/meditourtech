'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Loading } from '@/components/ui';
import { useSession } from '@/lib/hooks';

const HOME: Record<string, string> = { insurer: '/app/partner', bank: '/app/partner' };

export default function AppIndex() {
  const { me } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (me) router.replace(HOME[me.portal] ?? `/app/${me.portal}`);
  }, [me, router]);
  return <Loading />;
}
