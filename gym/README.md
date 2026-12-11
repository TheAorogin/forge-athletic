# Forge Athletic — build 01

A four-page static site for a fictional small-group strength gym in Lekki Phase 1, Lagos.

**Tier:** L1 brochure site, plus one L2 feature (a booking form with a working API behind it).
**Stack:** HTML5, hand-written CSS, vanilla JS front end. Node 18+ back end with zero dependencies — `node:http` and the filesystem, nothing from npm.

---

## The brief

A gym owner needs a site that does one job: get someone to book a free trial. They are not selling online, they don't have a blog, and they will never edit the code themselves. So the site has to be short, fast, and finish on a form.

Everything in it serves that: the copy argues for the trial rather than describing the gym, the timetable exists so a visitor can picture a specific session, and every page ends on the same call to action.

---

## Page inventory

| Page | Job | Tier |
|------|-----|------|
| `index.html` | Convince. Hero, the argument, three programmes, gallery, coaches, proof, closing CTA. | L1 |
| `programs.html` | Detail. Four programmes, each with duration, frequency, class size and price. | L1 |
| `schedule.html` | Logistics. Weekly timetable, six days, five time slots. | L1 |
| `contact.html` | Convert. Booking form with validation, opening hours, address. | L2 |
| `admin.html` | Operate. Token-gated list of trial requests, mark as contacted. | L2 |

---

## Design direction: sharp modern

Chosen over three alternatives (clinical calm, editorial, warm & human). Sharp modern suits a gym because the category is already loud — the differentiator is restraint, not more noise.

**The rules I set and then followed:**

- **No shadows, no gradients, no rounded corners** except 8px on the small UI chips. Depth comes from hairlines, not blur.
- **One accent colour, used sparingly.** Acid `#d9ff3d` appears on the nav underline, the card index numbers, the form focus ring, and buttons. Nothing else.
- **The grid is visible.** Section dividers, the vertical rules on `.wrap`, and the bordered cells in the programme and gallery grids are all one-pixel `#26262a`. The structure is the decoration.
- **Type does the work.** Display type is `clamp()`-scaled, tight (`-0.045em`), uppercase, at `0.86` line-height so lines nearly touch. That single decision carries most of the "designed" feeling.
- **Photography is duotoned, not just desaturated.** `.duo` desaturates the image, then lays an acid fill over it with `mix-blend-mode: color` at 42% — luminance comes from the photo, hue from the brand. It's the single biggest reason the page doesn't look like a stock template. Hover restores full colour on gallery and coach images.

**Three pieces of interaction carry the "not a template" feeling:**

- **Programme tabs** — four programmes in one panel instead of four pages, with `role="tablist"`, `aria-selected`, arrow-key navigation, and panels toggled with `hidden` so the markup stays honest without JS.
- **Collage gallery with a lightbox** — five frames on a 12-column grid, each rotated a degree or two and offset vertically, so the block reads as pinned photographs rather than a contact sheet. Click any frame to enlarge; the lightbox handles `Escape`, arrow keys, focus restore, and scroll lock.
- **Subnav** — a 58px bar that slides down once you pass the hero, so the booking CTA is never more than a thumb away. It's a `transform`, not a `display` toggle, so it animates on the compositor.

**Type system:** two families only — Helvetica/Arial system stack for everything readable, a monospace stack for labels, numbers and metadata. That split is what makes the page read as technical rather than generic: every small label is mono, uppercase, and letter-spaced at `0.14em`.

---

## Layout decisions worth explaining

**Full-bleed hero with type over image.** The hero is a 86vh image with a three-stop gradient overlay, a hairline rule crossing it at 56%, and corner metadata top-right. The headline sits on the image's lower edge so it overlaps the photograph — that overlap is what stops it looking like a stock template.

**The marquee.** A single acid band that scrolls continuously. It's pure decoration, marked `aria-hidden="true"` so screen readers skip it, and disabled under `prefers-reduced-motion`. It exists to break the vertical rhythm between the hero and the first content section.

**Asymmetric gallery.** A 12-column grid where the four images take `1/6`, `7/13`, `1/5` and `6/13`, with the second item pushed down 64px and the third pulled up 30px. The offsets are what make it feel composed rather than stacked. Below 1024px it collapses to a 2×2 grid; below 680px to a single column.

**Negative margin on the manifesto image.** The figure in section 01 is pulled up 72px so it breaks the section boundary. This is the cheapest way to signal craft in a static page — it only works because the grid is explicit.

**Programme cards.** Image at 4:5 with an acid index chip pinned to the top-left corner, body below with `flex: 1` so the meta row sits on the baseline across all three cards regardless of copy length.

---

## The one L2 feature

The booking form on `contact.html`.

**What it does, client side:** validates name, email, phone, programme and consent on submit; marks the failing field, shows an inline error, focuses the first invalid input; re-validates a field as soon as it's corrected. It then posts JSON to `/api/trials`, disables the button while in flight, and handles four outcomes: `201` reveals the confirmation panel with a reference number, `422` paints the server's per-field errors back onto the form, `429` explains the rate limit, and a network failure says the service is unreachable and gives the phone number.

**What it does, server side:** `server/server.js` re-validates everything — the browser's checks are a convenience, not a control. It rate-limits five submissions per IP per ten minutes, discards honeypot hits while still returning `201` so bots don't learn anything, and appends to `data/trials.json` with an atomic write behind a promise chain.

**What it deliberately doesn't do:** send email. A submission lands in the admin view at `/admin.html` (token-gated), which is where a five-person gym actually looks. Adding mail is one `fetch` to Resend or Postmark inside `handleCreate` — the record is already validated and stored by that point, so a mail failure never loses the lead.

**Why the token matters:** `GET /api/trials` returns names, emails and phone numbers. Without the token it's a `401`. The token is compared with `timingSafeEqual`, held in `sessionStorage` on the client, and never sent in a URL.

---

## Accessibility

- Skip link, visible acid focus states, `aria-current` on the active nav item.
- Form errors are text, not colour alone, and are tied to the field they belong to.
- The timetable is a real table with `<th scope="col">` and `<th scope="row">`; under 680px it becomes stacked day cards rather than a horizontally scrolling table, because sideways scrolling on a phone is a failure, not a feature.
- Body text contrast ≈ 17:1; muted text ≈ 6.4:1.
- `prefers-reduced-motion` disables both the scroll reveal and the marquee.

---

## Performance notes

- No fonts are loaded — system stacks only. That removes the single biggest render-blocking request a static site usually has.
- Images are hotlinked from Unsplash's CDN at explicit widths (`w=700`–`w=1800`) rather than full size, with `loading="lazy"` and `decoding="async"` on everything below the fold.
- Total payload for the home page: about 1.1 MB, almost entirely photography. CSS is ~21 KB unminified, JS under 4 KB.

**For a real client build:** download the images, convert to WebP or AVIF, serve `srcset` at three widths, and self-host. Hotlinking is a portfolio shortcut, not a production choice.

---

## If I extended this

- Swap the hotlinked photos for a local `assets/img/` set with `srcset`.
- Add a `favicon.ico` and an OG image (`og:image`, `twitter:card`) — currently missing, and they matter the moment anyone shares the link.
- Add `JSON-LD` `LocalBusiness` schema with address, hours and price range. Cheap, and it's what puts a gym in local search results.
- Wire the form to a real endpoint and add a honeypot field.

---

## Credits

Photography from [Unsplash](https://unsplash.com) under the Unsplash License: Anastase Maragos, Benjamin Brunner, Rodrigo Rodrigues, Eduardo Cano Photo Co., John Arano, Mirko Meister, Tyler Raye, Salman Sidheek, Ambitious Studio (Rick Barrett), Redd Francisco, Jason Grant, Victor Freitas, Mohamed Fareed.

Business, address, phone number and testimonials are fictional. Built as a demonstration, not for a real client.
