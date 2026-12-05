// Lokale Haltestellen-Suche für Köln
// Lädt einmalig /data/stations-koeln.json (≈50 KB gzip) und sucht dann komplett im Browser:
// sofortige Ergebnisse, Umlaut-/Tippfehler-tolerant, Abkürzungen (Hbf, Bf, Str.) und Stadtteile.

const INDEX_URL = '/data/stations-koeln.json';

let indexPromise = null;

const ALIASES = [
  [/\bhauptbahnhof\b/g, 'hbf'],
  [/\bbahnhof\b/g, 'bf'],
  [/\bstrasse\b/g, 'str'],
  [/strasse\b/g, 'str'],
  [/\bplatz\b/g, 'pl'],
  [/platz\b/g, 'pl'],
  [/\bsankt\b/g, 'st'],
];

/** Normalisiert Text für die Suche: klein, Umlaute → ae/oe/ue, Satzzeichen → Leerzeichen, Aliase */
export function normalize(text) {
  let s = String(text || '')
    .toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  for (const [re, rep] of ALIASES) s = s.replace(re, rep);
  return s.replace(/\s+/g, ' ').trim();
}

/** 1:1 Faltung (gleiche Länge) für Hervorhebung im Originaltext */
function fold(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[äà-å]/g, 'a').replace(/[öò-ø]/g, 'o').replace(/[üù-û]/g, 'u')
    .replace(/ß/g, 's').replace(/[éèêë]/g, 'e');
}

function levenshtein(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (cur[j] < rowMin) rowMin = cur[j];
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

function toStation(row) {
  const [id, name, district, place, lat, lon, modes] = row;
  return { id, name, district, place, lat, lon, modes };
}

/** Lädt den Index (einmalig, danach aus dem Speicher) */
export function loadStationIndex() {
  if (!indexPromise) {
    indexPromise = fetch(INDEX_URL)
      .then(r => {
        if (!r.ok) throw new Error(`Index HTTP ${r.status}`);
        return r.json();
      })
      .then(data => {
        const stations = data.stations.map(toStation).map(s => {
          const nameN = normalize(s.name);
          const areaN = normalize(`${s.district} ${s.place}`);
          return {
            ...s,
            _name: nameN,
            _nameTokens: nameN.split(' ').filter(Boolean),
            _areaTokens: [...new Set(areaN.split(' ').filter(Boolean))],
            _isCologne: String(s.id).startsWith('22000') || s.place === 'Köln',
          };
        });
        const byId = new Map(stations.map(s => [String(s.id), s]));
        return { stations, byId };
      })
      .catch(err => {
        indexPromise = null; // nächster Versuch erlaubt
        throw err;
      });
  }
  return indexPromise;
}

function tokenScore(q, tokens, weights) {
  // weights: { exact, prefix, contains, fuzzy }
  let best = 0;
  for (const t of tokens) {
    if (t === q) { best = Math.max(best, weights.exact); continue; }
    if (t.startsWith(q)) { best = Math.max(best, weights.prefix); continue; }
    if (q.length >= 3 && t.includes(q)) { best = Math.max(best, weights.contains); continue; }
    if (q.length >= 4) {
      const max = q.length >= 7 ? 2 : 1;
      // Vergleiche mit dem Token-Anfang gleicher Länge (Tippfehler beim Tippen) und dem ganzen Token
      const d = Math.min(
        levenshtein(q, t.slice(0, q.length), max),
        levenshtein(q, t, max),
      );
      if (d <= max) best = Math.max(best, weights.fuzzy - d * 5);
    }
  }
  return best;
}

/**
 * Sucht Haltestellen.
 * @returns Array<{ id, name, district, place, lat, lon, modes, score }>
 */
export function searchStations(index, query, { limit = 20 } = {}) {
  const qn = normalize(query);
  if (!qn) return [];
  const qTokens = qn.split(' ').filter(Boolean);
  const results = [];

  for (const s of index.stations) {
    let score = 0;
    let ok = true;
    for (const q of qTokens) {
      const nameHit = tokenScore(q, s._nameTokens, { exact: 70, prefix: 60, contains: 30, fuzzy: 25 });
      const areaHit = tokenScore(q, s._areaTokens, { exact: 35, prefix: 30, contains: 12, fuzzy: 10 });
      const hit = Math.max(nameHit, areaHit);
      if (!hit) { ok = false; break; }
      // Treffer in Name UND Stadtteil zählt extra (z.B. "Ehrenf" → Bf Ehrenfeld in Ehrenfeld)
      score += hit + (nameHit >= 60 && areaHit >= 30 ? Math.round(areaHit / 2) : 0);
    }
    if (!ok) {
      // Fallback: ganze Eingabe als Teilstring (z.B. "neumarkt" vs. "neu markt")
      const compactQ = qn.replace(/ /g, '');
      if (compactQ.length >= 3 && s._name.replace(/ /g, '').includes(compactQ)) score = 40;
      else continue;
    }

    if (s._name === qn) score += 200;
    else if (s._name.startsWith(qn)) score += 80;

    if (s.modes.includes('t')) score += 18;
    if (s.modes.includes('s')) score += 6;
    if (s.modes === 'b') score -= 10;
    if (s._isCologne) score += 12;
    else score -= 45;
    score -= s.name.length * 0.15;

    results.push({ s, score });
  }

  results.sort((a, b) => b.score - a.score || a.s.name.localeCompare(b.s.name, 'de'));
  return results.slice(0, limit).map(({ s, score }) => ({ ...publicStation(s), score }));
}

export function publicStation(s) {
  return { id: s.id, name: s.name, district: s.district, place: s.place, lat: s.lat, lon: s.lon, modes: s.modes };
}

function distanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = d => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** Nächstgelegene Haltestellen zu einer Koordinate */
export function nearestStations(index, lat, lon, { limit = 8, maxDistance = 3000 } = {}) {
  return index.stations
    .map(s => ({ s, d: distanceMeters(lat, lon, s.lat, s.lon) }))
    .filter(x => x.d <= maxDistance)
    .sort((a, b) => a.d - b.d)
    .slice(0, limit)
    .map(({ s, d }) => ({ ...publicStation(s), distance: Math.round(d) }));
}

/** Findet eine Haltestelle per ID (für Deep-Links ?h=…) */
export function getStationById(index, id) {
  const s = index.byId.get(String(id));
  return s ? publicStation(s) : null;
}

/** Teilt einen Namen in Abschnitte mit Treffer-Markierung für die Anzeige */
export function highlightParts(name, query) {
  const q = fold(query).split(/[^a-z0-9]+/).filter(t => t.length >= 1);
  if (!q.length) return [{ text: name, hit: false }];
  const f = fold(name);
  const marks = new Array(name.length).fill(false);
  for (const t of q) {
    let from = 0;
    let idx;
    // Bevorzugt Wortanfänge markieren
    const re = new RegExp(`(^|[^a-z0-9])(${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'g');
    let m;
    let found = false;
    while ((m = re.exec(f))) {
      const start = m.index + m[1].length;
      for (let i = start; i < start + t.length; i++) marks[i] = true;
      found = true;
    }
    if (!found) {
      while ((idx = f.indexOf(t, from)) !== -1) {
        for (let i = idx; i < idx + t.length; i++) marks[i] = true;
        from = idx + t.length;
      }
    }
  }
  const parts = [];
  for (let i = 0; i < name.length; i++) {
    const last = parts[parts.length - 1];
    if (last && last.hit === marks[i]) last.text += name[i];
    else parts.push({ text: name[i], hit: marks[i] });
  }
  return parts;
}

export function formatDistance(m) {
  if (m == null) return '';
  if (m < 1000) return `${Math.round(m / 10) * 10} m`;
  return `${(m / 1000).toFixed(1).replace('.', ',')} km`;
}
