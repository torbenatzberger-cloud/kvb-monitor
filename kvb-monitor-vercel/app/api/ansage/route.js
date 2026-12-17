// API Route: /api/ansage
// Kurzer, vorlesbarer Text für Siri / Kurzbefehle (z. B. per NFC-Tag an der Haustür).
//
//   /api/ansage?h=22000247&linie=5&richtung=heumarkt&weg=4
//
//   h         Haltestellen-ID (Pflicht, wie in ?h= auf der Startseite)
//   linie     nur diese Linie (optional)
//   richtung  Teil des Fahrtziels, z. B. "heumarkt" (optional)
//   weg       Minuten Fußweg zur Haltestelle; Bahnen, die man nicht mehr schafft, werden übersprungen (optional)
//   anzahl    wie viele Abfahrten genannt werden, 1–3 (Standard 1)
//   format    "text" (Standard, zum Vorlesen) oder "json"
import { loadDepartures } from '../../lib/kvbDepartures';
import { buildAnsage } from '../../lib/ansage';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const stopId = String(searchParams.get('h') || '');
  const linie = (searchParams.get('linie') || '').slice(0, 8) || null;
  const richtung = (searchParams.get('richtung') || '').slice(0, 40) || null;
  const weg = Math.min(60, Math.max(0, parseInt(searchParams.get('weg') || '0', 10) || 0));
  const anzahl = Math.min(3, Math.max(1, parseInt(searchParams.get('anzahl') || '1', 10) || 1));
  const asJson = searchParams.get('format') === 'json';
  const headers = { 'Cache-Control': 'no-store' };

  const reply = (text, extra = {}, status = 200) => (asJson
    ? Response.json({ success: status === 200, text, ...extra }, { status, headers })
    // Text immer mit 200 ausliefern, damit Siri auch einen Fehler vorliest
    : new Response(text, { status: 200, headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' } }));

  if (!/^[\w:.-]{3,40}$/.test(stopId)) {
    return reply('Für die Ansage fehlt die Haltestelle.', {}, 400);
  }

  try {
    // großzügig laden, damit auch bei Filter auf eine Linie genug übrig bleibt
    const { departures, stopName, serverTime } = await loadDepartures(stopId, 60);
    const result = buildAnsage({ departures, stopName, now: serverTime, linie, richtung, weg, anzahl });
    return reply(result.text, result);
  } catch (error) {
    console.error('Ansage-Fehler:', error);
    return reply('Die Abfahrten sind gerade nicht abrufbar.', {}, 502);
  }
}
