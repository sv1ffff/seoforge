import type { BuildSeoOptions, RouteEntry, SiteInfo } from '../src/types.js';

export const site: SiteInfo = {
  name: 'Harbor Lane Coffee',
  url: 'https://harborlane.example',
  description: 'Small-batch coffee roasted in Portsmouth, New Hampshire, shipped the day it is roasted.',
  locale: 'en-US',
  logo: '/images/logo.png',
  twitter: '@harborlane',
  sameAs: ['https://instagram.com/harborlane', 'https://github.com/harborlane'],
  email: 'hello@harborlane.example',
  phone: '+1-603-555-0142',
  address: {
    streetAddress: '12 Harbor Lane',
    addressLocality: 'Portsmouth',
    addressRegion: 'NH',
    postalCode: '03801',
    addressCountry: 'US',
  },
  image: '/images/og-default.jpg',
};

export const routes: RouteEntry[] = [
  {
    url: '/',
    title: 'Harbor Lane Coffee',
    description: 'Small-batch coffee roasted in Portsmouth, New Hampshire.',
    lastmod: '2026-12-18',
    changefreq: 'weekly',
    priority: 1,
  },
  {
    url: '/shop',
    title: 'Shop coffee',
    description: 'Single origin bags, blends and subscriptions.',
    lastmod: '2026-12-17T09:30:00Z',
    changefreq: 'daily',
    priority: 0.9,
    section: 'Shop',
    alternates: { en: '/shop', ar: '/ar/shop', 'x-default': '/shop' },
    images: [
      { url: '/images/shop-hero.jpg', title: 'Bags of coffee on a shelf', caption: 'Roasted this week' },
      { url: '/images/grinder.jpg', title: 'Burr grinder' },
    ],
  },
  {
    url: '/shop/ethiopia-guji',
    title: 'Ethiopia Guji',
    description: 'Washed heirloom lots from Guji, roasted for filter.',
    lastmod: '2026-12-16',
    priority: 0.8,
    section: 'Shop',
  },
  {
    url: '/ar/shop',
    title: 'المتجر',
    description: 'أكياس قهوة من أصل واحد وخلطات واشتراكات.',
    lastmod: '2026-12-17',
    section: 'Shop',
    alternates: { en: '/shop', ar: '/ar/shop', 'x-default': '/shop' },
  },
  {
    url: '/about',
    title: 'About the roastery',
    description: 'A two-person roastery on the seacoast, open since 2019.',
    lastmod: '2026-11-02',
    section: 'Company',
    content: 'Harbor Lane started in a garage in 2019 with a 1kg sample roaster.\nToday the roastery is on Harbor Lane, next to the fish pier.',
  },
  {
    url: '/visit',
    title: 'Visit the cafe',
    description: 'Hours, parking and what is on the bar this week.',
    lastmod: '2026-12-01',
    section: 'Company',
  },
  {
    url: '/draft-launch',
    title: 'Draft',
    exclude: true,
    lastmod: '2026-12-18',
  },
];

export const buildOptions: BuildSeoOptions = {
  site,
  routes,
  robots: {
    ai: 'deny-training',
    rules: [
      { userAgent: '*', allow: ['/'], disallow: ['/admin', '/cart'] },
    ],
  },
  llms: {
    details: 'Prices are in USD. Wholesale enquiries go to the email above.',
  },
  page: {
    url: '/shop',
    title: 'Shop coffee | Harbor Lane Coffee',
    description: 'Single origin bags, blends and subscriptions, roasted to order.',
    type: 'website',
    images: [{ url: '/images/shop-hero.jpg', width: 1200, height: 630, alt: 'Coffee bags on a shelf' }],
    alternates: { en: '/shop', ar: '/ar/shop', 'x-default': '/shop' },
  },
};
