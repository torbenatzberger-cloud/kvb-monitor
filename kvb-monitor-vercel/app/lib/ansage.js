// Vorlesbaren Abfahrts-Text bauen (für /api/ansage, Siri und Kurzbefehle)

const norm = (s) => String(s || '')
  .toLowerCase()
  .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

// "Köln Heumarkt" → "Heumarkt", "Am Butzweilerhof" → "Butzweilerhof" (klingt vorgelesen natürlicher)
const shortDirection = (d) => String(d || '').replace(/^Köln\s+/, '').replace(/^Am\s+/, '');
const shortStop = (n) => String(n || '').replace(/^[^,]+,\s*/, '');

function inMinutes(min) {
  if (min <= 0) return 'jetzt';
  if (min === 1) return 'in einer Minute';
  return `in ${min} Minuten`;
}

function clockTime(epoch) {
  return new Intl.DateTimeFormat('de-DE', {
    timeZone: 'Europe/Berlin', hour: 'numeric', minute: '2-digit',
  }).format(new Date(epoch));
}

// Bewusst kurz: Linie, Richtung und wann die nächste erreichbare Bahn kommt.
// Ausgefallene Fahrten und Bahnen, die man bei ?weg= nicht mehr schafft, werden still übersprungen.
export function buildAnsage({ departures, stopName, now, linie, richtung, weg, anzahl }) {
  const wantLine = linie ? norm(linie).replace(/\s+/g, '') : null;
  const wantDir = richtung ? norm(richtung) : null;

  const picked = departures
    .filter((d) => !d.cancelled)
    .filter((d) => !wantLine || norm(d.line).replace(/\s+/g, '') === wantLine)
    .filter((d) => !wantDir || norm(d.direction).includes(wantDir))
    .map((d) => {
      const epoch = d.realtimeEpoch || d.plannedEpoch;
      return { ...d, epoch, min: Math.floor((epoch - now) / 60000) };
    })
    .filter((d) => d.epoch && d.min >= weg)
    .sort((a, b) => a.epoch - b.epoch)
    .slice(0, anzahl);

  let text;
  if (!picked.length) {
    const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
    text = `Gerade fährt keine ${linie ? String(linie).trim() : 'Bahn'}${richtung ? ` Richtung ${cap(String(richtung).trim())}` : ''}.`;
  } else {
    const [first, ...rest] = picked;
    const name = (d) => `${String(d.line).trim()} Richtung ${shortDirection(d.direction)}`;
    text = `Die nächste ${name(first)} kommt ${inMinutes(first.min)}`;
    if (rest.length) {
      // gleiche Linie und Richtung nicht wiederholen, nur bei anderen Bahnen nennen
      text += `, danach ${rest.map((d) => (name(d) === name(first)
        ? inMinutes(d.min)
        : `die ${name(d)} ${inMinutes(d.min)}`)).join(' und ')}`;
    }
    text += '.';
  }

  return {
    text,
    stop: shortStop(stopName) || null,
    next: picked.map((d) => ({
      line: d.line, direction: shortDirection(d.direction), minutes: d.min, time: clockTime(d.epoch),
      delay: d.delay, realtime: d.isRealtime,
    })),
  };
}
