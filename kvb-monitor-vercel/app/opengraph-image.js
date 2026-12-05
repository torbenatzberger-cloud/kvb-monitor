import { ImageResponse } from 'next/og';

export const alt = 'KVB Live Monitor – Live-Abfahrten in Köln';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OgImage() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 72, background: 'linear-gradient(135deg, #0a0a0f 0%, #1a1a2e 100%)', color: '#fff' }}>
        <div style={{ display: 'flex', alignItems: 'center' }}>
          <div style={{ width: 120, height: 120, borderRadius: 26, background: '#e30613', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 44, fontWeight: 800 }}>KVB</div>
          <div style={{ marginLeft: 32, fontSize: 64, fontWeight: 800 }}>KVB Live Monitor</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontSize: 48, fontWeight: 700 }}>Wann fährt deine Bahn?</div>
          <div style={{ fontSize: 32, opacity: 0.7, marginTop: 16 }}>Live-Abfahrten · Ausfälle · Losgeh-Timer · alle Haltestellen in Köln</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', fontSize: 30, color: '#4ee38a', fontWeight: 700 }}>
          <div style={{ width: 22, height: 22, borderRadius: 999, background: '#4ee38a', marginRight: 14 }} />
          kvb-monitor.de
        </div>
      </div>
    ),
    size
  );
}
