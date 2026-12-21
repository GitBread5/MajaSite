import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const BOOKINGS_FILE = path.join(DATA_DIR, 'bookings.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const DEFAULT_STYLIST_PIN = process.env.STYLIST_PIN || '2026';

const METADATA_BASE = 'http://metadata.google.internal/computeMetadata/v1';
const FIRESTORE_DATABASE = process.env.FIRESTORE_DATABASE || '(default)';
const BOOKINGS_COLLECTION = process.env.FIRESTORE_BOOKINGS_COLLECTION || 'bookings';
const SETTINGS_COLLECTION = process.env.FIRESTORE_SETTINGS_COLLECTION || 'settings';
const SETTINGS_DOC_ID = 'studio';

const STORAGE_MODE = (process.env.STORAGE_MODE || 'auto').toLowerCase();

let cachedToken = { value: null, expiresAt: 0 };
let cachedProjectId = null;

function resolveProjectIdFromEnv() {
  return (
    process.env.FIRESTORE_PROJECT_ID ||
    process.env.GOOGLE_CLOUD_PROJECT ||
    process.env.GCP_PROJECT ||
    process.env.GCLOUD_PROJECT ||
    null
  );
}

export function isFirestoreEnabled() {
  if (STORAGE_MODE === 'local') return false;
  if (STORAGE_MODE === 'firestore') return true;
  // auto: use Firestore when running on Cloud Run (K_SERVICE) or when a GCP project/emulator is configured
  return Boolean(
    process.env.K_SERVICE ||
      process.env.FIRESTORE_EMULATOR_HOST ||
      resolveProjectIdFromEnv()
  );
}

export function getStorageInfo() {
  return {
    mode: isFirestoreEnabled() ? 'firestore' : 'local',
    database: isFirestoreEnabled() ? FIRESTORE_DATABASE : 'data/*.json',
  };
}

async function fetchMetadata(metaPath) {
  const res = await fetch(`${METADATA_BASE}${metaPath}`, {
    headers: { 'Metadata-Flavor': 'Google' },
    signal: AbortSignal.timeout(5_000),
  });
  if (!res.ok) {
    throw new Error(`Metadata request ${metaPath} failed with status ${res.status}`);
  }
  return res;
}

async function getProjectId() {
  if (cachedProjectId) return cachedProjectId;
  const fromEnv = resolveProjectIdFromEnv();
  if (fromEnv) {
    cachedProjectId = fromEnv;
    return cachedProjectId;
  }
  const res = await fetchMetadata('/project/project-id');
  cachedProjectId = (await res.text()).trim();
  return cachedProjectId;
}

async function getAccessToken() {
  if (process.env.FIRESTORE_EMULATOR_HOST) return null;
  if (process.env.GOOGLE_CLOUD_ACCESS_TOKEN) return process.env.GOOGLE_CLOUD_ACCESS_TOKEN;

  const now = Date.now();
  if (cachedToken.value && now < cachedToken.expiresAt - 60_000) {
    return cachedToken.value;
  }
  const res = await fetchMetadata('/instance/service-accounts/default/token');
  const json = await res.json();
  cachedToken = {
    value: json.access_token,
    expiresAt: now + Number(json.expires_in || 3600) * 1000,
  };
  return cachedToken.value;
}

function getFirestoreBaseUrl(projectId) {
  const emulator = process.env.FIRESTORE_EMULATOR_HOST;
  const origin = emulator
    ? `http://${emulator.replace(/^https?:\/\//, '')}`
    : 'https://firestore.googleapis.com';
  return `${origin}/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(
    FIRESTORE_DATABASE
  )}/documents`;
}

function toFirestoreValue(value) {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    return Number.isInteger(value)
      ? { integerValue: String(value) }
      : { doubleValue: value };
  }
  if (typeof value === 'string') return { stringValue: value };
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map(toFirestoreValue) } };
  }
  if (typeof value === 'object') {
    const fields = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(value) };
}

function fromFirestoreValue(val) {
  if (!val || typeof val !== 'object') return null;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('stringValue' in val) return val.stringValue;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) {
    return Array.isArray(val.arrayValue.values)
      ? val.arrayValue.values.map(fromFirestoreValue)
      : [];
  }
  if ('mapValue' in val) {
    return fromFirestoreFields(val.mapValue.fields);
  }
  return null;
}

function toFirestoreFields(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) fields[k] = toFirestoreValue(v);
  }
  return fields;
}

function fromFirestoreFields(fields = {}) {
  const out = {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = fromFirestoreValue(v);
  }
  return out;
}

async function firestoreRequest(subPath, options = {}) {
  const projectId = await getProjectId();
  const token = await getAccessToken();
  const url = `${getFirestoreBaseUrl(projectId)}${subPath}`;
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(url, {
    ...options,
    headers,
    signal: AbortSignal.timeout(10_000),
  });
  return res;
}

// --- Local JSON fallback ---

async function ensureDataDir() {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

async function readLocalBookings() {
  await ensureDataDir();
  try {
    const raw = await fs.readFile(BOOKINGS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
}

async function writeLocalBookings(bookings) {
  await ensureDataDir();
  const tmpFile = `${BOOKINGS_FILE}.tmp`;
  await fs.writeFile(tmpFile, JSON.stringify(bookings, null, 2), 'utf8');
  await fs.rename(tmpFile, BOOKINGS_FILE);
}

// --- Public storage API ---

export async function readBookings() {
  if (!isFirestoreEnabled()) {
    return readLocalBookings();
  }

  const bookings = [];
  let pageToken = '';
  do {
    const query = pageToken
      ? `?pageSize=1000&pageToken=${encodeURIComponent(pageToken)}`
      : '?pageSize=1000';
    const res = await firestoreRequest(`/${encodeURIComponent(BOOKINGS_COLLECTION)}${query}`);
    if (res.status === 404) return [];
    if (!res.ok) {
      throw new Error(`Firestore readBookings failed (${res.status}): ${await res.text()}`);
    }
    const data = await res.json();
    for (const doc of data.documents || []) {
      const parsed = fromFirestoreFields(doc.fields);
      if (!parsed.id && doc.name) {
        parsed.id = doc.name.split('/').pop();
      }
      bookings.push(parsed);
    }
    pageToken = data.nextPageToken || '';
  } while (pageToken);

  return bookings;
}

export async function saveBooking(booking) {
  if (!isFirestoreEnabled()) {
    const bookings = await readLocalBookings();
    const idx = bookings.findIndex((b) => b.id === booking.id);
    if (idx === -1) bookings.push(booking);
    else bookings[idx] = booking;
    await writeLocalBookings(bookings);
    return booking;
  }

  const res = await firestoreRequest(
    `/${encodeURIComponent(BOOKINGS_COLLECTION)}/${encodeURIComponent(booking.id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ fields: toFirestoreFields(booking) }),
    }
  );
  if (!res.ok) {
    throw new Error(`Firestore saveBooking failed (${res.status}): ${await res.text()}`);
  }
  return booking;
}

export async function getStylistPin() {
  if (process.env.STYLIST_PIN) return process.env.STYLIST_PIN;

  if (!isFirestoreEnabled()) {
    await ensureDataDir();
    try {
      const raw = await fs.readFile(SETTINGS_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.stylistPin === 'string' && parsed.stylistPin.length >= 4) {
        return parsed.stylistPin;
      }
    } catch {
      // default fallback
    }
    return DEFAULT_STYLIST_PIN;
  }

  const res = await firestoreRequest(
    `/${encodeURIComponent(SETTINGS_COLLECTION)}/${encodeURIComponent(SETTINGS_DOC_ID)}`
  );
  if (res.status === 404) return DEFAULT_STYLIST_PIN;
  if (!res.ok) {
    throw new Error(`Firestore getStylistPin failed (${res.status}): ${await res.text()}`);
  }
  const doc = await res.json();
  const parsed = fromFirestoreFields(doc.fields);
  if (parsed && typeof parsed.stylistPin === 'string' && parsed.stylistPin.length >= 4) {
    return parsed.stylistPin;
  }
  return DEFAULT_STYLIST_PIN;
}

export async function setStylistPin(newPin) {
  if (!isFirestoreEnabled()) {
    await ensureDataDir();
    const tmpFile = `${SETTINGS_FILE}.tmp`;
    await fs.writeFile(tmpFile, JSON.stringify({ stylistPin: newPin }, null, 2), 'utf8');
    await fs.rename(tmpFile, SETTINGS_FILE);
    return;
  }

  const res = await firestoreRequest(
    `/${encodeURIComponent(SETTINGS_COLLECTION)}/${encodeURIComponent(SETTINGS_DOC_ID)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        fields: toFirestoreFields({
          stylistPin: newPin,
          updatedAt: new Date().toISOString(),
        }),
      }),
    }
  );
  if (!res.ok) {
    throw new Error(`Firestore setStylistPin failed (${res.status}): ${await res.text()}`);
  }
}
