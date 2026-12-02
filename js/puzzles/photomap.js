// Photo map guess: "Where was this photo taken?" He drops a pin on a real OpenStreetMap map (streets and names, zoomable);
// within the radius solves it. Unlimited tries; a miss only says "not there". How far the last pin was (a rough band,
// never the exact distance) is a paid hint, once per wrong pin.
// payload: {
//   "image": "photo.jpg",
//   "question": "Where was this taken?",           // optional
//   "radiusKm": 3,
//   "start": { "lat": 46.8, "lon": 8.2, "zoom": 3 } // optional first view of the map (default: Europe)
// }
// answers.private.json: { "location": [46.948, 7.447] }   (lat, lon: right-click "What's here?" in Google Maps)

import { el } from '../ui.js';
import { deobfuscate, obfuscate } from '../answers.js';
import { feedbackLine, zoomableImage } from './common.js';
import { distanceKm, loadLeaflet } from './cities.js';

// Standard OpenStreetMap tiles: free, no key, attribution required (fine for one player's light use).
const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

/** Rough distance band for a miss: enough to steer, never enough to triangulate. */
export function band(km) {
  if (km > 1000) return 'Very far: not even the right part of the world.';
  if (km > 200) return 'Far: you’re in the wrong region.';
  if (km > 50) return 'Getting warmer…';
  if (km > 10) return 'Close! You’re in the area.';
  return 'Very close! Just a little more precise.';
}

export function render(container, puzzle, api) {
  const p = puzzle.payload ?? {};
  const radius = p.radiusKm ?? 3;
  const secret = puzzle.answer?.at ? JSON.parse(deobfuscate(puzzle.answer.at, puzzle.answer.salt)) : null;
  const target = secret ? { lat: secret[0], lon: secret[1] } : null;
  const feedback = feedbackLine();
  const mapBox = el('div', { class: 'photomap__map' }, el('p', { class: 'cities__loading' }, 'Loading the map…'));
  const checkBtn = el('button', { type: 'button', class: 'btn btn--primary btn--block', disabled: true }, 'Check my pin');
  const draft = api.loadDraft();
  let pin = draft?.pin ?? null;
  let lastMiss = draft?.lastMiss ?? null;      // km from the spot of the last wrong pin that was checked
  let missShown = !!draft?.missShown;          // its distance was already bought
  let solved = api.isSolved();
  const save = () => api.saveDraft({ pin, lastMiss, missShown });
  // Paid hint, once per wrong pin: a rough idea of how far that pin was.
  api.setExtraHint?.({
    anytime: true,
    label: 'How far was my last pin?',
    available: () => !solved && lastMiss != null && !missShown,
    run: () => { missShown = true; save(); feedback.info(`Your last pin: ${band(lastMiss)}`); },
  });

  container.append(el('div', { class: 'photomap' },
    p.question ? el('p', { class: 'puzzle__question' }, p.question) : null,
    zoomableImage(api.asset(p.image), 'The photo to locate', 'photomap__photo'),
    el('p', { class: 'small photomap__help' }, `Tap the photo to enlarge it. Then zoom into the map and drop your pin: it must be within ${radius} km of the spot.`),
    mapBox,
    checkBtn,
    feedback.node));

  loadLeaflet().then((L) => {
    if (!mapBox.isConnected) return;
    mapBox.replaceChildren();
    const start = p.start ?? { lat: 48, lon: 10, zoom: 3 };
    const map = L.map(mapBox, { minZoom: 2, maxZoom: 18, worldCopyJump: true, zoomSnap: 0.5, wheelPxPerZoomLevel: 20, wheelDebounceTime: 15 }).setView([start.lat, start.lon], start.zoom);
    // The map's box can change size after it's drawn (the card layout settles, the phone rotates): redraw the tiles.
    if (window.ResizeObserver) new ResizeObserver(() => map.invalidateSize()).observe(mapBox);
    L.tileLayer(TILES, { attribution: ATTRIBUTION, maxZoom: 19 }).addTo(map);
    map.attributionControl.setPrefix(false);
    mapBox.leafletMap = map;   // handy for debugging
    const pinStyle = { radius: 9, color: '#faf7f0', weight: 2, fillColor: '#722633', fillOpacity: 1 };
    let marker = null;
    const setPin = (latlng) => {
      pin = { lat: latlng.lat, lon: ((latlng.lng + 540) % 360) - 180 };
      marker ??= L.circleMarker(latlng, pinStyle).addTo(map);
      marker.setLatLng(latlng);
      checkBtn.disabled = solved;
      save();
    };
    if (pin) setPin(L.latLng(pin.lat, pin.lon));
    map.on('click', (e) => { if (!solved) setPin(e.latlng); });

    const showTruth = () => {
      L.circle([target.lat, target.lon], { radius: radius * 1000, color: '#b8955a', weight: 1, fillColor: '#b8955a', fillOpacity: 0.15, interactive: false }).addTo(map);
      L.circleMarker([target.lat, target.lon], { radius: 8, color: '#213229', weight: 2, fillColor: '#d6b77c', fillOpacity: 1 }).addTo(map);
    };
    if (solved && target) { showTruth(); map.setView([target.lat, target.lon], 12); }

    checkBtn.addEventListener('click', () => {
      if (!pin || !target || solved) return;
      const km = distanceKm(pin, target);
      if (km <= radius) {
        solved = true;
        checkBtn.disabled = true;
        showTruth();
        map.flyTo([target.lat, target.lon], 13, { duration: 1.2 });
        feedback.ok(`Found it! Your pin is ${km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`} from the spot.`);
        api.saveDraft(null);
        setTimeout(() => api.onSolved(), 1500);
      } else {
        lastMiss = km; missShown = false; save();
        feedback.no('Not there. Try again, there’s no penalty.');
        api.refreshHints?.();
      }
    });
  }).catch(() => {
    mapBox.replaceChildren(el('p', { class: 'cities__loading' }, 'The map needs an internet connection. Connect and reopen this door.'));
  });

  if (solved) feedback.info('Already solved. The spot is marked in gold.');
}

export function encodeAnswer(puzzle, entry, salt) {
  const loc = entry.location ?? (entry.lat != null ? [entry.lat, entry.lon] : null);
  if (!Array.isArray(loc) || loc.length !== 2 || !(Math.abs(loc[0]) <= 90) || !(Math.abs(loc[1]) <= 180)) {
    throw new Error('needs "location": [latitude, longitude]');
  }
  return { salt, at: obfuscate(JSON.stringify(loc.map(Number)), salt) };
}

export function validate(puzzle) {
  const p = puzzle.payload ?? {};
  const errors = [];
  if (!p.image) errors.push('payload.image is missing');
  if (p.radiusKm != null && !(p.radiusKm > 0)) errors.push('"radiusKm" must be a positive number');
  return errors;
}
