import { DB, Book, Article, Category } from './types';
import { DEFAULT_GAME_SETTINGS, STARTER_GAME_CATEGORIES, STARTER_GAME_PAGES, STARTER_PARENT_LINKS } from './coloring-game/game';
import { DEFAULT_WILWAY_ADS } from './wildway-ads';

export const DISCLOSURE = 'As an Amazon Associate I earn from qualifying purchases.';

// Social share-preview images (2026-12-17 final completion): Storage-hosted
// original artwork, verified HTTP 200 image/webp. Book/article/review pages
// use their own cover/hero; these are only the site-wide and collection
// defaults so homepage, category and /capybara shares show a picture.
export const DEFAULT_OG_IMAGE = 'https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/article-what-makes-a-good-floral-coloring-book.webp';
export const CAPYBARA_OG_IMAGE = 'https://ydqbdukxwgohotrbwqyo.supabase.co/storage/v1/object/public/site-media/product-capybara-backpack-24pcs-school-set.webp';

export const categories: Category[] = [
  ['Adult Coloring Books', 'adult-coloring-books', 'The best adult coloring books for stress relief and relaxation — detailed, calming designs made for grown-up coloring time.'],
  ['Floral Coloring Books', 'floral-coloring-books', 'Floral and flower coloring books for adults: botanical blooms, wildflowers, bouquets and garden scenes to color.'],
  ['Mandala Coloring Books', 'mandala-coloring-books', 'Mandala coloring books for adults: relaxing symmetrical patterns, from bold-and-easy beginner pages to intricate designs.'],
  ['Kids Coloring Books', 'kids-coloring-books', 'The best coloring books for kids ages 4-8 and beyond: cute animals, simple bold pages and gift-ready favorites.'],
  ['Animal Coloring Books', 'animal-coloring-books', 'Animal coloring books from cute cats and woodland creatures to beloved pets, in easy and detailed styles.'],
].map(([name, slug, description], i) => ({
  id: 'cat-' + (i + 1), name, slug, description, imageUrl: '',
  seoTitle: `${name} | The Coloring Book Edit`,
  seoDescription: `${description} Browse curated picks and original editorial notes.`,
}));

export const books: Book[] = [];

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
    seoTitle: 'How to Choose an Adult Coloring Book | Adult Coloring Books Guide',
    metaDescription: 'Choosing among the best adult coloring books for stress relief? Compare paper, binding, line weight and design style with this calm checklist before you buy.',
    pinTitle: 'How to Choose an Adult Coloring Book for Stress Relief',
    pinDescription: 'Best adult coloring books for anxiety and relaxation: paper, single-sided pages, bold-and-easy vs detailed designs, and a simple buying checklist. Contains affiliate links.',
    content: `Choosing an adult coloring book is easier when you start with how you actually like to color, rather than with the prettiest cover. Whether you are searching for the best adult coloring books for stress relief, an easy coloring book for adults to unwind with after work, or a thoughtful coloring book gift for women, the same few checks separate a book you finish from one that gathers dust.

## Start with the designs you will finish
Look for themes you naturally return to: flowers, cozy interiors, animals, patterns or landscapes. A book you open often is worth more than a famous book that stays on the shelf. Check whether the pages feel varied enough to stay interesting, but consistent enough that the book has a clear mood.

## Check the paper and the tools you own
Colored pencils work on most papers. Water-based markers need thicker paper and a protective sheet behind the page, while alcohol markers usually bleed through ordinary coloring-book paper. If you love markers, look for single-sided pages and paper described by the publisher as suitable for your tools. Always test on a corner or a spare page first.

## Bold and easy, detailed, or large print?
Line weight and detail decide how a page feels. Bold and easy coloring books with thick outlines and big open spaces are the most relaxing on tired evenings, and large print coloring books are a kind choice for seniors or anyone who dislikes squinting at tiny details. Intricate floral and mandala pages reward a slow, focused session. Many colorists keep one of each.

## Look at line weight and detail
Fine lines and tiny spaces reward patience and sharp pencils. Bolder lines and larger shapes are more relaxing when you are tired or coloring in short sessions. Neither is better; the right choice is the one that matches your eyes, your tools and your available time.

## Binding matters more than people expect
A book that lies flat is easier to color near the center. Spiral and lay-flat bindings are comfortable on a desk, while glued bindings can feel more like a keepsake book. Think about whether you color at a table, on the sofa, or while traveling.

## A simple buying checklist
Before you buy, confirm the format, page count and trim size from the publisher listing, look at any legitimate preview pages, and read the description for paper and printing details. Then choose one book, finish a few pages, and let that experience guide your next purchase.

## Frequently asked questions
### Are adult coloring books good for anxiety and stress relief?
Many people find coloring calming because it gives the mind one gentle, absorbing task. It is a relaxing hobby, not a medical treatment — choose pages you can finish, like bold and easy designs, on anxious evenings.

### Do markers bleed through coloring book pages?
Alcohol markers usually bleed through ordinary coloring-book paper. Water-based markers are gentler but can still show through thin pages, so look for single-sided pages and slip a spare sheet behind the page you are coloring.

### What is a good coloring book gift for mom or grandma?
Match the book to her eyes and interests: large print floral or garden designs for easy, cheerful sessions, or a cozy scene book if she loves home and baking themes. Add a small set of colored pencils and the gift is complete.`, 
  }),
  article({
    id: 'art-2', title: 'What Makes a Good Floral Coloring Book?', slug: 'what-makes-a-good-floral-coloring-book',
    excerpt: 'From botanical accuracy to page composition, here is what separates a satisfying floral coloring book from a frustrating one.',
    focusKeyword: 'floral coloring books',
    seoTitle: 'What Makes a Good Floral Coloring Book? | Floral Coloring Books',
    metaDescription: 'What separates the best flower coloring books for adults from frustrating ones? Botanical composition, wildflowers, line quality and paper for layering.',
    pinTitle: 'What Makes a Good Floral Coloring Book for Adults?',
    pinDescription: 'Floral and botanical coloring books explained: bouquets, wildflowers, garden scenes, line quality and paper that layers beautifully. Contains affiliate links.',
    content: `A good floral coloring book balances beauty with breathing room. The best flower coloring books for adults — whether botanical studies, wildflower meadows or a whole garden to wander — share the same quiet qualities, and knowing them makes choosing your next floral coloring book much easier. The flowers should invite color, not fight it.

## Composition you can read at a glance
Strong floral pages have a clear focal flower or bouquet, supporting leaves, and some quiet background space. When every centimeter is equally detailed, the finished page can look busy no matter how carefully you color. White space is not emptiness; it is what makes the colored flowers glow.

## Line quality
Clean, confident outlines help you decide where one petal ends and another begins. Very broken or sketchy lines can be charming in an illustrated style, but they make smooth blending harder. Look at preview pages and ask whether the line style suits pencils, markers or gel pens.

## Variety across the book
The most satisfying floral books mix single large blooms, wreaths, bouquets, gardens and seasonal arrangements. Variety lets you choose a quick page on a busy day and a detailed page when you have an hour.

## Paper for layering
Flowers invite layering: a pale base, a deeper shadow, and a bright edge. Paper with a little tooth holds colored pencil layers well. If you prefer markers, prioritize single-sided printing and thicker stock, and always place a spare sheet behind the page.

## Botanical, wildflower, or garden scenes?
Botanical coloring books suit gardeners who love recognizable plants. Wildflower books feel freer and more meadow-like, with mixed blooms and butterflies. Garden scene books tell a small story on every page — a gate, a path, a bench among roses. None is better; pick the mood you want to sit inside.

## Choosing your first floral book
Start with the flowers you love in real life. Gardeners often enjoy botanical accuracy, while decorative colorists may prefer stylized bouquets and patterns. Either way, choose a book whose pages you can imagine finishing — that is the real test of a good floral coloring book.

## Frequently asked questions
### What is the best flower coloring book for adults?
The best one is the style you will finish: botanical accuracy for gardeners, loose wildflowers for a free, summery feel, or detailed garden scenes for slow, absorbing sessions. Check preview pages for line quality before you buy.

### Are floral coloring books relaxing?
Yes — flowers are forgiving to color, because petals can be any shade you like and leaves are happy in almost any green. That freedom makes floral pages a gentle choice for stress relief.

### Colored pencils or markers for flower pages?
Pencils layer petals beautifully and rarely bleed through. Markers give bold, flat blooms but need single-sided pages and a protective sheet behind the page.`, 
  }),
  article({
    id: 'art-3', title: 'Colored Pencils vs. Markers: Which Should You Use?', slug: 'colored-pencils-vs-markers',
    excerpt: 'Pencils layer and blend; markers are bold and fast. A friendly comparison to help you pick tools for each coloring book.',
    focusKeyword: 'coloring books for adults',
    seoTitle: 'Colored Pencils vs. Markers for Coloring Books for Adults',
    metaDescription: 'Colored pencils vs markers for coloring books for adults: which is better, bleed-through, water-based vs alcohol markers, and what beginners should buy first.',
    pinTitle: 'Colored Pencils vs Markers: Which Is Better for Coloring Books?',
    pinDescription: 'Do markers bleed through coloring book pages? Pencils vs water-based and alcohol markers, gel pens, and matching the tool to the paper. Contains affiliate links.',
    content: `Colored pencils vs markers is the first question most new colorists ask, and the honest answer is that they create very different coloring experiences. The best markers for coloring books and the best colored pencils for adult coloring each win on different pages. Many colorists end up loving both, for different pages.

## Colored pencils: control and softness
Pencils let you build color slowly, layer shadows, and blend petals or fur with gentle pressure. They rarely bleed through paper, travel well, and make it easy to stop and restart. The trade-off is speed: filling a large background with pencils takes patience, and very smooth paper can limit how many layers you can add.

## Markers: bold, even color
Water-based markers lay down bright, flat color quickly and are wonderful for bold shapes, kids' pages and graphic designs. They can pill thin paper if you scrub, so use light strokes. Alcohol markers blend beautifully but almost always bleed through standard coloring-book paper, so they suit single-sided books with a protective sheet, or pages you print yourself on marker paper.

## Gel pens and fineliners
Gel pens shine in small details, mandalas and highlights. Fineliners help redefine an edge after coloring. A small set of each can elevate a page without a big investment.

## Match the tool to the page
Choose pencils for detailed florals, animals and soft shading. Choose markers for large shapes, cozy scenes with flat color, and pages you want to finish in one sitting. And whatever you choose, test on a hidden corner first — two minutes of testing can save a favorite page.

## Frequently asked questions
### Are markers or colored pencils better for coloring books?
Pencils are the safer all-purpose choice: precise, layerable and almost never bleeding through. Markers are faster and bolder, but the paper decides — they suit single-sided pages and large, open shapes.

### Do alcohol markers bleed through coloring book paper?
Usually, yes. Alcohol ink soaks into ordinary book paper, so save alcohol markers for single-sided books with a protective sheet underneath, or for pages printed on marker paper.

### What should a beginner buy first?
A modest set of colored pencils. They work in almost any coloring book, travel well, and teach you layering — then add a few water-based markers later for bold, flat color.`, 
  }),
  article({
    id: 'art-4', title: 'How to Start Coloring as a Beginner', slug: 'how-to-start-coloring-as-a-beginner',
    excerpt: 'A gentle first-week plan: one book, a small set of pencils, good light, and pages you can actually finish.',
    focusKeyword: 'coloring books for beginners',
    seoTitle: 'How to Start Coloring as a Beginner | Coloring Books for Beginners',
    metaDescription: 'The best coloring books for beginners are easy and finishable. A gentle first-week plan: one bold-and-easy book, a small pencil set and calm short sessions.',
    pinTitle: 'How to Start Coloring as a Beginner (Easy First Week)',
    pinDescription: 'Coloring books for beginners: choose an easy bold-and-easy book, a small pencil set, good light and pages you can actually finish. Contains affiliate links.',
    content: `Starting to color as an adult should feel restful, not like another hobby you have to be good at. The best coloring books for beginners are easy coloring books for adults with bold lines and generous spaces — pages you can finish and feel proud of. Keep the first week deliberately small.

## Pick one book and a small tool set
Choose a theme you already love and a modest set of colored pencils or water-based markers. You do not need a hundred colors to begin; twelve to twenty-four well-chosen colors teach you more than a giant set you feel guilty about.

## Set up a comfortable corner
Good light, a chair that supports your back, and a flat surface make a bigger difference than expensive supplies. Keep your book, tools and a sharpener together so starting takes one minute, not ten.

## Choose finishable pages first
Begin with a page that has large shapes and a clear focal point. Finishing a page builds momentum. Save the most intricate mandala for a day when you genuinely want a challenge.

## Color in short, kind sessions
Fifteen calm minutes counts. Put on music or a podcast, color one flower or one corner, and stop while it still feels good. There is no rule that a page must be finished in one sitting, and no prize for staying inside every line.

## Notice what you enjoy
After a few pages you will know whether you prefer pencils or markers, detail or bold shapes, florals or cozy scenes. Let that guide your next book. Coloring works best when it fits your life, not when it becomes another obligation.

## Frequently asked questions
### How do I start coloring as an adult beginner?
Pick one easy, bold-and-easy coloring book in a theme you love, a small set of colored pencils, and a comfortable, well-lit corner. Color for fifteen calm minutes and stop while it still feels good.

### What do I need to start coloring?
Just a book, pencils or water-based markers, and a sharpener. You do not need expensive supplies or hundreds of colors to begin.

### Is coloring good for stress relief?
Many adults find a short coloring session relaxing, especially with simple, finishable pages. Think of it as a calm hobby that fits into an evening, not another task to perfect.`, 
  }),
  article({
    id: 'art-5', title: 'Wildflower T-Shirts for Garden Lovers', slug: 'wildflower-t-shirts-for-garden-lovers',
    category: 'Guides',
    excerpt: 'How to choose a wildflower shirt you will actually wear: vintage botanical prints, soft cottagecore florals, fabric, fit and colors that pair with everything.',
    focusKeyword: 'wildflower shirt',
    seoTitle: 'Wildflower T-Shirts for Garden Lovers | Floral T Shirts for Women',
    metaDescription: 'Looking for a wildflower shirt? Choose floral t shirts for women with vintage botanical prints, soft fabric and a flattering fit — plus our curated picks.',
    pinTitle: 'Wildflower T-Shirts for Garden Lovers Who Also Love to Color',
    pinDescription: 'Vintage botanical prints, cottagecore florals and soft garden tees for women — how to choose a wildflower shirt you will wear all season. Contains affiliate links.',
    relatedBooks: 'secret-garden-10th-anniversary-special-edition',
    relatedArticles: 'cozy-book-lover-t-shirts, cozy-cat-lover-t-shirts, what-makes-a-good-floral-coloring-book',
    content: `If your favorite coloring pages are full of flowers, a wildflower shirt is probably already your style. The best floral t shirts for women feel like a garden you can wear: soft colors, a hand-drawn bouquet, and nothing stiff or costume-like. Here is how to choose one you will reach for again and again.

## Start with the print style you love
Vintage botanical prints — a centered bouquet of wildflowers with a slightly faded, pressed-flower feel — are the most timeless choice and pair well with jeans, skirts and cardigans. Cottagecore designs add butterflies, dragonflies or a garden gate for a softer, storybook mood. If you prefer something playful, look for a single sunflower with a bee, or a dandelion with a gentle "make a wish" feeling. Choose the artwork first; a print you genuinely love is the one you will wear.

## Fabric and fit matter more than the design
A beautiful print on scratchy fabric stays in the drawer. Look for soft cotton or cotton-blend tees, and read the size chart rather than guessing — women's tee sizing varies a lot between sellers, so checking the measurements (and recent buyer comments about fit) saves disappointment. A relaxed or slightly boxy cut suits garden days and coloring afternoons; a fitted v-neck dresses the same print up a little.

## A gift for a garden lover
A wildflower tee is one of the easiest gifts for a garden lover, plant mom or flower-loving friend — especially for Mother's Day, a birthday, or a spring thank-you. Choose a color she already wears and a relaxed fit, and you rarely go wrong.

## Colors that work with your wardrobe
Cream, ivory, sage and soft washed green are the natural home for wildflower artwork, and they echo the palette of our [floral coloring books](/category/floral-coloring-books). If your wardrobe is mostly dark, a charcoal or deep forest tee makes pale flowers glow. Avoid very bright base colors, which can fight with delicate botanical linework.

## Our curated wildflower picks
We keep a small, hand-picked selection on our [T-Shirts page](/t-shirts), chosen to sit comfortably beside the books we recommend — no random designs, only the floral, garden and cozy styles our readers already love. As an Amazon Associate I earn from qualifying purchases. If you are shopping for a gardener, a wildflower tee pairs beautifully with a floral coloring book from our [best book collections](/collections), or with a garden classic like [Secret Garden by Johanna Basford](/books/secret-garden-10th-anniversary-special-edition).

## More cozy styles to explore
Readers who love flowers often love books and cats too, so we also wrote guides to [cozy book lover t-shirts](/articles/cozy-book-lover-t-shirts) and [cute cat lover t-shirts for women](/articles/cozy-cat-lover-t-shirts). You can browse all of our guides on [the Blog](/blog), and if you want to color the flowers as well as wear them, start with our [floral coloring books](/category/floral-coloring-books).

## Find your wildflower shirt
Ready to look? Browse [our curated wildflower and floral t-shirts](/t-shirts) and pick the bouquet that feels like you — then come back and color a garden to match.

## Frequently asked questions
### What is a good gift for a garden lover?
A soft wildflower shirt in a color she already wears, paired with a floral coloring book, makes a thoughtful gift for a gardener, plant mom or flower lover.

### Do wildflower shirts run true to size?
Women's tee sizing varies a lot between sellers, so always check the size chart and recent buyer comments; size up for a relaxed, garden-day fit.

### What colors go with a floral tee?
Cream, ivory, sage and washed green suit botanical prints and pair with jeans, skirts and cardigans all season.`, 
  }),
  article({
    id: 'art-6', title: 'Cozy Book Lover T-Shirts for Readers', slug: 'cozy-book-lover-t-shirts',
    category: 'Guides',
    excerpt: 'Bookish t shirts with a cozy, floral twist: book stacks with wildflowers, teacups and reading nooks — how to choose a book lover shirt that feels like you.',
    focusKeyword: 'book lover shirt',
    seoTitle: 'Cozy Book Lover T-Shirts | Bookish T Shirts for Women Readers',
    metaDescription: 'Choose a cozy book lover shirt: floral bookish t shirts, book stacks, teacups and reading-nook designs for women who read — plus our curated picks.',
    pinTitle: 'Cozy Book Lover Tees for Your Reading Nook',
    pinDescription: 'Floral bookish t-shirts for women readers: book stacks with wildflowers, teacups and cozy reading designs. Contains affiliate links.',
    relatedArticles: 'wildflower-t-shirts-for-garden-lovers, cozy-cat-lover-t-shirts, how-to-choose-an-adult-coloring-book',
    content: `Some of our favorite visitors come for the coloring books and stay for the reading. If that sounds like you, a book lover shirt with a cozy, floral twist is a natural next favorite — less of a slogan, more of a small portrait of your reading life.

## The designs that feel most "bookish"
The loveliest bookish t shirts right now borrow from the reading nook itself: a stack of books with wildflowers growing out of the pages, an open book with a teacup beside it, or a gentle line like "just one more chapter" in a soft vintage typeface. Floral details keep the design pretty enough for everyday wear, not just book club. Avoid designs that copy famous book covers or author artwork — original, generic book illustrations age better and respect the artists.

## Fit for reading, coloring and everything between
Choose soft cotton or a cotton blend with a relaxed cut; you will wear this shirt curled up with a book as often as you wear it out. Check the seller's size chart before ordering, because women's sizes vary widely, and look at buyer comments about whether the print cracks or fades. Cream, sage, dusty rose and washed denim tones suit bookish artwork and match the calm mood of our [adult coloring books](/category/adult-coloring-books).

## A gift for a book lover
A book lover shirt is a safe, personal gift for readers, librarians, teachers and book club members — the floral, cozy designs feel thoughtful rather than jokey, which is why they get kept and worn.

## A gift readers actually keep
Book lover shirts make easy gifts for teachers, librarians and book-club friends, especially paired with a book. Our [best book collections](/collections) are a good place to find a pairing, and if your reader also colors, [Secret Garden by Johanna Basford](/books/secret-garden-10th-anniversary-special-edition) is the floral classic we recommend most.

## Our curated bookish picks
We keep our selection small and on-theme on our [T-Shirts page](/t-shirts): floral, cozy, readerly designs only, chosen the same way we choose books. As an Amazon Associate I earn from qualifying purchases. Because the page is curated rather than endless, you can compare every design in a minute or two and pick with confidence.

## Keep exploring cozy ideas
If flowers are your first love, read our guide to [wildflower t-shirts for garden lovers](/articles/wildflower-t-shirts-for-garden-lovers); cat people will enjoy our [cozy cat lover t-shirts](/articles/cozy-cat-lover-t-shirts). All of our reading and coloring guides live on [the Blog](/blog), and new readers can start with [how to choose an adult coloring book](/articles/how-to-choose-an-adult-coloring-book).

## Find your book lover shirt
Browse [our curated book lover t-shirts](/t-shirts), choose the design that looks like your reading corner, and then settle in with a good book — one more chapter is always allowed.

## Frequently asked questions
### What is a good gift for a book lover?
A cozy floral bookish shirt, ideally paired with a book or coloring book, suits readers, librarians, teachers and book club friends for birthdays and holidays.

### What do book club members wear?
Soft, relaxed tees with book stacks, wildflowers or a gentle reading phrase — comfortable for a long discussion and pretty enough for photos.

### How do I choose the right size in a bookish tee?
Check the seller's size chart rather than guessing, and read buyer comments about fit and print quality before ordering.`, 
  }),
  article({
    id: 'art-7', title: 'Cozy Cat Lover T-Shirts for Cat Moms', slug: 'cozy-cat-lover-t-shirts',
    category: 'Guides',
    excerpt: 'Cute cat t shirts for women, the cozy way: cats in wildflowers, cats asleep on books, and black cats with floral wreaths — plus how to choose well.',
    focusKeyword: 'cat lover shirt',
    seoTitle: 'Cozy Cat Lover T-Shirts | Cute Cat T Shirts for Women',
    metaDescription: 'Choose a cozy cat lover shirt: cute cat t shirts for women with flowers, books and garden scenes — soft, giftable designs plus our curated picks.',
    pinTitle: 'Cat + Flower Tees for Cozy Coloring Days',
    pinDescription: 'Cute cat t-shirts for women: cats in wildflowers, cats on books and floral wreath designs for cat moms. Contains affiliate links.',
    relatedArticles: 'wildflower-t-shirts-for-garden-lovers, cozy-book-lover-t-shirts',
    content: `Cats have a way of appearing in every cozy scene — asleep on the books, sitting in the garden, supervising the coloring pencils. A cat lover shirt in the same soft style lets you wear that mood, without the loud meme prints that date so quickly.

## The cozy cat designs we look for
The prettiest cute cat t shirts for women keep the artwork gentle: a cat sitting among wildflowers, a black cat framed by a floral wreath, a cat asleep on a stack of books, or a garden cat chasing a butterfly. These designs sit naturally beside our [animal coloring books](/category/animal-coloring-books) and [floral coloring books](/category/floral-coloring-books), which is exactly why we chose them. Skip anything that copies a famous cartoon cat or a well-known illustrator's work.

## A gift for a cat mom
A floral cat shirt is a sweet gift for a cat mom or cat lady — for Mother's Day, a birthday, a new-cat adoption, or just because. Mid-tone colors and a relaxed fit make it an easy, safe choice.

## Fabric, fit and cat-hair reality
Soft cotton blends are kind to skin and wash well, which matters when your shirt doubles as a cat bed. Mid-tone colors — sage, cream, dusty blue, washed charcoal — hide light cat hair better than pure black or white, and they flatter floral artwork. Always check the size chart and recent buyer comments; women's tee sizing is inconsistent, and a relaxed fit is the most forgiving choice for everyday wear.

## Our curated cat picks
Our [T-Shirts page](/t-shirts) holds a small, hand-picked set of cat, floral and bookish designs — the same careful curation we use for books, with no random prints. As an Amazon Associate I earn from qualifying purchases. For a cat mom gift, pair a tee with a coloring book from our [best book collections](/collections); flower lovers will also enjoy [Secret Garden by Johanna Basford](/books/secret-garden-10th-anniversary-special-edition).

## More styles in the same cozy world
Gardeners should see our guide to [wildflower t-shirts for garden lovers](/articles/wildflower-t-shirts-for-garden-lovers), and readers will love our [cozy book lover t-shirts](/articles/cozy-book-lover-t-shirts). Every guide we publish is collected on [the Blog](/blog), so you can wander from cats to flowers to books in one sitting.

## Find your cat lover shirt
Browse [our curated cat lover t-shirts](/t-shirts) and choose the design that looks most like your own cat's favorite spot — then let the real cat inspect your choice, as is tradition.

## Frequently asked questions
### What is a good gift for a cat mom?
A soft floral cat lover shirt in a mid-tone color, paired with a cozy coloring book, makes a thoughtful gift for a cat mom or cat lady.

### What shirt colors hide cat hair best?
Sage, cream, dusty blue and washed charcoal hide light cat hair far better than pure black or white, and they flatter floral artwork.

### Are cat shirts good Mother's Day gifts?
Yes — a gentle cat-and-flowers design feels personal without being loud, especially in a relaxed fit she can wear every day.`, 
  }),
];

export function seedDB(): DB {
  return {
    books: JSON.parse(JSON.stringify(books)),
    categories: JSON.parse(JSON.stringify(categories)),
    articles: JSON.parse(JSON.stringify(articles)),
    affiliateLinks: [], pins: [], capybaraProducts: [], dashboardPanels: [],
    // Wildway Prints ads: the owner-approved defaults (lib/wildway-ads.ts).
    wildwayAds: JSON.parse(JSON.stringify(DEFAULT_WILWAY_ADS)),
    // Kids coloring game starter set (bundled last-known-good; the
    // live game tables + Storage files take over after the game SQL
    // and seed run — see lib/coloring-game/data.ts).
    gamePages: JSON.parse(JSON.stringify(STARTER_GAME_PAGES)),
    gameCategories: JSON.parse(JSON.stringify(STARTER_GAME_CATEGORIES)),
    gameParentLinks: JSON.parse(JSON.stringify(STARTER_PARENT_LINKS)),
    gameSettings: { ...DEFAULT_GAME_SETTINGS },
    boards: [],
    media: [], subscribers: [], feedback: [], users: [], events: [], activity: [],
    settings: {
      siteName: 'The Coloring Book Edit', siteUrl: '', timezone: 'America/New_York', language: 'en', currency: 'USD',
      amazonAssociatesId: '', trackingId: '', disclosure: DISCLOSURE,
      pinterestUrl: '', instagramUrl: '', facebookUrl: '', adminEmail: '',
      // Capybara Corner landing page (/capybara), shared in the Capybara
      // Instagram bio. Heading/intro/Instagram link editable in
      // Admin → Settings; empty values fall back to the page defaults.
      capybaraHeading: '', capybaraIntro: '', capybaraInstagramUrl: '',
      // Capybara gel pens shelf on /capybara: gel-pen products from
      // Admin → Capybara Collection appear there; visible 'off' hides
      // the shelf, empty heading = default.
      capybaraSuppliesVisible: '', capybaraSuppliesHeading: '',
      // Homepage "What You'll Find Here" services section. Editable in
      // Admin → Settings; empty text = built-in defaults, visible 'off'
      // hides the section, hiddenCards lists card keys to hide.
      homeServicesVisible: '', homeServicesEyebrow: '', homeServicesHeading: '',
      homeServicesIntro: '', homeServicesNote: '', homeServicesHiddenCards: '',
      // Footer "Our More Websites" link (owner's other website).
      // Editable in Admin → Settings; clear name or URL to hide it.
      moreWebsiteName: 'Team IT Center', moreWebsiteUrl: 'https://teamitcenter.com',
      moreWebsiteDescription: 'Our training center for computer, design & digital skills.',
      moreWebsite2Name: 'Wildway Prints', moreWebsite2Url: 'https://wildwayprints.com/',
      moreWebsite2Description: 'Our T-shirt shop — floral and cozy tees on WildWay Prints.',
      moreWebsite3Name: 'FindFreelancer', moreWebsite3Url: 'https://findfreelancer.vercel.app',
      moreWebsite3Description: 'Our guide to hiring trusted freelancers — compare services, costs and reviews.',
      gaId: '', searchConsole: '',
      // AdSense preparation only: empty until the owner is approved and
      // pastes his real Publisher ID in Admin → Settings. Nothing loads
      // and no ad boxes show while this is empty/invalid.
      adsensePublisherId: '', adsenseSlotId: '',
      maintenanceMessage: 'We are tidying the shelves. Please come back soon.',
      // Country Lock (owner request 2026-12-20): visitors from the
      // listed countries see a polite 403 page instead of the site
      // (market is the USA; no fake BD visitors/clicks). The owner
      // keeps full access via Admin login + bypass cookie. Editable
      // in Admin → Settings. ''/'on' = on, 'off' = off; empty
      // country list = BD.
      countryLockEnabled: 'on', countryLockCountries: 'BD',
      // Wildway Prints ads (our own shop; Admin → Wildway Ads).
      // Master + per-placement switches; ''/'on' = on, 'off' = off.
      wildwayAdsEnabled: 'on', wildwayLabel: '',
      wildwayPlacementP1: 'on', wildwayPlacementA1: 'on', wildwayPlacementH1: 'on',
      wildwayPlacementB1: 'on', wildwayPlacementK1: 'on', wildwayPlacementC1: 'on',
      wildwayPlacementL1: 'on', wildwayPlacementR1: 'on', wildwayPlacementR2: 'on',
      wildwayPlacementT1: 'on', wildwayPlacementM1: 'on',
    },
    appearance: {
      logoText: 'The Coloring Book Edit', faviconUrl: '', heroImage: '', animations: 'on',
      heroHeading: 'Find Your Next Favorite Coloring Book',
      heroDescription: 'Explore beautiful coloring books, creative collections, and inspiring picks for every kind of coloring enthusiast.',
      footerText: 'A premium editorial guide to beautiful coloring books for adults and kids.',
      navMenu: 'Home, Coloring Books, Book Reviews, Capybara Collection, T-Shirts, Blog',
    },
    seo: {
      siteTitle: 'The Coloring Book Edit — Beautiful Coloring Books',
      siteDescription: 'Discover adult, floral, mandala and kids coloring books with original reviews, comparisons and curated collections.',
      homeSeoTitle: 'Best Adult Coloring Books & Beautiful Coloring Book Finds | The Coloring Book Edit',
      homeMetaDescription: 'Explore beautiful adult coloring books, floral collections, mandala pages and kids favorites — with honest editorial picks.',
      ogImage: '', canonicalUrl: '', robots: 'User-agent: *\nAllow: /\nDisallow: /admin',
      gaId: '', searchConsoleVerification: '',
    },
    maintenance: false,
  };
}
