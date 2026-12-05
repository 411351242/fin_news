import type { NewsSource } from '../src/types/finpulse.ts';

export const CATALOG_VERSION = 5;

/**
 * 所有新聞來源統一由網站管理員於此設定，並寫死為全部開啟（isEnabled: true）。
 * 未來新增來源亦固定設為 isEnabled: true，不開放前端訪客修改。
 */
export const DEFAULT_SOURCES: NewsSource[] = [
  {
    id: 'cnyes_headline',
    name: '鉅亨網',
    category: '亞洲財經',
    isEnabled: true,
    isCustom: false,
    feedUrl: 'https://api.cnyes.com/media/api/v1/newslist/category/headline?limit=20',
    siteUrl: 'https://news.cnyes.com',
    lastCrawledAt: null,
    lastArticleCount: 0,
    lastError: null,
  },
  {
    id: 'cnbc_markets',
    name: 'CNBC Mrk',
    category: '歐美市場',
    isEnabled: true,
    isCustom: false,
    feedUrl: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10000664',
    siteUrl: 'https://www.cnbc.com',
    lastCrawledAt: null,
    lastArticleCount: 0,
    lastError: null,
  },
  {
    id: 'yahoo_finance_us',
    name: 'YahooFinance',
    category: '歐美市場',
    isEnabled: true,
    isCustom: false,
    feedUrl: 'https://feeds.finance.yahoo.com/rss/2.0/headline?s=%5EGSPC,%5EIXIC,NVDA,AAPL,MSFT,TSM&region=US&lang=en-US',
    siteUrl: 'https://finance.yahoo.com',
    lastCrawledAt: null,
    lastArticleCount: 0,
    lastError: null,
  },
  {
    id: 'nikkei_chinese',
    name: '日經中文',
    category: '亞洲財經',
    isEnabled: true,
    isCustom: false,
    feedUrl: 'https://cn.nikkei.com/rss.html',
    siteUrl: 'https://cn.nikkei.com',
    lastCrawledAt: null,
    lastArticleCount: 0,
    lastError: null,
  },
  {
    id: 'wsj_markets',
    name: 'WSJ Mrk(快)',
    category: '歐美市場',
    isEnabled: true,
    isCustom: false,
    feedUrl: 'https://feeds.content.dowjones.io/public/rss/RSSMarketsMain',
    siteUrl: 'https://www.wsj.com/finance',
    lastCrawledAt: null,
    lastArticleCount: 0,
    lastError: null,
  },
  {
    id: 'wsj_economy',
    name: 'WSJ Eco(快)',
    category: '總經快訊',
    isEnabled: true,
    isCustom: false,
    feedUrl: 'https://feeds.content.dowjones.io/public/rss/socialeconomyfeed',
    siteUrl: 'https://www.wsj.com/economy',
    lastCrawledAt: null,
    lastArticleCount: 0,
    lastError: null,
  },
  {
    id: 'nyt_business',
    name: '紐時 Bus',
    category: '歐美市場',
    isEnabled: true,
    isCustom: false,
    feedUrl: 'https://rss.nytimes.com/services/xml/rss/nyt/Business.xml',
    siteUrl: 'https://www.nytimes.com/section/business',
    lastCrawledAt: null,
    lastArticleCount: 0,
    lastError: null,
  },
  {
    id: 'nyt_economy',
    name: '紐時 Eco',
    category: '總經快訊',
    isEnabled: true,
    isCustom: false,
    feedUrl: 'https://rss.nytimes.com/services/xml/rss/nyt/Economy.xml',
    siteUrl: 'https://www.nytimes.com/section/business/economy',
    lastCrawledAt: null,
    lastArticleCount: 0,
    lastError: null,
  },
  {
    id: 'bloomberg_markets',
    name: '彭博 Mkt(快)',
    category: '歐美市場',
    isEnabled: true,
    isCustom: false,
    feedUrl: 'https://feeds.bloomberg.com/markets/news.rss',
    siteUrl: 'https://www.bloomberg.com/markets',
    lastCrawledAt: null,
    lastArticleCount: 0,
    lastError: null,
  },
  {
    id: 'bloomberg_economics',
    name: '彭博 Eco(快)',
    category: '總經快訊',
    isEnabled: true,
    isCustom: false,
    feedUrl: 'https://feeds.bloomberg.com/economics/news.rss',
    siteUrl: 'https://www.bloomberg.com/economics',
    lastCrawledAt: null,
    lastArticleCount: 0,
    lastError: null,
  },
  {
    id: 'marketwatch_top',
    name: 'MarketWatch',
    category: '歐美市場',
    isEnabled: true,
    isCustom: false,
    feedUrl: 'https://feeds.content.dowjones.io/public/rss/mw_topstories',
    siteUrl: 'https://www.marketwatch.com',
    lastCrawledAt: null,
    lastArticleCount: 0,
    lastError: null,
  },
  {
    id: 'ft_markets',
    name: 'FT市場(快)',
    category: '歐美市場',
    isEnabled: true,
    isCustom: false,
    feedUrl: 'https://www.ft.com/markets?format=rss',
    siteUrl: 'https://www.ft.com/markets',
    lastCrawledAt: null,
    lastArticleCount: 0,
    lastError: null,
  },
];

export function buildCandidateUrls(source: Pick<NewsSource, 'id' | 'feedUrl'>): string[] {
  const urls: string[] = [source.feedUrl];
  const lowerFeed = source.feedUrl.toLowerCase();

  if (source.id === 'yahoo_finance_us' || lowerFeed.includes('finance.yahoo.com')) {
    urls.push(
      'https://finance.yahoo.com/rss/topstories',
      'https://finance.yahoo.com/news/rssindex',
      'https://news.google.com/rss/search?q=when:24h+site:finance.yahoo.com&hl=en-US&gl=US&ceid=US:en',
    );
  } else if (source.id === 'nikkei_chinese' || lowerFeed.includes('cn.nikkei.com')) {
    urls.push(
      'https://zh.cn.nikkei.com/rss.html',
      'https://news.google.com/rss/search?q=when:3d+site:cn.nikkei.com&hl=zh-TW&gl=TW&ceid=TW:zh-Hant',
    );
  }

  return Array.from(new Set(urls.map((u) => u.trim()).filter(Boolean)));
}
