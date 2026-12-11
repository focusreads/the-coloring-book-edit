import { DB, Book, Article, Category } from './types';

export const DISCLOSURE = 'As an Amazon Associate I earn from qualifying purchases.';

export const categories: Category[] = [
  ['Adult Coloring Books', 'adult-coloring-books', 'Relaxing, detailed designs made for grown-up coloring time.'],
  ['Floral Coloring Books', 'floral-coloring-books', 'Botanical pages filled with flowers, leaves and garden scenes.'],
  ['Cozy Coloring Books', 'cozy-coloring-books', 'Warm, gentle scenes for slow evenings and quiet weekends.'],
  ['Mandala Coloring Books', 'mandala-coloring-books', 'Symmetrical patterns for calm, focused coloring sessions.'],
  ['Kids Coloring Books', 'kids-coloring-books', 'Friendly, simple pages young artists can enjoy with confidence.'],
  ['Animal Coloring Books', 'animal-coloring-books', 'From woodland creatures to beloved pets, in every style.'],
  ['Botanical Coloring Books', 'botanical-coloring-books', 'Plants, herbs and nature studies to color leaf by leaf.'],
  ['Seasonal Coloring Books', 'seasonal-coloring-books', 'Pages that celebrate the seasons and special occasions.'],
].map(([name, slug, description], i) => ({
  id: 'cat-' + (i + 1), name, slug, description, imageUrl: '',
  seoTitle: `${name} | The Coloring Book Edit`,
  seoDescription: `${description} Browse curated picks and original editorial notes.`,
}));

const demoBook = (n: number, theme: string, categorySlug: string, featured = false): Book => ({
  id: 'book-demo-' + n,
  title: `Demo Entry ${n} — ${theme} Coloring Book`,
  slug: `demo-${theme.toLowerCase().replace(/[^a-z]+/g, '-')}-coloring-book-${n}`,
  author: 'To be added by the owner',
  isbn: '', demo: true, featured, status: 'published',
  description: 'This is a clearly labeled demo entry so the design and admin tools can be tested. Replace it in the admin panel with a real book, its verified details, an authorized cover image, and a legitimate Amazon Special Link before promoting it.',
  categorySlug, coverUrl: '', interiorImages: '', format: '', pageCount: '', trimSize: '',
  amazonUrl: '', affiliateLink: '', editorialRating: '',
  seoTitle: '', metaDescription: '', createdAt: '2026-12-11',
});

export const books: Book[] = [
  demoBook(1, 'Floral', 'floral-coloring-books', true),
  demoBook(2, 'Botanical Garden', 'botanical-coloring-books', true),
  demoBook(3, 'Cozy Cottage', 'cozy-coloring-books', true),
  demoBook(4, 'Relaxing Mandala', 'mandala-coloring-books'),
  demoBook(5, 'Woodland Animal', 'animal-coloring-books'),
  demoBook(6, 'Cute Kids', 'kids-coloring-books'),
  demoBook(7, 'Adult Relaxation', 'adult-coloring-books', true),
  demoBook(8, 'Seasonal', 'seasonal-coloring-books'),
  demoBook(9, 'Floral Wreath', 'floral-coloring-books'),
  demoBook(10, 'Cozy Reading Nook', 'cozy-coloring-books'),
  demoBook(11, 'Mandala Garden', 'mandala-coloring-books'),
  demoBook(12, 'Kids Animal Friends', 'kids-coloring-books'),
];

const article = (a: Partial<Article> & Pick<Article, 'id' | 'title' | 'slug' | 'excerpt' | 'content'>): Article => ({
  category: 'Guides', featuredImage: '', relatedBooks: '', relatedArticles: '', seoTitle: '',
  metaDescription: a.excerpt, focusKeyword: '', pinTitle: a.title, pinDescription: a.excerpt,
  pinImage: '', date: '2026-12-11', author: 'The Coloring Book Edit', status: 'published',
  kind: 'article', bookSlug: '', pros: '', cons: '', whoShouldBuy: '', verdict: '', revisions: [],
  ...a,
});

export const articles: Article[] = [
  article({
    id: 'art-1', title: 'How to Choose an Adult Coloring Book', slug: 'how-to-choose-an-adult-coloring-book',
    excerpt: 'Paper, binding, line weight and design style — a calm, practical checklist before you buy your next coloring book.',
    focusKeyword: 'adult coloring books',
    content: `Choosing an adult coloring book is easier when you start with how you actually like to color, rather than with the prettiest cover.

## Start with the designs you will finish
Look for themes you naturally return to: flowers, cozy interiors, animals, patterns or landscapes. A book you open often is worth more than a famous book that stays on the shelf. Check whether the pages feel varied enough to stay interesting, but consistent enough that the book has a clear mood.

## Check the paper and the tools you own
Colored pencils work on most papers. Water-based markers need thicker paper and a protective sheet behind the page, while alcohol markers usually bleed through ordinary coloring-book paper. If you love markers, look for single-sided pages and paper described by the publisher as suitable for your tools. Always test on a corner or a spare page first.

## Look at line weight and detail
Fine lines and tiny spaces reward patience and sharp pencils. Bolder lines and larger shapes are more relaxing when you are tired or coloring in short sessions. Neither is better; the right choice is the one that matches your eyes, your tools and your available time.

## Binding matters more than people expect
A book that lies flat is easier to color near the center. Spiral and lay-flat bindings are comfortable on a desk, while glued bindings can feel more like a keepsake book. Think about whether you color at a table, on the sofa, or while traveling.

## A simple buying checklist
Before you buy, confirm the format, page count and trim size from the publisher listing, look at any legitimate preview pages, and read the description for paper and printing details. Then choose one book, finish a few pages, and let that experience guide your next purchase.`,
  }),
  article({
    id: 'art-2', title: 'What Makes a Good Floral Coloring Book?', slug: 'what-makes-a-good-floral-coloring-book',
    excerpt: 'From botanical accuracy to page composition, here is what separates a satisfying floral coloring book from a frustrating one.',
    focusKeyword: 'floral coloring books',
    content: `A good floral coloring book balances beauty with breathing room. The flowers should invite color, not fight it.

## Composition you can read at a glance
Strong floral pages have a clear focal flower or bouquet, supporting leaves, and some quiet background space. When every centimeter is equally detailed, the finished page can look busy no matter how carefully you color. White space is not emptiness; it is what makes the colored flowers glow.

## Line quality
Clean, confident outlines help you decide where one petal ends and another begins. Very broken or sketchy lines can be charming in an illustrated style, but they make smooth blending harder. Look at preview pages and ask whether the line style suits pencils, markers or gel pens.

## Variety across the book
The most satisfying floral books mix single large blooms, wreaths, bouquets, gardens and seasonal arrangements. Variety lets you choose a quick page on a busy day and a detailed page when you have an hour.

## Paper for layering
Flowers invite layering: a pale base, a deeper shadow, and a bright edge. Paper with a little tooth holds colored pencil layers well. If you prefer markers, prioritize single-sided printing and thicker stock, and always place a spare sheet behind the page.

## Choosing your first floral book
Start with the flowers you love in real life. Gardeners often enjoy botanical accuracy, while decorative colorists may prefer stylized bouquets and patterns. Either way, choose a book whose pages you can imagine finishing — that is the real test of a good floral coloring book.`,
  }),
  article({
    id: 'art-3', title: 'Colored Pencils vs. Markers: Which Should You Use?', slug: 'colored-pencils-vs-markers',
    excerpt: 'Pencils layer and blend; markers are bold and fast. A friendly comparison to help you pick tools for each coloring book.',
    focusKeyword: 'coloring books for adults',
    content: `Colored pencils and markers create very different coloring experiences. Many colorists end up loving both, for different pages.

## Colored pencils: control and softness
Pencils let you build color slowly, layer shadows, and blend petals or fur with gentle pressure. They rarely bleed through paper, travel well, and make it easy to stop and restart. The trade-off is speed: filling a large background with pencils takes patience, and very smooth paper can limit how many layers you can add.

## Markers: bold, even color
Water-based markers lay down bright, flat color quickly and are wonderful for bold shapes, kids' pages and graphic designs. They can pill thin paper if you scrub, so use light strokes. Alcohol markers blend beautifully but almost always bleed through standard coloring-book paper, so they suit single-sided books with a protective sheet, or pages you print yourself on marker paper.

## Gel pens and fineliners
Gel pens shine in small details, mandalas and highlights. Fineliners help redefine an edge after coloring. A small set of each can elevate a page without a big investment.

## Match the tool to the page
Choose pencils for detailed florals, animals and soft shading. Choose markers for large shapes, cozy scenes with flat color, and pages you want to finish in one sitting. And whatever you choose, test on a hidden corner first — two minutes of testing can save a favorite page.`,
  }),
  article({
    id: 'art-4', title: 'How to Start Coloring as a Beginner', slug: 'how-to-start-coloring-as-a-beginner',
    excerpt: 'A gentle first-week plan: one book, a small set of pencils, good light, and pages you can actually finish.',
    focusKeyword: 'best coloring books for kids and beginners',
    content: `Starting to color as an adult should feel restful, not like another hobby you have to be good at. Keep the first week deliberately small.

## Pick one book and a small tool set
Choose a theme you already love and a modest set of colored pencils or water-based markers. You do not need a hundred colors to begin; twelve to twenty-four well-chosen colors teach you more than a giant set you feel guilty about.

## Set up a comfortable corner
Good light, a chair that supports your back, and a flat surface make a bigger difference than expensive supplies. Keep your book, tools and a sharpener together so starting takes one minute, not ten.

## Choose finishable pages first
Begin with a page that has large shapes and a clear focal point. Finishing a page builds momentum. Save the most intricate mandala for a day when you genuinely want a challenge.

## Color in short, kind sessions
Fifteen calm minutes counts. Put on music or a podcast, color one flower or one corner, and stop while it still feels good. There is no rule that a page must be finished in one sitting, and no prize for staying inside every line.

## Notice what you enjoy
After a few pages you will know whether you prefer pencils or markers, detail or bold shapes, florals or cozy scenes. Let that guide your next book. Coloring works best when it fits your life, not when it becomes another obligation.`,
  }),
];

export const reviews: Article[] = books.slice(0, 3).map((b, i) => article({
  id: 'rev-' + (i + 1), kind: 'review', bookSlug: b.slug,
  title: `Review Template — ${b.title}`,
  slug: `review-${b.slug}`,
  excerpt: 'A clearly labeled review template. Replace this with an original review of a real book, based on verified details, before promoting it.',
  content: `This is a review template connected to a demo book entry. It exists so the layout, admin editor and disclosure placement can be tested.\n\nBefore publishing a real review, replace every section with original editorial writing about a real book. Confirm the title, author, format, page count and trim size from the publisher or a legitimate Amazon listing. Do not copy Amazon customer reviews, do not invent ratings or prices, and do not claim hands-on testing unless it actually happened.`,
  pros: 'Clear layout for an honest editorial assessment\nSpace for verified features only\nAffiliate disclosure placed near the recommendation',
  cons: 'Demo entry — not a real book yet\nNo verified details until the owner adds them\nNo Amazon link until a legitimate Special Link is added',
  whoShouldBuy: 'This section will describe the ideal reader once a real book replaces the demo entry.',
  verdict: 'No verdict yet. A balanced, original recommendation will be written here for a real book.',
}));

export function seedDB(): DB {
  return {
    books: JSON.parse(JSON.stringify(books)),
    categories: JSON.parse(JSON.stringify(categories)),
    articles: JSON.parse(JSON.stringify([...articles, ...reviews])),
    affiliateLinks: [], pins: [],
    boards: ['Adult Coloring Books', 'Floral Coloring Books', 'Cozy Coloring Books', 'Mandala Coloring Books', 'Kids Coloring Books', 'Coloring Book Reviews', 'Best Coloring Book Finds'],
    media: [], subscribers: [], feedback: [], users: [], events: [], activity: [],
    settings: {
      siteName: 'The Coloring Book Edit', siteUrl: '', timezone: 'America/New_York', language: 'en', currency: 'USD',
      amazonAssociatesId: '', trackingId: '', disclosure: DISCLOSURE,
      pinterestUrl: '', instagramUrl: '', facebookUrl: '', adminEmail: '',
      newsletterProvider: '', gaId: '', searchConsole: '', maintenanceMessage: 'We are tidying the shelves. Please come back soon.',
    },
    appearance: {
      logoText: 'The Coloring Book Edit', faviconUrl: '', heroImage: '',
      heroHeading: 'Find Your Next Favorite Coloring Book',
      heroDescription: 'Explore beautiful coloring books, creative collections, and inspiring picks for every kind of coloring enthusiast.',
      footerText: 'A premium editorial guide to beautiful coloring books for adults and kids.',
      navMenu: 'Home, Adult Coloring, Floral Books, Cozy Books, Kids Books, Book Reviews',
    },
    seo: {
      siteTitle: 'The Coloring Book Edit — Beautiful Coloring Books',
      siteDescription: 'Discover adult, floral, cozy, mandala and kids coloring books with original reviews, comparisons and curated collections.',
      homeSeoTitle: 'Best Adult Coloring Books & Beautiful Coloring Book Finds | The Coloring Book Edit',
      homeMetaDescription: 'Explore beautiful adult coloring books, floral and cozy collections, mandala pages and kids favorites — with honest editorial picks.',
      ogImage: '', canonicalUrl: '', robots: 'User-agent: *\nAllow: /\nDisallow: /admin',
      gaId: '', searchConsoleVerification: '',
    },
    maintenance: false,
  };
}
