import * as cheerio from 'cheerio';
import { parse as parseCsv } from 'csv-parse/sync';
import { fetch as undiciFetch } from 'undici';
import type {
  ExchangeNotice,
  ExchangeSyncApiResponse,
  ExchangeSyncStatus,
} from '../src/types/finpulse.ts';
import { deterministicId } from './scraper.ts';

const EXCHANGE_TIMEOUT_MS = 45_000;

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json, text/csv, application/xml, text/xml, text/html;q=0.9, */*;q=0.8',
  'Accept-Language': 'zh-TW,zh;q=0.9,en-US;q=0.8,en;q=0.7',
};

const SEC_HEADERS = {
  'User-Agent': 'FinPulseExchangeTracker contact@finpulse.app',
  Accept: 'application/json, application/atom+xml, application/xml, text/xml, */*',
};

interface SecCompanyInfo {
  cik: string;
  ticker: string;
  name: string;
  exchange: string;
}

let secCompanyCache: {
  expiresAt: number;
  byCik: Map<string, SecCompanyInfo>;
} | null = null;

async function fetchText(
  url: string,
  headers: Record<string, string> = BROWSER_HEADERS,
): Promise<{ ok: boolean; status: number; text: string }> {
  try {
    const res = await undiciFetch(url, {
      method: 'GET',
      headers,
      redirect: 'follow',
      signal: AbortSignal.timeout(EXCHANGE_TIMEOUT_MS),
    });
    const raw = await res.text();
    const text = raw.replace(/^\uFEFF/, '').trim();
    return { ok: res.ok, status: res.status, text };
  } catch {
    return { ok: false, status: 0, text: '' };
  }
}

function getTimeZoneDateKey(epochMs: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(epochMs));
  const y = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

function formatLocalTimeLabel(
  epochMs: number,
  timeZone: string,
  tzSuffix: 'TST' | 'ET',
): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(epochMs));
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  let hh = parts.find((p) => p.type === 'hour')?.value ?? '00';
  if (hh === '24') hh = '00';
  const mm = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return `${m}/${d} ${hh}:${mm} ${tzSuffix}`;
}

export function rocDateToIsoDate(rawDate: string | undefined | null): string | null {
  if (!rawDate) return null;
  const trimmed = rawDate.trim();
  if (!trimmed) return null;

  let year = 0;
  let month = 0;
  let day = 0;

  const sepMatch = trimmed.match(/^(\d{2,4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (sepMatch) {
    year = Number(sepMatch[1]);
    if (year < 1900) year += 1911;
    month = Number(sepMatch[2]);
    day = Number(sepMatch[3]);
  } else {
    const digits = trimmed.replace(/\D/g, '');
    if (digits.length === 7) {
      year = Number(digits.slice(0, 3)) + 1911;
      month = Number(digits.slice(3, 5));
      day = Number(digits.slice(5, 7));
    } else if (digits.length === 8) {
      year = Number(digits.slice(0, 4));
      month = Number(digits.slice(4, 6));
      day = Number(digits.slice(6, 8));
    } else {
      return null;
    }
  }

  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1990 || year > 2100) {
    return null;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }

  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

export function parseTaipeiDateTimeMillis(
  isoDate: string,
  rawTime: string | undefined | null,
  fallbackTime = '12:00:00',
): number {
  const digits = (rawTime ?? '').replace(/\D/g, '');
  let timePart = fallbackTime;
  if (digits.length >= 6) {
    const d = digits.slice(0, 6);
    timePart = `${d.slice(0, 2)}:${d.slice(2, 4)}:${d.slice(4, 6)}`;
  } else if (digits.length === 5) {
    const d = `0${digits}`;
    timePart = `${d.slice(0, 2)}:${d.slice(2, 4)}:${d.slice(4, 6)}`;
  } else if (digits.length === 4) {
    timePart = `${digits.slice(0, 2)}:${digits.slice(2, 4)}:00`;
  } else if (digits.length === 3) {
    const d = `0${digits}`;
    timePart = `${d.slice(0, 2)}:${d.slice(2, 4)}:00`;
  }

  const ms = Date.parse(`${isoDate}T${timePart}+08:00`);
  return Number.isNaN(ms) ? Date.now() : ms;
}

function parseEasternDateTimeMillis(
  rawDate: string | undefined | null,
  rawTime: string | undefined | null,
  fallbackEpoch: number,
): number {
  if (!rawDate) return fallbackEpoch;
  const trimmed = rawDate.trim();
  const dateMatch = trimmed.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  const isoMatch = trimmed.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  let year: number;
  let month: number;
  let day: number;

  if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
  } else if (dateMatch) {
    month = Number(dateMatch[1]);
    day = Number(dateMatch[2]);
    year = Number(dateMatch[3]);
    if (year < 100) year += 2000;
  } else {
    return fallbackEpoch;
  }

  let hh = 9;
  let mm = 30;
  let ss = 0;
  if (rawTime) {
    const tMatch = rawTime.trim().match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
    if (tMatch) {
      hh = Number(tMatch[1]);
      mm = Number(tMatch[2]);
      ss = Number(tMatch[3] ?? '0');
    }
  }

  // Approximate Eastern Time offset by checking EST (-05:00) vs EDT (-04:00) via Intl
  const utcGuess = Date.UTC(year, month - 1, day, hh + 5, mm, ss);
  const nyParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    timeZoneName: 'short',
  }).format(new Date(utcGuess));
  const offsetHours = nyParts.includes('EDT') ? 4 : 5;
  return Date.UTC(year, month - 1, day, hh + offsetHours, mm, ss);
}

function getField(row: Record<string, string>, candidates: string[]): string {
  for (const key of candidates) {
    const val = row[key];
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }
  const entries = Object.entries(row);
  for (const key of candidates) {
    const found = entries.find(([k]) => k.trim().toLowerCase() === key.toLowerCase());
    if (found && typeof found[1] === 'string' && found[1].trim()) {
      return found[1].trim();
    }
  }
  return '';
}

function parseCsvRecords(csvText: string): Array<Record<string, string>> {
  try {
    return parseCsv(csvText, {
      columns: true,
      skip_empty_lines: true,
      relax_column_count: true,
      trim: true,
    }) as Array<Record<string, string>>;
  } catch {
    return [];
  }
}

export function translateHaltReason(code: string | undefined | null): string {
  const c = (code ?? '').trim().toUpperCase();
  if (!c) return '交易所通知';
  const map: Record<string, string> = {
    T1: '重大消息待公布',
    T2: '消息開始發布',
    T3: '消息發布與報價恢復',
    T5: '單檔暫停(10%波動)',
    T6: '異常波動暫停',
    T8: 'ETF相關暫停',
    T12: '交易所要求補充說明',
    H4: '未符合上市規範',
    H9: '未按期申報財報',
    H10: 'SEC 勒令停牌',
    H11: '監理機關關注',
    LUDP: '漲跌幅熔斷(LULD)',
    M: '波動性暫停',
    D: '下市/撤銷掛牌',
  };
  return map[c] ?? code!.trim();
}

export function translateSec8kItems(text: string): string {
  const map: Array<[string, string]> = [
    ['1.01', '重大協議'],
    ['1.02', '協議終止'],
    ['2.01', '資產收購/處分'],
    ['2.02', '營運財報'],
    ['2.03', '重大財務義務'],
    ['3.01', '下市/上市合規通知'],
    ['4.01', '會計/財報重編'],
    ['4.02', '會計/財報重編'],
    ['5.02', '高層/董事異動'],
    ['5.03', '章程修訂'],
    ['5.07', '股東會表決'],
    ['7.01', 'Reg FD 揭露'],
    ['8.01', '重大事項'],
    ['9.01', '附件財報'],
  ];

  const labels: string[] = [];
  for (const [code, label] of map) {
    if (text.includes(code) && !labels.includes(label)) {
      labels.push(label);
      if (labels.length >= 2) break;
    }
  }
  return labels.join('・');
}

function buildTwMaterialNotice(
  row: Record<string, string>,
  exchangeCode: 'TWSE' | 'TPEx',
  fetchedAt: number,
): ExchangeNotice | null {
  const ticker = getField(row, ['公司代號', 'Code', '證券代號']);
  const company = getField(row, ['公司名稱', 'Company', 'Name']);
  const title = getField(row, ['主旨', 'Subject']);
  if (!title) return null;

  const dateRaw = getField(row, ['發言日期', '出表日期', 'Date']);
  const isoDate = rocDateToIsoDate(dateRaw) ?? getTimeZoneDateKey(fetchedAt, 'Asia/Taipei');
  const timeRaw = getField(row, ['發言時間', 'Time']);
  const publishedAt = parseTaipeiDateTimeMillis(isoDate, timeRaw, '12:00:00');
  const clause = getField(row, ['符合條款', 'Clause']);
  const detailBody = getField(row, ['說明', 'Description']);
  const detail = clause ? `[${clause}] ${detailBody || title}` : detailBody || title;

  const uniqueKey = `${exchangeCode}|MATERIAL|${ticker}|${isoDate}|${timeRaw}|${title}`;
  return {
    id: deterministicId(uniqueKey),
    exchangeCode,
    exchangeName: exchangeCode === 'TWSE' ? '台灣證交所' : '櫃買中心',
    marketRegion: 'TW',
    noticeCategory: '重大訊息',
    ticker,
    companyOrIssuer: company || (exchangeCode === 'TWSE' ? '上市公司' : '上櫃公司'),
    title,
    detail,
    url: 'https://mops.twse.com.tw/mops/web/t05sr01_1',
    exchangeDateKey: isoDate,
    localTimeLabel: formatLocalTimeLabel(publishedAt, 'Asia/Taipei', 'TST'),
    publishedAt,
    fetchedAt,
  };
}

async function fetchTwseMaterialNotices(fetchedAt: number): Promise<ExchangeNotice[]> {
  const primary = await fetchText('https://openapi.twse.com.tw/v1/opendata/t187ap04_L');
  let rows: Array<Record<string, string>> = [];

  if (primary.ok && primary.text.startsWith('[')) {
    try {
      const parsed = JSON.parse(primary.text);
      if (Array.isArray(parsed)) rows = parsed;
    } catch {
      rows = [];
    }
  }

  if (rows.length === 0) {
    const csvRes = await fetchText('https://mopsfin.twse.com.tw/opendata/t187ap04_L.csv');
    if (csvRes.ok && csvRes.text) {
      rows = parseCsvRecords(csvRes.text);
    }
  }

  return rows
    .map((r) => buildTwMaterialNotice(r, 'TWSE', fetchedAt))
    .filter((n): n is ExchangeNotice => n !== null)
    .sort((a, b) => b.publishedAt - a.publishedAt)
    .slice(0, 120);
}

async function fetchTpexMaterialNotices(fetchedAt: number): Promise<ExchangeNotice[]> {
  const csvRes = await fetchText('https://mopsfin.twse.com.tw/opendata/t187ap04_O.csv');
  if (!csvRes.ok || !csvRes.text) return [];
  const rows = parseCsvRecords(csvRes.text);
  return rows
    .map((r) => buildTwMaterialNotice(r, 'TPEx', fetchedAt))
    .filter((n): n is ExchangeNotice => n !== null)
    .sort((a, b) => b.publishedAt - a.publishedAt)
    .slice(0, 120);
}

async function fetchTwseMarketNews(fetchedAt: number): Promise<ExchangeNotice[]> {
  const notices: ExchangeNotice[] = [];

  // Primary OpenAPI
  const primary = await fetchText('https://openapi.twse.com.tw/v1/news/newsList');
  if (primary.ok && primary.text.startsWith('[')) {
    try {
      const arr = JSON.parse(primary.text) as Array<Record<string, string>>;
      for (const item of arr.slice(0, 40)) {
        const title = getField(item, ['Title', '標題', 'Subject']);
        if (!title) continue;
        const dateRaw = getField(item, ['Date', '日期']);
        const isoDate =
          rocDateToIsoDate(dateRaw) ?? getTimeZoneDateKey(fetchedAt, 'Asia/Taipei');
        const url =
          getField(item, ['Url', 'URL', 'Link']) || 'https://www.twse.com.tw/zh/news/newsList';
        const publishedAt = parseTaipeiDateTimeMillis(isoDate, '170000', '17:00:00');
        notices.push({
          id: deterministicId(`TWSE|NEWS|${isoDate}|${title}`),
          exchangeCode: 'TWSE',
          exchangeName: '台灣證交所',
          marketRegion: 'TW',
          noticeCategory: '市場公告',
          ticker: '',
          companyOrIssuer: '臺灣證券交易所',
          title,
          detail: getField(item, ['Content', '說明']) || title,
          url,
          exchangeDateKey: isoDate,
          localTimeLabel: formatLocalTimeLabel(publishedAt, 'Asia/Taipei', 'TST'),
          publishedAt,
          fetchedAt,
        });
      }
      if (notices.length > 0) return notices;
    } catch {
      // fall through
    }
  }

  // Fallback 1: RWD JSON
  const rwd = await fetchText('https://www.twse.com.tw/rwd/zh/news/newsList?response=json');
  if (rwd.ok && rwd.text.startsWith('{')) {
    try {
      const json = JSON.parse(rwd.text) as { data?: string[][] };
      for (const row of (json.data ?? []).slice(0, 40)) {
        const joined = row.join(' ');
        const $ = cheerio.load(joined);
        const anchor = $('a').first();
        const title = (anchor.text() || row[0] || '').replace(/\s+/g, ' ').trim();
        if (!title) continue;
        const href = anchor.attr('href');
        const url = href
          ? new URL(href, 'https://www.twse.com.tw').toString()
          : 'https://www.twse.com.tw/zh/news/newsList';
        const dateMatch = joined.match(/(\d{2,4}[/-]\d{1,2}[/-]\d{1,2})/);
        const isoDate =
          rocDateToIsoDate(dateMatch?.[1]) ?? getTimeZoneDateKey(fetchedAt, 'Asia/Taipei');
        const publishedAt = parseTaipeiDateTimeMillis(isoDate, '170000', '17:00:00');
        notices.push({
          id: deterministicId(`TWSE|NEWS|${isoDate}|${title}`),
          exchangeCode: 'TWSE',
          exchangeName: '台灣證交所',
          marketRegion: 'TW',
          noticeCategory: '市場公告',
          ticker: '',
          companyOrIssuer: '臺灣證券交易所',
          title,
          detail: title,
          url,
          exchangeDateKey: isoDate,
          localTimeLabel: formatLocalTimeLabel(publishedAt, 'Asia/Taipei', 'TST'),
          publishedAt,
          fetchedAt,
        });
      }
      if (notices.length > 0) return notices;
    } catch {
      // fall through
    }
  }

  // Fallback 2: HTML
  const htmlRes = await fetchText('https://www.twse.com.tw/zh/news/newsList');
  if (htmlRes.ok && htmlRes.text) {
    const $ = cheerio.load(htmlRes.text);
    const seen = new Set<string>();
    $('a[href*="/news/newsDetail/"], table tr a[href]').each((_, el) => {
      if (notices.length >= 30) return false;
      const a = $(el);
      const title = a.text().replace(/\s+/g, ' ').trim();
      if (title.length < 6 || seen.has(title)) return;
      seen.add(title);
      const href = a.attr('href') || '';
      const url = href
        ? new URL(href, 'https://www.twse.com.tw').toString()
        : 'https://www.twse.com.tw/zh/news/newsList';
      const isoDate = getTimeZoneDateKey(fetchedAt, 'Asia/Taipei');
      const publishedAt = parseTaipeiDateTimeMillis(isoDate, '170000', '17:00:00');
      notices.push({
        id: deterministicId(`TWSE|NEWS|${isoDate}|${title}`),
        exchangeCode: 'TWSE',
        exchangeName: '台灣證交所',
        marketRegion: 'TW',
        noticeCategory: '市場公告',
        ticker: '',
        companyOrIssuer: '臺灣證券交易所',
        title,
        detail: title,
        url,
        exchangeDateKey: isoDate,
        localTimeLabel: formatLocalTimeLabel(publishedAt, 'Asia/Taipei', 'TST'),
        publishedAt,
        fetchedAt,
      });
    });
  }

  return notices;
}

async function fetchTwseRiskNotices(
  kind: 'punish' | 'notice',
  fetchedAt: number,
): Promise<ExchangeNotice[]> {
  const category = kind === 'punish' ? '市場公告(處置)' : '市場公告(注意)';
  const fallbackUrl =
    kind === 'punish'
      ? 'https://www.twse.com.tw/zh/announcement/punish.html'
      : 'https://www.twse.com.tw/zh/announcement/notice.html';
  const apiUrl =
    kind === 'punish'
      ? 'https://openapi.twse.com.tw/v1/announcement/punish'
      : 'https://openapi.twse.com.tw/v1/announcement/notice';

  const res = await fetchText(apiUrl);
  const notices: ExchangeNotice[] = [];

  if (res.ok && res.text.startsWith('[')) {
    try {
      const arr = JSON.parse(res.text) as Array<Record<string, string>>;
      for (const row of arr.slice(0, 60)) {
        const ticker = getField(row, ['Code', '證券代號']);
        const name = getField(row, ['Name', '證券名稱']);
        const dateRaw = getField(row, ['Date', '公告日期', '日期']);
        const isoDate =
          rocDateToIsoDate(dateRaw) ?? getTimeZoneDateKey(fetchedAt, 'Asia/Taipei');
        const reason =
          getField(row, ['ReasonsOfDisposition', 'TradingInfo', '處置內容', '注意交易資訊']) ||
          getField(row, ['DispositionPeriod', '處置起迄時間']) ||
          category;
        const title = `${ticker} ${name} ${kind === 'punish' ? '列為處置有價證券' : '列為注意有價證券'}`.trim();
        const publishedAt = parseTaipeiDateTimeMillis(isoDate, '180000', '18:00:00');
        notices.push({
          id: deterministicId(`TWSE|${kind}|${ticker}|${isoDate}|${title}`),
          exchangeCode: 'TWSE',
          exchangeName: '台灣證交所',
          marketRegion: 'TW',
          noticeCategory: category,
          ticker,
          companyOrIssuer: name || '臺灣證券交易所',
          title,
          detail: reason,
          url: fallbackUrl,
          exchangeDateKey: isoDate,
          localTimeLabel: formatLocalTimeLabel(publishedAt, 'Asia/Taipei', 'TST'),
          publishedAt,
          fetchedAt,
        });
      }
      if (notices.length > 0) return notices;
    } catch {
      // fall through
    }
  }

  const rwdUrl =
    kind === 'punish'
      ? 'https://www.twse.com.tw/rwd/zh/announcement/punish?response=json'
      : 'https://www.twse.com.tw/rwd/zh/announcement/notice?response=json';
  const rwdRes = await fetchText(rwdUrl);
  if (rwdRes.ok && rwdRes.text.startsWith('{')) {
    try {
      const json = JSON.parse(rwdRes.text) as { data?: string[][] };
      for (const row of (json.data ?? []).slice(0, 60)) {
        const dateRaw = row[1] || row[0] || '';
        const ticker = (row[2] || '').trim();
        const name = (row[3] || '').trim();
        const detail = row.slice(4).filter(Boolean).join(' ・ ') || category;
        const isoDate =
          rocDateToIsoDate(dateRaw) ?? getTimeZoneDateKey(fetchedAt, 'Asia/Taipei');
        const title = `${ticker} ${name} ${kind === 'punish' ? '列為處置有價證券' : '列為注意有價證券'}`.trim();
        const publishedAt = parseTaipeiDateTimeMillis(isoDate, '180000', '18:00:00');
        notices.push({
          id: deterministicId(`TWSE|${kind}|${ticker}|${isoDate}|${title}`),
          exchangeCode: 'TWSE',
          exchangeName: '台灣證交所',
          marketRegion: 'TW',
          noticeCategory: category,
          ticker,
          companyOrIssuer: name || '臺灣證券交易所',
          title,
          detail,
          url: fallbackUrl,
          exchangeDateKey: isoDate,
          localTimeLabel: formatLocalTimeLabel(publishedAt, 'Asia/Taipei', 'TST'),
          publishedAt,
          fetchedAt,
        });
      }
    } catch {
      // ignore
    }
  }

  return notices;
}

async function fetchTpexRiskNotices(fetchedAt: number): Promise<ExchangeNotice[]> {
  const endpoints: Array<{
    url: string;
    fallbackUrl: string;
    category: '市場公告(處置)' | '市場公告(注意)';
    suffix: string;
  }> = [
    {
      url: 'https://www.tpex.org.tw/openapi/v1/tpex_disposal_information',
      fallbackUrl: 'https://www.tpex.org.tw/zh-tw/announce/market/disposal.html',
      category: '市場公告(處置)',
      suffix: '列為上櫃處置有價證券',
    },
    {
      url: 'https://www.tpex.org.tw/openapi/v1/tpex_trading_warning_information',
      fallbackUrl: 'https://www.tpex.org.tw/zh-tw/announce/market/attention.html',
      category: '市場公告(注意)',
      suffix: '列為上櫃注意有價證券',
    },
  ];

  const all: ExchangeNotice[] = [];
  for (const ep of endpoints) {
    const res = await fetchText(ep.url);
    if (!res.ok || !res.text.startsWith('[')) continue;
    try {
      const arr = JSON.parse(res.text) as Array<Record<string, string>>;
      for (const row of arr.slice(0, 60)) {
        const ticker = getField(row, ['SecuritiesCompanyCode', 'Code', '證券代號']);
        const name = getField(row, ['CompanyName', 'Name', '證券名稱']);
        const dateRaw = getField(row, ['Date', '公告日期', '日期']);
        const isoDate =
          rocDateToIsoDate(dateRaw) ?? getTimeZoneDateKey(fetchedAt, 'Asia/Taipei');
        const detail =
          getField(row, ['DispositionReasons', 'TradingInformation', '處置原因', '注意交易資訊']) ||
          ep.category;
        const title = `${ticker} ${name} ${ep.suffix}`.trim();
        const publishedAt = parseTaipeiDateTimeMillis(isoDate, '180000', '18:00:00');
        all.push({
          id: deterministicId(`TPEx|${ep.category}|${ticker}|${isoDate}|${title}`),
          exchangeCode: 'TPEx',
          exchangeName: '櫃買中心',
          marketRegion: 'TW',
          noticeCategory: ep.category,
          ticker,
          companyOrIssuer: name || '櫃買中心',
          title,
          detail,
          url: ep.fallbackUrl,
          exchangeDateKey: isoDate,
          localTimeLabel: formatLocalTimeLabel(publishedAt, 'Asia/Taipei', 'TST'),
          publishedAt,
          fetchedAt,
        });
      }
    } catch {
      // ignore
    }
  }
  return all;
}

async function fetchMopsHtmlFallback(fetchedAt: number): Promise<ExchangeNotice[]> {
  const urls = [
    'https://mopsov.twse.com.tw/mops/web/t05sr01_1',
    'https://mops.twse.com.tw/mops/web/t05sr01_1',
  ];

  for (const url of urls) {
    const res = await fetchText(url);
    if (!res.ok || !res.text) continue;
    const $ = cheerio.load(res.text);
    const notices: ExchangeNotice[] = [];
    const isoDate = getTimeZoneDateKey(fetchedAt, 'Asia/Taipei');
    const publishedAt = parseTaipeiDateTimeMillis(isoDate, '150000', '15:00:00');

    $('table tr').each((_, tr) => {
      if (notices.length >= 60) return false;
      const cells = $(tr)
        .find('td')
        .map((__, td) => $(td).text().replace(/\s+/g, ' ').trim())
        .get();
      if (cells.length < 4) return;
      const ticker = cells.find((c) => /^\d{4,6}[A-Za-z]?$/.test(c)) ?? '';
      if (!ticker) return;
      const tickerIdx = cells.indexOf(ticker);
      const company = cells[tickerIdx + 1] ?? '公開發行公司';
      const title = cells.slice(tickerIdx + 2).find((c) => c.length >= 6) ?? '';
      if (!title) return;

      notices.push({
        id: deterministicId(`TWSE|MOPS|${ticker}|${isoDate}|${title}`),
        exchangeCode: 'TWSE',
        exchangeName: '台灣證交所',
        marketRegion: 'TW',
        noticeCategory: '重大訊息',
        ticker,
        companyOrIssuer: company,
        title,
        detail: title,
        url,
        exchangeDateKey: isoDate,
        localTimeLabel: formatLocalTimeLabel(publishedAt, 'Asia/Taipei', 'TST'),
        publishedAt,
        fetchedAt,
      });
    });

    if (notices.length > 0) return notices;
  }

  return [];
}

function filterTaiwanNoticesToLatestDay(
  notices: ExchangeNotice[],
  todayKey: string,
): ExchangeNotice[] {
  const material = notices.filter((n) => n.noticeCategory === '重大訊息');
  const market = notices.filter((n) => n.noticeCategory !== '重大訊息');

  const pickGroup = (group: ExchangeNotice[]) => {
    const todayItems = group.filter((n) => n.exchangeDateKey === todayKey);
    if (todayItems.length > 0) return todayItems;
    const maxKey = group.reduce(
      (max, n) => (n.exchangeDateKey > max ? n.exchangeDateKey : max),
      '',
    );
    return maxKey ? group.filter((n) => n.exchangeDateKey === maxKey) : [];
  };

  return [...pickGroup(material), ...pickGroup(market)];
}

function filterToLatestDay(
  notices: ExchangeNotice[],
  todayKey: string,
): ExchangeNotice[] {
  const todayItems = notices.filter((n) => n.exchangeDateKey === todayKey);
  if (todayItems.length > 0) return todayItems;
  const maxKey = notices.reduce(
    (max, n) => (n.exchangeDateKey > max ? n.exchangeDateKey : max),
    '',
  );
  return maxKey ? notices.filter((n) => n.exchangeDateKey === maxKey) : [];
}

async function fetchNasdaqTraderRss(fetchedAt: number): Promise<ExchangeNotice[]> {
  const notices: ExchangeNotice[] = [];

  // 1. Trade Halts
  const haltsRes = await fetchText('https://www.nasdaqtrader.com/rss.aspx?feed=tradehalts');
  if (haltsRes.ok && haltsRes.text) {
    const $ = cheerio.load(haltsRes.text, { xmlMode: true });
    $('item').each((_, el) => {
      const node = $(el);
      const symbol = node.find('ndaq\\:IssueSymbol').text().trim() || node.find('title').text().trim();
      const name = node.find('ndaq\\:IssueName').text().trim() || symbol;
      const market = node.find('ndaq\\:Market').text().trim().toUpperCase();
      const reasonCode = node.find('ndaq\\:ReasonCode').text().trim();
      const haltDate = node.find('ndaq\\:HaltDate').text().trim();
      const haltTime = node.find('ndaq\\:HaltTime').text().trim();
      const resumpDate = node.find('ndaq\\:ResumptionDate').text().trim();
      const resumpTime = node.find('ndaq\\:ResumptionTradeTime').text().trim();
      const pubDateRaw = node.find('pubDate').text().trim();
      const link =
        node.find('link').text().trim() || 'https://www.nasdaqtrader.com/trader.aspx?id=TradeHalts';

      const isNyse =
        market.includes('NYSE') || market.includes('ARCA') || market.includes('AMEX');
      const marketRegion: 'NYSE' | 'NASDAQ' = isNyse ? 'NYSE' : 'NASDAQ';
      const exchangeCode = marketRegion;
      const exchangeName = isNyse ? '紐約證交所' : '那斯達克';
      const reasonZh = translateHaltReason(reasonCode);

      const fallbackMs = Date.parse(pubDateRaw) || fetchedAt;
      const publishedAt = parseEasternDateTimeMillis(haltDate, haltTime, fallbackMs);
      const exchangeDateKey = getTimeZoneDateKey(publishedAt, 'America/New_York');
      const title = `${symbol} ${name} 暫停交易（${reasonZh}）`.trim();
      const detail = [
        `市場：${market || exchangeCode}`,
        `原因：${reasonZh}${reasonCode ? ` (${reasonCode})` : ''}`,
        `停牌時間：${haltDate || '-'} ${haltTime || ''}`.trim(),
        resumpDate || resumpTime ? `預計恢復：${resumpDate} ${resumpTime}`.trim() : '',
      ]
        .filter(Boolean)
        .join(' ｜ ');

      notices.push({
        id: deterministicId(`${exchangeCode}|HALT|${symbol}|${haltDate}|${haltTime}|${reasonCode}`),
        exchangeCode,
        exchangeName,
        marketRegion,
        noticeCategory: '停牌通知',
        ticker: symbol,
        companyOrIssuer: name,
        title,
        detail,
        url: link,
        exchangeDateKey,
        localTimeLabel: formatLocalTimeLabel(publishedAt, 'America/New_York', 'ET'),
        publishedAt,
        fetchedAt,
      });
    });
  }

  // 2. Current Headlines
  const headRes = await fetchText(
    'https://www.nasdaqtrader.com/rss.aspx?feed=currentheadlines',
  );
  if (headRes.ok && headRes.text) {
    const $ = cheerio.load(headRes.text, { xmlMode: true });
    $('item')
      .slice(0, 40)
      .each((_, el) => {
        const node = $(el);
        const title = node.find('title').text().replace(/\s+/g, ' ').trim();
        if (!title) return;
        const categoryText = node.find('category').text().trim();
        let noticeCategory: ExchangeNotice['noticeCategory'] = '市場公告';
        if (categoryText.toLowerCase().includes('regulatory')) {
          noticeCategory = '監理公告';
        } else if (categoryText.toLowerCase().includes('system')) {
          noticeCategory = '系統狀態';
        }
        const desc = cheerio
          .load(`<div>${node.find('description').text()}</div>`)('div')
          .text()
          .replace(/\s+/g, ' ')
          .trim();
        const link =
          node.find('link').text().trim() ||
          'https://www.nasdaqtrader.com/Trader.aspx?id=CurrentHeadlines';
        const pubRaw = node.find('pubDate').text().trim();
        const publishedAt = Date.parse(pubRaw) || fetchedAt;
        const exchangeDateKey = getTimeZoneDateKey(publishedAt, 'America/New_York');

        notices.push({
          id: deterministicId(`NASDAQ|HEADLINE|${link}|${title}`),
          exchangeCode: 'NASDAQ',
          exchangeName: '那斯達克',
          marketRegion: 'NASDAQ',
          noticeCategory,
          ticker: '',
          companyOrIssuer: 'Nasdaq Trader',
          title,
          detail: desc || title,
          url: link,
          exchangeDateKey,
          localTimeLabel: formatLocalTimeLabel(publishedAt, 'America/New_York', 'ET'),
          publishedAt,
          fetchedAt,
        });
      });
  }

  return notices;
}

async function fetchNyseHaltsCsv(
  fetchedAt: number,
): Promise<{ notices: ExchangeNotice[]; statusNote: string | null }> {
  const res = await fetchText(
    'https://www.nyse.com/api/trade-halts/current/download?format=csv',
  );
  if (!res.text) {
    return { notices: [], statusNote: null };
  }

  if (res.text.toLowerCase().includes('<html')) {
    return {
      notices: [],
      statusNote: 'NYSE直連: 網站動態驗證限制 (已由SEC/CTA補齊)',
    };
  }

  const rows = parseCsvRecords(res.text);
  const notices: ExchangeNotice[] = [];

  for (const row of rows) {
    const ticker = getField(row, ['Symbol', 'Issue Symbol']);
    const name = getField(row, ['Name', 'Issue Name']) || ticker;
    if (!ticker) continue;
    const haltDate = getField(row, ['Halt Date']);
    const haltTime = getField(row, ['Halt Time']);
    const reasonCode = getField(row, ['Reason', 'Reason Code']);
    const reasonZh = translateHaltReason(reasonCode);
    const publishedAt = parseEasternDateTimeMillis(haltDate, haltTime, fetchedAt);
    const exchangeDateKey = getTimeZoneDateKey(publishedAt, 'America/New_York');
    const title = `${ticker} ${name} 暫停交易（${reasonZh}）`.trim();

    notices.push({
      id: deterministicId(`NYSE|CSVHALT|${ticker}|${haltDate}|${haltTime}|${reasonCode}`),
      exchangeCode: 'NYSE',
      exchangeName: '紐約證交所',
      marketRegion: 'NYSE',
      noticeCategory: '停牌通知',
      ticker,
      companyOrIssuer: name,
      title,
      detail: `原因：${reasonZh}${reasonCode ? ` (${reasonCode})` : ''} ｜ 停牌時間：${haltDate} ${haltTime}`.trim(),
      url: 'https://www.nyse.com/trade-halt',
      exchangeDateKey,
      localTimeLabel: formatLocalTimeLabel(publishedAt, 'America/New_York', 'ET'),
      publishedAt,
      fetchedAt,
    });
  }

  return { notices, statusNote: null };
}

async function getSecCompanyMap(): Promise<Map<string, SecCompanyInfo>> {
  if (secCompanyCache && secCompanyCache.expiresAt > Date.now()) {
    return secCompanyCache.byCik;
  }

  const res = await fetchText(
    'https://www.sec.gov/files/company_tickers_exchange.json',
    SEC_HEADERS,
  );
  const map = new Map<string, SecCompanyInfo>();
  if (res.ok && res.text.startsWith('{')) {
    try {
      const json = JSON.parse(res.text) as {
        fields?: string[];
        data?: Array<[number | string, string, string, string]>;
      };
      for (const row of json.data ?? []) {
        const cik = String(row[0] ?? '').replace(/\D/g, '').padStart(10, '0');
        const name = String(row[1] ?? '').trim();
        const ticker = String(row[2] ?? '').trim();
        const exchange = String(row[3] ?? '').trim();
        if (cik && exchange) {
          map.set(cik, { cik, name, ticker, exchange });
        }
      }
      secCompanyCache = {
        expiresAt: Date.now() + 24 * 3_600_000,
        byCik: map,
      };
    } catch {
      // ignore parse failure
    }
  }
  return map;
}

async function fetchSec8kNotices(fetchedAt: number): Promise<ExchangeNotice[]> {
  const [companyMap, atomRes] = await Promise.all([
    getSecCompanyMap(),
    fetchText(
      'https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=8-K&count=60&output=atom',
      SEC_HEADERS,
    ),
  ]);

  if (!atomRes.ok || !atomRes.text) return [];
  const $ = cheerio.load(atomRes.text, { xmlMode: true });
  const notices: ExchangeNotice[] = [];

  $('entry').each((_, el) => {
    const node = $(el);
    const rawTitle = node.find('title').text().replace(/\s+/g, ' ').trim();
    const cikMatch = rawTitle.match(/\((\d{10})\)/);
    const cik = cikMatch?.[1] ?? '';
    const companyInfo = cik ? companyMap.get(cik) : undefined;
    const exLower = companyInfo?.exchange.toLowerCase() ?? '';

    let marketRegion: 'NYSE' | 'NASDAQ' | null = null;
    if (exLower.includes('nyse')) marketRegion = 'NYSE';
    else if (exLower.includes('nasdaq')) marketRegion = 'NASDAQ';
    if (!marketRegion) return;

    const cleanCompany = rawTitle
      .replace(/^8-K\/A\s*-\s*/i, '')
      .replace(/^8-K\s*-\s*/i, '')
      .replace(/\(\d{10}\)/g, '')
      .replace(/\(Filer\)/gi, '')
      .replace(/\(Subject\)/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

    const summaryRaw = cheerio
      .load(`<div>${node.find('summary').text()}</div>`)('div')
      .text()
      .replace(/\s+/g, ' ')
      .trim();

    const itemTags = translateSec8kItems(`${rawTitle} ${summaryRaw}`);
    const ticker = companyInfo?.ticker ?? '';
    const companyOrIssuer = companyInfo?.name || cleanCompany;
    const title = itemTags
      ? `${ticker || companyOrIssuer} 申報 8-K（${itemTags}）`
      : `${ticker || companyOrIssuer} 申報 Form 8-K 重大訊息`;

    const link =
      node.find('link[href]').first().attr('href') ||
      'https://www.sec.gov/edgar/searchedgar/currentevents';
    const updatedRaw = node.find('updated').text().trim();
    const publishedAt = Date.parse(updatedRaw) || fetchedAt;
    const exchangeDateKey = getTimeZoneDateKey(publishedAt, 'America/New_York');

    notices.push({
      id: deterministicId(`SEC8K|${marketRegion}|${cik}|${link}`),
      exchangeCode: marketRegion,
      exchangeName: marketRegion === 'NYSE' ? '紐約證交所' : '那斯達克',
      marketRegion,
      noticeCategory: '8-K重訊',
      ticker,
      companyOrIssuer,
      title,
      detail: summaryRaw || cleanCompany,
      url: link,
      exchangeDateKey,
      localTimeLabel: formatLocalTimeLabel(publishedAt, 'America/New_York', 'ET'),
      publishedAt,
      fetchedAt,
    });
  });

  return notices;
}

export async function syncExchangeNotices(): Promise<ExchangeSyncApiResponse> {
  const fetchedAt = Date.now();
  const twTodayKey = getTimeZoneDateKey(fetchedAt, 'Asia/Taipei');
  const usTodayKey = getTimeZoneDateKey(fetchedAt, 'America/New_York');

  const [
    twseMaterial,
    tpexMaterial,
    twseNews,
    twsePunish,
    twseNotice,
    tpexRisk,
    nasdaqRss,
    nyseCsv,
    sec8k,
  ] = await Promise.all([
    fetchTwseMaterialNotices(fetchedAt).catch(() => [] as ExchangeNotice[]),
    fetchTpexMaterialNotices(fetchedAt).catch(() => [] as ExchangeNotice[]),
    fetchTwseMarketNews(fetchedAt).catch(() => [] as ExchangeNotice[]),
    fetchTwseRiskNotices('punish', fetchedAt).catch(() => [] as ExchangeNotice[]),
    fetchTwseRiskNotices('notice', fetchedAt).catch(() => [] as ExchangeNotice[]),
    fetchTpexRiskNotices(fetchedAt).catch(() => [] as ExchangeNotice[]),
    fetchNasdaqTraderRss(fetchedAt).catch(() => [] as ExchangeNotice[]),
    fetchNyseHaltsCsv(fetchedAt).catch(() => ({
      notices: [] as ExchangeNotice[],
      statusNote: null as string | null,
    })),
    fetchSec8kNotices(fetchedAt).catch(() => [] as ExchangeNotice[]),
  ]);

  let mopsFallback: ExchangeNotice[] = [];
  if (twseMaterial.length === 0 && tpexMaterial.length === 0) {
    mopsFallback = await fetchMopsHtmlFallback(fetchedAt).catch(() => [] as ExchangeNotice[]);
  }

  const rawTwNotices = [
    ...twseMaterial,
    ...tpexMaterial,
    ...twseNews,
    ...twsePunish,
    ...twseNotice,
    ...tpexRisk,
    ...mopsFallback,
  ];
  const twNotices = filterTaiwanNoticesToLatestDay(rawTwNotices, twTodayKey);

  const rawUsNotices = [...nasdaqRss, ...nyseCsv.notices, ...sec8k];
  const nyseNotices = filterToLatestDay(
    rawUsNotices.filter((n) => n.marketRegion === 'NYSE'),
    usTodayKey,
  );
  const nasdaqNotices = filterToLatestDay(
    rawUsNotices.filter((n) => n.marketRegion === 'NASDAQ'),
    usTodayKey,
  );

  const dedupMap = new Map<string, ExchangeNotice>();
  for (const notice of [...twNotices, ...nyseNotices, ...nasdaqNotices]) {
    if (!dedupMap.has(notice.id)) {
      dedupMap.set(notice.id, notice);
    }
  }

  const notices = Array.from(dedupMap.values()).sort(
    (a, b) => b.publishedAt - a.publishedAt,
  );

  const twFinal = notices.filter((n) => n.marketRegion === 'TW');
  const nyseFinal = notices.filter((n) => n.marketRegion === 'NYSE');
  const nasdaqFinal = notices.filter((n) => n.marketRegion === 'NASDAQ');

  const statuses: ExchangeSyncStatus[] = [
    {
      marketRegion: 'TW',
      label: '台灣 TWSE/TPEx',
      count: twFinal.length,
      tradingDateKey: twFinal[0]?.exchangeDateKey ?? twTodayKey,
      statusNote: twFinal.length === 0 ? '目前尚無當日台股公告資料' : null,
    },
    {
      marketRegion: 'NYSE',
      label: '紐約 NYSE',
      count: nyseFinal.length,
      tradingDateKey: nyseFinal[0]?.exchangeDateKey ?? usTodayKey,
      statusNote: nyseCsv.statusNote,
    },
    {
      marketRegion: 'NASDAQ',
      label: '那斯達克',
      count: nasdaqFinal.length,
      tradingDateKey: nasdaqFinal[0]?.exchangeDateKey ?? usTodayKey,
      statusNote: null,
    },
  ];

  return {
    notices,
    statuses,
    syncedAt: fetchedAt,
  };
}
