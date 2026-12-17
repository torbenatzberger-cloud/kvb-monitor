// API Route: /api/health
// /api/health?echtzeit=1 prüft zusätzlich, ob für Köln Echtzeitdaten ankommen (Stichprobe Neumarkt)
import { loadDepartures } from '../../lib/kvbDepartures';

export const dynamic = 'force-dynamic';

const PROBE_STOP = '22000002'; // Neumarkt: viele Bahn- und Buslinien

export async function GET(request) {
  const base = {
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'KVB Live Monitor',
    api: 'KVB-Auskunft (Echtzeit), Rückfall VRR EFA',
  };
  const { searchParams } = new URL(request.url);
  if (!searchParams.get('echtzeit')) return Response.json(base);

  try {
    const { departures, source } = await loadDepartures(PROBE_STOP, 40);
    const running = departures.filter((d) => !d.cancelled);
    const realtime = running.filter((d) => d.isRealtime).length;
    const share = running.length ? Math.round((realtime / running.length) * 100) : 0;
    return Response.json({
      ...base,
      status: share >= 50 ? 'ok' : 'warn',
      echtzeit: {
        haltestelle: 'Neumarkt', quelle: source, abfahrten: departures.length,
        mitEchtzeit: realtime, anteilProzent: share,
        ausfaelle: departures.length - running.length,
      },
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json({ ...base, status: 'error', echtzeit: { fehler: e.message } },
      { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
