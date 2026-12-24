const SERPAPI_ENDPOINT = "https://serpapi.com/search.json";
const JINA_READER_BASE = "https://r.jina.ai/";
const REQUEST_TIMEOUT_MS = 8000;
const MAX_PAGE_CHARS = 5000;
const MAX_READABLE_PAGES = 2;

/**
 * Fetches top Google organic results from SerpAPI for a search query.
 */
async function findlinks(query) {
  if (typeof query !== "string" || !query.trim()) {
    throw new Error("Search query must be a non-empty string.");
  }

  const serpapiKey = process.env.SERPAPI_KEY || process.env.SERPAPI_API_KEY;
  if (!serpapiKey) {
    throw new Error("Missing SERPAPI_KEY (or SERPAPI_API_KEY) in environment.");
  }

  const searchUrl = new URL(SERPAPI_ENDPOINT);
  searchUrl.searchParams.set("engine", "google");
  searchUrl.searchParams.set("q", query.trim());
  searchUrl.searchParams.set("num", "5");
  searchUrl.searchParams.set("api_key", serpapiKey);

  const response = await fetch(searchUrl, {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`SerpAPI request failed with status ${response.status}.`);
  }

  const data = await response.json();
  if (data.error) {
    throw new Error(`SerpAPI error: ${data.error}`);
  }

  return (data.organic_results ?? [])
    .filter((result) => Boolean(result.link))
    .map((result) => ({
      title: result.title ?? "",
      url: result.link,
      snippet: result.snippet ?? "",
    }));
}

/**
 * Searches Google via SerpAPI and extracts readable markdown for up to 2 pages using Jina Reader.
 */
export const read_webpages = async (query) => {
  const results = await findlinks(query);
  const pages = [];

  const headers = {
    "X-Respond-With": "markdown",
  };
  if (process.env.JINA_API_KEY) {
    headers.Authorization = `Bearer ${process.env.JINA_API_KEY}`;
  }

  for (const item of results) {
    if (pages.length >= MAX_READABLE_PAGES) break;

    try {
      const response = await fetch(`${JINA_READER_BASE}${item.url}`, {
        headers,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (!response.ok) continue;

      const text = await response.text();
      if (!text.trim()) continue;

      pages.push({
        title: item.title,
        url: item.url,
        content: text.slice(0, MAX_PAGE_CHARS),
      });
    } catch {
      // Skip blocked or timed-out pages and fall back to the next SerpAPI URL.
      continue;
    }
  }

  if (pages.length === 0) {
    return results.slice(0, 3).map((item) => ({
      title: item.title,
      url: item.url,
      content: item.snippet,
      source: "serpapi_snippet_fallback",
    }));
  }

  return pages;
};
