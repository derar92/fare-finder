// Fare Finder live search.
// Netlify runs this at /.netlify/functions/search
// It needs two environment variables set in Netlify:
//   DUFFEL_TOKEN   - your Duffel access token
//   SEATS_AERO_KEY - your Seats.aero API key

const CABIN = { eco: 'economy', prem: 'premium_economy', biz: 'business' };
const SEATS_CABIN = { eco: 'economy', prem: 'premium', biz: 'business' };

// "PT11H35M" or "P1DT2H5M" -> minutes
function isoMinutes(s) {
  const m = /P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/.exec(s || '');
  if (!m) return null;
  return (+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0);
}

async function cashFares({ from, to, date, pax, cabin }) {
const token = globalThis.Netlify?.env?.get('DUFFEL_TOKEN') || process.env.DUFFEL_TOKEN;  if (!token) return { error: 'DUFFEL_TOKEN is not set', items: [] };
  const res = await fetch('https://api.duffel.com/air/offer_requests?return_offers=true', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Duffel-Version': 'v2',
      'Content-Type': 'application/json',
      Accept: 'application/json'
    },
    body: JSON.stringify({
      data: {
        slices: [{ origin: from, destination: to, departure_date: date }],
        passengers: Array.from({ length: pax }, () => ({ type: 'adult' })),
        cabin_class: CABIN[cabin] || 'economy',
        max_connections: 2
      }
    })
  });
  if (!res.ok) return { error: `Duffel error ${res.status}`, items: [] };
  const json = await res.json();
  const best = {};
  for (const o of json.data?.offers || []) {
    const sl = o.slices?.[0];
    if (!sl) continue;
    const stops = (sl.segments?.length || 1) - 1;
    if (stops > 2) continue;
    const price = +o.total_amount;
    if (!best[stops] || price < best[stops].price) {
      best[stops] = {
        stops,
        price,
        currency: o.total_currency,
        airline: o.owner?.name || '',
        durationMin: isoMinutes(sl.duration)
      };
    }
  }
  return { items: Object.values(best) };
}

async function awardSeats({ from, to, date, cabin }) {
 const key = globalThis.Netlify?.env?.get('SEATS_AERO_KEY') || process.env.SEATS_AERO_KEY;
  if (!key) return { error: 'SEATS_AERO_KEY is not set', items: [] };
  const q = new URLSearchParams({
    origin_airport: from,
    destination_airport: to,
    start_date: date,
    end_date: date,
    cabins: SEATS_CABIN[cabin] || 'economy',
    include_trips: 'true',
    take: '200'
  });
  const res = await fetch(`https://seats.aero/partnerapi/search?${q}`, {
    headers: { 'Partner-Authorization': key, Accept: 'application/json' }
  });
  if (!res.ok) return { error: `Seats.aero error ${res.status}`, items: [] };
  const json = await res.json();
  const best = {};
  for (const av of json.data || []) {
    const source = av.Source || av.Route?.Source;
    for (const t of av.AvailabilityTrips || []) {
      const stops = Number(t.Stops ?? 0);
      if (stops > 2) continue;
      const miles = Number(t.MileageCost);
      if (!miles) continue;
      // Seats.aero gives taxes in cents. Check one result against the
      // airline's site after your first live search.
      const taxes = Number(t.TotalTaxes || 0) / 100;
      const k = source + '|' + stops;
      if (!best[k] || miles < best[k].miles) {
        best[k] = {
          source,
          stops,
          miles,
          taxes,
          taxCurrency: t.TaxesCurrency || 'USD',
          airlines: t.Carriers || '',
          durationMin: t.TotalDuration ?? null
        };
      }
    }
  }
  return { items: Object.values(best) };
}

export default async (req) => {
  const u = new URL(req.url);
  const from = (u.searchParams.get('from') || '').toUpperCase();
  const to = (u.searchParams.get('to') || '').toUpperCase();
  const date = u.searchParams.get('date') || '';
  const pax = Math.min(9, Math.max(1, parseInt(u.searchParams.get('pax') || '1', 10)));
  const cabin = u.searchParams.get('cabin') || 'eco';
  if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return Response.json({ error: 'Bad search' }, { status: 400 });
  }
  const args = { from, to, date, pax, cabin };
  const [cash, awards] = await Promise.all([
    cashFares(args).catch((e) => ({ error: String(e), items: [] })),
    awardSeats(args).catch((e) => ({ error: String(e), items: [] }))
  ]);
  return Response.json(
    { live: true, cash: cash.items, awards: awards.items, errors: [cash.error, awards.error].filter(Boolean) },
    { headers: { 'Cache-Control': 'no-store' } }
  );
};
