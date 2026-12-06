import type { IncomingMessage, ServerResponse } from 'node:http';
import { fetchFullArticle } from '../../server/scraper.ts';
import { assertSafeExternalUrl } from '../../server/ssrf.ts';

interface ServerlessRequest extends IncomingMessage {
  query?: Record<string, string | string[] | undefined>;
}

interface ServerlessResponse extends ServerResponse {
  status?: (code: number) => ServerlessResponse;
  json?: (body: unknown) => void;
}

function resolveCorsOrigin(req: IncomingMessage): string {
  const allowedRaw = process.env.ALLOWED_ORIGINS?.trim();
  if (!allowedRaw) {
    return '*';
  }
  const allowList = allowedRaw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  const reqOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (reqOrigin && allowList.includes(reqOrigin)) {
    return reqOrigin;
  }
  return allowList[0] ?? '*';
}

function sendJson(
  res: ServerlessResponse,
  statusCode: number,
  payload: unknown,
  corsOrigin: string,
  cacheControl = 'no-store',
): void {
  res.setHeader('Access-Control-Allow-Origin', corsOrigin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', cacheControl);
  if (corsOrigin !== '*') {
    res.setHeader('Vary', 'Origin');
  }

  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function extractUrlParam(req: ServerlessRequest): string {
  if (req.query && typeof req.query.url === 'string') {
    return req.query.url;
  }
  if (req.query && Array.isArray(req.query.url) && typeof req.query.url[0] === 'string') {
    return req.query.url[0];
  }
  try {
    const parsed = new URL(req.url || '/', 'http://localhost');
    return parsed.searchParams.get('url') || '';
  } catch {
    return '';
  }
}

export default async function handler(
  req: ServerlessRequest,
  res: ServerlessResponse,
): Promise<void> {
  const corsOrigin = resolveCorsOrigin(req);

  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', corsOrigin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== 'GET') {
    sendJson(res, 405, { error: '僅支援 GET 請求' }, corsOrigin);
    return;
  }

  const rawUrl = extractUrlParam(req);
  if (!rawUrl.trim()) {
    sendJson(res, 400, { error: '無效的網址' }, corsOrigin);
    return;
  }

  try {
    await assertSafeExternalUrl(rawUrl);
  } catch (err) {
    sendJson(
      res,
      400,
      { error: err instanceof Error ? err.message : '無效的網址' },
      corsOrigin,
    );
    return;
  }

  try {
    const extracted = await fetchFullArticle(rawUrl);
    sendJson(
      res,
      200,
      {
        fullText: extracted.fullText,
        imageUrl: extracted.imageUrl,
        ...(extracted.error ? { error: extracted.error } : {}),
      },
      corsOrigin,
      extracted.fullText ? 'public, s-maxage=300, max-age=300' : 'no-store',
    );
  } catch (err) {
    sendJson(
      res,
      200,
      {
        fullText: null,
        imageUrl: null,
        error: err instanceof Error ? err.message : '無法載入全文',
      },
      corsOrigin,
    );
  }
}
