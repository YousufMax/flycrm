import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, Hind_Siliguri } from 'next/font/google';
import { Providers } from '@/components/providers';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-sans',
});

const hindSiliguri = Hind_Siliguri({
  subsets: ['bengali', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-bengali',
});

export const metadata: Metadata = {
  title: 'Fly Foreign Enterprise ERP',
  description:
    'Enterprise Business Management Platform for Travel, Tourism, Visa Consultancy, Student Consultancy, Ticketing, HRM & Accounting',
  icons: {
    icon: '/fly-foreign-logo.png',
    shortcut: '/fly-foreign-logo.png',
    apple: '/fly-foreign-logo.png',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${plusJakarta.variable} ${hindSiliguri.variable}`}
    >
      <body
        suppressHydrationWarning
        className="min-h-screen bg-slate-50 font-sans text-slate-900 antialiased"
      >
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
