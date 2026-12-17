// Abfahrten laden und aufbereiten – genutzt von /api/departures/[stopId] und /api/ansage
//
// Quelle 1: KVB-Auskunft (HAFAS, auskunft.kvb.koeln) – hat Echtzeit und Ausfälle für Bahn und Bus.
//           Nur für Haltestellen im KVB-Netz (VRR-ID 22000xxx ↔ KVB-ID 9000xxxxx) und nur,
//           wenn KVB_HAFAS_AID gesetzt ist (öffentlicher Web-Schlüssel der KVB-Webapp).
// Quelle 2: VRR EFA – Rückfall, wenn die KVB-Auskunft nicht antwortet oder die Haltestelle nicht kennt.
//           Seit dem Fahrplanwechsel am 13.12.2026 liefert die VRR für KVB keine Echtzeit mehr.

const EFA_BASE_URL = 'https://efa.vrr.de/vrrstd/XSLT_DM_REQUEST';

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

async function loadVrrDepartures(stopId, limit = 50) {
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
  const point = data.dm?.points?.point;
  const stopName = fixEncoding((Array.isArray(point) ? point[0]?.name : point?.name) || '') || null;
  if (!data.departureList || data.departureList.length === 0) {
    return { serverTime, stopName, departures: [], cancelledCount: 0, totalFromApi: 0, empty: true, source: 'vrr' };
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

  return { serverTime, stopName, departures, cancelledCount, totalFromApi: data.departureList.length, empty: false, source: 'vrr' };
}

// ---------------------------------------------------------------------------
// KVB-Auskunft (HAFAS mgate)
// ---------------------------------------------------------------------------
const KVB_GATE_URL = 'https://auskunft.kvb.koeln/gate';

// VRR 22000246 → KVB 900000246; Haltestellen außerhalb des KVB-Netzes kennt die KVB-Auskunft nicht
export function toKvbExtId(stopId) {
  const m = /^22(\d{6})$/.exec(String(stopId));
  return m ? `9${m[1].padStart(8, '0')}` : null;
}

// HAFAS-Produktklasse → EFA-motType (für die Filter Bahn/Bus/Zug auf der Startseite)
function motTypeFromHafas(prod) {
  const cls = Number(prod?.cls);
  const cat = String(prod?.prodCtx?.catOut || '').trim().toUpperCase();
  if (cat === 'SEV') return '5';
  if (cls === 1) return '1';             // S-Bahn
  if (cls === 16 || cls === 32 || cls === 4) return '0'; // Regional- und Fernverkehr
  if (cls === 2) return '4';             // Stadtbahn
  return '5';                            // Bus und alles andere
}

// "HHMMSS" oder "DDHHMMSS" (DD = Tage nach dem Fahrtdatum) + "YYYYMMDD" → EFA-artiges Datumsobjekt
function hafasDt(date, time) {
  if (!date || !time) return null;
  const t = String(time).padStart(6, '0');
  const dayOffset = t.length > 6 ? parseInt(t.slice(0, t.length - 6), 10) || 0 : 0;
  const hhmm = t.slice(-6);
  const base = new Date(Date.UTC(+date.slice(0, 4), +date.slice(4, 6) - 1, +date.slice(6, 8) + dayOffset));
  return {
    year: base.getUTCFullYear(), month: base.getUTCMonth() + 1, day: base.getUTCDate(),
    hour: parseInt(hhmm.slice(0, 2), 10), minute: parseInt(hhmm.slice(2, 4), 10),
  };
}

function hafasInfos(msgL, common) {
  const out = [];
  const seen = new Set();
  for (const msg of msgL || []) {
    let title = '';
    let text = '';
    if (msg.type === 'REM') {
      const rem = common.remL?.[msg.remX];
      // "Fällt aus" steckt schon in cancelled; reine Ausstattungs-Hinweise weglassen
      const code = String(rem?.code || '');
      // "Fällt aus" und "Zusatzfahrt" stecken schon in cancelled/extraTrip; Ausstattungs-Hinweise weglassen
      if (!rem || code.startsWith('text.realtime.journey.cancelled') || code.includes('additional.service') || rem.type === 'A') continue;
      title = String(rem.txtS || rem.txtN || '').trim();
      text = String(rem.txtN || '').trim();
    } else if (msg.type === 'HIM') {
      const him = common.himL?.[msg.himX];
      if (!him) continue;
      title = String(him.head || '').trim();
      text = String(him.text || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    } else continue;
    if (!title && !text) continue;
    const key = (title || text).slice(0, 120);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ title: title || text, text: text && text !== title ? text : '' });
  }
  return out.slice(0, 3);
}

async function loadKvbDepartures(stopId, limit = 50) {
  const aid = process.env.KVB_HAFAS_AID;
  const extId = toKvbExtId(stopId);
  if (!aid || !extId) return null;

  const body = {
    id: 'kvbmonitor', ver: '1.78', lang: 'deu',
    auth: { type: 'AID', aid },
    client: { id: 'HAFAS', type: 'WEB', name: 'webapp', l: 'vs_webapp' },
    formatted: false,
    svcReqL: [{ meth: 'StationBoard', req: { stbLoc: { type: 'S', extId }, type: 'DEP', sort: 'PT', maxJny: Math.min(limit, 100) } }],
  };

  const res = await fetch(KVB_GATE_URL, {
    method: 'POST',
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`KVB-Auskunft antwortet mit ${res.status}`);
  const data = await res.json();
  const svc = data?.svcResL?.[0];
  if (data?.err !== 'OK' || svc?.err !== 'OK') throw new Error(`KVB-Auskunft: ${svc?.err || data?.err || 'unbekannt'}`);

  const result = svc.res || {};
  const common = result.common || {};
  const serverTime = Date.now();
  const stopName = common.locL?.[0]?.name || null;
  const jnyL = result.jnyL || [];
  const departures = [];
  let cancelledCount = 0;

  for (let idx = 0; idx < jnyL.length; idx++) {
    const j = jnyL[idx];
    try {
      const st = j.stbStop || {};
      const prod = common.prodL?.[st.dProdX ?? j.prodX] || {};
      const line = String(prod.prodCtx?.line || prod.nameS || prod.name || '?').trim();
      const cancelled = !!st.dCncl || !!j.isCncl;
      const plannedDt = hafasDt(j.date, st.dTimeS);
      if (!plannedDt) continue;
      const realDt = !cancelled && st.dTimeR ? hafasDt(j.date, st.dTimeR) : null;
      const realtimeDt = realDt || plannedDt;
      const plannedEpoch = efaToEpoch(plannedDt);
      const realtimeEpoch = efaToEpoch(realtimeDt);
      const delay = plannedEpoch && realtimeEpoch ? Math.round((realtimeEpoch - plannedEpoch) / 60000) : 0;
      const platform = st.dPltfR?.txt || st.dPltfS?.txt || st.dPlatfR || st.dPlatfS || '';
      if (cancelled) cancelledCount++;

      departures.push({
        id: `${line}-${String(j.jid || idx).slice(-16)}-${plannedDt.hour}-${plannedDt.minute}-${platform}`,
        line,
        direction: String(j.dirTxt || 'Unbekannt').trim(),
        plannedTimeFormatted: `${String(plannedDt.hour).padStart(2, '0')}:${String(plannedDt.minute).padStart(2, '0')}`,
        realtimeTimeFormatted: `${String(realtimeDt.hour).padStart(2, '0')}:${String(realtimeDt.minute).padStart(2, '0')}`,
        realtimeHour: realtimeDt.hour,
        realtimeMinute: realtimeDt.minute,
        plannedEpoch,
        realtimeEpoch,
        delay: delay > 0 ? delay : 0,
        early: delay < 0 ? -delay : 0,
        platform,
        isRealtime: !!realDt,
        cancelled,
        extraTrip: !!(j.isAdd || st.isAdd || (j.msgL || []).some((m) => String(common.remL?.[m.remX]?.code || '').includes('additional.service'))),
        infos: hafasInfos([...(j.msgL || []), ...(st.msgL || [])], common),
        color: getLineColor(line),
        motType: motTypeFromHafas(prod),
      });
    } catch (e) {
      console.error(`KVB: Abfahrt ${idx} nicht lesbar:`, e);
    }
  }

  departures.sort((a, b) => (a.realtimeEpoch || 0) - (b.realtimeEpoch || 0));
  return {
    serverTime, stopName, departures, cancelledCount, totalFromApi: jnyL.length,
    empty: departures.length === 0, source: 'kvb',
  };
}

// Erst KVB (mit Echtzeit), bei Fehler oder unbekannter Haltestelle die VRR
export async function loadDepartures(stopId, limit = 50) {
  try {
    const kvb = await loadKvbDepartures(stopId, limit);
    if (kvb && !kvb.empty) return kvb;
  } catch (e) {
    console.warn('KVB-Auskunft nicht nutzbar, nehme VRR:', e.message);
  }
  return loadVrrDepartures(stopId, limit);
}
