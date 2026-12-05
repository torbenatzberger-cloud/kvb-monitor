export const revalidate = 120; // Cache für 2 Minuten

const STADTBAHN_LINES = ['1', '3', '4', '5', '7', '9', '12', '13', '15', '16', '17', '18'];

function decodeEntities(text) {
  return String(text || '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&([aou])uml;/gi, (m, c) => ({ a: 'ä', o: 'ö', u: 'ü', A: 'Ä', O: 'Ö', U: 'Ü' }[c]))
    .replace(/&szlig;/g, 'ß')
    .replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n));
}

function cleanText(html) {
  return decodeEntities(String(html || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Zerlegt https://www.kvb.koeln/app/stoerungen.html in einzelne Meldungen.
 * Aufbau je Meldung: <li class="list-group-item linie18 bahn"> … <h3 class="liniennummer">18</h3>
 *   <b>Titel</b> … <div class="weitereinfos">Details</div> … JSON-LD mit datePosted
 */
function parseKvbDisruptions(html) {
  const items = [];
  const seen = new Set();
  const blocks = html.split(/<li class="list-group-item\s+/).slice(1);
  for (const raw of blocks) {
    const block = raw.split(/<\/li>/)[0];
    const classMatch = block.match(/^([^"]*)"/);
    const classes = classMatch ? classMatch[1].split(/\s+/) : [];
    const type = classes.includes('bahn') ? 'bahn' : classes.includes('bus') ? 'bus' : '';
    const lineMatch = block.match(/class="liniennummer"[^>]*>([^<]+)</);
    const line = lineMatch ? cleanText(lineMatch[1]) : (classes.find(c => /^linie/.test(c)) || '').replace('linie', '');
    if (!line) continue;
    const titleMatch = block.match(/<b>([\s\S]*?)<\/b>/);
    const title = titleMatch ? cleanText(titleMatch[1]) : '';
    const detailsMatch = block.match(/class="weitereinfos"[^>]*>([\s\S]*?)(?:<\/div>\s*<\/div>\s*<\/div>|<script)/);
    let details = detailsMatch ? cleanText(detailsMatch[1]) : '';
    if (details === title) details = '';
    const dateMatch = block.match(/"datePosted"\s*:\s*"([^"]+)"/);
    const message = title || details;
    if (!message) continue;
    const key = `${line}|${message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({
      line,
      type,
      message,
      details,
      since: dateMatch ? dateMatch[1] : null,
      source: 'kvb-website',
    });
  }
  return items;
}

export async function GET() {
  const results = {
    tram: [],
    bus: [],
    elevator: [],
    escalator: [],
    timestamp: new Date().toISOString(),
    sources: [],
  };

  // 1. KVB Störungsseite scrapen
  try {
    const kvbResponse = await fetch('https://www.kvb.koeln/app/stoerungen.html', {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept': 'text/html,application/xhtml+xml',
      },
      next: { revalidate: 120 },
    });

    if (kvbResponse.ok) {
      // ISO-8859-1 dekodieren für korrekte Umlaute
      const buffer = await kvbResponse.arrayBuffer();
      const html = new TextDecoder('iso-8859-1').decode(buffer);
      
      const items = parseKvbDisruptions(html);
      for (const item of items) {
        if (item.type === 'bahn' || (item.type !== 'bus' && STADTBAHN_LINES.includes(item.line))) results.tram.push(item);
        else results.bus.push(item);
      }
      results.sources.push('kvb-website');
    }
  } catch (e) {
    console.error('KVB Website error:', e.message);
  }

  // 2. KVB Open Data - Aufzugstörungen
  try {
    const res = await fetch('https://data.webservice-kvb.koeln/service/opendata/aufzugsstoerung/json', { next: { revalidate: 120 } });
    if (res.ok) {
      const buffer = await res.arrayBuffer();
      const text = new TextDecoder('iso-8859-1').decode(buffer);
      const data = JSON.parse(text);
      for (const feature of (data.features || [])) {
        const props = feature.properties || {};
        const bezeichnung = props.Bezeichnung || '';
        const stationMatch = bezeichnung.match(/\(([^)]+)\)/);
        results.elevator.push({
          id: props.Kennung || 'unknown',
          station: stationMatch ? stationMatch[1] : bezeichnung,
        });
      }
      results.sources.push('kvb-opendata-elevator');
    }
  } catch (e) {
    console.error('Elevator API error:', e.message);
  }

  // 3. KVB Open Data - Fahrtreppenstörungen
  try {
    const res = await fetch('https://data.webservice-kvb.koeln/service/opendata/fahrtreppenstoerung/json', { next: { revalidate: 120 } });
    if (res.ok) {
      const buffer = await res.arrayBuffer();
      const text = new TextDecoder('iso-8859-1').decode(buffer);
      const data = JSON.parse(text);
      for (const feature of (data.features || [])) {
        const props = feature.properties || {};
        const bezeichnung = props.Bezeichnung || '';
        const stationMatch = bezeichnung.match(/\(([^)]+)\)/);
        results.escalator.push({
          id: props.Kennung || 'unknown',
          station: stationMatch ? stationMatch[1] : bezeichnung,
        });
      }
      results.sources.push('kvb-opendata-escalator');
    }
  } catch (e) {
    console.error('Escalator API error:', e.message);
  }

  results.summary = {
    tramDisruptions: results.tram.length,
    busDisruptions: results.bus.length,
    elevatorOutages: results.elevator.length,
    escalatorOutages: results.escalator.length,
    total: results.tram.length + results.bus.length + results.elevator.length + results.escalator.length,
  };

  return Response.json(results);
}
