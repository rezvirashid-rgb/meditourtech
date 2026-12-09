'use client';
import { LeadsBoard } from '@/components/leads';
import { PageHeader } from '@/components/ui';

export default function AffiliateLeads() {
  return (
    <>
      <PageHeader title="My leads" subtitle="People you referred. Our care team contacts them; you can follow progress here." />
      <LeadsBoard canUpdate={false} />
    </>
  );
}
