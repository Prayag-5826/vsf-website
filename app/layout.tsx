import type { Metadata, Viewport } from 'next';
import './globals.css';
import PwaSplash from '@/components/PwaSplash';

export const viewport: Viewport = {
  themeColor: '#B91C1C',
  width: 'device-width',
  initialScale: 1,
};

export const metadata: Metadata = {
  metadataBase: new URL('https://vidhyasecurityforce.in'),
  // Plain string: child pages already include the brand, so no title template
  title: 'Vidhya Security Force & Housekeeping Services',
  description:
    'Govt. PSARA-licensed security guard agency and mechanized housekeeping services across Indore, Pithampur, Bhopal, Dewas, and all 55 MP districts.',
  keywords: [
    'security services in indore',
    'security guard agency madhya pradesh',
    'psara licensed security agency indore',
    'industrial security pithampur',
    'corporate housekeeping services bhopal',
    'armed bank gunmen madhya pradesh',
    'vidhya security force',
  ],
  manifest: '/site.webmanifest',
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180' }],
  },
  appleWebApp: { capable: true, title: 'VSF Panel', statusBarStyle: 'default' },
  authors: [{ name: 'Anil Dhariwal' }],
  creator: 'Vidhya Security Force & Housekeeping Services',
  publisher: 'Vidhya Security Force',
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  openGraph: {
    title: 'Vidhya Security Force & Housekeeping Services | Madhya Pradesh',
    description:
      'Police-verified security guards, armed sentries, event bouncers & mechanized janitorial crews across all 55 MP districts.',
    siteName: 'Vidhya Security Force',
    locale: 'en_IN',
    type: 'website',
    images: [
      {
        url: '/assets/img/og-cover.jpg',
        width: 1200,
        height: 630,
        alt: 'Vidhya Security Force & Housekeeping Services MP',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Vidhya Security Force & Housekeeping Services',
    description: 'Premier PSARA-licensed security & facility management agency in Madhya Pradesh.',
    images: ['/assets/img/og-cover.jpg'],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
};

// Company schema, present on every page. Other pages refer to it by @id.
const organizationSchema = {
  '@context': 'https://schema.org',
  '@type': 'ProfessionalService',
  '@id': 'https://vidhyasecurityforce.in/#organization',
  name: 'Vidhya Security Force & Housekeeping Services',
  legalName: 'Vidhya Security Force & Housekeeping Services',
  url: 'https://vidhyasecurityforce.in',
  logo: 'https://vidhyasecurityforce.in/assets/img/logo/logo.png',
  image: 'https://vidhyasecurityforce.in/assets/img/og-cover.jpg',
  telephone: '+919826259292',
  sameAs: [
    'https://www.facebook.com/people/Vidhya-Security-Force-And-Housekeeping-Services/100022317112649/',
    'https://www.instagram.com/vidhyasecurityforce/',
    'https://share.google/RfdmOCQNHIRNwqHob',
  ],
  email: 'contact@vidhyasecurityforce.in',
  priceRange: '₹₹',
  founder: {
    '@type': 'Person',
    name: 'Anil Dhariwal',
    jobTitle: 'Managing Director',
  },
  address: {
    '@type': 'PostalAddress',
    streetAddress: '012, A-Block, EWS Apartment, Treasure Town, Bijalpur',
    addressLocality: 'Indore',
    addressRegion: 'Madhya Pradesh',
    postalCode: '452012',
    addressCountry: 'IN',
  },
  geo: {
    '@type': 'GeoCoordinates',
    latitude: 22.6718,
    longitude: 75.834,
  },
  openingHoursSpecification: {
    '@type': 'OpeningHoursSpecification',
    dayOfWeek: [
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
      'Sunday',
    ],
    opens: '00:00',
    closes: '23:59',
  },
  areaServed: {
    '@type': 'AdministrativeArea',
    name: 'Madhya Pradesh',
  },
  hasOfferCatalog: {
    '@type': 'OfferCatalog',
    name: 'Security & Housekeeping Services',
    itemListElement: [
      {
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Service',
          name: 'Armed & Unarmed Static Security Guards',
        },
      },
      {
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Service',
          name: 'Industrial Gate & Material Control',
        },
      },
      {
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Service',
          name: 'Corporate & Factory Housekeeping',
        },
      },
      {
        '@type': 'Offer',
        itemOffered: {
          '@type': 'Service',
          name: '24/7 Mobile Patrol Supervision',
        },
      },
    ],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="h-full">
      <body className="h-full antialiased bg-white text-slate-900 font-sans selection:bg-red-700 selection:text-white">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationSchema) }}
        />
        <PwaSplash />
        {children}
      </body>
    </html>
  );
}
