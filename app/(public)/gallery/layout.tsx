import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Security Guard & Housekeeping Deployment Photos | Vidhya Security Force',
  description: 'Photos of Vidhya Security Force guards, bouncers and housekeeping staff on duty at sites in Madhya Pradesh.',
  alternates: { canonical: 'https://vidhyasecurityforce.in/gallery' },
};

export default function GalleryLayout({ children }: { children: React.ReactNode }) {
  return children;
}
