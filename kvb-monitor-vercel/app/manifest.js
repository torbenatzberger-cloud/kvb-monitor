export default function manifest() {
  return {
    name: 'KVB Live Monitor',
    short_name: 'KVB Live',
    description: 'Live-Abfahrten aller KVB-Haltestellen in Köln – mit Losgeh-Timer, Ausfällen und Favoriten.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#0a0a0f',
    theme_color: '#e30613',
    lang: 'de',
    categories: ['travel', 'navigation', 'utilities'],
    icons: [
      { src: '/icons/192', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/512', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Haltestelle suchen', short_name: 'Suchen', url: '/?suche=1' },
    ],
  };
}
