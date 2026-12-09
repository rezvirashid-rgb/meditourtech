import { PortalTabs } from '@/components/tabs';

export default function DoctorLayout() {
  return (
    <PortalTabs
      portal="doctor"
      tabs={[
        { name: 'today', title: 'Today', icon: 'today-outline' },
        { name: 'schedule', title: 'Appointments', icon: 'calendar-outline' },
        { name: 'account', title: 'Account', icon: 'person-circle-outline' },
      ]}
    />
  );
}
