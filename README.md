# Pokemon-Card-Scanner
Free workaround for Collectr Pro scans

A simple Pokemon card scanner. Take a photo of a card, OCR reads the name and number, and the Pokémon TCG API returns the card, set and market price. It's an installable PWA that works on mobile.

## Run locally
```bash
cd web && python3 -m http.server 8000
```
Open http://localhost:8000. Camera capture on a phone needs HTTPS, so use a deployed URL there.

## Deploy
Static site, no build step. The app lives in `web/`. Netlify uses `netlify.toml` (base `web`); GitHub Pages uses the included workflow.
