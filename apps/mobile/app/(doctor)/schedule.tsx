import { useState } from 'react';
import { DoctorApptRow } from '@/components/doctor';
import { Empty, Loading, Pills, Screen } from '@/components/ui';
import { useApi } from '@/lib/hooks';

export default function Schedule() {
  const [tab, setTab] = useState<'active' | 'done'>('active');
  const appts = useApi<any[]>('/appointments/doctor');
  const done = (s: string) => ['completed', 'cancelled', 'no_show'].includes(s);
  const rows = (appts.data ?? []).filter((a) => (tab === 'done' ? done(a.status) : !done(a.status)));

  return (
    <Screen onRefresh={appts.reload} refreshing={appts.loading}>
      <Pills value={tab} onChange={setTab} options={[{ value: 'active', label: 'Upcoming & active' }, { value: 'done', label: 'Completed' }]} />
      {!appts.data ? <Loading /> : rows.length === 0 ? <Empty>Nothing here.</Empty> : rows.map((x) => <DoctorApptRow key={x.id} x={x} onChanged={appts.reload} />)}
    </Screen>
  );
}
