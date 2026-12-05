'use client';

import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  loadStationIndex,
  searchStations,
  nearestStations,
  highlightParts,
  formatDistance,
} from '../lib/stationSearch';

/**
 * Haltestellen-Suche (lokaler Index + Fallback auf VRR-API)
 *
 * - sofortige Ergebnisse beim Tippen, Umlaut-/Tippfehler-tolerant
 * - "In meiner Nähe" per Standort
 * - Favoriten (★), zuletzt gesucht, beliebte Haltestellen
 * - komplett per Tastatur bedienbar (↑ ↓ Enter Esc), Screenreader-tauglich (combobox/listbox)
 */
export default function StationSearch({
  onSelect,
  onClose,
  favorites = [],
  recents = [],
  popular = [],
  isFavorite = () => false,
  onToggleFavorite,
  onClearRecents,
  currentStopId = null,
  autoFocus = true,
  variant = 'sheet', // 'sheet' (Overlay) | 'inline' (Startseite)
  accentColor = '#e30613',
}) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(null);
  const [indexError, setIndexError] = useState(false);
  const [remoteResults, setRemoteResults] = useState(null);
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const [nearby, setNearby] = useState(null); // null | 'loading' | Array | { error }
  const inputRef = useRef(null);
  const listRef = useRef(null);

  // Index laden
  useEffect(() => {
    let alive = true;
    loadStationIndex()
      .then(idx => alive && setIndex(idx))
      .catch(() => alive && setIndexError(true));
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (autoFocus && inputRef.current) {
      // iOS öffnet die Tastatur nur bei Fokus im selben Tick der Nutzeraktion – trotzdem versuchen
      inputRef.current.focus({ preventScroll: true });
    }
  }, [autoFocus]);

  const trimmed = query.trim();
  const localResults = useMemo(() => {
    if (!index || trimmed.length < 1) return [];
    return searchStations(index, trimmed, { limit: 25 });
  }, [index, trimmed]);

  // Fallback auf VRR-Suche, wenn lokal nichts gefunden wird (z.B. Haltestellen außerhalb Kölns)
  useEffect(() => {
    setRemoteResults(null);
    if (trimmed.length < 3) return;
    if (index && localResults.length >= 3) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setRemoteLoading(true);
      try {
        const res = await fetch(`/api/stations/search?q=${encodeURIComponent(trimmed)}`, { signal: ctrl.signal });
        const data = await res.json();
        if (data.success) setRemoteResults(data.stations || []);
      } catch (e) {
        /* ignorieren */
      } finally {
        setRemoteLoading(false);
      }
    }, 250);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [trimmed, index, localResults.length]);

  const findNearby = useCallback(() => {
    if (!navigator.geolocation) {
      setNearby({ error: 'Dein Browser unterstützt keine Standortabfrage.' });
      return;
    }
    setNearby('loading');
    navigator.geolocation.getCurrentPosition(
      async pos => {
        try {
          const idx = index || (await loadStationIndex());
          const list = nearestStations(idx, pos.coords.latitude, pos.coords.longitude, { limit: 8 });
          setNearby(list.length ? list : { error: 'Keine Haltestelle im Umkreis von 3 km gefunden.' });
        } catch {
          setNearby({ error: 'Haltestellen konnten nicht geladen werden.' });
        }
      },
      err => {
        setNearby({
          error: err.code === 1
            ? 'Standortzugriff verweigert. Erlaube ihn in den Browser-Einstellungen.'
            : 'Standort konnte nicht ermittelt werden.',
        });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }, [index]);

  // Sektionen zusammenstellen
  const sections = useMemo(() => {
    if (trimmed.length >= 1) {
      const seen = new Set(localResults.map(s => String(s.id)));
      const extra = (remoteResults || []).filter(s => !seen.has(String(s.id)));
      const out = [];
      if (localResults.length) out.push({ key: 'results', title: null, items: localResults });
      if (extra.length) out.push({ key: 'remote', title: 'Weitere Treffer (VRR)', items: extra });
      return out;
    }
    const out = [];
    if (Array.isArray(nearby) && nearby.length) out.push({ key: 'nearby', title: 'In deiner Nähe', items: nearby });
    if (favorites.length) out.push({ key: 'fav', title: 'Favoriten', items: favorites });
    const favIds = new Set(favorites.map(f => String(f.id)));
    const rec = recents.filter(r => !favIds.has(String(r.id)));
    if (rec.length) out.push({ key: 'recent', title: 'Zuletzt', items: rec, clearable: true });
    const used = new Set([...favIds, ...rec.map(r => String(r.id))]);
    const pop = popular.filter(p => !used.has(String(p.id)));
    if (pop.length) out.push({ key: 'popular', title: 'Beliebt', items: pop });
    return out;
  }, [trimmed, localResults, remoteResults, nearby, favorites, recents, popular]);

  const flat = useMemo(() => sections.flatMap(s => s.items), [sections]);

  useEffect(() => { setActiveIdx(0); }, [trimmed]);

  // Aktives Element sichtbar halten
  useEffect(() => {
    const el = listRef.current?.querySelector(`[data-idx="${activeIdx}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIdx]);

  const choose = (station) => {
    if (!station) return;
    onSelect?.({
      id: String(station.id),
      name: station.name,
      district: station.district || '',
      place: station.place || '',
      modes: station.modes || '',
      lat: station.lat,
      lon: station.lon,
    });
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx(i => Math.min(i + 1, flat.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx(i => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(flat[activeIdx]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (query) setQuery('');
      else onClose?.();
    }
  };

  const isSheet = variant === 'sheet';
  let runningIdx = -1;
  const showSpinner = (!index && !indexError && trimmed) || remoteLoading;

  const panel = (
    <div className={`ss ${isSheet ? 'ss--sheet' : 'ss--inline'}`}>
      <div className="ss-top">
        <div className="ss-field">
          <svg className="ss-icon" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
            <path d="M20 20l-3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <input
            ref={inputRef}
            type="search"
            inputMode="search"
            enterKeyHint="go"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Haltestelle oder Stadtteil"
            role="combobox"
            aria-label="Haltestelle suchen"
            aria-expanded="true"
            aria-controls="ss-list"
            aria-autocomplete="list"
            aria-activedescendant={flat.length ? `ss-opt-${activeIdx}` : undefined}
          />
          {showSpinner && <span className="ss-spinner" aria-hidden="true" />}
          {query && (
            <button type="button" className="ss-clear" onClick={() => { setQuery(''); inputRef.current?.focus(); }} aria-label="Eingabe löschen">
              ×
            </button>
          )}
        </div>
        {isSheet && (
          <button type="button" className="ss-cancel" onClick={onClose}>
            Abbrechen
          </button>
        )}
      </div>

      {!trimmed && (
        <button
          type="button"
          className="ss-nearby"
          onClick={findNearby}
          disabled={nearby === 'loading'}
        >
          <span className="ss-nearby-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M12 2l7 19-7-4-7 4z" fill="currentColor" transform="rotate(45 12 12)" /></svg>
          </span>
          <span>
            <strong>{nearby === 'loading' ? 'Suche Standort…' : 'Haltestellen in meiner Nähe'}</strong>
            {nearby && nearby.error && <span className="ss-nearby-err">{nearby.error}</span>}
          </span>
        </button>
      )}

      <div className="ss-list" id="ss-list" role="listbox" ref={listRef} aria-label="Haltestellen">
        {sections.map(section => (
          <div key={section.key} role="group" aria-label={section.title || 'Treffer'}>
            {section.title && (
              <div className="ss-section">
                <span>{section.title}</span>
                {section.clearable && onClearRecents && (
                  <button type="button" className="ss-section-btn" onClick={onClearRecents}>Löschen</button>
                )}
              </div>
            )}
            {section.items.map(st => {
              runningIdx += 1;
              const i = runningIdx;
              const active = i === activeIdx;
              const fav = isFavorite(st.id);
              const isCurrent = currentStopId && String(currentStopId) === String(st.id);
              const sub = [st.district, st.place && st.place !== 'Köln' && !(st.district || '').includes(st.place) ? st.place : null]
                .filter(Boolean).join(' · ');
              return (
                <div
                  key={`${section.key}-${st.id}`}
                  id={`ss-opt-${i}`}
                  data-idx={i}
                  role="option"
                  aria-selected={active}
                  className={`ss-row${active ? ' is-active' : ''}${isCurrent ? ' is-current' : ''}`}
                  onMouseMove={() => activeIdx !== i && setActiveIdx(i)}
                  onClick={() => choose(st)}
                >
                  <span className="ss-modes" aria-hidden="true">
                    {(st.modes || '').includes('t') && <span className="ss-mode ss-mode--t">Bahn</span>}
                    {(st.modes || '').includes('s') && <span className="ss-mode ss-mode--s">S</span>}
                    {(st.modes || '').includes('b') && !(st.modes || '').includes('t') && <span className="ss-mode ss-mode--b">Bus</span>}
                    {!st.modes && <span className="ss-mode ss-mode--b">•</span>}
                  </span>
                  <span className="ss-text">
                    <span className="ss-name">
                      {trimmed
                        ? highlightParts(st.name, trimmed).map((p, k) => p.hit ? <mark key={k}>{p.text}</mark> : <span key={k}>{p.text}</span>)
                        : st.name}
                      {isCurrent && <span className="ss-current">aktuell</span>}
                    </span>
                    {(sub || st.distance != null) && (
                      <span className="ss-sub">
                        {st.distance != null && <span className="ss-dist">{formatDistance(st.distance)}</span>}
                        {st.distance != null && sub && ' · '}
                        {sub}
                      </span>
                    )}
                  </span>
                  {onToggleFavorite && (
                    <button
                      type="button"
                      className={`ss-star${fav ? ' is-on' : ''}`}
                      aria-label={fav ? `${st.name} aus Favoriten entfernen` : `${st.name} zu Favoriten hinzufügen`}
                      aria-pressed={fav}
                      onClick={e => { e.stopPropagation(); onToggleFavorite(st); }}
                    >
                      {fav ? '★' : '☆'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        ))}

        {trimmed && !flat.length && !showSpinner && (
          <div className="ss-empty">
            <div style={{ fontSize: 28, marginBottom: 8 }}>🤔</div>
            Keine Haltestelle zu „{trimmed}“ gefunden.
            <div className="ss-empty-hint">Tipp: Probier nur den Anfang, z.B. „Neum“ oder „Ehrenf“.</div>
          </div>
        )}
        {indexError && !trimmed && (
          <div className="ss-empty">Offline-Index nicht verfügbar – Suche nutzt die VRR-API.</div>
        )}
      </div>

      {isSheet && (
        <div className="ss-hint" aria-hidden="true">
          <kbd>↑</kbd><kbd>↓</kbd> auswählen · <kbd>Enter</kbd> öffnen · <kbd>Esc</kbd> schließen
        </div>
      )}

      <style jsx global>{`
        .ss { --acc: ${accentColor}; color: #fff; display: flex; flex-direction: column; min-height: 0; }
        .ss--sheet { height: 100%; }
        .ss-top { display: flex; gap: 10px; align-items: center; padding: 12px 16px; }
        .ss--inline .ss-top { padding: 0; }
        .ss-field { position: relative; flex: 1; display: flex; align-items: center; }
        .ss-icon { position: absolute; left: 14px; width: 20px; height: 20px; opacity: .55; pointer-events: none; }
        .ss-field input {
          width: 100%; height: 52px; padding: 0 84px 0 46px; border-radius: 14px;
          border: 2px solid rgba(255,255,255,.14); background: rgba(255,255,255,.08); color: #fff;
          font-size: 17px; font-family: inherit; outline: none; -webkit-appearance: none; appearance: none;
          transition: border-color .15s, background .15s;
        }
        .ss-field input::-webkit-search-cancel-button { display: none; }
        .ss-field input::placeholder { color: rgba(255,255,255,.45); }
        .ss-field input:focus { border-color: var(--acc); background: rgba(255,255,255,.11); }
        .ss-clear {
          position: absolute; right: 8px; width: 36px; height: 36px; border-radius: 50%; border: 0;
          background: rgba(255,255,255,.14); color: #fff; font-size: 22px; line-height: 1; cursor: pointer;
        }
        .ss-spinner {
          position: absolute; right: 52px; width: 16px; height: 16px; border-radius: 50%;
          border: 2px solid rgba(255,255,255,.2); border-top-color: var(--acc); animation: spin .8s linear infinite;
        }
        .ss-cancel { background: none; border: 0; color: #fff; font-size: 15px; font-weight: 600; padding: 10px 4px; cursor: pointer; white-space: nowrap; }
        .ss-nearby {
          display: flex; align-items: center; gap: 12px; text-align: left; margin: 4px 16px 4px; padding: 12px 14px;
          border-radius: 14px; border: 1px solid rgba(0,150,255,.35); background: rgba(0,150,255,.1); color: #fff;
          font-size: 15px; cursor: pointer; font-family: inherit;
        }
        .ss--inline .ss-nearby { margin: 12px 0 4px; }
        .ss-nearby:disabled { opacity: .7; cursor: progress; }
        .ss-nearby strong { font-weight: 600; display: block; }
        .ss-nearby-icon { width: 34px; height: 34px; border-radius: 50%; background: #0a84ff; display: grid; place-items: center; flex: none; }
        .ss-nearby-icon svg { width: 18px; height: 18px; color: #fff; }
        .ss-nearby-err { display: block; font-size: 12px; color: #ffb4b4; margin-top: 2px; }
        .ss-list { overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; padding: 4px 8px 16px; flex: 1; }
        .ss--inline .ss-list { padding: 4px 0 0; overflow: visible; }
        .ss-section { display: flex; justify-content: space-between; align-items: center; padding: 14px 8px 6px; font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: rgba(255,255,255,.5); }
        .ss-section-btn { background: none; border: 0; color: rgba(255,255,255,.6); font-size: 12px; cursor: pointer; text-decoration: underline; }
        .ss-row {
          display: flex; align-items: center; gap: 12px; min-height: 56px; padding: 8px 8px 8px 10px; border-radius: 12px; cursor: pointer;
          transition: background .1s;
        }
        .ss-row.is-active { background: rgba(255,255,255,.09); }
        .ss-row.is-current .ss-name { color: #fff; }
        .ss-modes { display: flex; flex-direction: column; gap: 3px; width: 40px; flex: none; align-items: center; }
        .ss-mode { font-size: 10px; font-weight: 800; padding: 3px 0; border-radius: 5px; width: 40px; text-align: center; letter-spacing: .02em; }
        .ss-mode--t { background: var(--acc); }
        .ss-mode--s { background: #00843d; }
        .ss-mode--b { background: rgba(255,255,255,.16); }
        .ss-text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
        .ss-name { font-size: 16px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .ss-name mark { background: none; color: #ffd166; }
        .ss-current { font-size: 10px; font-weight: 700; margin-left: 8px; padding: 2px 6px; border-radius: 6px; background: rgba(255,255,255,.15); vertical-align: middle; text-transform: uppercase; }
        .ss-sub { font-size: 13px; color: rgba(255,255,255,.55); margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .ss-dist { color: #6cc4ff; font-weight: 600; }
        .ss-star { width: 44px; height: 44px; flex: none; border: 0; background: none; color: rgba(255,255,255,.4); font-size: 22px; cursor: pointer; border-radius: 50%; }
        .ss-star.is-on { color: #ffd166; }
        .ss-star:hover { background: rgba(255,255,255,.08); }
        .ss-empty { text-align: center; padding: 32px 16px; color: rgba(255,255,255,.7); font-size: 15px; }
        .ss-empty-hint { font-size: 13px; opacity: .7; margin-top: 6px; }
        .ss-hint { padding: 10px 16px calc(10px + env(safe-area-inset-bottom)); font-size: 12px; color: rgba(255,255,255,.4); border-top: 1px solid rgba(255,255,255,.08); text-align: center; }
        .ss-hint kbd { font-family: inherit; font-size: 11px; padding: 1px 5px; border-radius: 4px; border: 1px solid rgba(255,255,255,.25); margin: 0 2px; }
        @media (hover: none) { .ss-hint { display: none; } }
        @media (prefers-reduced-motion: reduce) { .ss-spinner { animation-duration: 2s; } }
      `}</style>
    </div>
  );

  if (!isSheet) return panel;

  return (
    <div className="ss-overlay" role="dialog" aria-modal="true" aria-label="Haltestelle wählen" onMouseDown={e => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div className="ss-sheet">{panel}</div>
      <style jsx global>{`
        .ss-overlay {
          position: fixed; inset: 0; z-index: 2000; background: rgba(0,0,0,.6); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
          display: flex; justify-content: center; align-items: flex-start; animation: ssFade .15s ease-out;
        }
        .ss-sheet {
          width: 100%; max-width: 640px; height: 100%; background: #14141f; display: flex; flex-direction: column;
          padding-top: env(safe-area-inset-top); animation: ssUp .2s cubic-bezier(.2,.8,.2,1);
        }
        @media (min-width: 700px) {
          .ss-overlay { padding-top: 8vh; }
          .ss-sheet { height: auto; max-height: 80vh; border-radius: 20px; border: 1px solid rgba(255,255,255,.1); box-shadow: 0 30px 80px rgba(0,0,0,.6); overflow: hidden; }
        }
        @keyframes ssFade { from { opacity: 0; } }
        @keyframes ssUp { from { transform: translateY(16px); opacity: 0; } }
        @media (prefers-reduced-motion: reduce) { .ss-overlay, .ss-sheet { animation: none; } }
      `}</style>
    </div>
  );
}
