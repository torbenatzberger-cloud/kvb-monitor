import HomeClient from './HomeClient';
import stationIndex from '../public/data/stations-koeln.json';

// Name einer Haltestelle für Titel & Link-Vorschau (WhatsApp, Messenger, Suchmaschinen)
function stationName(id) {
  if (!id || !/^\d{5,10}$/.test(String(id))) return null;
  const row = stationIndex.stations.find(s => String(s[0]) === String(id));
  if (!row) return null;
  const [, name, district] = row;
  return { name, district };
}

export async function generateMetadata({ searchParams }) {
  const st = stationName(searchParams?.h || searchParams?.stop);
  if (!st) {
    return {
      title: 'KVB Live Monitor – Abfahrten in Köln',
      openGraph: {
        title: 'KVB Live Monitor',
        description: 'Live-Abfahrten aller KVB-Haltestellen in Köln – mit Losgeh-Timer, Ausfällen und Favoriten.',
        locale: 'de_DE',
        type: 'website',
      },
    };
  }
  const where = st.district ? `${st.name} (${st.district})` : st.name;
  const title = `${st.name} – Live-Abfahrten | KVB Monitor`;
  const description = `Nächste Bahnen und Busse ab ${where} in Echtzeit – inkl. Verspätungen, Ausfällen und Losgeh-Timer.`;
  return {
    title,
    description,
    openGraph: { title, description, locale: 'de_DE', type: 'website' },
    twitter: { card: 'summary_large_image', title, description },
  };
}

export default function Page() {
  return <HomeClient />;
}
