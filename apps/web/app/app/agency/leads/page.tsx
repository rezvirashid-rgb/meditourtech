'use client';
import { LeadsBoard } from '@/components/leads';
import { PageHeader } from '@/components/ui';

export default function AgencyLeads() {
  return (
    <>
      <PageHeader title="Leads" subtitle="Enquiries from your agents, website widget and partner API. Duplicates and suspicious patterns are flagged automatically." />
      <LeadsBoard canUpdate />
    </>
  );
}
