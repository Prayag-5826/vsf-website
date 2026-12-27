import { MetadataRoute } from 'next';

// All official MP districts + industrial hubs (same set as generateStaticParams in the city page)
const allDistricts = [
  'pithampur', 'indore', 'bhopal', 'dewas', 'ujjain', 'gwalior', 'jabalpur',
  'ratlam', 'satna', 'sagar', 'rewa', 'khandwa', 'singrauli', 'neemuch', 'katni',
  'agar-malwa', 'alirajpur', 'anuppur', 'ashoknagar', 'balaghat', 'barwani',
  'betul', 'bhind', 'burhanpur', 'chhatarpur', 'chhindwara', 'damoh', 'datia',
  'dhar', 'dindori', 'guna', 'harda', 'hoshangabad', 'jhabua', 'khargone',
  'mandla', 'mandsaur', 'morena', 'narsinghpur', 'niwari', 'panna', 'raisen',
  'rajgarh', 'sehore', 'seoni', 'shahdol', 'shajapur', 'sheopur', 'shivpuri',
  'sidhi', 'tikamgarh', 'umaria', 'vidisha', 'mauganj', 'pandhurna', 'maihar'
];

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = 'https://vidhyasecurityforce.in';

  // 1. Static Brand & Compliance Pages
  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: `${baseUrl}`,
      changeFrequency: 'daily',
      priority: 1.0,
    },
    {
      url: `${baseUrl}/services`,
      changeFrequency: 'weekly',
      priority: 0.9,
    },
    {
      url: `${baseUrl}/cities`,
      changeFrequency: 'weekly',
      priority: 0.9,
    },
    {
      url: `${baseUrl}/compliance`,
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/certifications`,
      changeFrequency: 'monthly',
      priority: 0.8,
    },
    {
      url: `${baseUrl}/gallery`,
      changeFrequency: 'monthly',
      priority: 0.6,
    },
    {
      url: `${baseUrl}/about`,
      changeFrequency: 'monthly',
      priority: 0.7,
    },
    {
      url: `${baseUrl}/contact`,
      changeFrequency: 'monthly',
      priority: 0.8,
    },
  ];

  // 2. Active Service Pages (Matches serviceDirectory keys in [slug]/page.tsx)
  const serviceSlugs = [
    'security-guard',
    'housekeeping',
    'armed-gunman',
    'bouncers',
    'commercial-access-security',
    'industrial-gate-material-control',
    'factory-yard-perimeter-patrol',
    'corporate-office-housekeeping',
    'industrial-shopfloor-corridor-care',
  ];

  const serviceRoutes: MetadataRoute.Sitemap = serviceSlugs.map((slug) => ({
    url: `${baseUrl}/services/${slug}`,
    changeFrequency: 'weekly',
    priority: ['security-guard', 'housekeeping'].includes(slug) ? 0.9 : 0.8,
  }));

  // 3. Programmatic City & District Hubs
  const cityRoutes: MetadataRoute.Sitemap = allDistricts.map((slug) => {
    const isMajorHub = ['indore', 'bhopal', 'dewas', 'ujjain', 'gwalior', 'jabalpur', 'dhar'].includes(slug);

    return {
      url: `${baseUrl}/cities/${slug}`,
      changeFrequency: 'weekly',
      priority: isMajorHub ? 0.9 : 0.7,
    };
  });

  return [...staticRoutes, ...serviceRoutes, ...cityRoutes];
}
