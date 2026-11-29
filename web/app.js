const $ = id => document.getElementById(id);
const API = 'https://api.pokemontcg.io/v2/cards';
const PROXY = '/.netlify/functions/cards';

function setStatus(t){ $('status').textContent = t; }

async function search(name, number){
  let q = `name:"${name.replace(/"/g,'')}*"`;
  if (number) q += ` number:${number}`;
  const qs = `q=${encodeURIComponent(q)}&pageSize=12`;
  // Prefer the serverless proxy (holds the API key, retries upstream, caches).
  // If it is not available (local dev, not deployed), fall back to the public API directly.
  let useProxy = true;
  // api.pokemontcg.io intermittently returns 500/502/503/504, so retry with backoff.
  const MAX = 6;
  let lastErr = '';
  for (let i = 1; i <= MAX; i++) {
    setStatus(i === 1 ? 'Searching…' : `Card database is busy, retrying (${i}/${MAX})…`);
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 20000);
      const r = await fetch(`${useProxy ? PROXY : API}?${qs}`, { signal: ctl.signal });
      clearTimeout(timer);
      if (useProxy && (r.status === 404 || r.status === 405)) { useProxy = false; i--; continue; }
      if (r.ok) {
        const { data } = await r.json();
        render(data);
        return setStatus(data.length ? `${data.length} result(s)` : 'No matches. Check the spelling or edit the name.');
      }
      lastErr = String(r.status);
      if (r.status < 500 && r.status !== 429) break; // client error: retrying won't help
    } catch (e) { lastErr = e.name === 'AbortError' ? 'timeout' : e.message; }
    await new Promise(res => setTimeout(res, 600 * i));
  }
  setStatus(`The Pokémon TCG card database is not responding (${lastErr}). It is an outage on their side, not your photo. Tap Search to try again.`);
}

function esc(s){ return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }

function render(cards){
  $('results').innerHTML = cards.map(c => {
    const p = c.tcgplayer?.prices || {};
    const k = Object.keys(p)[0];
    const price = k && p[k].market ? `$${p[k].market.toFixed(2)} (${esc(k)})` : 'n/a';
    return `<div class="card"><img src="${esc(c.images.small)}" alt="">
      <div><h3>${esc(c.name)}</h3>
      <p>${esc(c.set.name)} · #${esc(c.number)}/${esc(c.set.printedTotal)}</p>
      <p>${esc(c.rarity)}</p><p>Market: ${price}</p></div></div>`;
  }).join('');
}

// Pull a likely card name (first alphabetic line) and collector number (e.g. 025/165) from OCR text
function parseOcr(text){
  const num = (text.match(/\b(\d{1,3})\s*\/\s*\d{2,3}\b/) || [])[1];
  const lines = text.split('\n').map(l => l.replace(/[^A-Za-zéÉ'’.\- ]/g,'').trim()).filter(l => l.length > 2);
  const skip = /^(basic|stage|hp|trainer|pokemon|pokémon|energy)/i;
  const name = (lines.find(l => !skip.test(l)) || '').replace(/\b(ex|gx|vmax|vstar|v)\b/ig,'').trim();
  return { name, number: num ? String(parseInt(num,10)) : '' };
}

$('cam').addEventListener('change', async e => {
  const file = e.target.files[0]; if (!file) return;
  $('preview').src = URL.createObjectURL(file); $('preview').style.display = 'block';
  setStatus('Reading card text…');
  try {
    const { data } = await Tesseract.recognize(file, 'eng');
    const { name, number } = parseOcr(data.text);
    $('q').value = name;
    if (!name) return setStatus('Could not read a name. Type it manually.');
    search(name, number);
  } catch (err) { setStatus('OCR failed: ' + err.message); }
});

$('go').addEventListener('click', () => { const v = $('q').value.trim(); if (v) search(v); });
$('q').addEventListener('keydown', e => { if (e.key === 'Enter') $('go').click(); });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
