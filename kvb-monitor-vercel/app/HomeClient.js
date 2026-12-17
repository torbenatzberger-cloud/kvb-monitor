'use client';

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import dynamic from 'next/dynamic';
import StationSearch from './components/StationSearch';
import { loadStationIndex, getStationById } from './lib/stationSearch';
import DirectionFilter from './components/DirectionFilter';
import LineFilter from './components/LineFilter';
import { extractDirections, normalizeDirection } from './lib/stationUtils';
import { saveSettings as saveSettingsUtil, loadSettings as loadSettingsUtil, addRecentSearch, getRecentSearches, clearRecentSearches } from './lib/storageUtils';
import Line5Map from './components/Line5Map';

// Dynamic import to prevent SSR issues
const MapContainer = dynamic(() => import('./components/map/MapContainer'), {
  ssr: false,
  loading: () => <div style={{ padding: '20px', textAlign: 'center' }}>Karte lädt...</div>
});

// === CONFIG ===
const APP_VERSION = '2.1.0';

// === CHANGELOG ===
const CHANGELOG = [
  {
    version: '2.1.0',
    date: '05.12.2026',
    changes: [
      'NEU: Ausfallende Fahrten werden klar markiert („Fällt aus“, durchgestrichen) – mit Zähler über der Liste',
      'NEU: Losgeh-Timer überspringt Ausfälle und zeigt an, wenn eine Bahn davor ausfällt',
      'NEU: Hinweise zur Fahrt (z.B. Streckensperrung) direkt an der Abfahrt – antippen zum Aufklappen',
      'NEU: Zusatzfahrten werden gekennzeichnet, verfrühte Abfahrten in Grün',
      'NEU: Schnellfilter Bahn / Bus / S-Bahn & Zug über der Liste (wird gespeichert)',
      'NEU: App installierbar („Zum Home-Bildschirm“) mit eigenem Icon',
      'NEU: Geteilte Links zeigen in WhatsApp & Co. den Namen der Haltestelle',
      'Verbessert: Störungsmeldungen vollständig mit Details und Datum – jetzt auch für Busse',
      'Verbessert: Exakte Countdowns über Mitternacht und bei falsch gestellter Handy-Uhr',
      'Verbessert: Bei Verbindungsproblemen bleibt die Liste sichtbar statt einer Fehlerseite',
      'Verbessert: Schnellere Antworten durch kurzes Zwischenspeichern, Timeout + Wiederholung bei VRR-Aussetzern',
      'Verbessert: Haltestellen-Liste aktualisiert sich jeden Monat automatisch',
    ],
  },
  {
    version: '2.0.0',
    date: '05.12.2026',
    changes: [
      'NEU: Blitzschnelle Suche über alle ~2.400 Haltestellen in Köln & Umland – auch mit Tippfehlern, ohne Umlaute oder nach Stadtteil',
      'NEU: „Haltestellen in meiner Nähe“ per Standort',
      'NEU: Favoriten (★) und Schnellwechsel-Leiste direkt unter dem Header',
      'NEU: Teilbare Links pro Haltestelle (z.B. kvb-monitor.de/?h=22000002)',
      'NEU: Live-Status mit Sekundenanzeige, pausiert automatisch im Hintergrund',
      'NEU: Gleis-Anzeige bei jeder Abfahrt',
      'NEU: Tastatur-Kürzel: / oder Strg+K öffnet die Suche',
      'Verbessert: Zoomen ist wieder erlaubt, bessere Bedienbarkeit mit Screenreader',
      'Fix: Gespeicherte Filter wurden beim Laden zurückgesetzt',
      'Fix: Beim Haltestellenwechsel kurz alte Abfahrten sichtbar',
    ],
  },
  {
    version: '1.8.1',
    date: '24.12.2025',
    changes: [
      'NEU: Filter werden automatisch zurückgesetzt beim Stationswechsel',
      'Verbessert: Keine verwirrenden Filter von vorheriger Station mehr',
      'Verhindert: Linien- und Richtungsfilter bleiben nicht hängen',
    ],
  },
  {
    version: '1.8.0',
    date: '23.12.2025',
    changes: [
      'NEU: Haltestellen-Suche mit Autocomplete – finde jede beliebige Haltestelle',
      'NEU: Richtungsfilter – wähle gezielt eine oder mehrere Richtungen',
      'NEU: Relevante Störungsmeldungen – nur für deine ausgewählten Linien & Haltestelle',
      'Verbessert: Schnellere Suche durch Caching (150ms statt 300ms)',
      'Verbessert: Settings werden persistent gespeichert',
    ],
  },
  {
    version: '1.7.1',
    date: '23.12.2025',
    changes: [
      'Fix: Vergangene Bahnen werden jetzt korrekt als "weg" angezeigt',
      'Fix: Bahnen die länger als 1 Min weg sind werden ausgeblendet',
      'Fix: 12-Stunden-Schwelle für Tag/Nacht-Berechnung',
    ],
  },
  {
    version: '1.7.0',
    date: '19.12.2025',
    changes: [
      'Gehzeit per +/- einstellbar (1-30 min)',
      'München-Version unter /muenchen verfügbar',
    ],
  },
  {
    version: '1.6.0',
    date: '13.12.2025',
    changes: [
      'Störungsmeldungen – Live-Anzeige bei betroffenen Linien',
      'Aufzug- & Rolltreppenstörungen aus KVB Open Data',
      'Störungs-Banner im Header (ausklappbar)',
    ],
  },
  {
    version: '1.5.0',
    date: '12.12.2025',
    changes: [
      'NEU: Feedback-System – Bug melden, Feature wünschen',
      'NEU: E-Mail-Benachrichtigung wenn dein Wunsch umgesetzt wurde',
      'NEU: Eigene Domain kvb-monitor.de 🎉',
    ],
  },
  {
    version: '1.4.1',
    date: '12.12.2025',
    changes: [
      'FIX: Station-IDs korrigiert (Friesenplatz, Dom/Hbf funktionieren jetzt)',
      'FIX: "Nur Stadtbahn" Filter jetzt im Frontend (zuverlässiger)',
      'Stadtbahn-Linien werden anhand der Nummer erkannt (1-18)',
    ],
  },
  {
    version: '1.4.0',
    date: '12.12.2025',
    changes: [
      'NEU: "Nur Stadtbahn" Filter',
      'NEU: Changelog – klickbar über die Versionsnummer',
      'Standardmäßig werden nur Stadtbahn-Linien angezeigt',
    ],
  },
  {
    version: '1.3.0',
    date: '12.12.2025',
    changes: [
      'Mehr Abfahrten laden: 200 statt 50 bei aktivem Filter',
      'Zeithorizont auf 5 Stunden erhöht',
      '"Mehr laden" Button holt weitere 200 Abfahrten',
    ],
  },
  {
    version: '1.2.1',
    date: '12.12.2025',
    changes: [
      'Bug-Fix: Erste Korrektur der Station-IDs',
    ],
  },
  {
    version: '1.2.0',
    date: '12.12.2025',
    changes: [
      '"Mehr anzeigen" Button für zusätzliche Abfahrten',
      'Bei aktivem Linienfilter werden mehr Daten geladen',
    ],
  },
  {
    version: '1.1.0',
    date: '11.12.2025',
    changes: [
      'Versionierung im Footer eingeführt',
      'Linienfilter – Standard: Linie 5',
      'localStorage für alle Einstellungen',
      'Einstellungen bleiben nach Browser-Neustart erhalten',
    ],
  },
  {
    version: '1.0.0',
    date: '11.12.2025',
    changes: [
      'Erste Vercel-Release',
      'VRR EFA API Integration',
      'Kein lokales Backend mehr nötig',
      'KVB-Design mit Live-Countdown',
    ],
  },
  {
    version: '0.3.0',
    date: '11.12.2025',
    changes: [
      'Umstellung auf VRR EFA API',
      'Zuverlässigere Echtzeit-Daten',
    ],
  },
  {
    version: '0.2.0',
    date: '11.12.2025',
    changes: [
      'Python Backend für lokales Hosting',
      'Raspberry Pi Kompatibilität',
    ],
  },
  {
    version: '0.1.0',
    date: '11.12.2025',
    changes: [
      'Erste Version – Proof of Concept',
      'React PWA mit KVB-Styling',
      'Losgeh-Timer und Countdown',
    ],
  },
];

const LINE_COLORS = {
  '1': '#ed1c24', '3': '#009fe3', '4': '#f39200', '5': '#00963f',
  '7': '#e6007e', '9': '#c60c30', '12': '#a05e9e', '13': '#7fb6d9',
  '15': '#95c11f', '16': '#009fe3', '17': '#00963f', '18': '#009fe3',
};

// Station-IDs für VRR EFA API
// Format: 22000XXX wobei XXX die KVB-Haltestellen-ID ist
const POPULAR_STOPS = [
  { name: 'Gutenbergstraße', id: '22000238' },
  { name: 'Neumarkt', id: '22000002' },
  { name: 'Dom/Hbf', id: '22000752' },
  { name: 'Heumarkt', id: '22000001' },
  { name: 'Rudolfplatz', id: '22000027' },
  { name: 'Friesenplatz', id: '22000030' },
  { name: 'Hansaring', id: '22000036' },
  { name: 'Barbarossaplatz', id: '22000023' },
];

// Beliebte Haltestellen (Startseite + Suche ohne Eingabe)
const QUICK_STATIONS = [
  { id: '22000002', name: 'Neumarkt', district: '', modes: 'tb' },
  { id: '22000752', name: 'Dom/Hbf', district: '', modes: 'tb' },
  { id: '22000001', name: 'Heumarkt', district: '', modes: 'tb' },
  { id: '22000027', name: 'Rudolfplatz', district: '', modes: 'tb' },
  { id: '22000030', name: 'Friesenplatz', district: '', modes: 'tb' },
  { id: '22000023', name: 'Barbarossaplatz', district: '', modes: 'tb' },
  { id: '22000024', name: 'Zülpicher Platz', district: '', modes: 'tb' },
  { id: '22000018', name: 'Chlodwigplatz', district: '', modes: 'tb' },
];

const FAVORITES_KEY = 'kvb-favorites';
const RECENTS_KEY = 'kvb-recent-searches';

function loadFavorites() {
  const data = loadSettingsUtil(FAVORITES_KEY, { stations: [] });
  return Array.isArray(data.stations) ? data.stations : [];
}

function stopUrl(stop) {
  if (typeof window === 'undefined') return '';
  const url = new URL(window.location.href);
  if (stop) url.searchParams.set('h', stop.id);
  else url.searchParams.delete('h');
  return url.pathname + url.search + url.hash;
}

const MODE_LABELS = { bahn: 'Bahn', bus: 'Bus', zug: 'S-Bahn & Zug' };

// EFA motType → Verkehrsmittel-Gruppe
function modeOf(motType) {
  const m = Number(motType);
  if (m === 2 || m === 3 || m === 4) return 'bahn';
  if (m === 0 || m === 1 || (m >= 13 && m <= 17)) return 'zug';
  return 'bus';
}

function formatAge(seconds) {
  if (seconds == null) return '';
  if (seconds < 5) return 'gerade eben';
  if (seconds < 60) return `vor ${seconds} s`;
  return `vor ${Math.floor(seconds / 60)} min`;
}

// === HELPERS ===
function getLineColor(line) {
  const clean = String(line).replace(/\s+/g, '');
  if (LINE_COLORS[clean]) return LINE_COLORS[clean];
  if (clean.startsWith('S')) return '#00843d';
  if (/^\d+$/.test(clean)) return '#009fe3';
  return '#666666';
}

function calculateSecondsUntil(realtimeHour, realtimeMinute) {
  const now = new Date();
  const nowSeconds = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  let departureSeconds = realtimeHour * 3600 + realtimeMinute * 60;

  // Nur für Zeiten die mehr als 12 Stunden in der Vergangenheit liegen → nächster Tag
  // (vorher 1 Stunde - das war zu kurz!)
  if (departureSeconds < nowSeconds - 12 * 3600) {
    departureSeconds += 24 * 3600;
  }

  // Erlaube negative Werte für vergangene Abfahrten
  return departureSeconds - nowSeconds;
}

function formatTime(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function getShortDirection(direction) {
  let short = direction.replace(/^Köln\s+/i, '');
  if (short.includes('Sparkasse Am Butzweilerhof')) return 'Butzweilerhof';
  if (short.includes('Ossendorf')) return 'Butzweilerhof';
  return short;
}

function findMainDirections(departures, walkTimeSeconds, selectedDirections = []) {
  if (departures.length === 0) return [];

  // Ausgefallene Fahrten sind nie ein Ziel für den Losgeh-Timer
  const reachable = departures.filter(dep => !dep.cancelled && dep.secondsUntil >= walkTimeSeconds);

  if (reachable.length === 0) return [];

  const directionMap = {};
  reachable.forEach(dep => {
    const dir = getShortDirection(dep.direction);
    if (!directionMap[dir]) {
      directionMap[dir] = [];
    }
    directionMap[dir].push(dep);
  });

  const directions = Object.entries(directionMap)
    .map(([name, deps]) => ({
      name,
      nextDeparture: deps[0],
      count: deps.length,
      // Ausfälle in dieser Richtung, die man sonst noch erreicht hätte
      skippedCancelled: departures.filter(d =>
        d.cancelled &&
        getShortDirection(d.direction) === name &&
        d.secondsUntil >= walkTimeSeconds &&
        d.secondsUntil < deps[0].secondsUntil
      ).length,
    }))
    .sort((a, b) => a.nextDeparture.secondsUntil - b.nextDeparture.secondsUntil);

  // Timer Logic:
  // - Default: Show 2 timers
  // - If exactly 1 direction selected: Show 1 timer
  // - If 2+ directions selected: Show 2 timers
  const maxDirections = selectedDirections.length === 1 ? 1 : 2;
  return directions.slice(0, maxDirections);
}

// === localStorage Helpers (legacy - now using utility functions) ===
// These are kept for backward compatibility but now use the utility functions
function loadSettings() {
  return loadSettingsUtil('kvb-monitor-settings-v3', {
    version: 3,
    walkTime: 6,
    selectedStop: null,
    selectedLines: [],
    selectedDirections: [],
  });
}

function saveSettings(settings) {
  saveSettingsUtil('kvb-monitor-settings-v3', {
    ...settings,
    version: 3,
  });
}

// === STYLES ===
const styles = {
  header: {
    background: 'linear-gradient(90deg, #e30613 0%, #c10510 100%)',
    padding: '12px 20px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    boxShadow: '0 4px 20px rgba(227, 6, 19, 0.3)',
  },
  headerLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
  },
  logo: {
    width: '36px',
    height: '36px',
    background: '#fff',
    borderRadius: '6px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontWeight: '800',
    fontSize: '12px',
    color: '#e30613',
  },
  headerButtons: {
    display: 'flex',
    gap: '8px',
  },
  settingsBtn: {
    background: 'rgba(255,255,255,0.2)',
    border: 'none',
    borderRadius: '8px',
    padding: '8px 12px',
    color: '#fff',
    cursor: 'pointer',
    fontSize: '13px',
  },
  refreshBtn: {
    background: 'rgba(255,255,255,0.2)',
    border: 'none',
    borderRadius: '8px',
    padding: '8px 12px',
    color: '#fff',
    cursor: 'pointer',
    fontSize: '13px',
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
  },
  leaveTimerContainer: {
    background: 'linear-gradient(135deg, #1a1a2e 0%, #0f0f1a 100%)',
    padding: '20px',
    borderBottom: '1px solid rgba(255,255,255,0.1)',
  },
  leaveTimerGrid: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '12px',
    maxWidth: '600px',
    margin: '0 auto',
  },
  main: {
    padding: '16px',
    maxWidth: '600px',
    margin: '0 auto',
    minHeight: '100vh', // Footer startet unterhalb des Sichtbereichs → kein Layout-Sprung, wenn Inhalte nachladen
  },
  departure: {
    background: 'rgba(255,255,255,0.05)',
    borderRadius: '12px',
    padding: '14px',
    display: 'flex',
    alignItems: 'center',
    gap: '14px',
    border: '1px solid rgba(255,255,255,0.1)',
    marginBottom: '8px',
  },
  lineBadge: {
    minWidth: '48px',
    height: '36px',
    borderRadius: '8px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontWeight: '700',
    fontSize: '16px',
    color: '#fff',
  },
  settingsPanel: {
    background: 'rgba(0,0,0,0.95)',
    borderBottom: '1px solid rgba(255,255,255,0.1)',
    padding: '16px',
  },
  walkTimeBtn: {
    padding: '10px 16px',
    border: 'none',
    borderRadius: '8px',
    background: 'rgba(255,255,255,0.1)',
    color: '#fff',
    cursor: 'pointer',
    fontSize: '14px',
    marginRight: '8px',
    marginBottom: '8px',
  },
  stopBtn: {
    padding: '8px 12px',
    border: '1px solid rgba(255,255,255,0.2)',
    borderRadius: '6px',
    background: 'transparent',
    color: '#fff',
    fontSize: '12px',
    cursor: 'pointer',
    marginRight: '8px',
    marginBottom: '8px',
  },
  lineFilterBtn: {
    padding: '8px 14px',
    border: '2px solid',
    borderRadius: '8px',
    color: '#fff',
    cursor: 'pointer',
    fontSize: '14px',
    fontWeight: '600',
    marginRight: '8px',
    marginBottom: '8px',
    transition: 'all 0.2s ease',
  },
  footer: {
    textAlign: 'center',
    padding: '20px',
    borderTop: '1px solid rgba(255,255,255,0.1)',
    marginTop: '20px',
  },
  modalOverlay: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: 'rgba(0,0,0,0.8)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
    padding: '20px',
  },
  modalContent: {
    background: '#1a1a2e',
    borderRadius: '16px',
    maxWidth: '500px',
    width: '100%',
    maxHeight: '80vh',
    overflow: 'auto',
    border: '1px solid rgba(255,255,255,0.1)',
  },
  modalHeader: {
    padding: '20px',
    borderBottom: '1px solid rgba(255,255,255,0.1)',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalBody: {
    padding: '20px',
  },
};

// === COMPONENTS ===
function ProgressBar({ secondsUntilLeave, walkTimeSeconds }) {
  const maxBuffer = walkTimeSeconds;
  const timeUsed = maxBuffer - secondsUntilLeave;
  const progress = Math.min(100, Math.max(0, (timeUsed / maxBuffer) * 100));
  
  let barColor = '#00c853';
  if (progress >= 95) {
    barColor = '#e30613';
  } else if (progress >= 80) {
    barColor = '#f39200';
  }
  
  return (
    <div style={{
      width: '100%',
      height: '8px',
      background: 'rgba(255,255,255,0.1)',
      borderRadius: '4px',
      overflow: 'hidden',
      marginTop: '12px',
    }}>
      <div style={{
        width: `${progress}%`,
        height: '100%',
        background: barColor,
        borderRadius: '4px',
        transition: 'width 0.5s linear, background 0.3s ease',
        boxShadow: `0 0 10px ${barColor}66`,
      }} />
    </div>
  );
}

function WalkTimeStepper({ value, onChange, accentColor = '#e30613' }) {
  const decrease = () => {
    if (value > 1) onChange(value - 1);
  };
  
  const increase = () => {
    if (value < 30) onChange(value + 1);
  };

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
      <button 
        onClick={decrease}
        disabled={value <= 1}
        style={{
          width: '44px', height: '44px', borderRadius: '10px', border: 'none',
          background: 'rgba(255,255,255,0.15)', color: '#fff', fontSize: '24px',
          fontWeight: '600', cursor: value <= 1 ? 'not-allowed' : 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          opacity: value <= 1 ? 0.3 : 1,
        }}
      >−</button>
      <div style={{ minWidth: '80px', textAlign: 'center', fontSize: '20px', fontWeight: '700' }}>
        <span style={{ color: accentColor }}>{value}</span> min
      </div>
      <button 
        onClick={increase}
        disabled={value >= 30}
        style={{
          width: '44px', height: '44px', borderRadius: '10px', border: 'none',
          background: 'rgba(255,255,255,0.15)', color: '#fff', fontSize: '24px',
          fontWeight: '600', cursor: value >= 30 ? 'not-allowed' : 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          opacity: value >= 30 ? 0.3 : 1,
        }}
      >+</button>
    </div>
  );
}

function LeaveTimerCard({ direction, walkTimeSeconds }) {
  const { name, nextDeparture } = direction;
  const secondsUntilLeave = Math.max(0, nextDeparture.secondsUntil - walkTimeSeconds);
  const isUrgent = secondsUntilLeave <= 30;
  const isSoon = secondsUntilLeave > 30 && secondsUntilLeave <= 120;

  const cardStyle = {
    background: 'rgba(255,255,255,0.05)',
    borderRadius: '16px',
    padding: '16px',
    textAlign: 'center',
    border: '2px solid transparent',
    transition: 'all 0.3s ease',
    overflow: 'hidden',
    ...(isUrgent && {
      background: 'linear-gradient(135deg, rgba(227,6,19,0.3) 0%, rgba(180,0,0,0.2) 100%)',
      borderColor: '#e30613',
      animation: 'urgentPulse 1.5s ease-in-out infinite',
    }),
    ...(isSoon && {
      background: 'linear-gradient(135deg, rgba(243,146,0,0.2) 0%, rgba(200,100,0,0.1) 100%)',
      borderColor: '#f39200',
    }),
  };

  const countdownColor = isUrgent ? '#ff6b6b' : isSoon ? '#f39200' : '#00c853';

  return (
    <div style={cardStyle}>
      <div style={{ fontSize: '12px', opacity: 0.6, marginBottom: '4px' }}>Richtung</div>
      <div style={{
        fontSize: '16px',
        fontWeight: 700,
        marginBottom: '12px',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      }}>
        {name}
      </div>
      <div style={{ 
        fontSize: '48px', 
        fontWeight: 800, 
        lineHeight: 1, 
        marginBottom: '4px',
        color: countdownColor,
        fontVariantNumeric: 'tabular-nums',
        ...(isUrgent && { animation: 'blink 1s infinite' }),
      }}>
        {secondsUntilLeave <= 0 ? 'JETZT!' : formatTime(secondsUntilLeave)}
      </div>
      <div style={{ fontSize: '14px', opacity: 0.7, marginBottom: '4px' }}>
        {secondsUntilLeave <= 0 ? 'Loslaufen!' : 'bis loslaufen'}
      </div>
      
      <ProgressBar secondsUntilLeave={secondsUntilLeave} walkTimeSeconds={walkTimeSeconds} />
      
      <div style={{
        display: 'inline-block',
        padding: '6px 14px',
        borderRadius: '20px',
        fontSize: '13px',
        fontWeight: 600,
        marginTop: '12px',
        background: isUrgent ? '#e30613' : isSoon ? '#f39200' : 'rgba(255,255,255,0.1)',
        color: isUrgent || isSoon ? '#fff' : 'rgba(255,255,255,0.7)',
        ...(isUrgent && { animation: 'pulse 1s infinite' }),
      }}>
        {isUrgent ? '🏃 JETZT LOS!' : isSoon ? '👟 Fertig machen!' : '😌 Zeit genug'}
      </div>
      {direction.skippedCancelled > 0 && (
        <div style={{ fontSize: '12px', fontWeight: 700, color: '#ff8a80', marginTop: '10px' }}>
          ⚠️ {direction.skippedCancelled === 1 ? 'Bahn davor fällt aus' : `${direction.skippedCancelled} Bahnen davor fallen aus`}
        </div>
      )}
      <div style={{ fontSize: '11px', opacity: 0.5, marginTop: '10px' }}>
        Linie {nextDeparture.line} • Abfahrt {nextDeparture.realtimeTimeFormatted}
        {nextDeparture.delay > 0 && ` (+${nextDeparture.delay})`}
      </div>
    </div>
  );
}

// Changelog Modal Component
function ChangelogModal({ isOpen, onClose }) {
  if (!isOpen) return null;

  return (
    <div style={styles.modalOverlay} onClick={onClose}>
      <div style={styles.modalContent} onClick={e => e.stopPropagation()}>
        <div style={styles.modalHeader}>
          <h2 style={{ margin: 0, fontSize: '18px' }}>📋 Changelog</h2>
          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              color: '#fff',
              fontSize: '24px',
              cursor: 'pointer',
              padding: '0 8px',
            }}
          >
            ×
          </button>
        </div>
        <div style={styles.modalBody}>
          {CHANGELOG.map((entry, idx) => (
            <div key={entry.version} style={{
              marginBottom: idx < CHANGELOG.length - 1 ? '20px' : 0,
              paddingBottom: idx < CHANGELOG.length - 1 ? '20px' : 0,
              borderBottom: idx < CHANGELOG.length - 1 ? '1px solid rgba(255,255,255,0.1)' : 'none',
            }}>
              <div style={{ 
                display: 'flex', 
                justifyContent: 'space-between', 
                alignItems: 'center',
                marginBottom: '8px',
              }}>
                <span style={{ 
                  fontWeight: 700, 
                  fontSize: '14px',
                  background: idx === 0 ? '#e30613' : 'rgba(255,255,255,0.1)',
                  padding: '4px 10px',
                  borderRadius: '6px',
                }}>
                  v{entry.version}
                </span>
                <span style={{ fontSize: '12px', opacity: 0.5 }}>{entry.date}</span>
              </div>
              <ul style={{ 
                margin: 0, 
                paddingLeft: '20px',
                fontSize: '13px',
                lineHeight: 1.6,
                opacity: 0.8,
              }}>
                {entry.changes.map((change, i) => (
                  <li key={i}>{change}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// Feedback Modal Component
function FeedbackModal({ isOpen, onClose }) {
  const [formData, setFormData] = useState({
    email: '',
    name: '',
    type: 'feature',
    title: '',
    description: '',
    notify_on_release: true,
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const response = await fetch('/api/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });

      const data = await response.json();

      if (data.success) {
        setSubmitted(true);
      } else {
        setError(data.error || 'Fehler beim Senden');
      }
    } catch (err) {
      setError('Verbindungsfehler');
    }
    setSubmitting(false);
  };

  const handleClose = () => {
    setFormData({
      email: '',
      name: '',
      type: 'feature',
      title: '',
      description: '',
      notify_on_release: true,
    });
    setSubmitted(false);
    setError(null);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div style={styles.modalOverlay} onClick={handleClose}>
      <div style={{...styles.modalContent, maxWidth: '450px'}} onClick={e => e.stopPropagation()}>
        <div style={styles.modalHeader}>
          <h2 style={{ margin: 0, fontSize: '18px' }}>
            {submitted ? '✅ Danke!' : '💬 Feedback geben'}
          </h2>
          <button
            onClick={handleClose}
            style={{
              background: 'none',
              border: 'none',
              color: '#fff',
              fontSize: '24px',
              cursor: 'pointer',
              padding: '0 8px',
            }}
          >
            ×
          </button>
        </div>
        <div style={styles.modalBody}>
          {submitted ? (
            <div style={{ textAlign: 'center', padding: '20px 0' }}>
              <div style={{ fontSize: '48px', marginBottom: '16px' }}>🎉</div>
              <p style={{ fontSize: '16px', marginBottom: '8px' }}>
                Dein Feedback wurde eingereicht!
              </p>
              <p style={{ fontSize: '13px', opacity: 0.7 }}>
                {formData.notify_on_release 
                  ? 'Du wirst per E-Mail benachrichtigt, wenn es umgesetzt wurde.'
                  : 'Wir schauen es uns an!'}
              </p>
              <button
                onClick={handleClose}
                style={{
                  marginTop: '20px',
                  padding: '10px 24px',
                  background: '#e30613',
                  border: 'none',
                  borderRadius: '8px',
                  color: '#fff',
                  fontSize: '14px',
                  cursor: 'pointer',
                }}
              >
                Schließen
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit}>
              {/* Typ-Auswahl */}
              <div style={{ marginBottom: '16px' }}>
                <label style={{ fontSize: '13px', opacity: 0.7, display: 'block', marginBottom: '8px' }}>
                  Was möchtest du mitteilen?
                </label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  {[
                    { value: 'feature', label: '✨ Feature-Wunsch', color: '#8b5cf6' },
                    { value: 'bug', label: '🐛 Bug melden', color: '#ef4444' },
                    { value: 'feedback', label: '💬 Feedback', color: '#06b6d4' },
                  ].map(opt => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setFormData({...formData, type: opt.value})}
                      style={{
                        flex: 1,
                        padding: '10px 8px',
                        borderRadius: '8px',
                        border: '2px solid',
                        borderColor: formData.type === opt.value ? opt.color : 'rgba(255,255,255,0.2)',
                        background: formData.type === opt.value ? `${opt.color}33` : 'transparent',
                        color: '#fff',
                        cursor: 'pointer',
                        fontSize: '12px',
                        fontWeight: 500,
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* E-Mail */}
              <div style={{ marginBottom: '16px' }}>
                <label style={{ fontSize: '13px', opacity: 0.7, display: 'block', marginBottom: '6px' }}>
                  E-Mail *
                </label>
                <input
                  type="email"
                  required
                  value={formData.email}
                  onChange={(e) => setFormData({...formData, email: e.target.value})}
                  placeholder="deine@email.de"
                  style={{
                    width: '100%',
                    padding: '12px',
                    borderRadius: '8px',
                    border: '1px solid rgba(255,255,255,0.2)',
                    background: 'rgba(255,255,255,0.1)',
                    color: '#fff',
                    fontSize: '14px',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              {/* Name (optional) */}
              <div style={{ marginBottom: '16px' }}>
                <label style={{ fontSize: '13px', opacity: 0.7, display: 'block', marginBottom: '6px' }}>
                  Name (optional)
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({...formData, name: e.target.value})}
                  placeholder="Dein Name"
                  style={{
                    width: '100%',
                    padding: '12px',
                    borderRadius: '8px',
                    border: '1px solid rgba(255,255,255,0.2)',
                    background: 'rgba(255,255,255,0.1)',
                    color: '#fff',
                    fontSize: '14px',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              {/* Titel */}
              <div style={{ marginBottom: '16px' }}>
                <label style={{ fontSize: '13px', opacity: 0.7, display: 'block', marginBottom: '6px' }}>
                  Kurze Beschreibung *
                </label>
                <input
                  type="text"
                  required
                  value={formData.title}
                  onChange={(e) => setFormData({...formData, title: e.target.value})}
                  placeholder="z.B. Favoriten-Haltestellen speichern"
                  style={{
                    width: '100%',
                    padding: '12px',
                    borderRadius: '8px',
                    border: '1px solid rgba(255,255,255,0.2)',
                    background: 'rgba(255,255,255,0.1)',
                    color: '#fff',
                    fontSize: '14px',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              {/* Beschreibung */}
              <div style={{ marginBottom: '16px' }}>
                <label style={{ fontSize: '13px', opacity: 0.7, display: 'block', marginBottom: '6px' }}>
                  Details *
                </label>
                <textarea
                  required
                  value={formData.description}
                  onChange={(e) => setFormData({...formData, description: e.target.value})}
                  placeholder="Beschreibe dein Anliegen genauer..."
                  rows={4}
                  style={{
                    width: '100%',
                    padding: '12px',
                    borderRadius: '8px',
                    border: '1px solid rgba(255,255,255,0.2)',
                    background: 'rgba(255,255,255,0.1)',
                    color: '#fff',
                    fontSize: '14px',
                    resize: 'vertical',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              {/* Benachrichtigung */}
              <label style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                marginBottom: '20px',
                cursor: 'pointer',
                fontSize: '13px',
              }}>
                <input
                  type="checkbox"
                  checked={formData.notify_on_release}
                  onChange={(e) => setFormData({...formData, notify_on_release: e.target.checked})}
                  style={{ width: '18px', height: '18px' }}
                />
                <span style={{ opacity: 0.8 }}>
                  Benachrichtige mich per E-Mail, wenn es umgesetzt wurde
                </span>
              </label>

              {error && (
                <p style={{ color: '#ef4444', fontSize: '13px', marginBottom: '16px' }}>{error}</p>
              )}

              <button
                type="submit"
                disabled={submitting}
                style={{
                  width: '100%',
                  padding: '14px',
                  borderRadius: '8px',
                  border: 'none',
                  background: '#e30613',
                  color: '#fff',
                  fontSize: '15px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  opacity: submitting ? 0.6 : 1,
                }}
              >
                {submitting ? 'Wird gesendet...' : 'Absenden'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

// === RELEVANT DISRUPTIONS ===
/**
 * Relevante Störungsmeldungen - nur Linien & Haltestelle die aktuell angezeigt werden
 * Wird unterhalb der Leave Timer Cards angezeigt
 */
function RelevantDisruptions({ disruptions, selectedStop, displayedLines, getLineColor }) {
  const [expanded, setExpanded] = useState(true); // Default expanded für bessere Sichtbarkeit

  if (!disruptions || !selectedStop) return null;

  // Filter: Nur Linienstörungen für aktuell angezeigte Linien
  // Bahn- UND Bus-Meldungen für die hier fahrenden Linien
  const relevantTramDisruptions = [...(disruptions.tram || []), ...(disruptions.bus || [])].filter(d =>
    displayedLines.includes(String(d.line))
  );

  // Filter: Nur Aufzug/Rolltreppe für die aktuell ausgewählte Haltestelle
  const stationName = selectedStop.name.toLowerCase();
  const relevantElevator = (disruptions.elevator || []).filter(e =>
    e.station.toLowerCase().includes(stationName) || stationName.includes(e.station.toLowerCase())
  );
  const relevantEscalator = (disruptions.escalator || []).filter(e =>
    e.station.toLowerCase().includes(stationName) || stationName.includes(e.station.toLowerCase())
  );

  const totalRelevant = relevantTramDisruptions.length + relevantElevator.length + relevantEscalator.length;

  if (totalRelevant === 0) return null;

  return (
    <div style={{
      margin: '16px',
      borderRadius: '12px',
      background: 'rgba(255, 152, 0, 0.1)',
      border: '1px solid rgba(255, 152, 0, 0.3)',
      overflow: 'hidden',
    }}>
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
        style={{
          display: 'flex',
          alignItems: 'center',
          padding: '12px 16px',
          cursor: 'pointer',
          gap: '10px',
          width: '100%',
          background: 'none',
          border: 0,
          color: 'inherit',
          textAlign: 'left',
        }}
      >
        <span style={{ fontSize: '18px' }}>⚠️</span>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: '14px', fontWeight: 600, marginBottom: '2px' }}>
            Aktuelle Störungen
          </div>
          <div style={{ fontSize: '12px', opacity: 0.7 }}>
            {relevantTramDisruptions.length > 0 && `${relevantTramDisruptions.length} Linie${relevantTramDisruptions.length > 1 ? 'n' : ''}`}
            {relevantTramDisruptions.length > 0 && (relevantElevator.length + relevantEscalator.length > 0) && ' • '}
            {relevantElevator.length > 0 && `${relevantElevator.length} Aufzug${relevantElevator.length > 1 ? 'e' : ''}`}
            {relevantElevator.length > 0 && relevantEscalator.length > 0 && ' • '}
            {relevantEscalator.length > 0 && `${relevantEscalator.length} Rolltreppe${relevantEscalator.length > 1 ? 'n' : ''}`}
          </div>
        </div>
        <span style={{ fontSize: '12px', opacity: 0.5 }} aria-hidden="true">{expanded ? '▼' : '▶'}</span>
      </button>

      {expanded && (
        <div style={{ padding: '0 16px 16px' }}>
          {/* Linienstörungen */}
          {relevantTramDisruptions.map((d, i) => (
            <div key={`tram-${i}`} style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '12px',
              padding: '10px 12px',
              marginBottom: i < relevantTramDisruptions.length - 1 ? '8px' : 0,
              background: 'rgba(255, 152, 0, 0.15)',
              borderRadius: '8px',
              border: '1px solid rgba(255, 152, 0, 0.25)',
            }}>
              <span style={{
                minWidth: '36px',
                height: '28px',
                borderRadius: '6px',
                background: getLineColor(d.line),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '14px',
                fontWeight: 700,
                color: '#fff',
                flexShrink: 0,
              }}>{d.line}</span>
              <span style={{ fontSize: '13px', lineHeight: 1.5, flex: 1 }}>
                <span style={{ fontWeight: 600 }}>{d.message}</span>
                {d.details && (
                  <details style={{ marginTop: '4px' }}>
                    <summary style={{ cursor: 'pointer', fontSize: '12px', opacity: 0.75 }}>Details</summary>
                    <span style={{ display: 'block', marginTop: '4px', opacity: 0.85 }}>{d.details}</span>
                  </details>
                )}
                {d.since && (
                  <span style={{ display: 'block', fontSize: '11px', opacity: 0.55, marginTop: '2px' }}>
                    seit {new Date(d.since).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} Uhr
                  </span>
                )}
              </span>
            </div>
          ))}

          {/* Aufzugstörungen an dieser Haltestelle */}
          {relevantElevator.length > 0 && (
            <div style={{
              marginTop: relevantTramDisruptions.length > 0 ? '12px' : 0,
              padding: '10px 12px',
              background: 'rgba(255, 152, 0, 0.1)',
              borderRadius: '8px',
            }}>
              <div style={{ fontSize: '13px', fontWeight: 600, marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span>🛗</span>
                <span>Aufzug außer Betrieb</span>
              </div>
              {relevantElevator.map((e, i) => (
                <div key={`elev-${i}`} style={{ fontSize: '12px', opacity: 0.9, padding: '4px 0 4px 24px' }}>
                  {e.station}
                </div>
              ))}
            </div>
          )}

          {/* Fahrtreppenstörungen an dieser Haltestelle */}
          {relevantEscalator.length > 0 && (
            <div style={{
              marginTop: (relevantTramDisruptions.length > 0 || relevantElevator.length > 0) ? '12px' : 0,
              padding: '10px 12px',
              background: 'rgba(255, 152, 0, 0.1)',
              borderRadius: '8px',
            }}>
              <div style={{ fontSize: '13px', fontWeight: 600, marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span>↗️</span>
                <span>Rolltreppe außer Betrieb</span>
              </div>
              {relevantEscalator.map((e, i) => (
                <div key={`esc-${i}`} style={{ fontSize: '12px', opacity: 0.9, padding: '4px 0 4px 24px' }}>
                  {e.station}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// === MAIN COMPONENT ===
export default function HomeClient() {
  const [departures, setDepartures] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [walkTime, setWalkTime] = useState(6);
  const [selectedStop, setSelectedStop] = useState(null);
  const [selectedLines, setSelectedLines] = useState([]);
  const [selectedDirections, setSelectedDirections] = useState([]);
  const [availableLines, setAvailableLines] = useState([]);
  const [availableDirections, setAvailableDirections] = useState([]);
  const [showSettings, setShowSettings] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [showChangelog, setShowChangelog] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const [currentTime, setCurrentTime] = useState(null); // erst im Browser setzen (verhindert Hydration-Fehler)
  const [lastUpdate, setLastUpdate] = useState(null);
  const [tick, setTick] = useState(0);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [displayCount, setDisplayCount] = useState(10);
  const [disruptions, setDisruptions] = useState(null);
  const [disruptedLines, setDisruptedLines] = useState(new Set());
  const [showLineMap, setShowLineMap] = useState(false);
  const [favorites, setFavorites] = useState([]);
  const [recents, setRecents] = useState([]);
  const [isOnline, setIsOnline] = useState(true);
  const [isDesktop, setIsDesktop] = useState(false);
  const [toast, setToast] = useState(null);
  const [modeFilter, setModeFilter] = useState('all');
  const [openDepId, setOpenDepId] = useState(null);
  const [clockOffset, setClockOffset] = useState(0); // Korrektur für falsch gestellte Geräte-Uhren

  const walkTimeSeconds = walkTime * 60;
  const selectedStopRef = useRef(null);
  const prevStopIdRef = useRef(undefined);
  const searchOpenRef = useRef(false);
  selectedStopRef.current = selectedStop;
  searchOpenRef.current = searchOpen;

  // Load settings from localStorage on mount (with v2 → v3 migration) + Deep-Link ?h=
  useEffect(() => {
    setFavorites(loadFavorites());
    setRecents(getRecentSearches(RECENTS_KEY));
    setIsOnline(typeof navigator === 'undefined' ? true : navigator.onLine !== false);
    setIsDesktop(window.matchMedia?.('(hover: hover) and (pointer: fine)').matches ?? false);

    const saved = loadSettings();
    let initialStop = null;

    if (!saved.version || saved.version < 3) {
      const v2Settings = loadSettingsUtil('kvb-monitor-settings-v2');
      if (v2Settings && Object.keys(v2Settings).length > 0) {
        if (v2Settings.walkTime) setWalkTime(v2Settings.walkTime);
        initialStop = v2Settings.selectedStop || null;
        if (v2Settings.selectedLines) setSelectedLines(v2Settings.selectedLines);
      }
    } else {
      if (saved.walkTime) setWalkTime(saved.walkTime);
      initialStop = saved.selectedStop || null;
      if (saved.selectedLines) setSelectedLines(saved.selectedLines);
      if (saved.selectedDirections) setSelectedDirections(saved.selectedDirections);
      if (saved.modeFilter && MODE_LABELS[saved.modeFilter]) setModeFilter(saved.modeFilter);
    }

    const params = new URLSearchParams(window.location.search);
    const linkedId = params.get('h') || params.get('stop');
    if (linkedId && /^\d{5,10}$/.test(linkedId) && String(initialStop?.id) !== linkedId) {
      // Deep-Link hat Vorrang vor gespeicherter Haltestelle – Filter gelten dann nicht
      setSelectedLines([]);
      setSelectedDirections([]);
      const fallbackName = params.get('n') || 'Haltestelle';
      initialStop = { id: linkedId, name: fallbackName };
      loadStationIndex()
        .then(idx => {
          const st = getStationById(idx, linkedId);
          if (st) setSelectedStop(prev => (prev && String(prev.id) === linkedId ? { ...prev, ...st, id: String(st.id) } : prev));
        })
        .catch(() => {});
    }

    prevStopIdRef.current = initialStop ? String(initialStop.id) : null;
    setSelectedStop(initialStop);
    setSettingsLoaded(true);

    // App-Shortcut "Haltestelle suchen" (?suche=1) → Suche direkt öffnen
    if (params.has('suche')) {
      params.delete('suche');
      const qs = params.toString();
      window.history.replaceState(null, '', window.location.pathname + (qs ? `?${qs}` : ''));
      setTimeout(() => openSearch(), 0);
    }
  }, []);

  // Filter nur bei echtem Haltestellenwechsel zurücksetzen (nicht beim Laden)
  useEffect(() => {
    if (!settingsLoaded) return;
    const id = selectedStop ? String(selectedStop.id) : null;
    if (prevStopIdRef.current === id) return;
    prevStopIdRef.current = id;
    setSelectedLines([]);
    setSelectedDirections([]);
    setDepartures([]);
    setError(null);
    setLoading(!!id);
    setLastUpdate(null);
    setDisplayCount(10);
  }, [selectedStop?.id, settingsLoaded]);

  // Save settings when they change
  useEffect(() => {
    if (!settingsLoaded) return;
    saveSettings({
      walkTime,
      selectedStop,
      selectedLines,
      selectedDirections,
      modeFilter,
    });
  }, [walkTime, selectedStop, selectedLines, selectedDirections, modeFilter, settingsLoaded]);

  // URL mit aktueller Haltestelle synchron halten (teilbar, Lesezeichen)
  useEffect(() => {
    if (!settingsLoaded) return;
    const url = stopUrl(selectedStop);
    if (url && url !== window.location.pathname + window.location.search + window.location.hash) {
      window.history.replaceState(window.history.state, '', url);
    }
    document.title = selectedStop ? `${selectedStop.name} – Live-Abfahrten | KVB Monitor` : 'KVB Live Monitor – Abfahrten in Köln';
  }, [selectedStop, settingsLoaded]);

  // Update every second
  useEffect(() => {
    setCurrentTime(new Date());
    const timer = setInterval(() => {
      setCurrentTime(new Date());
      setTick(t => t + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // === Suche öffnen/schließen (mit Zurück-Taste auf dem Handy) ===
  const openSearch = useCallback(() => {
    if (searchOpenRef.current) return;
    setShowSettings(false);
    setSearchOpen(true);
    try { window.history.pushState({ ...(window.history.state || {}), kvbSearch: true }, ''); } catch {}
  }, []);

  const closeSearch = useCallback(() => {
    if (!searchOpenRef.current) return;
    setSearchOpen(false);
    if (window.history.state?.kvbSearch) window.history.back();
  }, []);

  useEffect(() => {
    const onPop = () => {
      if (searchOpenRef.current) setSearchOpen(false);
      // URL nach dem Zurückspringen wieder auf aktuelle Haltestelle setzen
      const url = stopUrl(selectedStopRef.current);
      if (url) window.history.replaceState(window.history.state, '', url);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Tastatur-Kürzel: "/" oder Strg/Cmd+K → Suche
  useEffect(() => {
    const onKey = (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      const typing = tag === 'input' || tag === 'textarea' || e.target?.isContentEditable;
      if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        openSearch();
      } else if (e.key === '/' && !typing) {
        e.preventDefault();
        openSearch();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openSearch]);

  // Body-Scroll sperren solange die Suche offen ist
  useEffect(() => {
    if (!searchOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [searchOpen]);

  const showToast = useCallback((text) => {
    setToast(text);
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => setToast(null), 2200);
  }, []);

  const selectStation = useCallback((station) => {
    const stop = {
      id: String(station.id),
      name: station.name,
      district: station.district || '',
      place: station.place || '',
      modes: station.modes || '',
    };
    addRecentSearch(RECENTS_KEY, stop, 8);
    setRecents(getRecentSearches(RECENTS_KEY));
    setSelectedStop(stop);
    setShowLineMap(false);
    setShowSettings(false);
    closeSearch();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [closeSearch]);

  const isFavorite = useCallback((id) => favorites.some(f => String(f.id) === String(id)), [favorites]);

  const toggleFavorite = useCallback((station) => {
    setFavorites(prev => {
      const exists = prev.some(f => String(f.id) === String(station.id));
      const next = exists
        ? prev.filter(f => String(f.id) !== String(station.id))
        : [...prev, { id: String(station.id), name: station.name, district: station.district || '', place: station.place || '', modes: station.modes || '' }];
      saveSettingsUtil(FAVORITES_KEY, { stations: next });
      showToast(exists ? `${station.name} aus Favoriten entfernt` : `★ ${station.name} gespeichert`);
      return next;
    });
  }, [showToast]);

  const clearRecents = useCallback(() => {
    clearRecentSearches(RECENTS_KEY);
    setRecents([]);
  }, []);

  const shareStop = useCallback(async () => {
    if (!selectedStop) return;
    const url = `${window.location.origin}/?h=${selectedStop.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `${selectedStop.name} – KVB Live`, url });
      } else {
        await navigator.clipboard.writeText(url);
        showToast('Link kopiert');
      }
    } catch { /* abgebrochen */ }
  }, [selectedStop, showToast]);

  // Schnellwechsel-Leiste: aktuelle Haltestelle + Favoriten + Zuletzt
  const quickSwitch = useMemo(() => {
    const out = [];
    const seen = new Set();
    const push = (s, fav) => {
      const id = String(s.id);
      if (seen.has(id)) return;
      seen.add(id);
      out.push({ ...s, id, _fav: fav });
    };
    favorites.forEach(f => push(f, true));
    if (selectedStop) push(selectedStop, isFavorite(selectedStop.id));
    recents.forEach(r => push(r, false));
    return out.slice(0, 10);
  }, [favorites, recents, selectedStop, isFavorite]);

  // Extract available lines and directions from departures
  useEffect(() => {
    if (departures.length > 0) {
      // Extract unique lines and sort
      const lines = [...new Set(departures.map(d => d.line))].sort((a, b) => {
        return a.localeCompare(b, undefined, { numeric: true });
      });
      setAvailableLines(lines);

      // Extract unique directions - filtered by selected lines if any
      const filteredDepartures = selectedLines.length > 0
        ? departures.filter(dep => selectedLines.includes(dep.line))
        : departures;

      const directions = extractDirections(filteredDepartures, 'Köln');
      setAvailableDirections(directions);

      // Clean up selected directions that are no longer available
      if (selectedDirections.length > 0) {
        const validDirections = selectedDirections.filter(dir => directions.some(d => d === dir || d.includes(dir) || dir.includes(d)));
        if (validDirections.length !== selectedDirections.length) {
          setSelectedDirections(validDirections);
        }
      }
    } else {
      setAvailableLines([]);
      setAvailableDirections([]);
    }
  }, [departures, selectedLines]);

  // Filter departures: Linien-Filter + Richtungs-Filter
  const nowMs = (currentTime ? currentTime.getTime() : Date.now()) + clockOffset;
  const availableModes = ['bahn', 'bus', 'zug'].filter(m => departures.some(d => modeOf(d.motType) === m));
  // Gespeicherter Filter greift nur, wenn es das Verkehrsmittel hier überhaupt gibt
  const effectiveMode = modeFilter !== 'all' && availableModes.includes(modeFilter) ? modeFilter : 'all';

  const departuresWithTime = departures
    .filter(dep => effectiveMode === 'all' || modeOf(dep.motType) === effectiveMode)
    // Linien-Filter (wenn aktiv)
    .filter(dep => selectedLines.length === 0 || selectedLines.includes(dep.line))
    // NEU: Richtungs-Filter (wenn aktiv)
    .filter(dep => {
      if (selectedDirections.length === 0) return true; // Alle Richtungen
      const normalized = normalizeDirection(dep.direction, 'Köln');
      return selectedDirections.some(selected => normalized.includes(selected));
    })
    .map(dep => {
      // Exakt über Zeitstempel (Datum, Mitternacht, Zeitzone); Fallback für alte API-Antworten
      const secondsUntil = dep.realtimeEpoch
        ? Math.round((dep.realtimeEpoch - nowMs) / 1000)
        : calculateSecondsUntil(dep.realtimeHour, dep.realtimeMinute);
      return { ...dep, secondsUntil, minutesUntil: Math.floor(secondsUntil / 60) };
    })
    // Filter: Bahnen die mehr als 1 Minute vorbei sind ausblenden
    .filter(dep => dep.secondsUntil > -60)
    .sort((a, b) => a.secondsUntil - b.secondsUntil);

  // Ausfälle in der nächsten Stunde (für Hinweis über der Liste)
  const cancelledSoon = departuresWithTime.filter(d => d.cancelled && d.secondsUntil < 3600).length;

  // Fetch departures
  const stopId = selectedStop ? String(selectedStop.id) : null;
  const inFlightRef = useRef(false);

  const fetchDepartures = useCallback(async (showRefreshIndicator = false) => {
    if (!stopId) {
      setLoading(false);
      setDepartures([]);
      return;
    }
    if (inFlightRef.current && !showRefreshIndicator) return;
    inFlightRef.current = true;
    if (showRefreshIndicator) setRefreshing(true);
    const requestedId = stopId;

    try {
      const response = await fetch(`/api/departures/${requestedId}?limit=200`, { cache: 'no-store' });
      const data = await response.json();
      // Antwort verwerfen, falls inzwischen eine andere Haltestelle gewählt wurde
      if (String(selectedStopRef.current?.id) !== requestedId) return;

      if (data.success) {
        if (data.serverTime) {
          const age = parseInt(response.headers.get('age') || '0', 10) || 0;
          const offset = data.serverTime + age * 1000 - Date.now();
          // nur grob falsche Uhren korrigieren (CDN-Cache macht die Server-Zeit ein paar Sekunden ungenau)
          setClockOffset(Math.abs(offset) > 60000 ? offset : 0);
        }
        setDepartures(data.departures);
        setLastUpdate(new Date());
        setError(null);
      } else {
        setError(data.error || 'Fehler beim Laden');
      }
    } catch (err) {
      if (String(selectedStopRef.current?.id) === requestedId) setError('Verbindungsfehler');
    } finally {
      inFlightRef.current = false;
      if (String(selectedStopRef.current?.id) === requestedId) setLoading(false);
      setRefreshing(false);
    }
  }, [stopId]);

  const handleManualRefresh = () => {
    fetchDepartures(true);
  };

  // Live-Aktualisierung alle 10 s – pausiert im Hintergrund, sofortiges Update beim Zurückkehren
  useEffect(() => {
    if (!settingsLoaded) return;
    fetchDepartures();
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') fetchDepartures();
    }, 10000);
    const onVisible = () => { if (document.visibilityState === 'visible') fetchDepartures(); };
    const onOnline = () => { setIsOnline(true); fetchDepartures(); };
    const onOffline = () => setIsOnline(false);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [fetchDepartures, settingsLoaded]);

  const secondsSinceUpdate = lastUpdate && currentTime
    ? Math.max(0, Math.round((currentTime - lastUpdate) / 1000))
    : null;
  const liveState = !isOnline ? 'offline' : error ? 'error' : secondsSinceUpdate == null ? 'loading' : secondsSinceUpdate > 40 ? 'stale' : 'live';
  const activeFilterCount = selectedLines.length + selectedDirections.length;

  // Fetch disruptions
  const fetchDisruptions = useCallback(async () => {
    try {
      const res = await fetch('/api/disruptions');
      const data = await res.json();
      setDisruptions(data);
      
      // Betroffene Linien extrahieren
      const affected = new Set();
      data.tram?.forEach(d => affected.add(d.line));
      data.bus?.forEach(d => affected.add(d.line));
      setDisruptedLines(affected);
    } catch (e) {
      console.error('Disruptions fetch error:', e);
    }
  }, []);

  // Disruptions laden und alle 5 Minuten aktualisieren
  useEffect(() => {
    fetchDisruptions();
    const interval = setInterval(fetchDisruptions, 300000);
    return () => clearInterval(interval);
  }, [fetchDisruptions]);

  // Infinite Scroll: Mehr anzeigen wenn User scrollt
  useEffect(() => {
    const handleScroll = () => {
      // Prüfe ob User am Ende der Seite ist
      const scrollPosition = window.innerHeight + window.scrollY;
      const pageHeight = document.documentElement.scrollHeight;

      // Wenn noch 200px bis zum Ende → lade mehr
      if (scrollPosition >= pageHeight - 200) {
        if (displayCount < departuresWithTime.length) {
          setDisplayCount(prev => Math.min(prev + 20, departuresWithTime.length));
        }
      }
    };

    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, [displayCount, departuresWithTime.length]);

  // Get main directions for leave timer
  const mainDirections = findMainDirections(departuresWithTime, walkTimeSeconds, selectedDirections);

  // Get list of displayed lines for disruption filtering
  const displayedLines = [...new Set(departuresWithTime.map(dep => dep.line))];

  return (
    <div style={{
      minHeight: '100vh',
      background: 'linear-gradient(180deg, #0a0a0f 0%, #12121a 100%)',
      color: '#fff',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    }}>
      <a href="#hauptinhalt" className="skip-link">Zum Inhalt springen</a>

      {/* Header */}
      <header className="app-header">
        <div className="hdr-row">
          <button
            type="button"
            className="hdr-logo"
            onClick={() => { setShowLineMap(false); openSearch(); }}
            aria-label="Haltestelle suchen"
            title="Haltestelle suchen"
          >
            KVB
          </button>

          <button
            type="button"
            className="hdr-station"
            onClick={openSearch}
            aria-haspopup="dialog"
            aria-label={selectedStop ? `Aktuelle Haltestelle ${selectedStop.name}. Tippen zum Wechseln.` : 'Haltestelle suchen'}
          >
            <span className="hdr-station-name">
              {selectedStop ? selectedStop.name : 'Haltestelle wählen'}
            </span>
            <span className="hdr-station-sub">
              {selectedStop?.district ? `${selectedStop.district} · ` : ''}
              <span className="hdr-station-cta">
                <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" strokeWidth="2.4"/><path d="M20 20l-4-4" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"/></svg>
                {selectedStop ? 'Wechseln' : 'Suchen'}
              </span>
            </span>
          </button>

          <div className="hdr-actions">
            {selectedStop && (
              <button
                type="button"
                className={`hdr-btn${isFavorite(selectedStop.id) ? ' is-fav' : ''}`}
                onClick={() => toggleFavorite(selectedStop)}
                aria-pressed={isFavorite(selectedStop.id)}
                aria-label={isFavorite(selectedStop.id) ? 'Aus Favoriten entfernen' : 'Als Favorit speichern'}
                title={isFavorite(selectedStop.id) ? 'Aus Favoriten entfernen' : 'Als Favorit speichern'}
              >
                {isFavorite(selectedStop.id) ? '★' : '☆'}
              </button>
            )}
            {selectedStop && !showLineMap && (
              <button
                type="button"
                className={`hdr-btn${showSettings ? ' is-on' : ''}`}
                onClick={() => setShowSettings(v => !v)}
                aria-expanded={showSettings}
                aria-controls="filter-panel"
                aria-label={`Filter und Gehzeit${activeFilterCount ? `, ${activeFilterCount} aktiv` : ''}`}
                title="Filter & Gehzeit"
              >
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"/></svg>
                {activeFilterCount > 0 && <span className="hdr-badge">{activeFilterCount}</span>}
              </button>
            )}
          </div>
        </div>

        {/* Schnellwechsel: Favoriten + zuletzt genutzt */}
        {quickSwitch.length > 0 && (
          <nav className="hdr-chips" aria-label="Schnellwechsel Haltestellen">
            {quickSwitch.map(st => {
              const current = selectedStop && String(selectedStop.id) === st.id;
              return (
                <button
                  type="button"
                  key={st.id}
                  className={`chip${current ? ' is-current' : ''}`}
                  aria-current={current ? 'true' : undefined}
                  onClick={() => (current ? null : selectStation(st))}
                >
                  {st._fav && <span className="chip-star" aria-label="Favorit">★</span>}
                  {st.name}
                </button>
              );
            })}
            <button type="button" className="chip chip--add" onClick={openSearch}>
              + Andere
            </button>
          </nav>
        )}

        {/* Ansicht + Live-Status */}
        <div className="hdr-tabs">
          <div className="tabs" role="tablist" aria-label="Ansicht">
            <button
              type="button"
              role="tab"
              aria-selected={!showLineMap}
              className={`tab${!showLineMap ? ' is-on' : ''}`}
              onClick={() => setShowLineMap(false)}
            >
              Abfahrten
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={showLineMap}
              className={`tab${showLineMap ? ' is-on' : ''}`}
              onClick={() => { setShowLineMap(true); setShowSettings(false); }}
            >
              <span className="tab-dot" aria-hidden="true" />Linie 5 Karte
            </button>
          </div>
          <button
            type="button"
            className={`live live--${selectedStop ? liveState : 'idle'}`}
            onClick={handleManualRefresh}
            disabled={!selectedStop}
            aria-label={selectedStop ? `Live-Daten ${formatAge(secondsSinceUpdate) || 'laden'}. Jetzt aktualisieren.` : 'Uhrzeit'}
            title="Jetzt aktualisieren"
          >
            <span className={`live-dot${refreshing ? ' is-spinning' : ''}`} aria-hidden="true" />
            <span className={`live-clock${selectedStop ? ' live-clock--narrow-hide' : ''}`} suppressHydrationWarning>
              {currentTime ? currentTime.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '--:--:--'}
            </span>
            {selectedStop && (
              <span className="live-label">
                {liveState === 'offline' ? 'Offline' : liveState === 'error' ? 'Fehler' : liveState === 'loading' ? 'lädt…' : liveState === 'stale' ? formatAge(secondsSinceUpdate) : 'Live'}
              </span>
            )}
          </button>
        </div>
      </header>

      {!isOnline && (
        <div className="offline-bar" role="status">Keine Internetverbindung – Abfahrten werden aktualisiert, sobald du wieder online bist.</div>
      )}

      {/* Settings Panel */}
      {showSettings && selectedStop && !showLineMap && (
        <div id="filter-panel" className="filter-panel" style={styles.settingsPanel}>
          <div className="filter-panel-inner">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
            <div style={{ fontSize: '16px', fontWeight: 700 }}>Filter & Gehzeit</div>
            <button type="button" className="panel-close" onClick={() => setShowSettings(false)} aria-label="Filter schließen">Fertig</button>
          </div>
          {/* Linienfilter */}
          {availableLines.length > 0 && (
            <div style={{ marginBottom: '20px' }}>
              <div style={{ fontSize: '13px', fontWeight: 600, marginBottom: '8px', opacity: 0.9 }}>
                🚋 Linien
              </div>
              <LineFilter
                availableLines={availableLines}
                selectedLines={selectedLines}
                onChange={setSelectedLines}
                getLineColor={getLineColor}
              />
            </div>
          )}

          {/* Richtungsfilter */}
          {availableDirections.length > 0 && (
            <div style={{ marginBottom: '20px' }}>
              <div style={{ fontSize: '13px', fontWeight: 600, marginBottom: '8px', opacity: 0.9 }}>
                🎯 Richtungen
              </div>
              <DirectionFilter
                availableDirections={availableDirections}
                selectedDirections={selectedDirections}
                onChange={setSelectedDirections}
                accentColor="#e30613"
              />
            </div>
          )}

          {/* Gehzeit */}
          <div style={{ paddingTop: '12px', borderTop: '1px solid rgba(255,255,255,0.1)' }}>
            <div style={{ fontSize: '13px', fontWeight: 600, marginBottom: '8px', opacity: 0.9 }}>
              🚶 Gehzeit zur Haltestelle
            </div>
            <WalkTimeStepper value={walkTime} onChange={setWalkTime} accentColor="#e30613" />
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', paddingTop: '16px', marginTop: '16px', borderTop: '1px solid rgba(255,255,255,0.1)' }}>
            <button type="button" className="panel-btn" onClick={shareStop}>🔗 Link zu {selectedStop.name} teilen</button>
            {activeFilterCount > 0 && (
              <button type="button" className="panel-btn" onClick={() => { setSelectedLines([]); setSelectedDirections([]); }}>✕ Filter zurücksetzen</button>
            )}
          </div>
          </div>
        </div>
      )}

      {/* Line 5 Map View */}
      {showLineMap && (
        <Line5Map
          selectedStop={selectedStop}
          departures={departures.filter(d => !d.cancelled)}
        />
      )}

      {/* Leave Timer */}
      {!showLineMap && mainDirections.length > 0 && (
        <div style={styles.leaveTimerContainer}>
          <div style={{
            ...styles.leaveTimerGrid,
            gridTemplateColumns: mainDirections.length === 1 ? '1fr' : '1fr 1fr',
          }}>
            {mainDirections.map(dir => (
              <LeaveTimerCard
                key={dir.name}
                direction={dir}
                walkTimeSeconds={walkTimeSeconds}
              />
            ))}
          </div>
        </div>
      )}

      {/* Live Map - TEMPORARILY DISABLED */}
      {/* TODO: Re-enable after further development */}
      {false && selectedStop && (
        <MapContainer
          selectedStation={selectedStop}
          selectedLines={selectedLines}
          city="cologne"
          accentColor="#e30613"
        />
      )}

      {/* Hinweis wenn keine erreichbaren Bahnen */}
      {!showLineMap && !loading && departuresWithTime.length > 0 && mainDirections.length === 0 && (
        <div style={styles.leaveTimerContainer}>
          <div style={{ textAlign: 'center', padding: '20px', opacity: 0.7 }}>
            <p style={{ fontSize: '14px' }}>⏰ Keine Bahn mehr erreichbar mit {walkTime} min Gehzeit</p>
            <p style={{ fontSize: '12px', marginTop: '8px' }}>Warte auf die nächsten Abfahrten...</p>
          </div>
        </div>
      )}

      {/* Relevant Disruptions - unterhalb der Leave Timer Cards */}
      {!showLineMap && <RelevantDisruptions
        disruptions={disruptions}
        selectedStop={selectedStop}
        displayedLines={displayedLines}
        getLineColor={getLineColor}
      />}

      {/* Active Filter Info */}
      {!showLineMap && (selectedLines.length > 0 || selectedDirections.length > 0) && (
        <div style={{
          background: 'rgba(227, 6, 19, 0.1)',
          borderBottom: '1px solid rgba(227, 6, 19, 0.3)',
          padding: '8px 16px',
          fontSize: '12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '8px',
          flexWrap: 'wrap',
        }}>
          {selectedLines.length > 0 && (
            <>
              <span>Linie{selectedLines.length > 1 ? 'n' : ''}:</span>
              {selectedLines.map(line => (
                <span key={line} style={{
                  background: getLineColor(line),
                  padding: '2px 8px',
                  borderRadius: '4px',
                  fontWeight: 600,
                }}>
                  {line}
                </span>
              ))}
            </>
          )}
          {selectedLines.length > 0 && selectedDirections.length > 0 && <span>•</span>}
          {selectedDirections.length > 0 && (
            <span style={{
              maxWidth: '250px',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}>Richtung{selectedDirections.length > 1 ? 'en' : ''}: {selectedDirections.join(', ')}</span>
          )}
          <button
            onClick={() => {
              setSelectedLines([]);
              setSelectedDirections([]);
            }}
            style={{
              background: 'none',
              border: 'none',
              color: '#ff6b6b',
              cursor: 'pointer',
              fontSize: '12px',
              marginLeft: '8px',
            }}
          >
            ✕ Filter aufheben
          </button>
        </div>
      )}

      {/* Main Content */}
      {!showLineMap && <main id="hauptinhalt" style={styles.main} tabIndex={-1}>
        {!selectedStop ? (
          <div style={{ padding: '20px 0' }}>
            <h1 style={{ fontSize: '24px', fontWeight: 800, marginBottom: '4px' }}>
              Wann fährt deine Bahn?
            </h1>
            <p style={{ fontSize: '14px', opacity: 0.65, marginBottom: '16px' }}>
              Live-Abfahrten für alle Haltestellen in Köln – inkl. Losgeh-Timer.
            </p>
            {settingsLoaded && (
              <StationSearch
                variant="inline"
                autoFocus={isDesktop && !searchOpen}
                onSelect={selectStation}
                favorites={favorites}
                recents={recents}
                popular={QUICK_STATIONS}
                isFavorite={isFavorite}
                onToggleFavorite={toggleFavorite}
                onClearRecents={clearRecents}
              />
            )}
          </div>
        ) : loading ? (
          <div style={{ textAlign: 'center', padding: '40px' }}>
            <div style={{
              width: '40px',
              height: '40px',
              border: '3px solid rgba(255,255,255,0.2)',
              borderTopColor: '#e30613',
              borderRadius: '50%',
              margin: '0 auto 16px',
              animation: 'spin 1s linear infinite',
            }} />
            <p style={{ opacity: 0.7 }}>Lade Live-Daten...</p>
          </div>
        ) : error && departures.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px' }} role="alert">
            <p style={{ color: '#ff6b6b', marginBottom: '16px' }}>
              {error === 'Verbindungsfehler' ? 'Keine Verbindung zum Server.' : `Abfahrten konnten nicht geladen werden (${error}).`}
            </p>
            <button
              onClick={() => fetchDepartures(true)}
              style={{
                padding: '10px 20px',
                background: '#e30613',
                border: 'none',
                borderRadius: '8px',
                color: '#fff',
                cursor: 'pointer',
              }}
            >
              Erneut versuchen
            </button>
          </div>
        ) : (
          <>
            {error && (
              <div className="soft-error" role="status">
                ⚠️ Aktualisierung fehlgeschlagen – du siehst den Stand von {lastUpdate ? lastUpdate.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : 'eben'}.
                <button type="button" onClick={() => fetchDepartures(true)}>Erneut versuchen</button>
              </div>
            )}

            {availableModes.length > 1 && (
              <div className="mode-filter" role="radiogroup" aria-label="Verkehrsmittel">
                {[{ key: 'all', label: 'Alle' }, ...availableModes.map(m => ({ key: m, label: MODE_LABELS[m] }))].map(opt => (
                  <button
                    key={opt.key}
                    type="button"
                    role="radio"
                    aria-checked={effectiveMode === opt.key}
                    className={`mode-chip${effectiveMode === opt.key ? ' is-on' : ''}`}
                    onClick={() => setModeFilter(opt.key)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {departuresWithTime.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px', opacity: 0.7 }}>
                <p style={{ fontSize: '14px' }}>Keine Abfahrten gefunden</p>
                {(selectedLines.length > 0 || selectedDirections.length > 0 || effectiveMode !== 'all') && (
                  <p style={{ fontSize: '12px', marginTop: '8px' }}>
                    Versuche den Filter anzupassen
                  </p>
                )}
              </div>
            ) : (
            <>
            <div className="list-head">
              <span>{(selectedLines.length > 0 || selectedDirections.length > 0 || effectiveMode !== 'all') ? 'Gefilterte Abfahrten' : 'Alle Abfahrten'}</span>
              {cancelledSoon > 0 && (
                <button
                  type="button"
                  className="list-head-cancel"
                  onClick={() => {
                    // Liste so weit aufklappen, dass die erste Ausfall-Fahrt sichtbar ist, und hinspringen
                    const idx = departuresWithTime.findIndex(d => d.cancelled);
                    if (idx < 0) return;
                    if (idx >= displayCount) setDisplayCount(idx + 5);
                    setTimeout(() => {
                      const el = document.querySelector('.dep--cancelled');
                      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      el?.classList.add('dep--flash');
                      setTimeout(() => el?.classList.remove('dep--flash'), 1600);
                    }, 50);
                  }}
                  aria-label={`${cancelledSoon} ${cancelledSoon === 1 ? 'Fahrt fällt' : 'Fahrten fallen'} in der nächsten Stunde aus. Zur ersten springen.`}
                >
                  {cancelledSoon} {cancelledSoon === 1 ? 'Fahrt fällt' : 'Fahrten fallen'} aus ↓
                </button>
              )}
            </div>
            <ul className="dep-list" aria-label="Abfahrten">
              {departuresWithTime.slice(0, displayCount).map(dep => {
                const isUnreachable = !dep.cancelled && dep.secondsUntil < walkTimeSeconds;
                const isDisrupted = disruptedLines.has(dep.line);
                const isOpen = openDepId === dep.id;
                const hasInfo = dep.infos && dep.infos.length > 0;
                const countdown = dep.secondsUntil < -30 ? 'weg' : dep.secondsUntil <= 30 ? 'jetzt' : `${dep.minutesUntil}'`;
                const a11y = `Linie ${dep.line} nach ${getShortDirection(dep.direction)}, ${
                  dep.cancelled ? `fällt aus (geplant ${dep.plannedTimeFormatted})`
                    : `${countdown === 'jetzt' ? 'jetzt' : countdown === 'weg' ? 'abgefahren' : `in ${dep.minutesUntil} Minuten`}, ${dep.realtimeTimeFormatted} Uhr${dep.delay > 0 ? `, ${dep.delay} Minuten Verspätung` : ''}`
                }${dep.platform ? `, Gleis ${dep.platform}` : ''}${hasInfo ? ', mit Hinweis' : ''}`;
                return (
                  <li
                    key={dep.id}
                    className={`dep${dep.cancelled ? ' dep--cancelled' : ''}${isUnreachable ? ' dep--tight' : ''}${isDisrupted ? ' dep--disrupted' : ''}`}
                  >
                    <div
                      className="dep-main"
                      aria-label={a11y}
                      role={hasInfo ? 'button' : undefined}
                      tabIndex={hasInfo ? 0 : undefined}
                      aria-expanded={hasInfo ? isOpen : undefined}
                      onClick={hasInfo ? () => setOpenDepId(isOpen ? null : dep.id) : undefined}
                      onKeyDown={hasInfo ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpenDepId(isOpen ? null : dep.id); } } : undefined}
                    >
                      <div className={`dep-line${String(dep.line).length > 3 ? ' dep-line--long' : ''}`} style={{ background: dep.cancelled ? '#555' : getLineColor(dep.line) }} aria-hidden="true">
                        {dep.line}
                        {isDisrupted && !dep.cancelled && <span className="dep-line-flag">!</span>}
                      </div>
                      <div className="dep-body" aria-hidden="true">
                        <div className="dep-dir">
                          <span className="dep-dir-text">{getShortDirection(dep.direction)}</span>
                        </div>
                        <div className="dep-meta">
                          {dep.cancelled ? (
                            <>
                              <span className="tag tag--cancel">Fällt aus</span>
                              <span className="dep-strike">{dep.plannedTimeFormatted}</span>
                            </>
                          ) : (
                            <>
                              <span className={dep.delay > 0 ? 'dep-time dep-time--late' : 'dep-time'}>{dep.realtimeTimeFormatted}</span>
                              {dep.delay > 0 && <span className="dep-delay">+{dep.delay}</span>}
                              {dep.early > 0 && <span className="dep-early">−{dep.early}</span>}
                              {dep.isRealtime ? <span className="tag tag--live">LIVE</span> : <span className="tag tag--plan">Plan</span>}
                              {dep.extraTrip && <span className="tag tag--extra">Zusatzfahrt</span>}
                              {isUnreachable && dep.secondsUntil > 30 && <span className="dep-tight">zu knapp</span>}
                            </>
                          )}
                          {dep.platform && <span className="dep-platform">Gl. {dep.platform}</span>}
                          {hasInfo && <span className="tag tag--info">ⓘ Hinweis</span>}
                        </div>
                      </div>
                      <div className="dep-count" aria-hidden="true">
                        {dep.cancelled ? <span className="dep-count-cancel">✕</span> : countdown}
                      </div>
                    </div>
                    {hasInfo && isOpen && (
                      <div className="dep-info">
                        {dep.infos.map((info, i) => (
                          <div key={i} className="dep-info-item">
                            <strong>{info.title}</strong>
                            {info.text && <p>{info.text}</p>}
                          </div>
                        ))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>

            {/* Mehr laden (Infinite Scroll + Button für Tastatur/Screenreader) */}
            {displayCount < departuresWithTime.length && (
              <button
                type="button"
                className="more-btn"
                onClick={() => setDisplayCount(c => Math.min(c + 20, departuresWithTime.length))}
              >
                Weitere Abfahrten anzeigen ({departuresWithTime.length - displayCount})
              </button>
            )}

            {/* Update Info */}
            <div style={{
              textAlign: 'center',
              fontSize: '11px',
              opacity: 0.4,
              marginTop: '20px',
            }}>
              {lastUpdate && `Aktualisiert: ${lastUpdate.toLocaleTimeString('de-DE')}`}
              {' • '}Auto-Refresh 10s
              {' • '}{departuresWithTime.filter(d => d.isRealtime).length}/{departuresWithTime.length} Echtzeit
            </div>
            </>
            )}
          </>
        )}
      </main>}

      {/* Footer mit klickbarer Version */}
      <footer style={styles.footer}>
        {/* Feedback Button */}
        <button
          onClick={() => setShowFeedback(true)}
          style={{
            background: 'linear-gradient(90deg, #8b5cf6 0%, #6d28d9 100%)',
            border: 'none',
            borderRadius: '20px',
            color: '#fff',
            cursor: 'pointer',
            fontSize: '13px',
            fontWeight: 600,
            padding: '10px 20px',
            marginBottom: '16px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            boxShadow: '0 2px 10px rgba(139, 92, 246, 0.3)',
          }}
        >
          💬 Feedback geben
        </button>
        
        <div>
          <button
            onClick={() => setShowChangelog(true)}
            style={{
              background: 'none',
              border: 'none',
              color: '#fff',
              cursor: 'pointer',
              fontSize: '11px',
              opacity: 0.4,
              textDecoration: 'underline',
              textDecorationStyle: 'dotted',
            }}
          >
            KVB Monitor v{APP_VERSION}
          </button>
        </div>
        <div style={{ fontSize: '10px', opacity: 0.3, marginTop: '4px' }}>
          Daten: VRR EFA API • Keine offizielle KVB App
        </div>
      </footer>

      {/* Such-Overlay */}
      {searchOpen && (
        <StationSearch
          variant="sheet"
          onSelect={selectStation}
          onClose={closeSearch}
          favorites={favorites}
          recents={recents}
          popular={QUICK_STATIONS}
          isFavorite={isFavorite}
          onToggleFavorite={toggleFavorite}
          onClearRecents={clearRecents}
          currentStopId={selectedStop?.id}
        />
      )}

      {toast && <div className="toast" role="status" aria-live="polite">{toast}</div>}

      {/* Changelog Modal */}
      <ChangelogModal isOpen={showChangelog} onClose={() => setShowChangelog(false)} />
      
      {/* Feedback Modal */}
      <FeedbackModal isOpen={showFeedback} onClose={() => setShowFeedback(false)} />

      {/* CSS Animations */}
      <style jsx global>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.7; }
        }
        @keyframes blink {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.5; }
        }
        @keyframes urgentPulse {
          0%, 100% { box-shadow: 0 0 0 0 rgba(227, 6, 19, 0.4); }
          50% { box-shadow: 0 0 20px 5px rgba(227, 6, 19, 0.2); }
        }
        @keyframes livePing {
          0% { box-shadow: 0 0 0 0 rgba(0, 200, 83, 0.6); }
          100% { box-shadow: 0 0 0 8px rgba(0, 200, 83, 0); }
        }
        @keyframes toastIn { from { transform: translate(-50%, 12px); opacity: 0; } }

        button { font-family: inherit; }
        :focus-visible { outline: 3px solid #ffd166; outline-offset: 2px; }

        .skip-link { position: absolute; left: -9999px; top: 8px; z-index: 3000; background: #fff; color: #000; padding: 8px 12px; border-radius: 8px; font-weight: 700; }
        .skip-link:focus { left: 8px; }

        .app-header {
          position: sticky; top: 0; z-index: 500;
          background: linear-gradient(90deg, #e30613 0%, #c10510 100%);
          box-shadow: 0 4px 20px rgba(227, 6, 19, 0.3);
          padding-top: env(safe-area-inset-top);
        }
        .hdr-row { display: flex; align-items: center; gap: 10px; padding: 10px 12px 8px 14px; max-width: 760px; margin: 0 auto; }
        .hdr-logo {
          width: 40px; height: 40px; flex: none; border: 0; border-radius: 8px; background: #fff; color: #e30613;
          font-weight: 900; font-size: 12px; cursor: pointer; letter-spacing: .02em;
        }
        .hdr-station {
          flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: flex-start; text-align: left;
          background: rgba(0,0,0,0.16); border: 1px solid rgba(255,255,255,0.18); border-radius: 12px;
          padding: 6px 12px; color: #fff; cursor: pointer; min-height: 48px; justify-content: center;
          transition: background .15s;
        }
        .hdr-station:hover { background: rgba(0,0,0,0.26); }
        .hdr-station-name { font-weight: 800; font-size: 17px; line-height: 1.2; max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .hdr-station-sub { font-size: 12px; opacity: .85; margin-top: 1px; display: flex; align-items: center; gap: 4px; max-width: 100%; white-space: nowrap; overflow: hidden; }
        .hdr-station-cta { display: inline-flex; align-items: center; gap: 4px; font-weight: 600; }
        .hdr-station-cta svg { width: 12px; height: 12px; }
        .hdr-actions { display: flex; gap: 6px; flex: none; }
        .hdr-btn {
          position: relative; width: 44px; height: 44px; border: 0; border-radius: 12px; background: rgba(255,255,255,0.18);
          color: #fff; font-size: 22px; cursor: pointer; display: grid; place-items: center;
        }
        .hdr-btn svg { width: 22px; height: 22px; }
        .hdr-btn.is-fav { color: #ffd166; background: rgba(0,0,0,0.2); }
        .hdr-btn.is-on { background: #fff; color: #e30613; }
        .hdr-badge {
          position: absolute; top: -4px; right: -4px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px;
          background: #ffd166; color: #000; font-size: 11px; font-weight: 800; display: grid; place-items: center;
        }
        .hdr-chips {
          display: flex; gap: 8px; overflow-x: auto; padding: 2px 14px 10px; max-width: 760px; margin: 0 auto;
          scrollbar-width: none; -webkit-overflow-scrolling: touch; scroll-snap-type: x proximity;
        }
        .hdr-chips::-webkit-scrollbar { display: none; }
        .chip {
          flex: none; scroll-snap-align: start; border: 1px solid rgba(255,255,255,0.35); background: rgba(0,0,0,0.14);
          color: #fff; border-radius: 999px; padding: 0 14px; height: 36px; font-size: 14px; font-weight: 600; cursor: pointer;
          white-space: nowrap; display: inline-flex; align-items: center; gap: 5px;
        }
        .chip:hover { background: rgba(0,0,0,0.25); }
        .chip.is-current { background: #fff; color: #c10510; border-color: #fff; }
        .chip-star { color: #ffd166; }
        .chip.is-current .chip-star { color: #e3a500; }
        .chip--add { border-style: dashed; background: transparent; }
        .hdr-tabs {
          display: flex; align-items: center; justify-content: space-between; gap: 8px;
          background: rgba(10,10,15,0.92); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
          padding: 6px max(12px, calc((100% - 760px) / 2 + 12px)); border-bottom: 1px solid rgba(255,255,255,0.08);
        }
        .tabs { display: inline-flex; background: rgba(255,255,255,0.07); border-radius: 10px; padding: 3px; gap: 2px; }
        .tab {
          border: 0; background: transparent; color: rgba(255,255,255,0.7); font-size: 14px; font-weight: 600;
          padding: 0 12px; height: 34px; border-radius: 8px; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; white-space: nowrap;
        }
        .tab.is-on { background: rgba(255,255,255,0.16); color: #fff; }
        .tab-dot { width: 8px; height: 8px; border-radius: 50%; background: #00963f; }
        .live {
          display: inline-flex; align-items: center; gap: 7px; border: 0; background: transparent; color: rgba(255,255,255,0.85);
          font-size: 13px; cursor: pointer; padding: 6px 4px; border-radius: 8px; font-variant-numeric: tabular-nums; white-space: nowrap;
        }
        .live:disabled { cursor: default; }
        .live-dot { width: 9px; height: 9px; border-radius: 50%; background: rgba(255,255,255,0.4); flex: none; }
        .live--live .live-dot { background: #00c853; animation: livePing 1.6s ease-out infinite; }
        .live--stale .live-dot, .live--loading .live-dot { background: #f39200; }
        .live--error .live-dot, .live--offline .live-dot { background: #ff5252; }
        .live-dot.is-spinning { animation: spin .8s linear infinite; border-radius: 2px; }
        .live-label { font-weight: 700; }
        .live--live .live-label { color: #4ee38a; }
        .live--stale .live-label, .live--loading .live-label { color: #ffb347; }
        .live--error .live-label, .live--offline .live-label { color: #ff8a8a; }
        @media (max-width: 400px) { .live-clock--narrow-hide { display: none; } .tab { padding: 0 9px; font-size: 13px; } }
        .offline-bar { background: #5c1a1a; color: #fff; font-size: 13px; padding: 8px 16px; text-align: center; }
        .filter-panel { animation: ssPanel .15s ease-out; }
        .filter-panel-inner { max-width: 600px; margin: 0 auto; }
        @keyframes ssPanel { from { opacity: 0; transform: translateY(-6px); } }
        .panel-close { background: #fff; color: #000; border: 0; border-radius: 8px; padding: 8px 14px; font-weight: 700; cursor: pointer; }
        .panel-btn { background: rgba(255,255,255,0.1); color: #fff; border: 1px solid rgba(255,255,255,0.2); border-radius: 10px; padding: 10px 14px; font-size: 14px; cursor: pointer; }
        .toast {
          position: fixed; left: 50%; bottom: calc(24px + env(safe-area-inset-bottom)); transform: translateX(-50%);
          background: #fff; color: #000; padding: 12px 18px; border-radius: 12px; font-weight: 600; font-size: 14px;
          box-shadow: 0 10px 30px rgba(0,0,0,0.4); z-index: 2500; animation: toastIn .2s ease-out; max-width: calc(100% - 32px);
        }
        .soft-error {
          display: flex; flex-wrap: wrap; align-items: center; gap: 8px; justify-content: space-between;
          background: rgba(243, 146, 0, 0.12); border: 1px solid rgba(243, 146, 0, 0.4); color: #ffd59a;
          padding: 10px 12px; border-radius: 12px; font-size: 13px; margin-bottom: 12px;
        }
        .soft-error button { background: #f39200; color: #000; border: 0; border-radius: 8px; padding: 6px 10px; font-weight: 700; cursor: pointer; }
        .mode-filter { display: flex; gap: 6px; margin-bottom: 14px; overflow-x: auto; scrollbar-width: none; }
        .mode-filter::-webkit-scrollbar { display: none; }
        .mode-chip {
          flex: none; height: 34px; padding: 0 14px; border-radius: 999px; border: 1px solid rgba(255,255,255,0.2);
          background: transparent; color: rgba(255,255,255,0.8); font-size: 14px; font-weight: 600; cursor: pointer;
        }
        .mode-chip.is-on { background: #fff; color: #000; border-color: #fff; }
        .list-head {
          display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 12px;
          font-size: 12px; text-transform: uppercase; letter-spacing: 1px;
        }
        .list-head > span:first-child { opacity: 0.5; }
        .list-head-cancel {
          text-transform: none; letter-spacing: 0; font-weight: 700; font-size: 12px; color: #fff;
          background: #b3261e; padding: 6px 12px; border-radius: 999px; border: 0; cursor: pointer;
        }
        .dep--flash { animation: depFlash 1.6s ease-out; }
        @keyframes depFlash { 0%, 40% { box-shadow: 0 0 0 3px #ff5252; } 100% { box-shadow: 0 0 0 0 rgba(255,82,82,0); } }
        .dep-list { list-style: none; margin: 0; padding: 0; }
        .dep {
          background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.1); border-radius: 12px;
          margin-bottom: 8px; overflow: hidden;
        }
        .dep--disrupted { border-left: 3px solid #ff9800; }
        .dep--tight .dep-main { opacity: 0.45; }
        .dep--cancelled { background: rgba(179, 38, 30, 0.12); border-color: rgba(255, 82, 82, 0.45); }
        .dep-main { display: flex; align-items: center; gap: 14px; padding: 12px 14px; }
        .dep-main[role="button"] { cursor: pointer; }
        .dep-line {
          position: relative; min-width: 48px; height: 36px; border-radius: 8px; display: flex; align-items: center;
          justify-content: center; font-weight: 700; font-size: 16px; color: #fff; padding: 0 6px; flex: none;
        }
        .dep-line--long { font-size: 12px; max-width: 64px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: block; line-height: 36px; text-align: center; }
        .dep-line-flag {
          position: absolute; top: -4px; right: -4px; width: 14px; height: 14px; background: #ff9800; border-radius: 50%;
          font-size: 9px; font-weight: 700; display: flex; align-items: center; justify-content: center;
        }
        .dep-body { flex: 1; min-width: 0; }
        .dep-dir { font-size: 15px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .dep--cancelled .dep-dir-text { text-decoration: line-through; text-decoration-color: rgba(255,120,120,0.9); opacity: 0.75; }
        .dep-meta { margin-top: 4px; font-size: 12px; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; color: rgba(255,255,255,0.65); }
        .dep-time { font-variant-numeric: tabular-nums; }
        .dep-time--late { color: #ff8a80; }
        .dep-delay { color: #ff6b6b; font-weight: 700; }
        .dep-early { color: #4ee38a; font-weight: 700; }
        .dep-strike { text-decoration: line-through; opacity: 0.7; }
        .dep-tight { color: #ff8a80; }
        .dep-platform { opacity: 0.85; }
        .tag { font-size: 10px; font-weight: 800; padding: 2px 6px; border-radius: 4px; letter-spacing: 0.02em; }
        .tag--live { background: #00c853; color: #fff; }
        .tag--plan { background: rgba(255,255,255,0.14); color: rgba(255,255,255,0.75); }
        .tag--cancel { background: #e53935; color: #fff; font-size: 11px; text-transform: uppercase; }
        .tag--extra { background: #1e88e5; color: #fff; }
        .tag--info { background: rgba(255, 209, 102, 0.18); color: #ffd166; }
        .dep-count { font-size: 18px; font-weight: 700; font-variant-numeric: tabular-nums; text-align: right; min-width: 44px; }
        .dep-count-cancel { color: #ff6b6b; font-size: 20px; }
        .dep-info { padding: 0 14px 12px 76px; display: grid; gap: 8px; }
        .dep-info-item { background: rgba(255, 209, 102, 0.08); border: 1px solid rgba(255, 209, 102, 0.25); border-radius: 10px; padding: 10px 12px; font-size: 13px; line-height: 1.45; }
        .dep-info-item p { margin-top: 4px; opacity: 0.85; }
        @media (max-width: 420px) { .dep-info { padding-left: 14px; } }
        .more-btn {
          display: block; width: 100%; margin-top: 4px; padding: 14px; border-radius: 12px; border: 1px dashed rgba(255,255,255,0.25);
          background: transparent; color: rgba(255,255,255,0.8); font-size: 14px; font-weight: 600; cursor: pointer;
        }
        @media (prefers-reduced-motion: reduce) {
          *, *::before, *::after { animation-duration: 0.001ms !important; animation-iteration-count: 1 !important; transition-duration: 0.001ms !important; }
        }
      `}</style>
    </div>
  );
}
