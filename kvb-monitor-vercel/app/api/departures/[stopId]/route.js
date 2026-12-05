// API Route: /api/departures/[stopId]
// Proxy zur VRR EFA API – inkl. Ausfällen, Zusatzfahrten, Fahrt-Hinweisen und exakten Zeitstempeln

const EFA_BASE_URL = 'https://efa.vrr.de/vrrstd/XSLT_DM_REQUEST';

// Immer frisch vom Server rechnen; das CDN darf die Antwort ein paar Sekunden teilen (siehe Cache-Control unten)
export const dynamic = 'force-dynamic';

const LINE_COLORS = {
  '1': '#ed1c24', '3': '#009fe3', '4': '#f39200', '5': '#00963f',
  '7': '#e6007e', '9': '#c60c30', '12': '#a05e9e', '13': '#7fb6d9',
  '15': '#95c11f', '16': '#009fe3', '17': '#00963f', '18': '#009fe3',
};

function getLineColor(line) {
  const clean = String(line).replace(/\s+/g, '');
  if (LINE_COLORS[clean]) return LINE_COLORS[clean];
  if (clean.startsWith('S')) return '#00843d';
  if (/^\d+$/.test(clean)) return '#009fe3';
  return '#666666';
}

function fixEncoding(text) {
  if (!text) return text;
  try {
    if (text.includes('Ã¶') || text.includes('Ã¼') || text.includes('Ã¤') || text.includes('Ã')) {
      const bytes = new Uint8Array([...text].map(c => c.charCodeAt(0)));
      return new TextDecoder('utf-8').decode(bytes);
    }
  } catch (e) {}
  return text;
}

// Europa/Berlin-Ortszeit → Unix-Zeit (ms), unabhängig von der Server-Zeitzone
const berlinFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Berlin',
  hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
});

function berlinOffsetMs(utcMs) {
  const parts = Object.fromEntries(berlinFmt.formatToParts(new Date(utcMs)).map(p => [p.type, p.value]));
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return asUtc - utcMs;
}

function efaToEpoch(dt) {
  if (!dt || !dt.year) return null;
  const guess = Date.UTC(+dt.year, +dt.month - 1, +dt.day, +dt.hour || 0, +dt.minute || 0);
  // zweimal rechnen, damit auch Zeitumstellungs-Grenzen stimmen
  let epoch = guess - berlinOffsetMs(guess);
  epoch = guess - berlinOffsetMs(epoch);
  return Number.isFinite(epoch) ? epoch : null;
}

function collectInfos(dep) {
  const out = [];
  const seen = new Set();
  const push = (info) => {
    const t = info?.infoText;
    if (!t) return;
    const title = fixEncoding((t.subtitle || t.subject || '').trim());
    const text = fixEncoding((t.content || '').trim());
    if (!title && !text) return;
    const key = (title || text).slice(0, 120);
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ title: title || text, text: text && text !== title ? text : '' });
  };
  for (const key of ['tripInfos', 'lineInfos', 'stopInfos']) {
    const v = dep[key];
    if (!v) continue;
    const list = Array.isArray(v) ? v : [v];
    for (const item of list) {
      const inner = item?.tripInfo || item?.lineInfo || item?.stopInfo || item?.info || item;
      if (Array.isArray(inner)) inner.forEach(push);
      else push(inner);
    }
  }
  return out.slice(0, 3);
}

async function fetchEfa(url, attempt = 1) {
  try {
    const res = await fetch(url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(7000),
      headers: { Accept: 'application/json', 'Accept-Charset': 'utf-8' },
    });
    if (!res.ok) throw new Error(`EFA API returned ${res.status}`);
    return await res.json();
  } catch (e) {
    if (attempt < 2) return fetchEfa(url, attempt + 1);
    throw e;
  }
}

export async function GET(request, { params }) {
  const stopId = String(params.stopId || '');
  const { searchParams } = new URL(request.url);
  const limit = Math.min(300, Math.max(1, parseInt(searchParams.get('limit') || '50', 10) || 50));

  if (!/^[\w:.-]{3,40}$/.test(stopId)) {
    return Response.json({ success: false, error: 'Ungültige Haltestellen-ID' }, { status: 400 });
  }

  try {
    const efaParams = new URLSearchParams({
      outputFormat: 'JSON',
      language: 'de',
      stateless: '1',
      type_dm: 'stop',
      name_dm: stopId,
      mode: 'direct',
      useRealtime: '1',
      limit: String(limit),
      ptOptionsActive: '1',
      mergeDep: '1',
      maxTimeLoop: '5',
    });

    const data = await fetchEfa(`${EFA_BASE_URL}?${efaParams}`);
    const serverTime = Date.now();
    const headers = {
      // CDN teilt die Antwort max. 5 s zwischen allen Nutzern – entlastet die VRR-API und ist trotzdem live
      'Cache-Control': 'public, s-maxage=5, stale-while-revalidate=10',
    };

    if (!data.departureList || data.departureList.length === 0) {
      return Response.json({
        success: true, stopId, timestamp: new Date(serverTime).toISOString(), serverTime, departures: [],
      }, { headers });
    }

    const departures = [];
    let cancelledCount = 0;

    for (let idx = 0; idx < data.departureList.length; idx++) {
      const dep = data.departureList[idx];

      try {
        const servingLine = dep.servingLine || {};
        const status = String(dep.realtimeStatus || dep.realtimeTripStatus || '');
        const cancelled = status.includes('TRIP_CANCELLED') || String(servingLine.delay) === '-9999';
        const extraTrip = status.includes('EXTRA_TRIP') || String(dep.realtimeTripStatus || '').includes('EXTRA_TRIP');

        const plannedDt = dep.dateTime || {};
        const realtimeDt = !cancelled && dep.realDateTime ? dep.realDateTime : plannedDt;

        const plannedHour = parseInt(plannedDt.hour) || 0;
        const plannedMinute = parseInt(plannedDt.minute) || 0;
        const realtimeHour = parseInt(realtimeDt.hour) || 0;
        const realtimeMinute = parseInt(realtimeDt.minute) || 0;

        const plannedEpoch = efaToEpoch(plannedDt);
        const realtimeEpoch = efaToEpoch(realtimeDt);

        let delay;
        if (plannedEpoch && realtimeEpoch) {
          delay = Math.round((realtimeEpoch - plannedEpoch) / 60000);
        } else {
          delay = (realtimeHour * 60 + realtimeMinute) - (plannedHour * 60 + plannedMinute);
          if (delay < -720) delay += 1440;
        }

        const line = servingLine.number || servingLine.symbol || '?';
        const direction = fixEncoding(servingLine.direction || servingLine.destStop || 'Unbekannt');
        if (cancelled) cancelledCount++;

        departures.push({
          id: `${line}-${servingLine.key || idx}-${plannedHour}-${plannedMinute}-${dep.platform || ''}`,
          line,
          direction,
          plannedTimeFormatted: `${String(plannedHour).padStart(2, '0')}:${String(plannedMinute).padStart(2, '0')}`,
          realtimeTimeFormatted: `${String(realtimeHour).padStart(2, '0')}:${String(realtimeMinute).padStart(2, '0')}`,
          realtimeHour,
          realtimeMinute,
          plannedEpoch,
          realtimeEpoch,
          delay: delay > 0 ? delay : 0,
          early: delay < 0 ? -delay : 0,
          platform: dep.platform || dep.platformName || '',
          isRealtime: !!dep.realDateTime && !cancelled,
          cancelled,
          extraTrip,
          infos: collectInfos(dep),
          color: getLineColor(line),
          motType: servingLine.motType,
        });
      } catch (e) {
        console.error(`Error parsing departure ${idx}:`, e);
      }
    }

    return Response.json({
      success: true,
      stopId,
      timestamp: new Date(serverTime).toISOString(),
      serverTime,
      departures,
      cancelledCount,
      totalFromApi: data.departureList.length,
    }, { headers });

  } catch (error) {
    console.error('API Error:', error);
    return Response.json({
      success: false,
      error: error.name === 'TimeoutError' ? 'VRR-Server antwortet nicht' : error.message,
    }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
