# Forge Athletic — static site + booking API

A four-page site for a small-group strength gym, plus a zero-dependency Node API that actually stores trial bookings.

No frameworks. No CSS libraries. No `npm install` — there are no dependencies at all. The front end is hand-written HTML and CSS; the back end is `node:http` and the filesystem.

---

## Run it

```bash
node server/server.js
```

Then open **http://localhost:3000/**.

The server prints an admin token on boot. Use it at **http://localhost:3000/admin.html** to see submitted requests.

```bash
npm start          # same thing
npm run dev        # node --watch, restarts on save
ADMIN_TOKEN=my-secret PORT=8080 node server/server.js
```

Requires Node 18 or newer. Nothing else.

---

## Structure

```
sites/
├── index.html            portfolio hub
├── package.json          scripts only, zero dependencies
├── .env.example          PORT and ADMIN_TOKEN
├── .gitignore
├── .nojekyll             GitHub Pages: serve files as-is
├── data/                 trials.json is written here (git-ignored)
├── server/
│   └── server.js         the whole API, ~380 lines
└── gym/                  the static site
    ├── index.html        home
    ├── programs.html     four programmes, detail and pricing
    ├── schedule.html     weekly timetable
    ├── contact.html      booking form (posts to the API)
    ├── admin.html        trial requests, token-gated
    ├── README.md         case study and design rationale
    └── assets/
        ├── style.css     one stylesheet, custom properties
        ├── app.js        menu, progress bar, reveal, form, admin
        ├── logo.svg      the mark
        └── favicon.svg
```

---

## API

All responses are JSON. `POST /api/trials` is public and rate-limited; everything else needs the admin token.

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| `GET` | `/api/health` | — | Liveness probe |
| `POST` | `/api/trials` | — | Create a trial request. Returns `201 { id, createdAt }` |
| `GET` | `/api/trials` | `x-admin-token` | List all requests, newest first |
| `PATCH` | `/api/trials/:id` | `x-admin-token` | Set `status` to `contacted` or `new` |

**Validation** runs on the server, not just in the browser. A bad payload returns `422` with a per-field map, and the form paints those errors onto the right inputs:

```json
{
  "error": "validation failed",
  "errors": {
    "email": "That email doesn't look right.",
    "consent": "We need permission to contact you."
  }
}
```

**Rate limiting** is five submissions per IP per ten minutes, in memory. Over the limit returns `429` with `Retry-After`.

**Spam** is handled with a honeypot field (`#website`), visually hidden and `tabindex="-1"`. If it's filled, the API returns a normal `201` and silently discards — bots get the success they expect, and nothing lands in the list.

**Storage** is `data/trials.json`, written atomically (temp file, then `rename`) behind a promise chain so concurrent requests can't interleave. It is deliberately simple: this is a five-person gym with a few bookings a day, not a system that needs Postgres. Swapping in SQLite or Postgres means replacing `readAll` and `writeAll` — nothing else changes.

**Security notes, honestly stated:**

- The admin token is compared with `timingSafeEqual`, and it's held in `sessionStorage` on the client, never in a cookie.
- There is no CSRF protection. The API is same-origin and the only state-changing public route is the booking form, so the exposure is a spam vector, not a data leak. Adding a token or `Origin` check is a five-line change if you need it.
- IPs and user agents are stored for abuse triage. If you deploy this for real, that's personal data — say so in your privacy notice and prune it.

---

## Design

The direction is **sharp modern**: near-black surfaces, one acid accent (`#d9ff3d`), a visible hairline grid, no shadows, no gradients, no rounded corners except 8px on small chips.

**Type** does most of the work. Three families, each with one job:

- **Space Grotesk** — display and headings, tight tracking (`-0.05em`), uppercase, `0.86` line-height so lines nearly touch.
- **Inter** — body copy, where legibility beats character.
- **JetBrains Mono** — every label, number and piece of metadata, uppercase and letter-spaced at `0.14em`. This split is what makes the page read as technical rather than generic.

**The logo** is a forged "F": two horizontal bars with diagonal cuts through them, sitting inside a hairline square. Drawn as a single SVG path, so it scales to a favicon and to a hero without a second file. `assets/logo.svg` is the standalone version; the nav inlines the same path so it inherits `currentColor` and needs no extra request.

### Theme

The site ships **light by default** with a dark theme behind a toggle in the nav (the sun icon, right of the links). The choice persists in `localStorage` and is applied by a 3-line inline script in `<head>` so there's no flash of the wrong theme on load.

Everything colour-related is a token. `:root` holds the light palette; `[data-theme="dark"]` overrides the same names. That's why the toggle is a one-attribute change rather than a second stylesheet.

Two details worth knowing if you extend it:

- **Acid is two tokens, not one.** `--acid` is the *text* accent (dark olive in light mode, because `#d9ff3d` on white fails contrast badly). `--accent-fill` is the bright fill used for the marquee, buttons and flags, always paired with `--accent-ink` for the text on top of it.
- **Photographic blocks stay dark in both themes.** The hero, interior bands and CTA keep their dark scrims and light text via `--on-media`. Dark images on a light page is a deliberate editorial choice — inverting them to washed-out light boxes would look worse and read worse.

Full rationale — layout decisions, the L1/L2 split, accessibility audit, performance numbers — is in [`gym/README.md`](gym/README.md).

---

## Deploying

The static site and the API deploy differently, because they're different things.

**Static only (GitHub Pages).** Push the repo, then Settings → Pages → deploy from `main` / root. The hub lands at `https://<user>.github.io/<repo>/` and the gym at `/gym/`. The booking form will fail gracefully — it shows "could not reach the booking service" and gives the phone number, which is the correct behaviour for a static host.

**Full stack (needs a Node host).** Render, Railway, Fly.io, or any VPS:

1. Build command: none. Start command: `node server/server.js`.
2. Set `ADMIN_TOKEN` to a long random string. Set `PORT` only if the host requires it — most inject it.
3. On Render and Railway the filesystem is ephemeral: `data/trials.json` is lost on redeploy. For anything real, mount a volume at `/data` and change `DATA_DIR`, or move to Postgres.

**A note on the split:** GitHub Pages cannot run this backend. If you want one URL that does both, host the whole thing on Render and point the Pages site's form at it via an absolute URL — but then you need CORS, which this server doesn't send. Simplest honest answer: Pages for the portfolio, Render for the live demo, and link the demo from the hub.

---

## Accessibility

- Skip link on every page; visible focus states in the accent colour.
- `aria-current="page"` on the active nav item, `aria-expanded` on the menu button.
- Form errors are text, not colour alone, and are attached to their field. The confirmation uses `role="status"`, failures use `role="alert"`.
- The timetable is a real `<table>` with `scope` attributes, and becomes stacked day cards under 680px instead of scrolling sideways.
- Body text contrast ≈ 17:1, muted text ≈ 6.4:1.
- `prefers-reduced-motion` disables the marquee, the reveal and the progress bar transition.

---

## Image credits

Photography hotlinked from [Unsplash](https://unsplash.com) under the Unsplash License: Anastase Maragos, Benjamin Brunner, Rodrigo Rodrigues, Eduardo Cano Photo Co., John Arano, Mirko Meister, Tyler Raye, Salman Sidheek, Ambitious Studio (Rick Barrett), Redd Francisco, Jason Grant, Victor Freitas, Mohamed Fareed.

Hotlinking is fine for a portfolio. For a real build, download into `assets/img/`, convert to WebP, and serve `srcset`.

---

## Licence

Code: MIT. Copy: written for these builds. The business, address, phone number and testimonials are fictional.
