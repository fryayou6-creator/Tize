import type { Metadata, Viewport } from 'next';
import { DM_Sans, JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-display',
  display: 'swap',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  variable: '--font-body',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

const appUrl =
  process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || undefined;

export const metadata: Metadata = {
  ...(appUrl ? { metadataBase: new URL(appUrl) } : {}),
  title: 'Tizè — Arèn 1v1 anliy',
  description:
    'Antre nan arèn nan. Defye zanmi oswa jwè anliy sou Gomoku, Domino, Basket ak Pènalte, Que le meilleur gagne.',
  openGraph: {
    title: 'Tizè — Arèn 1v1 anliy',
    description:
      'Antre nan arèn nan. Defye zanmi oswa jwè anliy sou Gomoku, Domino, Basket ak Pènalte, Que le meilleur gagne.',
    siteName: 'Tizè',
    type: 'website',
    images: [
      {
        url: '/images/tize-logo.jpg',
        width: 980,
        height: 374,
        alt: 'Tizè',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Tizè — Arèn 1v1 anliy',
    description:
      'Antre nan arèn nan. Defye zanmi oswa jwè anliy sou Gomoku, Domino, Basket ak Pènalte, Que le meilleur gagne.',
    images: ['/images/tize-logo.jpg'],
  },
  robots: {
    index: true,
    follow: true,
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
