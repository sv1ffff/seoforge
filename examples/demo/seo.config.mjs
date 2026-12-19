// The one file you edit. Everything else is generated from it.
export const seo = {
  site: {
    name: 'Fieldnote Studio',
    url: 'https://fieldnote.studio',
    description: 'A two-person studio designing calm interfaces for climate and health teams.',
    locale: 'en',
    logo: '/images/logo.svg',
    image: '/images/studio.jpg',
    email: 'hello@fieldnote.studio',
    sameAs: ['https://github.com/fieldnote-studio', 'https://www.linkedin.com/company/fieldnote-studio'],
  },

  routes: [
    {
      url: '/',
      title: 'Fieldnote Studio',
      description: 'Interface design for climate and health teams, from first sketch to shipped product.',
      lastmod: '2026-12-01',
      changefreq: 'monthly',
      priority: 1,
    },
    {
      url: '/work',
      title: 'Work',
      description: 'Six projects: a grid dashboard, a clinic intake flow, a soil sensor app and more.',
      lastmod: '2026-11-18',
      changefreq: 'monthly',
      priority: 0.8,
      section: 'Pages',
    },
    {
      url: '/pricing',
      title: 'Pricing',
      description: 'One weekly rate, no change orders. Two-week minimum, booked a month ahead.',
      lastmod: '2026-10-04',
      changefreq: 'yearly',
      priority: 0.6,
      section: 'Pages',
    },
  ],

  // Keep search and user-triggered AI fetchers open, block training crawlers.
  robots: { ai: 'deny-training' },

  llms: {
    summary: 'Fieldnote Studio is a two-person interface design studio in Lisbon.',
    details: 'We take on two projects at a time. Rates and availability are on the pricing page.',
  },

  page: {
    url: '/',
    title: 'Fieldnote Studio',
    description: 'Interface design for climate and health teams, from first sketch to shipped product.',
  },
};
