// Gemeinsames App-Icon (PNG via next/og) für Manifest, Apple-Touch-Icon und Favicon
export function iconElement(size, { maskable = false } = {}) {
  const pad = maskable ? Math.round(size * 0.1) : 0;
  const inner = size - pad * 2;
  return (
    <div
      style={{
        width: size,
        height: size,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: maskable ? '#e30613' : 'transparent',
      }}
    >
      <div
        style={{
          width: inner,
          height: inner,
          borderRadius: maskable ? 0 : Math.round(inner * 0.22),
          background: 'linear-gradient(135deg, #e30613 0%, #a5040e 100%)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#fff',
          fontWeight: 800,
        }}
      >
        <div style={{ fontSize: Math.round(inner * 0.34), letterSpacing: -Math.round(inner * 0.01), lineHeight: 1 }}>KVB</div>
        <div
          style={{
            marginTop: Math.round(inner * 0.06),
            display: 'flex',
            alignItems: 'center',
            fontSize: Math.round(inner * 0.11),
            fontWeight: 700,
            opacity: 0.95,
          }}
        >
          <div style={{ width: Math.round(inner * 0.07), height: Math.round(inner * 0.07), borderRadius: 999, background: '#4ee38a', marginRight: Math.round(inner * 0.035) }} />
          LIVE
        </div>
      </div>
    </div>
  );
}
