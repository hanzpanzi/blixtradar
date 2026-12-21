// Hämtar fartygens positioner från aprs.fi och skriver fartyg.json.
//
// Körs av GitHub Actions var 5:e minut (se .github/workflows/fartyg.yml).
// Kräver APRSFI_API_KEY i miljön.
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchAprsEntries, loadVesselList } from './aprs-ships.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'fartyg.json');
const HOME = { lat: 60.736278, lon: 17.2865 };
const RADIUS_KM = 120;
const MAX_AGE_MIN = 24 * 60;

function distanceKm(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const key = process.env.APRSFI_API_KEY || '';
const vessels = await loadVesselList();
const markers = await fetchAprsEntries(vessels, key);

const now = Date.now();
const out = [];
for (const m of markers) {
  const ageMin = m.location_timestamp ? (now - Date.parse(m.location_timestamp)) / 60000 : null;
  if (ageMin != null && ageMin > MAX_AGE_MIN) continue;
  const km = distanceKm(HOME.lat, HOME.lon, m.latitude, m.longitude);
  if (km > RADIUS_KM) continue;
  out.push({ ...m, km: Math.round(km * 10) / 10 });
}
out.sort((a, b) => a.km - b.km);

const payload = {
  source: 'aprs.fi',
  sourceUrl: 'https://aprs.fi/',
  updatedAt: new Date(now).toISOString(),
  vessels: out
};
await writeFile(OUT, JSON.stringify(payload, null, 2) + '\n');
console.log(`Skrev ${out.length} fartyg inom ${RADIUS_KM} km till fartyg.json (av ${markers.length} från aprs.fi).`);
