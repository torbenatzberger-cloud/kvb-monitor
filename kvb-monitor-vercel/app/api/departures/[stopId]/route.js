// API Route: /api/departures/[stopId]
// Proxy zur VRR EFA API – inkl. Ausfällen, Zusatzfahrten, Fahrt-Hinweisen und exakten Zeitstempeln
import { loadDepartures } from '../../../lib/kvbDepartures';

// Immer frisch vom Server rechnen; das CDN darf die Antwort ein paar Sekunden teilen (siehe Cache-Control unten)
export const dynamic = 'force-dynamic';

export async function GET(request, { params }) {
  const stopId = String(params.stopId || '');
  const { searchParams } = new URL(request.url);
  const limit = Math.min(300, Math.max(1, parseInt(searchParams.get('limit') || '50', 10) || 50));

  if (!/^[\w:.-]{3,40}$/.test(stopId)) {
    return Response.json({ success: false, error: 'Ungültige Haltestellen-ID' }, { status: 400 });
  }

  try {
    const { serverTime, departures, cancelledCount, totalFromApi, empty, source } = await loadDepartures(stopId, limit);
    const headers = {
      // CDN teilt die Antwort max. 5 s zwischen allen Nutzern – entlastet die VRR-API und ist trotzdem live
      'Cache-Control': 'public, s-maxage=5, stale-while-revalidate=10',
    };

    if (empty) {
      return Response.json({
        success: true, stopId, timestamp: new Date(serverTime).toISOString(), serverTime, departures: [], source,
      }, { headers });
    }

    return Response.json({
      success: true,
      stopId,
      timestamp: new Date(serverTime).toISOString(),
      serverTime,
      departures,
      cancelledCount,
      totalFromApi,
      source,
    }, { headers });

  } catch (error) {
    console.error('API Error:', error);
    return Response.json({
      success: false,
      error: error.name === 'TimeoutError' ? 'VRR-Server antwortet nicht' : error.message,
    }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
