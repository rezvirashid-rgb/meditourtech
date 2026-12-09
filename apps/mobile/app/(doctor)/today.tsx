import { DoctorApptRow, dhakaToday } from '@/components/doctor';
import { Empty, Loading, P, Row, Screen, Stat } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/hooks';

export default function Today() {
  const { me } = useAuth();
  const appts = useApi<any[]>(`/appointments/doctor?date=${dhakaToday()}`);
  const queue = useApi<any>(me?.doctorId ? `/doctors/${me.doctorId}/queue` : null);
  const list = appts.data ?? [];
  const reload = () => { appts.reload(); queue.reload(); };

  return (
    <Screen onRefresh={reload} refreshing={appts.loading}>
      <P muted>{new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Dhaka', weekday: 'long', day: 'numeric', month: 'long' })}</P>
      <Row gap={10}>
        <Stat label="Waiting" value={queue.data?.waiting?.length ?? '—'} />
        <Stat label="Now seeing" value={queue.data?.current ? `#${queue.data.current.token}` : '—'} />
      </Row>
      <Row gap={10}>
        <Stat label="Today" value={list.length} />
        <Stat label="Completed" value={list.filter((x) => x.status === 'completed').length} />
      </Row>
      {!appts.data ? <Loading /> : list.length === 0 ? <Empty>No appointments today. Upcoming visits are under Appointments.</Empty> : list.map((x) => <DoctorApptRow key={x.id} x={x} onChanged={reload} />)}
    </Screen>
  );
}
