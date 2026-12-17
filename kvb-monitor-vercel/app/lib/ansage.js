// Vorlesbaren Abfahrts-Text bauen (für /api/ansage, Siri und Kurzbefehle)

const norm = (s) => String(s || '')
  .toLowerCase()
  .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

const shortDirection = (d) => String(d || '').replace(/^Köln\s+/, '');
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

function delayNote(dep) {
  if (dep.isRealtime && dep.delay >= 2) return `, ${dep.delay} Minuten verspätet`;
  return '';
}

export function buildAnsage({ departures, stopName, now, linie, richtung, weg, anzahl }) {
  const wantLine = linie ? norm(linie).replace(/\s+/g, '') : null;
  const wantDir = richtung ? norm(richtung) : null;

  const matching = departures
    .filter((d) => !wantLine || norm(d.line).replace(/\s+/g, '') === wantLine)
    .filter((d) => !wantDir || norm(d.direction).includes(wantDir))
    .map((d) => {
      const epoch = d.realtimeEpoch || d.plannedEpoch;
      return { ...d, epoch, min: Math.floor((epoch - now) / 60000) };
    })
    .filter((d) => d.epoch && d.min >= 0)
    .sort((a, b) => a.epoch - b.epoch);

  const running = matching.filter((d) => !d.cancelled);
  const reachable = running.filter((d) => d.min >= weg);
  const missed = weg > 0 ? running.filter((d) => d.min < weg) : [];
  const picked = reachable.slice(0, anzahl);
  // Ausfälle nur nennen, wenn sie vor oder zwischen den genannten Bahnen liegen
  const lastEpoch = picked.length ? picked[picked.length - 1].epoch : Infinity;
  const cancelled = matching.filter((d) => d.cancelled && d.min >= weg && d.epoch <= lastEpoch);

  const label = `${wantLine ? `Linie ${linie.trim()}` : 'Bahn'}`;
  const dirText = picked[0] ? ` Richtung ${shortDirection(picked[0].direction)}` : (richtung ? ` Richtung ${richtung}` : '');
  const stop = shortStop(stopName);
  const parts = [];

  if (!picked.length) {
    parts.push(`In der nächsten Zeit fährt keine ${label}${dirText}${stop ? ` ab ${stop}` : ''}.`);
  } else {
    const [first, ...rest] = picked;
    parts.push(`Die nächste ${label}${dirText} fährt ${inMinutes(first.min)}${delayNote(first)}.`);
    if (rest.length) {
      parts.push(`Danach ${rest.map((d) => `${inMinutes(d.min)}${delayNote(d)}`).join(' und ')}.`);
    }
  }
  if (missed.length) {
    const m = missed[missed.length - 1];
    parts.push(missed.length > 1
      ? `Die ${missed.length} Bahnen davor schaffst du nicht mehr.`
      : m.min <= 0
        ? 'Die Bahn, die gerade abfährt, schaffst du nicht mehr.'
        : `Die Bahn ${inMinutes(m.min)} schaffst du nicht mehr.`);
  }
  if (picked.length && !picked.some((d) => d.isRealtime)) {
    parts.push('Live-Daten fehlen gerade, das ist der Fahrplan.');
  }
  for (const c of cancelled.slice(0, 2)) {
    parts.push(`Achtung, die Bahn um ${clockTime(c.plannedEpoch || c.epoch)} fällt aus.`);
  }

  return {
    text: parts.join(' '),
    stop: stop || null,
    next: picked.map((d) => ({
      line: d.line, direction: d.direction, minutes: d.min, time: clockTime(d.epoch),
      delay: d.delay, realtime: d.isRealtime,
    })),
    missed: missed.length,
    cancelled: cancelled.length,
  };
}
