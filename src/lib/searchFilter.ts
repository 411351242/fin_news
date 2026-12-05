import type {
  ExchangeNotice,
  FeedSearchScope,
  NewsArticle,
  ParsedSearchQuery,
} from '../types/finpulse.ts';

export function parseQuery(rawQuery: string): ParsedSearchQuery {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return {
      raw: rawQuery,
      includedTerms: [],
      excludedTerms: [],
      isActive: false,
    };
  }

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  const includedSet = new Set<string>();
  const excludedSet = new Set<string>();

  for (const token of tokens) {
    if (token.startsWith('-') && token.length > 1) {
      excludedSet.add(token.slice(1));
    } else if (token !== '-') {
      includedSet.add(token);
    }
  }

  const includedTerms = Array.from(includedSet);
  const excludedTerms = Array.from(excludedSet);

  return {
    raw: rawQuery,
    includedTerms,
    excludedTerms,
    isActive: includedTerms.length > 0 || excludedTerms.length > 0,
  };
}

export function matchesArticle(
  article: NewsArticle,
  query: ParsedSearchQuery,
  scope: FeedSearchScope,
  sessionFullContent?: string | null,
): boolean {
  if (!query.isActive) return true;

  const fields =
    scope === 'TITLE_ONLY'
      ? [article.title]
      : [
          article.title,
          article.summary,
          article.sourceName,
          article.sourceCategory,
          sessionFullContent ?? '',
        ];
  const lowerFields = fields.map((f) => f.toLowerCase());

  for (const ex of query.excludedTerms) {
    const exLower = ex.toLowerCase();
    if (lowerFields.some((f) => f.includes(exLower))) {
      return false;
    }
  }

  for (const inc of query.includedTerms) {
    const incLower = inc.toLowerCase();
    if (!lowerFields.some((f) => f.includes(incLower))) {
      return false;
    }
  }

  return true;
}

export function resolveSearchMatchHint(
  article: NewsArticle,
  query: ParsedSearchQuery,
  scope: FeedSearchScope,
  sessionFullContent?: string | null,
): '命中內文' | null {
  if (query.includedTerms.length === 0 || scope === 'TITLE_ONLY') return null;

  const visibleFields = [
    article.title.toLowerCase(),
    article.summary.toLowerCase(),
    article.sourceName.toLowerCase(),
  ];

  const allInVisible = query.includedTerms.every((term) => {
    const t = term.toLowerCase();
    return visibleFields.some((f) => f.includes(t));
  });
  if (allInVisible) return null;

  const fullLower = (sessionFullContent ?? '').toLowerCase();
  if (!fullLower) return null;

  const hitsFull = query.includedTerms.some((term) =>
    fullLower.includes(term.toLowerCase()),
  );
  return hitsFull ? '命中內文' : null;
}

export function matchesExchangeNotice(
  notice: ExchangeNotice,
  query: ParsedSearchQuery,
): boolean {
  if (!query.isActive) return true;

  const lowerFields = [
    notice.ticker,
    notice.companyOrIssuer,
    notice.exchangeCode,
    notice.exchangeName,
    notice.title,
    notice.detail,
    notice.noticeCategory,
  ].map((f) => f.toLowerCase());

  for (const ex of query.excludedTerms) {
    const exLower = ex.toLowerCase();
    if (lowerFields.some((f) => f.includes(exLower))) {
      return false;
    }
  }

  for (const inc of query.includedTerms) {
    const incLower = inc.toLowerCase();
    if (!lowerFields.some((f) => f.includes(incLower))) {
      return false;
    }
  }

  return true;
}
