// ── SAT / GAT knowledge base ────────────────────────────────────────────────
// Used by the Tier-1 heuristic classifier and to seed LLM prompts.

export interface KeywordRule {
  pattern: RegExp;
  category: import('./types').Category;
  weight: number; // 1 = weak, 2 = strong
}

const SAT_MATH =
  /\b(sat math|sat\s*math|college board|digital sat|desmos|heart of algebra|problem solving and data analysis|passport to advanced math|linear equations?|systems of equations?|quadratic|exponential|polynomial|radical|rational expression|function notation|rates?|ratios?|percent(age)?|unit conversion|scatterplot|two-way table|probability|expected value|standard deviation|margin of error|confidence interval|sampling|inference|algebra|geometry|trigonometry|circle theorem|triangle|pythagorean|slope|intercept|coordinate plane|inequality|absolute value|complex numbers?|vectors?|matrices|sequences?|series|arithmetic|geometric|logarithm|exponent|word problem|no calculator|calculator section)\b/i;

const SAT_RW =
  /\b(sat reading|sat writing|reading and writing|r&w|command of evidence|words in context|text structure|cross-text connections|central ideas?|details?|inference|command of standard english|boundaries?|form structure and sense|transitions?|rhetorical synthesis|sentence boundaries|punctuation|grammar|usage|expression of ideas?|analysis in history|social studies|us history|world history|economics|psychology|biology passage|literature passage|paired texts?|main idea|author'?s purpose|tone|vocabulary in context|transition words?|thesis|essay|bluebook|answer sheet)\b/i;

const GAT_QUANT =
  /\b(gat|qudrat|qiyas|general aptitude|ets|graduate record|gre\b|graduate management|gmat|quantitative|quant\b|arithmetic|business math|data interpretation|data sufficiency|problem solving|logical reasoning|critical reasoning|analytical|number series|missing number|percentage|profit|loss|simple interest|compound interest|time and work|time speed distance|pipes? and cisterns?|mixtures?|alligation|ratio and proportion|partnership|average|age problems?|clocks?|calendars?|permutations?|combinations?|probability|statistics|mean median mode|standard deviation| venn diagram|sets?|logic|syllogism|statement and assumption|coding.?decoding|blood relation|direction sense|seating arrangement|puzzle|non verbal|figural|analog)\b/i;

const GAT_VERBAL =
  /\b(gat|qudrat|qiyas|general aptitude|ets|graduate record|gre\b|graduate management|gmat|verbal|english|antonym|synonym|analogy|sentence completion|reading comprehension|vocabulary|idioms?|phrases?|one word substitution|spelling|error detection|sentence correction|para jumble|paragraph completion|cloze test|fill in the blanks|comprehension|summary|tone and attitude|inference|critical reasoning|assumption|conclusion|argument|flaw|strengthen|weaken)\b/i;

export const KEYWORD_RULES: KeywordRule[] = [
  { pattern: SAT_MATH, category: 'SAT Math', weight: 2 },
  { pattern: SAT_RW, category: 'SAT Reading/Writing', weight: 2 },
  { pattern: GAT_QUANT, category: 'GAT Quantitative', weight: 2 },
  { pattern: GAT_VERBAL, category: 'GAT Verbal', weight: 2 },
];

// Hard allow signals — official study resources.
export const STRONG_ALLOW_PATTERNS: { pattern: RegExp; category: import('./types').Category }[] = [
  { pattern: /collegeboard\.org|bluebook|sat\.org|khanacademy\.org\/sat|desmos\.com/i, category: 'SAT Math' },
  { pattern: /qudrat\.com|pencil\.me|ilmguru|greens\.edu\.pk|nust\.edu\.pk|nts\.org\.pk|ets\.org/i, category: 'GAT Quantitative' },
  { pattern: /wikipedia\.org\/(wiki\/)?(Mathematics|Algebra|Geometry|Probability|Statistics|Grammar|Vocabulary)/i, category: 'Uncategorized' },
];

// Domains that are almost always distractions during study sessions.
export const DISTRACTION_DOMAINS = [
  'youtube.com/watch', 'netflix.com', 'twitch.tv', 'tiktok.com',
  'instagram.com', 'facebook.com', 'twitter.com', 'x.com',
  'reddit.com', '9gag.com', 'imgur.com', 'spotify.com',
  'tiktok.com', 'snapchat.com', 'discord.com/channels', 'web.whatsapp.com',
];

// Search engines we parse queries from.
export interface SearchEngine {
  name: string;
  hosts: RegExp;
  queryParam: string;
}

export const SEARCH_ENGINES: SearchEngine[] = [
  { name: 'google', hosts: /(^|\.)google\.[a-z.]+$/, queryParam: 'q' },
  { name: 'bing', hosts: /(^|\.)bing\.com$/, queryParam: 'q' },
  { name: 'duckduckgo', hosts: /(^|\.)duckduckgo\.com$/, queryParam: 'q' },
  { name: 'youtube', hosts: /(^|\.)youtube\.com$/, queryParam: 'search_query' },
  { name: 'wikipedia', hosts: /(^|\.)wikipedia\.org$/, queryParam: 'search' },
];

export function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function extractSearchQuery(url: string): { engine: string; query: string } | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  for (const eng of SEARCH_ENGINES) {
    if (!eng.hosts.test(u.hostname)) continue;
    // Wikipedia only counts on search paths
    if (eng.name === 'wikipedia' && !u.pathname.includes('Special:Search') && u.searchParams.get('search') === null) {
      // /w/index.php?search=... has search param; plain article pages don't
      if (!u.searchParams.has('search')) continue;
    }
    const q = u.searchParams.get(eng.queryParam);
    if (q && q.trim().length > 0) {
      return { engine: eng.name, query: q.trim().slice(0, 300) };
    }
  }
  return null;
}

// System prompt for the LLM judge.
export function buildJudgePrompt(ctx: import('./types').PageContext, strictness: import('./types').Strictness, topics: string[]): string {
  const topicList = topics.length ? topics.map((t) => `- ${t}`).join('\n') : '- (none)';
  const strictNote =
    strictness === 'strict'
      ? 'Be very strict: only mark allowed if the content is clearly study-related.'
      : strictness === 'lenient'
        ? 'Be lenient: allow anything plausibly useful for studying (reference, tools, practice).'
        : 'Use balanced judgment: allow clearly relevant study content and neutral reference material; block entertainment and unrelated browsing.';

  return `You are the StudySlicer gatekeeper for a student preparing for the SAT (US college admission) and GAT (General Aptitude Test, used in Pakistan/Gulf for graduate admissions).

Decide whether this web page is directly relevant to studying for the SAT or GAT.

User-configured custom study topics:
${topicList}

Strictness: ${strictNote}

Page context:
- URL: ${ctx.url}
- Title: ${ctx.title}
- Search query that led here (if any): ${ctx.query ?? '(none)'}
- Page text snippet: ${ctx.snippet.slice(0, 300)}

Rules:
- ALLOWED: study guides, practice questions, math/science reference needed for prep, official test materials, educational videos, relevant Wikipedia/reference articles, the user's custom topics.
- BLOCKED: entertainment, social media scrolling, gaming, news/sports unrelated to study, shopping, general browsing unrelated to SAT/GAT.
- When in doubt under "strict", block; under "lenient", allow.

Reply with STRICT JSON only, no markdown:
{"allowed": boolean, "subject": "SAT Math" | "SAT Reading/Writing" | "GAT Quantitative" | "GAT Verbal" | "Distraction" | "Uncategorized", "reason": "one short sentence", "keywords": ["up to 5 short study-related keywords or phrases found in this page that indicate relevance, or empty array"]}`;
}
