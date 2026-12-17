import './globals.css'
import { Inter } from 'next/font/google'
import EnvironmentBadge from './components/EnvironmentBadge'
import StyledJsxRegistry from './registry'

// Schrift wird beim Build geladen und von kvb-monitor.de selbst ausgeliefert
// (kein blockierender Request zu Google, keine IP-Weitergabe an Google)
const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  display: 'swap',
  variable: '--font-inter',
})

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
    <html lang="de" className={inter.variable}>
      <body>
        <StyledJsxRegistry>
          <EnvironmentBadge />
          {children}
        </StyledJsxRegistry>
      </body>
    </html>
  )
}
