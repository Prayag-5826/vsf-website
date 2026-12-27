import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'PSARA Licence & Registration Certificates | Vidhya Security Force',
  description: "View Vidhya Security Force's PSARA licence, EPF, ESIC, GST and labour registration documents.",
  alternates: { canonical: 'https://vidhyasecurityforce.in/certifications' },
};

export default function CertificationsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
