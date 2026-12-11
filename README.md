# More Estimates — Client Landing Pages

Static, self-contained lead-gen landing pages, one folder per client and service. No build step.

| Client | Service | Path |
|---|---|---|
| Hampton Design | Custom closets (50% off installation + free design consult) | `hampton-design/closets/index.html` |
| Sterling Closet Co | Custom closets (up to 50% off installation + complimentary design consultation), DFW Area | `sterling-closets/closets/index.html` |
| Sterling Closet Co | The same page for Las Vegas: its own ZIP list, wording and state, at `/closets/las-vegas/` | `sterling-closets/closets/las-vegas/index.html` |

## Deploying to Cloudflare Pages

1. Cloudflare dashboard → **Workers & Pages → Create → Pages → Connect to Git** and pick this repo.
2. Build settings:
   - Framework preset: **None**
   - Build command: *(leave empty)*
   - Build output directory: `hampton-design`  (the page is served at `/closets`; `/` redirects there)
   - Root directory: `/` (default)
   These match `wrangler.toml`, which the dashboard also reads.
3. **Settings → Variables and Secrets** → add secret `LEAD_WEBHOOK_URL` with the GoHighLevel inbound
   webhook (or Zapier/Make URL) that should receive each lead. Without it, leads still reach the
   calendar but are only logged by the function.
4. Custom domain: `hamptondesign.moreestimatesco.site`. Ad URLs look like
   `https://hamptondesign.moreestimatesco.site/closets?location=Houston&utm_source=fb`.

CLI alternative: `npx wrangler pages deploy` from the repo root.

**Sterling Closet Co** has no Git connection: its Pages project `sterling-closets` takes direct uploads. Deploy from the repo root with
`npx wrangler pages deploy sterling-closets --project-name sterling-closets --branch main`; another `--branch` gives a preview at
`<branch>.sterling-closets.pages.dev`. Set `CLOUDFLARE_ACCOUNT_ID=0318460eb588b5d4f366bb78681dc62f` for the deploy: the edit token reaches
more than one Cloudflare account, and wrangler stops without it. Deploy from a checkout made with `git config core.autocrlf false`:
a Windows checkout otherwise uploads every page with CRLF line ends, so the live files no longer equal the repo's bytes. Its domain is `sterlingclosets.moreestimatesco.site`. Its quiz adds a budget step (3 of 6)
and checks Dallas and Fort Worth ZIP codes. Its Las Vegas page, `/closets/las-vegas/`, checks a list of 63 Las Vegas Valley ZIP codes
and sends Nevada as the lead's state to Meta. It has its own thank-you, privacy and terms pages under `/closets/las-vegas/`, which
name the Las Vegas Valley and Nevada law; the Dallas page keeps `/closets/thank-you/`, `/privacy/` and `/terms/`.

### What is where

- `hampton-design/closets/index.html` — the page. Client-specific values (city, phone, rating,
  calendar URL, GoHighLevel tracking/location IDs) live in the `CONFIG` object at the top of the `<script>` block.
  On the final quiz step the page sends a GoHighLevel form-tracking event (creates/updates the contact),
  then opens the prefilled booking calendar.
- `hampton-design/closets/thank-you/`, `privacy/` and `terms/` — the page a visitor lands on after booking in the calendar
  (the quiz page opens it when the GoHighLevel widget posts `msgsndr-booking-complete`), and the two policy pages the footer links.
- `hampton-design/_headers` — cache and security headers served by Pages.
- `hampton-design/_redirects` — `/` → `/closets`.
- `hampton-design/robots.txt` — blocks crawlers (paid-traffic page).
- `hampton-design/closets/assets/` — drop `logo.png` and `closet.jpg` here (see its README).
- `functions/api/lead.js` — Pages Function at `/api/lead`; receives the quiz payload, adds IP/geo
  metadata, forwards to `LEAD_WEBHOOK_URL`.
- `functions/api/meta-lead.js` — Pages Function at `/api/meta-lead`; the server copy of the page's Meta Lead. The page
  sends it the pixel Lead's event id and the lead's details; it hashes them and sends the Lead through Meta's Conversions
  API under the same id, so Meta deduplicates the two. It sends only on a project that holds the secrets `META_PIXEL_ID`
  and `META_CAPI_TOKEN` (Sterling's since 2026-12-01), and only for a request from the page's own host.

### Before launch


- Replace the placeholder reviews marked with `PLACEHOLDER` comments.
- Add the logo and project photo to `assets/`.
- Fill in the real phone number and service area in `CONFIG`.
- Point the Privacy Policy / Terms links in the footer at real pages.
