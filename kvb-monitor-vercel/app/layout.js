import './globals.css'
import EnvironmentBadge from './components/EnvironmentBadge'

export const metadata = {
  metadataBase: new URL('https://kvb-monitor.de'),
  title: 'KVB Live Monitor',
  description: 'Live-Abfahrten aller KVB-Haltestellen in Köln – mit Losgeh-Timer, Favoriten und Haltestellen in deiner Nähe.',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'KVB Monitor',
  },
}

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#e30613',
}

export default function RootLayout({ children }) {
  return (
    <html lang="de">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
      </head>
      <body>
        <EnvironmentBadge />
        {children}
      </body>
    </html>
  )
}
