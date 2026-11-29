// Serverless proxy for the Pokémon TCG API.
// - Keeps the API key (POKEMONTCG_API_KEY env var on Netlify) out of the browser.
// - Retries the upstream's intermittent 5xx errors.
// - Sends cache headers so repeat searches are served fast by Netlify's CDN.
const UPSTREAM = 'https://api.pokemontcg.io/v2/cards';
const FIELDS = 'id,name,number,rarity,images,set,tcgplayer';

const sleep = ms => new Promise(r => setTimeout(r, ms));

exports.handler = async event => {
  const params = event.queryStringParameters || {};
  const q = (params.q || '').slice(0, 200);
  if (!q) return json(400, { error: 'Missing q parameter' });

  const pageSize = Math.min(parseInt(params.pageSize, 10) || 12, 24);
  const url = `${UPSTREAM}?q=${encodeURIComponent(q)}&pageSize=${pageSize}&select=${FIELDS}`;
  const headers = process.env.POKEMONTCG_API_KEY ? { 'X-Api-Key': process.env.POKEMONTCG_API_KEY } : {};

  let status = 502;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 7000);
      const r = await fetch(url, { headers, signal: ctl.signal });
      clearTimeout(timer);
      status = r.status;
      if (r.ok) {
        return {
          statusCode: 200,
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'public, max-age=300, s-maxage=3600',
          },
          body: await r.text(),
        };
      }
      if (r.status < 500 && r.status !== 429) return json(r.status, { error: `Upstream returned ${r.status}` });
    } catch (e) {
      status = e.name === 'AbortError' ? 504 : 502;
    }
    await sleep(300 * attempt);
  }
  return json(status >= 500 ? status : 502, { error: 'Pokémon TCG API is not responding' });
};

function json(statusCode, body) {
  return { statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}
