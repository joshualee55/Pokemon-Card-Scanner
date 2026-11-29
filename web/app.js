const $ = id => document.getElementById(id);
const API = 'https://api.pokemontcg.io/v2/cards';
const PROXY = '/.netlify/functions/cards';
const STORE_KEY = 'cardscan.portfolio.v1';

function setStatus(t){ $('status').textContent = t; }
function esc(s){ return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
const money = n => n == null ? 'n/a' : '$' + n.toFixed(2);

/* ---------- Portfolio storage (on this device, localStorage) ---------- */
let portfolio = {};
try { portfolio = JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch { portfolio = {}; }
function savePortfolio(){
  try { localStorage.setItem(STORE_KEY, JSON.stringify(portfolio)); }
  catch { setStatus('Could not save: browser storage is unavailable or full.'); }
  updateBadge();
}
const countCards = () => Object.values(portfolio).reduce((n, c) => n + c.qty, 0);
function updateBadge(){ $('tabPortfolio').textContent = `Portfolio (${countCards()})`; }

/* ---------- Card data helpers ---------- */
function priceOf(c){
  const p = c.tcgplayer?.prices || {};
  const k = Object.keys(p).find(v => p[v]?.market != null) || Object.keys(p)[0];
  return { variant: k || '', price: k && p[k].market != null ? p[k].market : null };
}

let lastResults = {};

/* ---------- Lookup (proxy first, public API as fallback, with retries) ---------- */
async function fetchCards(q, pageSize = 12, onRetry = () => {}){
  const qs = `q=${encodeURIComponent(q)}&pageSize=${pageSize}`;
  let useProxy = true;
  const MAX = 6;
  let lastErr = '';
  for (let i = 1; i <= MAX; i++) {
    if (i > 1) onRetry(i, MAX);
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 20000);
      const r = await fetch(`${useProxy ? PROXY : API}?${qs}`, { signal: ctl.signal });
      clearTimeout(timer);
      if (useProxy && (r.status === 404 || r.status === 405)) { useProxy = false; i--; continue; }
      if (r.ok) return (await r.json()).data;
      lastErr = String(r.status);
      if (r.status < 500 && r.status !== 429) break;
    } catch (e) { lastErr = e.name === 'AbortError' ? 'timeout' : e.message; }
    await new Promise(res => setTimeout(res, 600 * i));
  }
  throw new Error(lastErr);
}

const DOWN_MSG = e => `The Pokémon TCG card database is not responding (${e.message}). Tap Search to try again.`;

async function search(name, number){
  let q = `name:"${name.replace(/"/g,'')}*"`;
  if (number) q += ` number:${number}`;
  setStatus('Searching…');
  try {
    const data = await fetchCards(q, 12, (i, m) => setStatus(`Card database is busy, retrying (${i}/${m})…`));
    lastResults = Object.fromEntries(data.map(c => [c.id, c]));
    renderResults(data);
    setStatus(data.length ? `${data.length} result(s)` : 'No matches. Check the spelling or edit the name.');
  } catch (e) { setStatus(DOWN_MSG(e)); }
}

function addBtn(id){
  const n = portfolio[id]?.qty || 0;
  return `<button class="add" data-add="${esc(id)}">${n ? `✓ In portfolio ×${n} · add another` : '＋ Add to portfolio'}</button>`;
}

function renderResults(cards){
  $('results').innerHTML = cards.map(c => {
    const { variant, price } = priceOf(c);
    return `<div class="card"><img src="${esc(c.images.small)}" alt="">
      <div class="info"><h3>${esc(c.name)}</h3>
      <p>${esc(c.set.name)} · #${esc(c.number)}/${esc(c.set.printedTotal)}</p>
      <p>${esc(c.rarity)}</p><p>Market: ${money(price)}${variant ? ` (${esc(variant)})` : ''}</p>
      ${addBtn(c.id)}</div></div>`;
  }).join('');
}

/* ---------- Portfolio view ---------- */
function renderPortfolio(){
  const items = Object.values(portfolio).sort((a, b) => b.added - a.added);
  const total = items.reduce((s, c) => s + (c.price || 0) * c.qty, 0);
  $('pSummary').innerHTML = items.length
    ? `<strong>${countCards()}</strong> cards · <strong>${items.length}</strong> unique · Est. value <strong>${money(total)}</strong>`
    : 'Your portfolio is empty. Scan or search a card and tap “Add to portfolio”.';
  $('pTools').style.display = items.length ? 'flex' : 'none';
  $('pList').innerHTML = items.map(c => `
    <div class="card"><img src="${esc(c.img)}" alt="">
      <div class="info"><h3>${esc(c.name)}</h3>
      <p>${esc(c.set)} · #${esc(c.number)}</p>
      <p>${money(c.price)} each${c.variant ? ` (${esc(c.variant)})` : ''} · <strong>${money((c.price || 0) * c.qty)}</strong></p>
      <div class="qty">
        <button data-dec="${esc(c.id)}" aria-label="Decrease">−</button>
        <span>${c.qty}</span>
        <button data-inc="${esc(c.id)}" aria-label="Increase">＋</button>
        <button class="rm" data-rm="${esc(c.id)}">Remove</button>
      </div></div></div>`).join('');
}

function showTab(name){
  const p = name === 'portfolio';
  $('scanView').hidden = p; $('portfolioView').hidden = !p;
  $('tabScan').classList.toggle('on', !p); $('tabPortfolio').classList.toggle('on', p);
  if (p) renderPortfolio();
}
$('tabScan').addEventListener('click', () => showTab('scan'));
$('tabPortfolio').addEventListener('click', () => showTab('portfolio'));

$('results').addEventListener('click', e => {
  const id = e.target.dataset.add; if (!id) return;
  const c = lastResults[id]; if (!c) return;
  const { variant, price } = priceOf(c);
  const cur = portfolio[id];
  portfolio[id] = cur
    ? { ...cur, qty: cur.qty + 1, price, variant }
    : { id, name: c.name, set: c.set.name, number: c.number, rarity: c.rarity || '', img: c.images.small, price, variant, qty: 1, added: Date.now() };
  savePortfolio();
  e.target.outerHTML = addBtn(id);
  setStatus(`Added ${c.name} to your portfolio.`);
});

$('pList').addEventListener('click', e => {
  const d = e.target.dataset;
  if (d.inc) portfolio[d.inc].qty++;
  else if (d.dec) { if (--portfolio[d.dec].qty <= 0) delete portfolio[d.dec]; }
  else if (d.rm) { if (confirm('Remove this card from your portfolio?')) delete portfolio[d.rm]; else return; }
  else return;
  savePortfolio(); renderPortfolio();
});

$('pRefresh').addEventListener('click', async () => {
  const ids = Object.keys(portfolio);
  if (!ids.length) return;
  $('pStatus').textContent = 'Refreshing prices…';
  try {
    for (let i = 0; i < ids.length; i += 15) {
      const chunk = ids.slice(i, i + 15);
      const data = await fetchCards(chunk.map(id => `id:${id}`).join(' OR '), 24);
      for (const c of data) if (portfolio[c.id]) {
        const { variant, price } = priceOf(c);
        Object.assign(portfolio[c.id], { price, variant });
      }
    }
    savePortfolio(); renderPortfolio();
    $('pStatus').textContent = 'Prices updated.';
  } catch (e) { $('pStatus').textContent = DOWN_MSG(e).replace(' Tap Search to try again.', ' Try again shortly.'); }
});

$('pExport').addEventListener('click', () => {
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['Name','Set','Number','Rarity','Variant','Quantity','Price','Total']].concat(
    Object.values(portfolio).map(c => [c.name, c.set, c.number, c.rarity, c.variant, c.qty, c.price ?? '', ((c.price || 0) * c.qty).toFixed(2)]));
  const blob = new Blob([rows.map(r => r.map(q).join(',')).join('\n')], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'pokemon-portfolio.csv';
  document.body.appendChild(a); a.click(); a.remove();
});

/* ---------- OCR ---------- */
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

updateBadge();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
