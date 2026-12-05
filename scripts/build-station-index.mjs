#!/usr/bin/env node
// Baut einen vollständigen Haltestellen-Index für Köln + Umland aus der VRR EFA Koordinaten-API.
// Ergebnis: kvb-monitor-vercel/public/data/stations-koeln.json
//
// Aufruf: node scripts/build-station-index.mjs
//
// Format pro Haltestelle (kompakt, damit die Datei klein bleibt):
//   [id, name, district, place, lat, lon, modes]
//   modes: "t" = Stadtbahn/Tram, "b" = Bus, "s" = S-Bahn/Zug

import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(__dirname, '../kvb-monitor-vercel/public/data/stations-koeln.json');

// Bounding Box Köln inkl. direktem Umland (Frechen, Hürth, Bergisch Gladbach, Leverkusen-Süd, Bonn-Nord)
const BBOX = { minLon: 6.74, maxLon: 7.22, minLat: 50.80, maxLat: 51.10 };
const STEP_LAT = 0.02; // ~2.2 km
const STEP_LON = 0.03; // ~2.1 km
const RADIUS = 2000;
const CONCURRENCY = 4;

const URL_BASE = 'https://efa.vrr.de/vrr/XSLT_COORD_REQUEST';

function modesFromMot(motList) {
  const mots = String(motList || '').split(',').filter(Boolean).map(Number);
  let m = '';
  // EFA MOT: 0 Zug, 1 S-Bahn, 2 U-Bahn, 3 Stadtbahn, 4 Straßen-/Stadtbahn, 5 Stadtbus, 6 Regionalbus, 7 Schnellbus, 10 AST, 13-17 Regional/Fern
  if (mots.some(x => x === 2 || x === 3 || x === 4)) m += 't';
  if (mots.some(x => x === 5 || x === 6 || x === 7 || x === 10 || x === 19)) m += 'b';
  if (mots.some(x => x === 0 || x === 1 || (x >= 13 && x <= 17))) m += 's';
  return m;
}

async function fetchPoint(lon, lat, attempt = 1) {
  const params = new URLSearchParams({
    outputFormat: 'JSON',
    coord: `${lon.toFixed(5)}:${lat.toFixed(5)}:WGS84[dd.ddddd]`,
    coordOutputFormat: 'WGS84[dd.ddddd]',
    inclFilter: '1',
    type_1: 'STOP',
    radius_1: String(RADIUS),
    max: '-1',
  });
  try {
    const res = await fetch(`${URL_BASE}?${params}`, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    return data.pins || [];
  } catch (e) {
    if (attempt < 4) {
      await new Promise(r => setTimeout(r, 500 * attempt));
      return fetchPoint(lon, lat, attempt + 1);
    }
    console.error(`  ✗ ${lon},${lat}: ${e.message}`);
    return [];
  }
}

async function main() {
  const points = [];
  for (let lat = BBOX.minLat; lat <= BBOX.maxLat + 1e-9; lat += STEP_LAT) {
    for (let lon = BBOX.minLon; lon <= BBOX.maxLon + 1e-9; lon += STEP_LON) {
      points.push([lon, lat]);
    }
  }
  console.log(`Scanne ${points.length} Rasterpunkte…`);

  const stations = new Map();
  let done = 0;
  const queue = [...points];

  async function worker() {
    while (queue.length) {
      const [lon, lat] = queue.shift();
      const pins = await fetchPoint(lon, lat);
      for (const pin of pins) {
        if (pin.type !== 'STOP' || !pin.id || stations.has(pin.id)) continue;
        const attrs = Object.fromEntries((pin.attrs || []).map(a => [a.name, a.value]));
        const [pLon, pLat] = String(pin.coords || '').split(',').map(Number);
        if (!Number.isFinite(pLat)) continue;
        const name = (pin.desc || '').trim();
        const place = (pin.locality || '').trim();
        // "Köln Ehrenfeld Leyendeckerstr." → District "Ehrenfeld"
        let district = '';
        const full = (attrs.STOP_NAME_WITH_PLACE || '').trim();
        if (full && name && full.endsWith(name)) {
          district = full.slice(0, full.length - name.length).trim();
          if (district.startsWith('Köln')) district = district.slice(4).trim();
          if (district === place) district = '';
        }
        if (!district && place && place !== 'Köln') district = place;
        stations.set(pin.id, [
          pin.id,
          name,
          district,
          place,
          Math.round(pLat * 1e5) / 1e5,
          Math.round(pLon * 1e5) / 1e5,
          modesFromMot(attrs.STOP_MOT_LIST),
        ]);
      }
      done++;
      if (done % 20 === 0) console.log(`  ${done}/${points.length} – ${stations.size} Haltestellen`);
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  const list = [...stations.values()]
    .filter(s => s[1])
    .sort((a, b) => a[1].localeCompare(b[1], 'de'));

  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify({
    generated: new Date().toISOString(),
    source: 'VRR EFA XSLT_COORD_REQUEST',
    fields: ['id', 'name', 'district', 'place', 'lat', 'lon', 'modes'],
    stations: list,
  }));
  console.log(`✓ ${list.length} Haltestellen → ${OUT}`);
}

main().catch(e => { console.error(e); process.exit(1); });
