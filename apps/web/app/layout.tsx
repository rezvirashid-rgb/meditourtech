import type { Metadata } from 'next';
import { Noto_Sans_Bengali, Outfit } from 'next/font/google';
import './globals.css';
import { SessionProvider } from '@/lib/hooks';
import { PrefsProvider } from '@/lib/lang';

const outfit = Outfit({ subsets: ['latin'], variable: '--font-outfit' });
const bengali = Noto_Sans_Bengali({ subsets: ['bengali'], variable: '--font-bn', display: 'swap' });

export const metadata: Metadata = {
  title: 'Revibe Care — Healthcare & Medical Tourism',
  description: 'Find verified doctors, book consultations, manage records and plan treatment abroad with clinician-reviewed AI support.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${outfit.variable} ${bengali.variable}`}>
      <body className="min-h-screen font-sans antialiased">
        <PrefsProvider><SessionProvider>{children}</SessionProvider></PrefsProvider>
      </body>
    </html>
  );
}
