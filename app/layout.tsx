import type { Metadata, Viewport } from 'next';
import { DM_Sans, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800'],
  variable: '--font-display',
  display: 'swap',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-body',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Tizè — Jwèt 5 Pwen an Liy (Gomoku 50×50)',
  description:
    'Jwe Tizè, jwèt estrateji 50×50 an Kreyòl Ayisyen. Mòd gratis kont zanmi oswa bot, ak mòd pari HTG ak MonCash/NatCash.',
  openGraph: {
    title: 'Tizè — Jwèt 5 Pwen an Liy (Gomoku 50×50)',
    description:
      'Jwe Tizè, jwèt estrateji 50×50 an Kreyòl Ayisyen. Mòd gratis kont zanmi oswa bot, ak mòd pari HTG ak MonCash/NatCash.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Tizè — Jwèt 5 Pwen an Liy (Gomoku 50×50)',
    description:
      'Jwe Tizè, jwèt estrateji 50×50 an Kreyòl Ayisyen. Mòd gratis kont zanmi oswa bot, ak mòd pari HTG.',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: '#0b0b0d',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="ht"
      className={`${plusJakartaSans.variable} ${dmSans.variable} ${jetbrainsMono.variable} dark`}
    >
      <body
        suppressHydrationWarning
        className="bg-[#0b0b0d] text-white font-sans antialiased selection:bg-[#e50914]/35 selection:text-white overflow-x-hidden"
      >
        {children}
      </body>
    </html>
  );
}
