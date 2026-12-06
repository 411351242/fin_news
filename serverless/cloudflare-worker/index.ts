import {
  MOBILE_ARTICLE_HEADERS,
  extractArticleFromHtml,
  validateExternalHttpUrl,
} from '../../server/extractCore.ts';

interface WorkerEnv {
  ALLOWED_ORIGINS?: string;
}

function resolveCorsOrigin(request: Request, env?: WorkerEnv): string {
  const allowedRaw = env?.ALLOWED_ORIGINS?.trim();
  if (!allowedRaw) {
    return '*';
  }
  const allowList = allowedRaw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  const reqOrigin = request.headers.get('origin')?.trim() || '';
  if (reqOrigin && allowList.includes(reqOrigin)) {
    return reqOrigin;
  }
  return allowList[0] ?? '*';
}

function jsonResponse(
  status: number,
  body: unknown,
  corsOrigin: string,
  cacheControl = 'no-store',
): Response {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': corsOrigin,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': cacheControl,
  };
  if (corsOrigin !== '*') {
    headers.Vary = 'Origin';
  }
  return new Response(JSON.stringify(body), { status, headers });
}

async function fetchExternalHtmlSafely(
  rawUrl: string,
): Promise<{ response: Response; finalUrl: string }> {
  const signal = AbortSignal.timeout(15_000);
  let currentUrl = validateExternalHttpUrl(rawUrl).toString();

  for (let hop = 0; hop < 6; hop++) {
    const res = await fetch(currentUrl, {
      method: 'GET',
      headers: MOBILE_ARTICLE_HEADERS,
      redirect: 'manual',
      signal,
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) {
        return { response: res, finalUrl: currentUrl };
      }
      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = validateExternalHttpUrl(nextUrl).toString();
      continue;
    }

    return { response: res, finalUrl: currentUrl };
  }

  throw new Error('重新導向次數過多');
}

export default {
  async fetch(request: Request, env?: WorkerEnv): Promise<Response> {
    const corsOrigin = resolveCorsOrigin(request, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': corsOrigin,
          'Access-Control-Allow-Methods': 'GET, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
        },
      });
    }

    if (request.method !== 'GET') {
      return jsonResponse(405, { error: '僅支援 GET 請求' }, corsOrigin);
    }

    const reqUrl = new URL(request.url);
    const targetUrl = reqUrl.searchParams.get('url') || '';
    if (!targetUrl.trim()) {
      return jsonResponse(400, { error: '無效的網址' }, corsOrigin);
    }

    try {
      validateExternalHttpUrl(targetUrl);
    } catch (err) {
      return jsonResponse(
        400,
        { error: err instanceof Error ? err.message : '無效的網址' },
        corsOrigin,
      );
    }

    try {
      const { response, finalUrl } = await fetchExternalHtmlSafely(targetUrl);
      if (response.status === 401 || response.status === 403) {
        return jsonResponse(
          200,
          {
            fullText: null,
            imageUrl: null,
            error: '訂閱制或受限媒體，請開啟原文閱讀',
          },
          corsOrigin,
        );
      }
      if (!response.ok) {
        return jsonResponse(
          200,
          {
            fullText: null,
            imageUrl: null,
            error: `無法載入全文 (HTTP ${response.status})`,
          },
          corsOrigin,
        );
      }

      const html = await response.text();
      const extracted = extractArticleFromHtml(html, finalUrl);
      return jsonResponse(
        200,
        {
          fullText: extracted.fullText,
          imageUrl: extracted.imageUrl,
          ...(extracted.error ? { error: extracted.error } : {}),
        },
        corsOrigin,
        extracted.fullText ? 'public, max-age=300' : 'no-store',
      );
    } catch (err) {
      return jsonResponse(
        200,
        {
          fullText: null,
          imageUrl: null,
          error: err instanceof Error ? err.message : '無法載入全文',
        },
        corsOrigin,
      );
    }
  },
};
