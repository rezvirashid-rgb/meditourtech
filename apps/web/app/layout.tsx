import type { Metadata } from 'next';
import './globals.css';
import { SessionProvider } from '@/lib/hooks';

export const metadata: Metadata = {
  title: 'MedTour — Healthcare & Medical Tourism',
  description: 'Find verified doctors, book consultations, manage records and plan treatment abroad with clinician-reviewed AI support.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans antialiased">
        <SessionProvider>{children}</SessionProvider>
      </body>
    </html>
  );
}
