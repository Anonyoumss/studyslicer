// ── Standardized-test knowledge base (SAT, SAAT, GAT/Qiyas, KFUPM, STEP,
//    IELTS, TOEFL) — English & Arabic. Bilingual keyword rules feed the
//    Tier-1 heuristic classifier and seed LLM prompts. ──────────────────────

import type { Category, SessionMode } from './types';

export interface KeywordRule {
  pattern: RegExp;
  category: Category;
  weight: number; // 1 = weak, 2 = strong
}

// Arabic script ranges used for bilingual detection.
export const ARABIC_RE = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/;

export function containsArabic(text: string): boolean {
  return ARABIC_RE.test(text);
}

const SAT_MATH =
  /\b(sat math|digital sat|college board|bluebook|desmos|heart of algebra|problem solving and data analysis|passport to advanced math|linear equations?|systems of equations?|quadratic|exponential|polynomial|radical|function notation|rates?|ratios?|percent(age)?|scatterplot|two-way table|probability|expected value|standard deviation|margin of error|confidence interval|sampling|algebra|geometry|trigonometry|pythagorean|slope|intercept|coordinate plane|inequality|absolute value|logarithm|exponent|word problem)\b/i;

const SAT_RW =
  /\b(sat reading|sat writing|reading and writing|r&w|command of evidence|words in context|text structure|cross-text connections|central ideas?|command of standard english|boundaries|form structure and sense|transitions?|rhetorical synthesis|grammar|usage|expression of ideas|analysis in history|social studies|main idea|author'?s purpose|tone|vocabulary in context|thesis|essay)\b/i;

const SAAT =
  /\b(saat|التحصيلي|تحصيلي|tahsili|qudas|قدس|نظام قياس التحصيل|science achievement|math achievement|reading achievement|محوسب|qiyas|قياس)\b/i;

const GAT_QUANT =
  /\b(gat|qudrat|qiyas|القدرات|قدرات|القياس|قياس|general aptitude|quantitative|quant\b|كمي|كميّ|arithmetic|data interpretation|data sufficiency|problem solving|logical reasoning|critical reasoning|analytical|number series|percentage|profit|loss|simple interest|compound interest|time and work|time speed distance|ratio and proportion|average|age problems?|permutations?|combinations?|probability|statistics|mean median mode|standard deviation|venn diagram|sets?|logic|syllogism|coding.?decoding|blood relation|direction sense|seating arrangement|puzzle|non verbal|figural|analog|لفظي|لفظيّ)\b/i;

const GAT_VERBAL =
  /\b(gat|qudrat|qiyas|القدرات|قدرات|القياس|قياس|general aptitude|verbal|english|antonym|synonym|analogy|sentence completion|reading comprehension|vocabulary|idioms?|one word substitution|spelling|error detection|sentence correction|para jumble|paragraph completion|cloze test|fill in the blanks|comprehension|summary|tone and attitude|inference|critical reasoning|assumption|conclusion|argument|flaw|strengthen|weaken|نحو|بلاغة|أدب|ادب|عربي|عربية|لغة عربية)\b/i;

const KFUPM =
  /\b(kfupm|kfupm early|early admission|petrochem|applied sciences|كلية|جامعة الملك فهد|جامعة الملك فهد للبترول|early admission test)\b/i;

const STEP = /\b(step test|step english|step preparation|sixth term examination|step\b.{0,20}english)\b/i;
const IELTS = /\b(ielts|ielts prep|ielts writing|ielts speaking|ielts listening|ielts reading|band score|academic ielts|general ielts)\b/i;
const TOEFL = /\b(toefl|toefl ibt|toefl prep|toefl writing|toefl speaking|toefl listening|toefl reading)\b/i;

// Arabic literature / grammar / Nahw track.
const AR_TRACK =
  /\b(نحو|صرف|بلاغة|عروض|أدب|ادب|نصوص|قراءة|تطبيقات لغوية|لغة عربية|النحو|البلاغة|الأدب|النصوص|عربي ثانوي|ثانوية عامة|التحصيلي|بنك الأسئلة|بنك اسئلة)\b/u;

// ── Arabic-aware boundaries ────────────────────────────────────────────────
// JS \b treats Arabic letters as non-word chars, so \b(...تحصيلي...)\b can
// NEVER match Arabic text. Rewrite \b( → (?![\w؀-ۿ]) lookbehind and )\b →
// lookahead so boundaries work for both Latin and Arabic script.
const AR_CHAR = '\\u0600-\\u06FF\\u0750-\\u077F\\uFB50-\\uFDFF\\uFE70-\\uFEFF';
function arBounded(re: RegExp): RegExp {
  const src = re.source
    .replace(/\\b\(/g, `(?<![\\w${AR_CHAR}])(`)
    .replace(/\)\\b/g, `)(?![\\w${AR_CHAR}])`);
  return new RegExp(src, re.flags.includes('i') ? re.flags : re.flags + 'i');
}

export const KEYWORD_RULES: KeywordRule[] = [
  { pattern: arBounded(SAT_MATH), category: 'SAT Math', weight: 2 },
  { pattern: arBounded(SAT_RW), category: 'SAT Reading/Writing', weight: 2 },
  { pattern: arBounded(SAAT), category: 'SAAT', weight: 2 },
  { pattern: arBounded(GAT_QUANT), category: 'GAT Quantitative', weight: 2 },
  { pattern: arBounded(GAT_VERBAL), category: 'GAT Verbal', weight: 2 },
  { pattern: arBounded(KFUPM), category: 'KFUPM', weight: 2 },
  { pattern: arBounded(STEP), category: 'STEP', weight: 2 },
  { pattern: arBounded(IELTS), category: 'IELTS', weight: 2 },
  { pattern: arBounded(TOEFL), category: 'TOEFL', weight: 2 },
  { pattern: arBounded(AR_TRACK), category: 'GAT Verbal', weight: 2 },
];

// Hard allow signals — official study resources (EN + AR portals).
export const STRONG_ALLOW_PATTERNS: { pattern: RegExp; category: Category }[] = [
  { pattern: /collegeboard\.org|sat\.org|khanacademy\.org\/sat|desmos\.com/i, category: 'SAT Math' },
  { pattern: /qudrat\.com|pencil\.me|ilmguru|greens\.edu\.pk|nust\.edu\.pk|nts\.org\.pk|ets\.org|qiyas\.org|etec\.gov\.sa|ien\.edu\.sa/i, category: 'GAT Quantitative' },
  { pattern: /kfupm\.edu\.sa|step\.org|britishcouncil|ielts\.org|toefl\.org|ets\.org\/toefl/i, category: 'Uncategorized' },
  { pattern: /wikipedia\.org\/(wiki\/)?(Mathematics|Algebra|Geometry|Probability|Statistics|Grammar|Vocabulary|%D8%A7%D9%84%D9%86%D8%AD%D9%88)/i, category: 'Uncategorized' },
];

// Social / utility domains that must be evaluated against the ACTIVE session
// topics — never silently allowed while a focus session runs.
export const SOCIAL_DISTRACTION_DOMAINS = [
  'discord.com', 'discordapp.com', 'mail.google.com', 'gmail.com',
  'outlook.live.com', 'outlook.office.com', 'teams.microsoft.com',
  'slack.com', 'web.whatsapp.com', 'whatsapp.com', 'telegram.org',
  'messenger.com', 'instagram.com', 'facebook.com', 'fb.com',
  'twitter.com', 'x.com', 'tiktok.com', 'snapchat.com', 'pinterest.com',
  '9gag.com', 'imgur.com',
];

export const DISTRACTION_DOMAINS = [
  'youtube.com/watch', 'netflix.com', 'twitch.tv',
  'reddit.com', 'spotify.com',
  ...SOCIAL_DISTRACTION_DOMAINS,
];

/** True for YouTube watch/video URLs — these need title-metadata waiting. */
export function isYouTubeWatchUrl(url: string): boolean {
  try {
    const u = new URL(url);
    const h = u.hostname.replace(/^www\./, '');
    if (h === 'youtu.be') return true;
    if (!h.endsWith('youtube.com')) return false;
    return u.pathname === '/watch' || u.pathname.startsWith('/shorts/') || u.pathname === '/live';
  } catch {
    return false;
  }
}

// AI chatbot hosts — prompts are intercepted and classified on submit.
export const AI_CHAT_HOSTS = [
  'gemini.google.com',
  'chatgpt.com',
  'chat.openai.com',
  'claude.ai',
  'copilot.microsoft.com',
  'perplexity.ai',
  'poe.com',
  'character.ai',
];

// ── Built-in "Always Allowed" presets — toggleable in Settings. ─────────────

export interface AllowPreset {
  id: string;
  label: string;
  description: string;
  domains: string[];
}

export const ALLOW_PRESETS: AllowPreset[] = [
  {
    id: 'pomodoro',
    label: 'Pomodoro timers',
    description: 'pomofocus.io, marinara.timer.pro, vclock',
    domains: ['pomofocus.io', 'marinara.timer.pro', 'vclock.jp', 'tomato.timer.rocks'],
  },
  {
    id: 'desmos',
    label: 'Desmos Graphing',
    description: 'Desmos calculator & graphing calculator',
    domains: ['desmos.com', 'calculator.net', 'web2.0calc.com', 'wolframalpha.com', 'symbolab.com'],
  },
  {
    id: 'dict',
    label: 'Dictionary & translator',
    description: 'Merriam-Webster, dict.cc, Google Translate, Almaany',
    domains: ['merriam-webster.com', 'dict.cc', 'translate.google.com', 'linguee.com', 'cambridge.org', 'almaany.com'],
  },
  {
    id: 'etec',
    label: 'ETEC / Qiyas Portal',
    description: 'etec.gov.sa (Qiyas moved here), ETS, Qudrat',
    domains: [
      'etec.gov.sa', 'qiyas.org', 'ets.org',
      'qudrat.com', 'pencil.me', 'ilmguru.com', 'greens.edu.pk',
      'nust.edu.pk', 'nts.org.pk',
    ],
  },
  {
    id: 'khan',
    label: 'Khan Academy',
    description: 'Free practice for SAT Math, science and more',
    domains: ['khanacademy.org'],
  },
  {
    id: 'exam',
    label: 'Official exam portals',
    description: 'College Board, KFUPM, STEP, IELTS, TOEFL',
    domains: [
      'collegeboard.org', 'bluebook.collegeboard.com', 'bluebook.collegeboard.org',
      'kfupm.edu.sa', 'step.org', 'britishcouncil.org', 'ielts.org', 'toefl.org',
    ],
  },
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
    if (eng.name === 'wikipedia' && !u.pathname.includes('Special:Search') && u.searchParams.get('search') === null) {
      if (!u.searchParams.has('search')) continue;
    }
    const q = u.searchParams.get(eng.queryParam);
    if (q && q.trim().length > 0) {
      return { engine: eng.name, query: q.trim().slice(0, 300) };
    }
  }
  return null;
}

// ── Session presets & topic resolution ──────────────────────────────────────

export const MODE_LABELS: Record<SessionMode, string> = {
  sat: 'SAT',
  saat: 'SAAT (التحصيلي)',
  gat: 'GAT (القدرات)',
  kfupm: 'KFUPM Early',
  step: 'STEP',
  ielts: 'IELTS',
  toefl: 'TOEFL',
  custom: 'Custom',
};

const PRESET_TOPICS: Record<Exclude<SessionMode, 'custom'>, string[]> = {
  sat: ['SAT Math', 'SAT Reading and Writing', 'Digital SAT', 'College Board'],
  saat: ['SAAT', 'التحصيلي', 'Tahsili', 'Qiyas', 'Saudi achievement test'],
  gat: ['GAT Quantitative', 'GAT Verbal', 'Qudrat', 'Qiyas', 'القدرات', 'القياس'],
  kfupm: ['KFUPM Early Admission', 'KFUPM SAT', 'Petrochemical engineering', 'Early admission test'],
  step: ['STEP English', 'STEP preparation', 'Sixth Term Examination Project'],
  ielts: ['IELTS', 'IELTS Writing', 'IELTS Speaking', 'IELTS Listening', 'IELTS Reading', 'Band score'],
  toefl: ['TOEFL iBT', 'TOEFL Writing', 'TOEFL Speaking', 'TOEFL Listening', 'TOEFL Reading'],
};

/** Topics the active session cares about (for the LLM judge + heuristics). */
export function effectiveSessionTopics(
  mode: SessionMode | null | undefined,
  sessionTopics: string[] | undefined,
  settingsTopics: string[],
): string[] {
  if (!mode) return settingsTopics;
  if (mode === 'custom') {
    const t = sessionTopics?.length ? sessionTopics : settingsTopics;
    return t.length ? t : ['SAT', 'GAT'];
  }
  return [...PRESET_TOPICS[mode], ...settingsTopics];
}

/** Flatten enabled preset allowlists + user domains into one domain list. */
export function effectiveAllowedDomains(
  presetIds: string[],
  userDomains: string[],
): string[] {
  const out = [...userDomains];
  for (const p of ALLOW_PRESETS) {
    if (presetIds.includes(p.id)) out.push(...p.domains);
  }
  return out;
}

// One-click topic suggestions for the dashboard chip input.
export const TOPIC_SUGGESTIONS = [
  'SAT Math', 'SAT Reading & Writing', 'SAAT (التحصيلي)',
  'GAT Quantitative (قدرات كمي)', 'GAT Verbal (قدرات لفظي)',
  'KFUPM Early SAT', 'STEP English', 'IELTS Prep', 'TOEFL Prep',
  'English Grammar', 'Arabic Grammar (نحو)', 'Arabic Literature (أدب)',
];

// Clickable example domains shown in the custom-domain chip input.
export const DOMAIN_SUGGESTIONS = [
  'khanacademy.org', 'desmos.com', 'etec.gov.sa', 'qiyas.org',
];

// Reasons offered when ending a locked session.
export const SESSION_END_REASONS = [
  'Late night / sleep',
  'Completed daily study target',
  'Scheduled break / emergency',
  'Finished focus block',
  'Other',
] as const;

// System prompt for the LLM judge — bilingual, all supported tests.
export function buildJudgePrompt(ctx: import('./types').PageContext, strictness: import('./types').Strictness, topics: string[]): string {
  const topicList = topics.length ? topics.map((t) => `- ${t}`).join('\n') : '- (none)';
  const strictNote =
    strictness === 'strict'
      ? 'Be very strict: only mark allowed if the content is clearly study-related.'
      : strictness === 'lenient'
        ? 'Be lenient: allow anything plausibly useful for studying (reference, tools, practice).'
        : 'Use balanced judgment: allow clearly relevant study content and neutral reference material; block entertainment and unrelated browsing.';

  return `You are the StudySlicer gatekeeper for a student preparing for standardized tests: SAT, SAAT (التحصيلي), GAT/Qiyas (القدرات), KFUPM Early Admission, STEP, IELTS and TOEFL — in English AND Arabic.

Decide whether this web page is directly relevant to studying for the student's active session topics. Content in Arabic or English both count — e.g. Arabic YouTube lectures, Qiyas/Tahsili PDFs, Arabic Google searches, and English practice material are all valid study content.

User-configured study topics:
${topicList}

Strictness: ${strictNote}

Page context:
- URL: ${ctx.url}
- Title: ${ctx.title}
- Search query / chat prompt that led here (if any): ${ctx.query ?? '(none)'}
- Page text snippet: ${ctx.snippet.slice(0, 300)}

Rules:
- ALLOWED: study guides, practice questions, math/science reference needed for prep, official test materials, educational videos (any language), relevant Wikipedia/reference articles, the user's session topics.
- BLOCKED: entertainment, social media scrolling, gaming, news/sports unrelated to study, shopping, general browsing unrelated to the session topics.
- When in doubt under "strict", block; under "lenient", allow.

Reply with STRICT JSON only, no markdown:
{"allowed": boolean, "subject": "SAT Math" | "SAT Reading/Writing" | "SAAT" | "GAT Quantitative" | "GAT Verbal" | "KFUPM" | "STEP" | "IELTS" | "TOEFL" | "Custom Topic" | "Distraction" | "Uncategorized", "reason": "one short sentence", "keywords": ["up to 5 short study-related keywords or phrases found in this page that indicate relevance, or empty array"]}`;
}

// ── Dream goal board: multi-test admissions profiles ───────────────────────

export const KNOWN_TESTS = [
  'SAT',
  'SAAT / التحصيلي',
  'KFUPM Early SAAT',
  'KFUPM Math 001',
  'GAT / القدرات',
  'IELTS',
  'TOEFL',
  'STEP',
  'Duolingo English Test',
  'English Proficiency (IELTS/TOEFL/STEP/DET)',
];

export interface DreamTrackTemplate {
  id: string;
  label: string;
  description: string;
  tests: { name: string; targetScore: string }[];
}

export const DREAM_TRACKS: DreamTrackTemplate[] = [
  {
    id: 'kfupm-early',
    label: 'KFUPM Early Admission Track',
    description: 'GAT + Early SAAT + English proficiency + Math 001',
    tests: [
      { name: 'GAT / القدرات', targetScore: '' },
      { name: 'KFUPM Early SAAT', targetScore: '' },
      { name: 'English Proficiency (IELTS/TOEFL/STEP/DET)', targetScore: '' },
      { name: 'KFUPM Math 001', targetScore: '' },
    ],
  },
  {
    id: 'kfupm-regular',
    label: 'KFUPM Regular / Tahsili Track',
    description: 'GAT + SAAT + English proficiency + Math 001',
    tests: [
      { name: 'GAT / القدرات', targetScore: '' },
      { name: 'SAAT / التحصيلي', targetScore: '' },
      { name: 'English Proficiency (IELTS/TOEFL/STEP/DET)', targetScore: '' },
      { name: 'KFUPM Math 001', targetScore: '' },
    ],
  },
  {
    id: 'kfupm-sat',
    label: 'KFUPM SAT Track',
    description: 'SAT + GAT pathway',
    tests: [
      { name: 'SAT', targetScore: '' },
      { name: 'GAT / القدرات', targetScore: '' },
    ],
  },
];
