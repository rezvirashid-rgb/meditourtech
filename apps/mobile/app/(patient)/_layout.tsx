import { PortalTabs } from '@/components/tabs';

export default function PatientLayout() {
  return (
    <PortalTabs
      portal="patient"
      tabs={[
        { name: 'home', title: 'Home', icon: 'home-outline' },
        { name: 'doctors', title: 'Doctors', icon: 'medkit-outline' },
        { name: 'appointments', title: 'Visits', icon: 'calendar-outline' },
        { name: 'records', title: 'Records', icon: 'document-text-outline' },
        { name: 'abroad', title: 'Abroad', icon: 'airplane-outline' },
      ]}
    />
  );
}
