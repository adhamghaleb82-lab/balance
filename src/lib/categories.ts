import type { CategoryId } from './types';

export interface Category {
  id: CategoryId;
  label: string;
  short: string;
  /** Extra names accepted from Shortcuts links (?cat=...). */
  aliases: string[];
}

/** Display order. It doubles as the colour order, which was checked for colour-blind safety. */
export const CATEGORIES: readonly Category[] = [
  { id: 'transport', label: 'Transport', short: 'Transport', aliases: ['travel', 'ride', 'rides', 'taxi', 'car', 'fuel', 'gas station'] },
  { id: 'food', label: 'Food & Delivery', short: 'Food', aliases: ['food', 'dining', 'restaurant', 'restaurants', 'delivery', 'coffee', 'cafe'] },
  { id: 'groceries', label: 'Groceries', short: 'Groceries', aliases: ['grocery', 'supermarket', 'market'] },
  { id: 'bills', label: 'Bills & Utilities', short: 'Bills', aliases: ['bill', 'utilities', 'utility', 'rent', 'phone', 'internet'] },
  { id: 'shopping', label: 'Shopping', short: 'Shopping', aliases: ['shop', 'clothes', 'electronics'] },
  { id: 'health', label: 'Health', short: 'Health', aliases: ['pharmacy', 'medical', 'fitness', 'gym'] },
  { id: 'entertainment', label: 'Entertainment & Gaming', short: 'Fun', aliases: ['fun', 'gaming', 'games', 'game', 'cinema', 'movies'] },
  { id: 'subscriptions', label: 'Subscriptions', short: 'Subs', aliases: ['subscription', 'subs', 'streaming'] },
  { id: 'other', label: 'Other', short: 'Other', aliases: ['misc', 'miscellaneous', 'general'] },
];

export const CATEGORY_IDS = CATEGORIES.map((category) => category.id);

const byId = new Map(CATEGORIES.map((category) => [category.id, category]));

export const categoryOf = (id: CategoryId): Category => byId.get(id) ?? byId.get('other')!;

export const isCategoryId = (value: unknown): value is CategoryId =>
  typeof value === 'string' && byId.has(value as CategoryId);

/** Resolves "Food", "food & delivery", "Gaming"... to a category, or null. */
export function matchCategoryName(name: string): CategoryId | null {
  const wanted = name.trim().toLowerCase();
  if (!wanted) return null;
  const hit = CATEGORIES.find(
    ({ id, label, short, aliases }) =>
      id === wanted || label.toLowerCase() === wanted || short.toLowerCase() === wanted || aliases.includes(wanted),
  );
  return hit?.id ?? null;
}

/** Matched against the merchant name. Order matters: the first hit wins. */
const KEYWORDS: ReadonlyArray<readonly [CategoryId, RegExp]> = [
  ['subscriptions', /netflix|spotify|shahid|anghami|\bosn\b|watch ?it|youtube|disney|hulu|\bhbo\b|prime video|apple\.com|icloud|itunes|google one|chatgpt|openai|claude|anthropic|midjourney|adobe|canva|notion|dropbox|github|patreon|audible|deezer|crunchyroll|game ?pass|ps ?plus|discord|subscription/],
  ['groceries', /carrefour|spinneys|seoudi|gourmet|kazyon|\bbim\b|metro market|hyper ?one|fathalla|ragab|oscar|breadfast|rabbit|panda|lulu|tamimi|danube|othaim|tesco|sainsbury|\basda\b|\baldi\b|\blidl\b|waitrose|whole foods|trader joe|costco|walmart|kroger|safeway|instacart|supermarket|hypermarket|grocer|market|بقالة|سوبر|ماركت|كارفور|خضار/],
  ['food', /talabat|elmenus|otlob|deliveroo|doordash|grubhub|uber ?eats|just ?eat|hunger ?station|jahez|mrsool|\bkfc\b|mcdonald|burger|pizza|papa john|domino|hardee|subway|shawerma|shawarma|koshary|kebab|grill|sushi|starbucks|costa|cilantro|beano|tim hortons|dunkin|krispy|cinnabon|bakery|patisserie|coffee|caf[eé]|espresso|restaurant|bistro|kitchen|diner|chipotle|taco|wing|cook ?door|buffalo|zack|مطعم|كافيه|قهوة|مخبز|بيتزا|كشري|طلبات/],
  ['transport', /\buber\b|careem|didi|in ?drive|bolt|lyft|swvl|go ?bus|blue ?bus|\btaxi|metro|railway|train|\bbus\b|parking|garage|shell|chill ?out|wataniya|mobil\b|\btotal(energies)?\b|\bbp\b|\bcopetti|petrol|fuel|gas station|toll|egyptair|airline|airways|flight|flynas|flydubai|ryanair|easyjet|بنزين|وطنية|أوبر|اوبر|كريم|مترو|قطار|تاكسي/],
  ['health', /pharmac|ezaby|\bseif\b|19011|chefaa|yodawy|vezeeta|hospital|clinic|dental|dentist|doctor|\bdr\b|medical|\blabs?\b|alfa ?lab|mokhtabar|optic|\bgym\b|fitness|gold'?s|\bcvs\b|walgreens|\bboots\b|صيدلية|مستشفى|عيادة|معمل/],
  ['entertainment', /steam|playstation|\bpsn\b|sony interactive|xbox|nintendo|epic ?games|riot|roblox|razer|garena|supercell|blizzard|ubisoft|twitch|cinema|\bvox\b|\bimax\b|theat(er|re)|ticket|bowling|arcade|billiard|cyber|gaming|\bgames?\b|concert|museum|سينما|ألعاب|العاب/],
  ['bills', /vodafone|orange|etisalat|\be& |telecom|\bwe\b|\bstc\b|mobily|zain|\bdu\b|fawry|electric|water|\bgas\b|utilit|internet|insurance|\brent\b|landlord|tuition|school|university|government|\btax\b|traffic|verizon|at&t|comcast|كهرباء|مياه|غاز|فودافون|اتصالات|إيجار|ايجار|فوري|جامعة|مدرسة/],
  ['shopping', /amazon|noon|jumia|shein|temu|aliexpress|ebay|zara|\bh ?& ?m\b|lc ?waikiki|defacto|max fashion|pull ?& ?bear|bershka|stradivarius|mango|uniqlo|nike|adidas|decathlon|ikea|b\.? ?tech|\b2b\b|sigma|compume|raya|el ?araby|dream ?2000|virgin|miniso|apple store|best ?buy|target|etsy|asos|mall|store|\bshop|boutique|fashion|electronics|computer|متجر|ملابس|أمازون|امازون|نون|جوميا/],
];

export const merchantKey = (merchant: string): string =>
  merchant.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The user's own rules first, then known merchants, then keywords in the whole message. */
export function categorize(
  merchant: string,
  rules: Record<string, CategoryId> = {},
  fallbackText = '',
): CategoryId {
  const learned = rules[merchantKey(merchant)];
  if (learned) return learned;
  const haystack = (merchant || fallbackText).toLowerCase();
  return KEYWORDS.find(([, pattern]) => pattern.test(haystack))?.[0] ?? 'other';
}
