# Signet

A single-user bookmark manager. SvelteKit + Svelte 5, SQLite, word-passphrase login, scraped page thumbnails, tags and lists.

## Run it

```sh
npm install
npm run dev
```

First visit goes to `/setup`, where you choose a passphrase of four or more words. Only a scrypt hash is stored — there is no recovery, so write the words down.

For a production build:

```sh
npm run build
ORIGIN=https://signet.example.com PORT=3001 node build
```

`ORIGIN` matters: adapter-node assumes `https` for the request origin, so on plain HTTP (local testing) you must set `ORIGIN=http://localhost:3001` or every form POST is rejected as cross-site.

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `DATA_DIR` | `./data` | SQLite database (bookmarks, thumbnails, sessions) |
| `PORT` | `3001` | HTTP port for `node build` |
| `ORIGIN` | derived from request | Public origin, used for CSRF checks |
| `BODY_SIZE_LIMIT` | `512K` | adapter-node request body cap — set to `6M` to allow 5 MB image uploads |

## How it works

- **Auth** — passphrase hash + salt in the `settings` table; login creates a random session token whose sha256 is stored in `sessions`. The cookie is `httpOnly`, `SameSite=Lax`, 30 days. Everything except `/login` and `/setup` requires a session.
- **Previews** — on save, the page is fetched server-side (8 s timeout, 2 MB cap, HTML only) and `og:image` / `twitter:image` / `image_src` / the first reasonably sized `<img>` is extracted. The image is downloaded (8 MB cap), shrunk to at most 1024 px per side, re-encoded as WebP or JPEG — whichever is smaller — and stored **in the database as base64** (`image_data` / `image_mime` / `image_hash`). It is served back from an authenticated `/thumbs/[id]?v=<hash>` route, so pages stay small and the browser can cache each image. Pages without a usable image get a generated domain-coloured placeholder. In the edit panel you can pick or paste (Ctrl+V) an image to replace the preview; it goes through the same pipeline, and the edit panel closes once the save succeeds.
- **SSRF guard** — outbound fetches validate the scheme, resolve the hostname, reject loopback/private/link-local/CGNAT ranges, and re-validate every redirect hop. No request is made to a private address.
- **Lists** — every bookmark belongs to exactly one list. Deleting a list moves its bookmarks to `Default`; merging moves them and drops the source. `Default` cannot be renamed, merged or deleted. An `Archive` list is created at startup if missing; each card's `⋯` menu can send a bookmark to it (or open the edit panel).
- **Search** — whitespace-separated words are AND-ed across title, description and URL, plus an optional tag filter. Newest first, 30 per page with a "Load more" link.

## Notes

- The UI is light-themed (zinc surfaces with an indigo accent); colours are literal Tailwind utilities in the components, with the page base set in `src/app.css`.
- SvelteKit 3 removed `$lib`; imports use `#lib/*`, declared in `package.json` `imports` (with a matching `paths` entry in `tsconfig.json` so imports stay extensionless).
- SvelteKit 3 has no `svelte.config.js`; adapter and preprocessor are configured in `vite.config.ts`.
- Tests: `npm test` (URL/SSRF rules, meta extraction, passphrase hashing, tag parsing). Types: `npm run check`.
