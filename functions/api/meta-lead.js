/**
 * POST /api/meta-lead — Cloudflare Pages Function: the server copy of a landing page's Meta Lead.
 *
 * The page fires the pixel's Lead with an event id and posts the same id here, with the lead's contact details.
 * This sends one Lead to Meta's Conversions API under that id, so Meta deduplicates the two and still counts a
 * lead whose browser blocked the pixel. Contact details are hashed here (SHA-256), never kept or logged.
 *
 * It sends only on a Pages project that holds both settings, so other projects built from this repo send nothing:
 *   META_PIXEL_ID    the pixel (dataset) id, a plain variable
 *   META_CAPI_TOKEN  its Conversions API token, a secret
 * The request must come from the page's own host, and carry an event id of the page's shape, an email and a phone.
 * A request with `test` set to a Meta test event code (TEST and digits) goes to Meta's Test Events alone, so a
 * live check of this function counts no conversion. The page never sends one.
 */
const ID = /^lead\.[A-Za-z0-9-]{8,64}$/;
const TEST = /^TEST\d{1,10}$/;
const BOTS = /bot|crawl|spider|headless|preview|lighthouse/i;
const GRAPH = 'https://graph.facebook.com/v24.0';

export async function onRequestPost({ request, env }) {
  if (!env.META_PIXEL_ID || !env.META_CAPI_TOKEN) return json({ ok: false, sent: false, why: 'not set up here' }, 200);

  const url = new URL(request.url);
  const origin = request.headers.get('origin') || '';
  let originHost = '';
  try { originHost = new URL(origin).host; } catch {}
  if (originHost !== url.host) return json({ ok: false, why: 'other origin' }, 403);

  const ua = request.headers.get('user-agent') || '';
  if (!ua || BOTS.test(ua)) return json({ ok: false, sent: false, why: 'robot' }, 200);

  let b;
  try {
    const text = await request.text();
    if (text.length > 5000) return json({ ok: false, why: 'too large' }, 413);
    b = JSON.parse(text);
  } catch {
    return json({ ok: false, why: 'invalid JSON' }, 400);
  }
  if (!b || !ID.test(b.id || '') || !b.em || !b.ph) return json({ ok: false, why: 'id, em and ph are required' }, 422);

  const user = {
    em: [await sha(String(b.em).trim().toLowerCase())],
    ph: [await sha(phone(b.ph))],
    country: [await sha('us')],
    // The page names the state its accepted ZIPs lie in (Las Vegas: nv); a page that names none is Dallas's, all Texas
    st: [await sha(/^[a-z]{2}$/.test(String(b.st || '')) ? b.st : 'tx')],
    client_ip_address: request.headers.get('cf-connecting-ip') || undefined,
    client_user_agent: ua,
  };
  const fn = letters(b.fn), ln = letters(b.ln), zp = String(b.zp || '').replace(/\D/g, '').slice(0, 5);
  if (fn) user.fn = [await sha(fn)];
  if (ln) user.ln = [await sha(ln)];
  if (zp.length === 5) user.zp = [await sha(zp)];
  const cookies = cookieMap(request.headers.get('cookie') || '');
  if (/^fb\.\d\.\d+\.[\w-]+$/.test(cookies._fbp || '')) user.fbp = cookies._fbp;
  if (/^fb\.\d\.\d+\..+$/.test(cookies._fbc || '')) user.fbc = cookies._fbc;
  else if (/^[\w-]{10,500}$/.test(b.fbclid || '')) user.fbc = `fb.1.${Date.now()}.${b.fbclid}`;

  let source = url.origin + '/closets/';
  try { const u = new URL(b.url); if (u.host === url.host) source = u.origin + u.pathname; } catch {}

  const event = {
    event_name: 'Lead',
    event_time: Math.floor(Date.now() / 1000),
    event_id: b.id,
    action_source: 'website',
    event_source_url: source, // path only: the query can hold ad tags and nothing else is needed
    user_data: user,
    custom_data: { content_name: 'Custom Closet Quote', content_category: String(b.space || '').slice(0, 60), currency: 'USD' },
  };

  const test = TEST.test(b.test || '') ? b.test : undefined;

  try {
    const res = await fetch(`${GRAPH}/${env.META_PIXEL_ID}/events?access_token=${encodeURIComponent(env.META_CAPI_TOKEN)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: [event], test_event_code: test }),
    });
    const out = await res.json().catch(() => ({}));
    const sent = res.ok && out.events_received === 1;
    console.log('[meta-lead]', JSON.stringify({ id: b.id, test: test || null, status: res.status, events_received: out.events_received, fbtrace_id: out.fbtrace_id, error: out.error && out.error.message }));
    return json({ ok: sent, sent, id: b.id, test: test || null, events_received: out.events_received || 0, fbtrace_id: out.fbtrace_id || '' }, sent ? 200 : 502);
  } catch (err) {
    console.error('[meta-lead] no answer', b.id, String(err));
    return json({ ok: false, sent: false, id: b.id }, 502);
  }
}

export function onRequestGet() {
  return json({ ok: false, error: 'POST only' }, 405);
}

function phone(v) {
  const d = String(v).replace(/\D/g, '');
  return d.length === 10 ? '1' + d : d;
}

function letters(v) {
  return String(v || '').trim().toLowerCase().replace(/[^\p{L}]/gu, '');
}

function cookieMap(header) {
  const m = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i <= 0) continue;
    try { m[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); } catch {}
  }
  return m;
}

async function sha(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map(x => x.toString(16).padStart(2, '0')).join('');
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}
