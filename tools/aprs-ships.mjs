// Hämtar AIS-fartyg från aprs.fi:s API.
//
// API:t kan bara slå upp kända namn eller MMSI, inte söka i ett område.
// Därför används listan i tools/aprs-vessels.json. Lägg till nya fartyg där
// (MMSI eller namn) så börjar de följas.
//
// Kräver en API-nyckel i miljövariabeln APRSFI_API_KEY.
import { readFile } from 'node:fs/promises';

export const APRS_API = 'https://api.aprs.fi/api/get';
export const APRS_USER_AGENT = 'Powerplant/1.0 (+https://hanzpanzi.github.io/blixtradar/)';
export const VESSEL_LIST_FILE = new URL('./aprs-vessels.json', import.meta.url);

export async function loadVesselList(file = VESSEL_LIST_FILE) {
  const raw = JSON.parse(await readFile(file, 'utf8'));
  const list = Array.isArray(raw) ? raw : (raw.vessels || []);
  return list.map((v) => String(v).trim()).filter(Boolean);
}

// AIS-fartygstyp (fartygens "vesselclass" hos aprs.fi) till svenskt namn.
export function vesselTypeName(code) {
  const n = Number(code);
  if (!Number.isFinite(n) || n <= 0) return 'Okänd typ';
  if (n >= 20 && n <= 29) return 'Wigcraft';
  if (n === 30) return 'Fiske';
  if (n === 31 || n === 32) return 'Bogserbåt';
  if (n === 33) return 'Muddringsfartyg';
  if (n === 34) return 'Dykfartyg';
  if (n === 35) return 'Militärfartyg';
  if (n === 36) return 'Segelfartyg';
  if (n === 37) return 'Fritidsbåt';
  if (n >= 40 && n <= 49) return 'Snabbgående fartyg';
  if (n === 50) return 'Pilotbåt';
  if (n === 51) return 'Sjöräddning';
  if (n === 52) return 'Bogserbåt';
  if (n === 53) return 'Hamnbåt';
  if (n === 54) return 'Miljöfartyg';
  if (n === 55) return 'Kustbevakning';
  if (n === 56 || n === 57) return 'Myndighetsfartyg';
  if (n === 58) return 'Ambulansbåt';
  if (n >= 60 && n <= 69) return 'Passagerarfartyg';
  if (n >= 70 && n <= 79) return 'Lastfartyg';
  if (n >= 80 && n <= 89) return 'Tankfartyg';
  return 'Övrigt';
}

function num(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

// Gör om en aprs.fi-post till samma form som sidans och aviseringarnas
// markörer (latitud, longitud, fart i knop, tid, typ, mått).
export function entryToMarker(e) {
  const lat = num(e.lat);
  const lng = num(e.lng);
  if (lat == null || lng == null) return null;
  const kmh = num(e.speed);
  const lasttime = num(e.lasttime);
  return {
    name: e.name || e.showname || '',
    latitude: lat,
    longitude: lng,
    speed_knots: kmh == null ? null : Math.round((kmh / 1.852) * 10) / 10,
    course_over_ground_degrees: num(e.course),
    heading: num(e.heading),
    location_timestamp: lasttime ? new Date(lasttime * 1000).toISOString() : null,
    loa: num(e.length),
    beam: num(e.width),
    draft: num(e.draught),
    draught: num(e.draught),
    imo: e.imo || null,
    mmsi: e.mmsi || null,
    vesselclass: num(e.vesselclass),
    navstat: num(e.navstat),
    vessel_type_name: vesselTypeName(e.vesselclass),
    flag: '',
    comment: e.comment || '',
    srccall: e.srccall || '',
    path: e.path || ''
  };
}

export async function fetchAprsEntries(vessels, key, userAgent = APRS_USER_AGENT) {
  if (!key) throw new Error('APRSFI_API_KEY saknas');
  const entries = [];
  for (let i = 0; i < vessels.length; i += 20) {
    const batch = vessels.slice(i, i + 20);
    const url = APRS_API + '?what=loc&format=json&apikey=' + encodeURIComponent(key) +
      '&name=' + encodeURIComponent(batch.join(','));
    let lastError;
    let json;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await fetch(url, { headers: { 'User-Agent': userAgent, accept: 'application/json' } });
        if (!res.ok) throw new Error('aprs.fi HTTP ' + res.status);
        json = await res.json();
        break;
      } catch (err) {
        lastError = err;
        if (attempt < 3) await new Promise((r) => setTimeout(r, 1500 * attempt));
      }
    }
    if (!json) throw lastError;
    if (json.result !== 'ok') throw new Error('aprs.fi: ' + (json.description || json.result));
    for (const e of json.entries || []) {
      const marker = entryToMarker(e);
      if (marker) entries.push(marker);
    }
  }
  return entries;
}
