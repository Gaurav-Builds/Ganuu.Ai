export async function webSearch(query: string): Promise<string> {
  const trimmed = query.trim();
  if (!trimmed) return 'Empty search query.';

  const snippets: string[] = [];

  // 1. DuckDuckGo Instant Answer API
  try {
    const ddgRes = await fetch(
      `https://api.duckduckgo.com/?q=${encodeURIComponent(trimmed)}&format=json&no_html=1&skip_disambig=1`,
      { signal: AbortSignal.timeout(7000) }
    );
    if (ddgRes.ok) {
      const data = (await ddgRes.json()) as {
        AbstractText?: string;
        AbstractURL?: string;
        Answer?: string;
        Heading?: string;
        RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>;
      };
      if (data.Answer) snippets.push(`Direct Answer: ${data.Answer}`);
      if (data.AbstractText) {
        snippets.push(
          `${data.Heading || trimmed}: ${data.AbstractText} (${data.AbstractURL || ''})`
        );
      }
      if (Array.isArray(data.RelatedTopics)) {
        for (const topic of data.RelatedTopics.slice(0, 4)) {
          if (topic.Text) {
            snippets.push(`- ${topic.Text} ${topic.FirstURL ? `(${topic.FirstURL})` : ''}`);
          }
        }
      }
    }
  } catch {
    // Continue to next source
  }

  // 2. Wikipedia open search + summary
  try {
    const wikiRes = await fetch(
      `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(trimmed)}&limit=3&format=json`,
      { signal: AbortSignal.timeout(7000) }
    );
    if (wikiRes.ok) {
      const data = (await wikiRes.json()) as [string, string[], string[], string[]];
      const titles = data[1] || [];
      const urls = data[3] || [];
      if (titles.length > 0) {
        const sumRes = await fetch(
          `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(titles[0])}`,
          { signal: AbortSignal.timeout(6000) }
        );
        if (sumRes.ok) {
          const sum = (await sumRes.json()) as { title?: string; extract?: string };
          if (sum.extract) {
            snippets.push(
              `Wikipedia (${sum.title || titles[0]}): ${sum.extract.slice(0, 650)} (${urls[0] || ''})`
            );
          }
        }
      }
    }
  } catch {
    // Ignore
  }

  // 3. DuckDuckGo Lite HTML results fallback for fresh/news queries
  if (snippets.length < 2) {
    try {
      const htmlRes = await fetch(
        `https://html.duckduckgo.com/html/?q=${encodeURIComponent(trimmed)}`,
        {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0 Safari/537.36',
          },
          signal: AbortSignal.timeout(8000),
        }
      );
      if (htmlRes.ok) {
        const html = await htmlRes.text();
        const matches = [...html.matchAll(/class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi)];
        for (const m of matches.slice(0, 5)) {
          const clean = m[1]
            .replace(/<[^>]+>/g, '')
            .replace(/&amp;/g, '&')
            .replace(/&quot;/g, '"')
            .replace(/&#x27;/g, "'")
            .replace(/\s+/g, ' ')
            .trim();
          if (clean) snippets.push(`Web Result: ${clean}`);
        }
      }
    } catch {
      // Ignore
    }
  }

  if (snippets.length === 0) {
    return `No live web results could be retrieved for "${trimmed}". Check internet connectivity.`;
  }
  return snippets.join('\n\n').slice(0, 3500);
}

export async function getWeather(city: string): Promise<string> {
  const target = city.trim() || 'New Delhi';
  try {
    const res = await fetch(
      `https://wttr.in/${encodeURIComponent(target)}?format=j1`,
      {
        headers: { 'User-Agent': 'GanuuAI/1.0' },
        signal: AbortSignal.timeout(8000),
      }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as {
      current_condition?: Array<{
        temp_C?: string;
        FeelsLikeC?: string;
        humidity?: string;
        windspeedKmph?: string;
        weatherDesc?: Array<{ value?: string }>;
      }>;
      nearest_area?: Array<{
        areaName?: Array<{ value?: string }>;
        country?: Array<{ value?: string }>;
      }>;
    };
    const cur = data.current_condition?.[0];
    const area = data.nearest_area?.[0];
    if (!cur) throw new Error('Missing condition data');
    const loc = `${area?.areaName?.[0]?.value || target}${area?.country?.[0]?.value ? `, ${area.country[0].value}` : ''}`;
    const desc = cur.weatherDesc?.[0]?.value || 'Clear';
    return `Weather in ${loc}: ${desc}, ${cur.temp_C}°C (feels like ${cur.FeelsLikeC}°C), humidity ${cur.humidity}%, wind ${cur.windspeedKmph} km/h.`;
  } catch (err) {
    return `Unable to fetch weather for ${target}: ${err instanceof Error ? err.message : String(err)}`;
  }
}

export async function fetchWebpageSummary(url: string): Promise<string> {
  const normalized = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  try {
    const res = await fetch(normalized, {
      headers: { 'User-Agent': 'GanuuAI/1.0' },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return `Failed to fetch ${normalized}: HTTP ${res.status}`;
    const html = await res.text();
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : normalized;
    const text = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 2800);
    return `Page: ${title}\nContent excerpt: ${text}`;
  } catch (err) {
    return `Failed to fetch ${normalized}: ${err instanceof Error ? err.message : String(err)}`;
  }
}
