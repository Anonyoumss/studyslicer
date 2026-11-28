import type { Category, PageContext, Strictness, VerdictResult } from './types';
import {
  DISTRACTION_DOMAINS,
  KEYWORD_RULES,
  STRONG_ALLOW_PATTERNS,
  domainOf,
} from './knowledge';

export interface HeuristicOutcome {
  result: VerdictResult | null; // null = uncertain → escalate to LLM
  matchedKeywords: string[];
}

function scoreText(text: string): { score: number; category: Category; hits: string[] } {
  let score = 0;
  let category: Category = 'Uncategorized';
  const hits: string[] = [];
  for (const rule of KEYWORD_RULES) {
    const m = text.match(rule.pattern);
    if (m) {
      score += rule.weight;
      category = rule.category;
      hits.push(m[0].toLowerCase());
    }
  }
  return { score, category, hits };
}

/**
 * Tier-1 instant classifier.
 * Returns a definitive verdict for obvious cases, or null when the page is
 * ambiguous and should be escalated to the LLM judge.
 */
export function classifyHeuristic(
  ctx: PageContext,
  learned: { keyword: string; category: Category; weight: number }[],
  allowedDomains: string[],
  strictness: Strictness,
  sessionActive = false,
): HeuristicOutcome {
  const domain = domainOf(ctx.url);
  const haystack = `${ctx.title} ${ctx.query ?? ''} ${ctx.snippet} ${domain}`;

  // 1. User-configured allowed domains → instant allow.
  for (const d of allowedDomains) {
    const clean = d.trim().toLowerCase().replace(/^\*\./, '');
    if (clean && (domain === clean || domain.endsWith('.' + clean))) {
      return {
        result: {
          verdict: 'ALLOWED',
          category: 'Uncategorized',
          reason: `Domain "${clean}" is in your allowed list.`,
          source: 'domain',
        },
        matchedKeywords: [],
      };
    }
  }

  // 2. Strong allow patterns (official study resources).
  for (const { pattern, category } of STRONG_ALLOW_PATTERNS) {
    if (pattern.test(ctx.url) || pattern.test(ctx.title)) {
      return {
        result: {
          verdict: 'ALLOWED',
          category,
          reason: 'Matches a known official study resource.',
          source: 'heuristic',
        },
        matchedKeywords: [],
      };
    }
  }

  // 3. Score study keywords in title+query+snippet.
  const base = scoreText(`${ctx.title} ${ctx.query ?? ''}`);
  const body = scoreText(ctx.snippet);
  const combinedScore = base.score + Math.min(body.score, 2); // snippet counts less

  // Learned keywords boost.
  const learnedHits: string[] = [];
  let learnedBoost = 0;
  for (const l of learned) {
    if (l.keyword.length >= 3 && haystack.toLowerCase().includes(l.keyword)) {
      learnedHits.push(l.keyword);
      learnedBoost += Math.min(l.weight, 3) * 0.5;
    }
  }

  const total = combinedScore + learnedBoost;

  // 4. Obvious distractions with zero study signal.
  const isDistractionDomain = DISTRACTION_DOMAINS.some((d) =>
    domain.includes(d.split('/')[0]),
  );
  const isSearchPage = !!ctx.query;

  if (total >= 2) {
    const category =
      base.score >= body.score ? base.category : body.category !== 'Uncategorized' ? body.category : base.category;
    return {
      result: {
        verdict: 'ALLOWED',
        category,
        reason: `Study keywords detected (${[...base.hits, ...body.hits].slice(0, 3).join(', ') || 'learned terms'}).`,
        source: 'heuristic',
        keywords: [...base.hits, ...body.hits, ...learnedHits].slice(0, 5),
      },
      matchedKeywords: [...base.hits, ...body.hits, ...learnedHits],
    };
  }

  if (total === 0 && isDistractionDomain && !isSearchPage && strictness !== 'lenient') {
    return {
      result: {
        verdict: 'BLOCKED',
        category: 'Distraction',
        reason: `"${domain}" is a known distraction site with no study content detected.`,
        source: 'heuristic',
      },
      matchedKeywords: [],
    };
  }

  if (total === 0 && isDistractionDomain && isSearchPage) {
    // A search ON a distraction domain (e.g. youtube search) still needs LLM for the query.
    return { result: null, matchedKeywords: [] };
  }

  // 5. Uncertain — let the LLM decide. Under strict mode with a distraction
  // domain and weak signal, pre-emptively block.
  if (strictness === 'strict' && isDistractionDomain && total < 2) {
    return {
      result: {
        verdict: 'BLOCKED',
        category: 'Distraction',
        reason: 'Strict mode: entertainment domain without clear study relevance.',
        source: 'heuristic',
      },
      matchedKeywords: [],
    };
  }

  return { result: null, matchedKeywords: [...base.hits, ...body.hits, ...learnedHits] };
}
