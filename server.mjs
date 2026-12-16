import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const BOOKINGS_FILE = path.join(DATA_DIR, 'bookings.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const DEFAULT_STYLIST_PIN = process.env.STYLIST_PIN || '2026';

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const TIMEZONE = 'Europe/Warsaw';
const SLOT_STEP_MINUTES = 30;

export const STUDIO_CONFIG = {
  studioName: 'Nailtalk room',
  stylistName: 'Maja Michalewska',
  stylistRole: 'Stylistka paznokci',
  timezone: TIMEZONE,
  slotStepMinutes: SLOT_STEP_MINUTES,
  services: [
    {
      id: 'manicure-hybrydowy',
      name: 'Manicure hybrydowy',
      durationMinutes: 120,
      durationLabel: '2 godziny',
      shortDuration: '2 godz.',
      description:
        'Precyzyjne opracowanie skórek, wyrównanie i wzmocnienie płytki bazą oraz aplikacja trwałego koloru hybrydowego.',
      tag: 'Najczęściej wybierany',
    },
    {
      id: 'manicure-japonski',
      name: 'Manicure japoński',
      durationMinutes: 60,
      durationLabel: '1 godzina',
      shortDuration: '1 godz.',
      description:
        'Naturalny zabieg odżywczy z pastą i pudrem pszczelim, który regeneruje płytkę i nadaje jej zdrowy, perłowy blask.',
      tag: 'Pielęgnacja naturalna',
    },
    {
      id: 'przedluzanie',
      name: 'Przedłużanie',
      durationMinutes: 240,
      durationLabel: '4 godziny',
      shortDuration: '4 godz.',
      description:
        'Architektoniczne przedłużenie paznokci na formie, dopracowanie idealnego kształtu i wykończenie wybranym kolorem.',
      tag: 'Pełna metamorfoza',
    },
  ],
  // 0 = niedziela, 1 = poniedziałek, ..., 6 = sobota
  workingHours: {
    1: { dayName: 'Poniedziałek', shortName: 'Pon', open: true, start: '14:00', end: '20:00' },
    2: { dayName: 'Wtorek', shortName: 'Wt', open: false, start: null, end: null },
    3: { dayName: 'Środa', shortName: 'Śr', open: true, start: '07:00', end: '12:00' },
    4: { dayName: 'Czwartek', shortName: 'Czw', open: true, start: '08:00', end: '14:30' },
    5: { dayName: 'Piątek', shortName: 'Pt', open: true, start: '13:00', end: '19:00' },
    6: { dayName: 'Sobota', shortName: 'Sob', open: false, start: null, end: null },
    0: { dayName: 'Niedziela', shortName: 'Nd', open: false, start: null, end: null },
  },
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

// Simple short-lived cache for Google Calendar day queries
const gcalCache = new Map();
const GCAL_CACHE_TTL_MS = 20_000;
let gcalStatusCache = { checkedAt: 0, connected: false, detail: '' };

function timeToMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function minutesToTime(totalMinutes) {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function isValidDateString(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function getDayOfWeek(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay();
}

function getWarsawNowParts() {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
  const hour = parts.hour === '24' ? '00' : parts.hour;
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(hour) * 60 + Number(parts.minute),
  };
}

/**
 * Returns RFC3339 timestamp with exact Europe/Warsaw offset (+01:00 or +02:00)
 * for a given local date (YYYY-MM-DD) and time (HH:MM).
 */
function toWarsawRFC3339(dateStr, hhmm) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  // Start with a UTC guess and inspect the Warsaw offset at that instant
  const probe = new Date(Date.UTC(y, m - 1, d, hh, mm, 0));
  const tzPart = new Intl.DateTimeFormat('en-US', {
    timeZone: TIMEZONE,
    timeZoneName: 'shortOffset',
  })
    .formatToParts(probe)
    .find((p) => p.type === 'timeZoneName')?.value;

  // tzPart looks like "GMT+1" or "GMT+2"
  let offsetHours = 1;
  const match = tzPart && tzPart.match(/GMT([+-]\d+)(?::(\d+))?/);
  if (match) {
    offsetHours = Number(match[1]);
  }
  const sign = offsetHours >= 0 ? '+' : '-';
  const absH = String(Math.abs(offsetHours)).padStart(2, '0');
  return `${dateStr}T${hhmm}:00${sign}${absH}:00`;
}

function parseRFC3339ToWarsawDateAndMinutes(isoStr) {
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return null;
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(fmt.formatToParts(dt).map((p) => [p.type, p.value]));
  const hour = parts.hour === '24' ? '00' : parts.hour;
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(hour) * 60 + Number(parts.minute),
  };
}

async function ensureDataDir() {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

async function readBookings() {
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

async function writeBookings(bookings) {
  await ensureDataDir();
  const tmpFile = `${BOOKINGS_FILE}.tmp`;
  await fs.writeFile(tmpFile, JSON.stringify(bookings, null, 2), 'utf8');
  await fs.rename(tmpFile, BOOKINGS_FILE);
}

async function getStylistPin() {
  if (process.env.STYLIST_PIN) return process.env.STYLIST_PIN;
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

async function setStylistPin(newPin) {
  await ensureDataDir();
  const tmpFile = `${SETTINGS_FILE}.tmp`;
  await fs.writeFile(tmpFile, JSON.stringify({ stylistPin: newPin }, null, 2), 'utf8');
  await fs.rename(tmpFile, SETTINGS_FILE);
}

async function isAuthorizedStylist(req) {
  const provided = String(req.headers['x-stylist-pin'] || '');
  const expected = await getStylistPin();
  return provided.length > 0 && provided === expected;
}

async function checkGcalendarStatus() {
  const now = Date.now();
  if (now - gcalStatusCache.checkedAt < 60_000) {
    return gcalStatusCache;
  }
  try {
    const { stdout, stderr } = await execFileAsync('gcalendar', ['auth', 'status'], { timeout: 15_000 });
    const combined = `${stdout || ''}\n${stderr || ''}`;
    const connected = /Logged in/i.test(combined);
    gcalStatusCache = {
      checkedAt: now,
      connected,
      detail: connected ? 'Połączono z Kalendarzem Google' : 'Kalendarz Google nie jest zalogowany',
    };
  } catch {
    gcalStatusCache = {
      checkedAt: now,
      connected: false,
      detail: 'Tryb lokalny (brak aktywnego CLI gcalendar)',
    };
  }
  return gcalStatusCache;
}

async function getGcalendarBusyIntervalsForDate(dateStr) {
  const status = await checkGcalendarStatus();
  if (!status.connected) return { synced: false, intervals: [] };

  const cached = gcalCache.get(dateStr);
  if (cached && Date.now() - cached.fetchedAt < GCAL_CACHE_TTL_MS) {
    return { synced: true, intervals: cached.intervals };
  }

  try {
    const { stdout } = await execFileAsync(
      'gcalendar',
      ['readonly', 'events', '--date', dateStr, '--timezone', TIMEZONE, '--max', '50', '--json'],
      { timeout: 15_000 }
    );
    const parsed = JSON.parse(stdout || '[]');
    const items = Array.isArray(parsed) ? parsed : Array.isArray(parsed.items) ? parsed.items : [];
    const intervals = [];

    for (const ev of items) {
      if (ev.status === 'cancelled') continue;
      if (ev.transparency === 'transparent') continue;
      const startIso = ev.start?.dateTime || (typeof ev.start === 'string' && ev.start.includes('T') ? ev.start : null);
      const endIso = ev.end?.dateTime || (typeof ev.end === 'string' && ev.end.includes('T') ? ev.end : null);
      if (!startIso || !endIso) continue;

      const s = parseRFC3339ToWarsawDateAndMinutes(startIso);
      const e = parseRFC3339ToWarsawDateAndMinutes(endIso);
      if (!s || !e) continue;

      const startMin = s.date < dateStr ? 0 : s.date > dateStr ? 1440 : s.minutes;
      const endMin = e.date > dateStr ? 1440 : e.date < dateStr ? 0 : e.minutes;
      if (endMin > startMin) {
        intervals.push({ startMin, endMin, source: 'gcalendar', summary: ev.summary || 'Zajęte' });
      }
    }

    gcalCache.set(dateStr, { fetchedAt: Date.now(), intervals });
    return { synced: true, intervals };
  } catch {
    return { synced: false, intervals: [] };
  }
}

async function createGcalendarEvent(booking, service) {
  const status = await checkGcalendarStatus();
  if (!status.connected) {
    return { synced: false, eventId: null, eventLink: null, reason: 'gcalendar_unavailable' };
  }

  const startRFC = toWarsawRFC3339(booking.date, booking.startTime);
  const endRFC = toWarsawRFC3339(booking.date, booking.endTime);
  const summary = `${service.name} — ${booking.clientName}`;
  const descLines = [
    `Salon: ${STUDIO_CONFIG.studioName}`,
    `Stylistka: ${STUDIO_CONFIG.stylistName}`,
    `Usługa: ${service.name} (${service.durationLabel})`,
    `Klientka: ${booking.clientName}`,
    `Telefon: ${booking.clientPhone}`,
  ];
  if (booking.clientEmail) descLines.push(`E-mail: ${booking.clientEmail}`);
  if (booking.notes) descLines.push(`Notatka: ${booking.notes}`);
  descLines.push(`Kod rezerwacji: ${booking.code}`);

  try {
    const { stdout } = await execFileAsync(
      'gcalendar',
      [
        'mutate',
        'create',
        '--summary',
        summary,
        '--description',
        descLines.join('\n'),
        '--location',
        STUDIO_CONFIG.studioName,
        '--start',
        startRFC,
        '--end',
        endRFC,
        '--timezone',
        TIMEZONE,
        '--send-updates',
        'none',
        '--json',
      ],
      { timeout: 10000 }
    );

    gcalCache.delete(booking.date);

    let eventId = null;
    let eventLink = null;
    try {
      const data = JSON.parse(stdout);
      eventId = data.id || data.eventId || null;
      eventLink = data.htmlLink || data.link || null;
    } catch {
      const idMatch = stdout.match(/ID:\s*(\S+)/i);
      const linkMatch = stdout.match(/Link:\s*(https?:\/\/\S+)/i);
      if (idMatch) eventId = idMatch[1];
      if (linkMatch) eventLink = linkMatch[1];
    }

    return { synced: true, eventId, eventLink, reason: null };
  } catch (err) {
    return {
      synced: false,
      eventId: null,
      eventLink: null,
      reason: err.stderr || err.message || 'gcalendar_error',
    };
  }
}

async function deleteGcalendarEvent(eventId, dateStr) {
  if (!eventId) return false;
  const status = await checkGcalendarStatus();
  if (!status.connected) return false;
  try {
    await execFileAsync('gcalendar', ['mutate', 'delete', eventId, '--send-updates', 'none'], {
      timeout: 8000,
    });
    if (dateStr) gcalCache.delete(dateStr);
    return true;
  } catch {
    return false;
  }
}

function intervalsOverlap(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd;
}

function computeSlotsForDate(dateStr, service, bookings, gcalIntervals = []) {
  const dow = getDayOfWeek(dateStr);
  const hours = STUDIO_CONFIG.workingHours[dow];
  const now = getWarsawNowParts();

  if (!hours || !hours.open) {
    return {
      date: dateStr,
      dayName: hours ? hours.dayName : '',
      open: false,
      workingHours: null,
      reason: 'closed',
      slots: [],
    };
  }

  if (dateStr < now.date) {
    return {
      date: dateStr,
      dayName: hours.dayName,
      open: true,
      workingHours: { start: hours.start, end: hours.end },
      reason: 'past',
      slots: [],
    };
  }

  const openStart = timeToMinutes(hours.start);
  const openEnd = timeToMinutes(hours.end);
  const duration = service.durationMinutes;

  const busyIntervals = [];
  for (const b of bookings) {
    if (b.date === dateStr && b.status !== 'cancelled') {
      busyIntervals.push({
        startMin: timeToMinutes(b.startTime),
        endMin: timeToMinutes(b.endTime),
        source: 'local',
      });
    }
  }
  for (const ev of gcalIntervals) {
    busyIntervals.push(ev);
  }

  const slots = [];
  for (let startMin = openStart; startMin + duration <= openEnd; startMin += SLOT_STEP_MINUTES) {
    const endMin = startMin + duration;
    const isPastToday = dateStr === now.date && startMin <= now.minutes + 15;
    const isBusy = busyIntervals.some((iv) => intervalsOverlap(startMin, endMin, iv.startMin, iv.endMin));
    slots.push({
      startTime: minutesToTime(startMin),
      endTime: minutesToTime(endMin),
      available: !isPastToday && !isBusy,
      reason: isPastToday ? 'past' : isBusy ? 'busy' : 'available',
    });
  }

  return {
    date: dateStr,
    dayName: hours.dayName,
    open: true,
    workingHours: { start: hours.start, end: hours.end },
    reason: null,
    slots,
  };
}

function buildIcsContent(booking) {
  const fmtUtc = (dateStr, hhmm) => {
    const rfc = toWarsawRFC3339(dateStr, hhmm);
    const dt = new Date(rfc);
    return dt.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  };
  const escapeIcs = (str = '') =>
    String(str).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');

  const dtStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const dtStart = fmtUtc(booking.date, booking.startTime);
  const dtEnd = fmtUtc(booking.date, booking.endTime);

  const description = [
    `Usługa: ${booking.serviceName} (${booking.durationLabel})`,
    `Stylistka: ${STUDIO_CONFIG.stylistName}`,
    `Kod rezerwacji: ${booking.code}`,
    booking.notes ? `Notatka: ${booking.notes}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Nailtalk room//Rezerwacje//PL',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${booking.id}@nailtalkroom.local`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${escapeIcs(`${booking.serviceName} — ${STUDIO_CONFIG.studioName}`)}`,
    `LOCATION:${escapeIcs(STUDIO_CONFIG.studioName)}`,
    `DESCRIPTION:${escapeIcs(description)}`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > 100_000) throw new Error('Payload too large');
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  if (!text.trim()) return {};
  return JSON.parse(text);
}

async function serveStatic(res, urlPath) {
  const cleanPath = urlPath === '/' ? '/index.html' : urlPath;
  const resolved = path.resolve(PUBLIC_DIR, `.${cleanPath}`);
  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  try {
    const stat = await fs.stat(resolved);
    if (!stat.isFile()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    const content = await fs.readFile(resolved);
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.jpg' || ext === '.png' ? 'public, max-age=3600' : 'no-cache',
    });
    res.end(content);
  } catch {
    res.writeHead(404);
    res.end('Not found');
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;

    if (req.method === 'GET' && pathname === '/api/config') {
      const gcal = await checkGcalendarStatus();
      const now = getWarsawNowParts();
      return sendJson(res, 200, {
        ...STUDIO_CONFIG,
        today: now.date,
        calendarSync: {
          connected: gcal.connected,
          detail: gcal.detail,
        },
      });
    }

    if (req.method === 'GET' && pathname === '/api/availability') {
      const dateStr = url.searchParams.get('date') || '';
      const serviceId = url.searchParams.get('serviceId') || STUDIO_CONFIG.services[0].id;
      if (!isValidDateString(dateStr)) {
        return sendJson(res, 400, { error: 'Nieprawidłowy format daty (wymagany YYYY-MM-DD).' });
      }
      const service = STUDIO_CONFIG.services.find((s) => s.id === serviceId);
      if (!service) {
        return sendJson(res, 400, { error: 'Wybrana usługa nie istnieje.' });
      }

      const bookings = await readBookings();
      const gcal = await getGcalendarBusyIntervalsForDate(dateStr);
      const result = computeSlotsForDate(dateStr, service, bookings, gcal.intervals);
      return sendJson(res, 200, {
        ...result,
        service,
        calendarChecked: gcal.synced,
      });
    }

    if (req.method === 'GET' && pathname === '/api/month-availability') {
      const year = Number(url.searchParams.get('year'));
      const month = Number(url.searchParams.get('month')); // 1..12
      const serviceId = url.searchParams.get('serviceId') || STUDIO_CONFIG.services[0].id;
      const service = STUDIO_CONFIG.services.find((s) => s.id === serviceId);
      if (!year || !month || month < 1 || month > 12 || !service) {
        return sendJson(res, 400, { error: 'Nieprawidłowe parametry miesiąca lub usługi.' });
      }

      const bookings = await readBookings();
      const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
      const days = {};
      for (let day = 1; day <= daysInMonth; day += 1) {
        const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const info = computeSlotsForDate(dateStr, service, bookings, []);
        const availableCount = info.slots.filter((s) => s.available).length;
        let status = 'available';
        if (!info.open) status = 'closed';
        else if (info.reason === 'past') status = 'past';
        else if (availableCount === 0) status = 'full';
        days[dateStr] = { status, availableCount };
      }
      return sendJson(res, 200, { year, month, serviceId, days });
    }

    if (req.method === 'POST' && pathname === '/api/stylist/auth') {
      let body;
      try {
        body = await readJsonBody(req);
      } catch {
        return sendJson(res, 400, { error: 'Nieprawidłowy format danych.' });
      }
      const expected = await getStylistPin();
      if (String(body.pin || '') !== expected) {
        return sendJson(res, 401, { error: 'Nieprawidłowy kod PIN.' });
      }
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'POST' && pathname === '/api/stylist/pin') {
      if (!(await isAuthorizedStylist(req))) {
        return sendJson(res, 401, { error: 'Brak autoryzacji stylistki.' });
      }
      let body;
      try {
        body = await readJsonBody(req);
      } catch {
        return sendJson(res, 400, { error: 'Nieprawidłowy format danych.' });
      }
      const newPin = String(body.newPin || '').trim();
      if (newPin.length < 4 || newPin.length > 20) {
        return sendJson(res, 400, { error: 'Nowy PIN musi mieć od 4 do 20 znaków.' });
      }
      await setStylistPin(newPin);
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'GET' && pathname === '/api/bookings') {
      if (!(await isAuthorizedStylist(req))) {
        return sendJson(res, 401, { error: 'Dostęp tylko dla stylistki.' });
      }
      const bookings = await readBookings();
      bookings.sort((a, b) => `${a.date} ${a.startTime}`.localeCompare(`${b.date} ${b.startTime}`));
      return sendJson(res, 200, { bookings });
    }

    if (req.method === 'POST' && pathname === '/api/bookings') {
      let body;
      try {
        body = await readJsonBody(req);
      } catch {
        return sendJson(res, 400, { error: 'Nieprawidłowy format danych JSON.' });
      }

      const {
        serviceId,
        date,
        startTime,
        clientName,
        clientPhone,
        clientEmail = '',
        notes = '',
        syncToGoogleCalendar = true,
      } = body;

      const service = STUDIO_CONFIG.services.find((s) => s.id === serviceId);
      if (!service) return sendJson(res, 400, { error: 'Wybierz poprawną usługę.' });
      if (!isValidDateString(date)) return sendJson(res, 400, { error: 'Wybierz poprawną datę.' });
      if (!/^\d{2}:\d{2}$/.test(startTime || '')) {
        return sendJson(res, 400, { error: 'Wybierz poprawną godzinę rozpoczęcia.' });
      }
      if (!String(clientName || '').trim() || String(clientName).trim().length < 2) {
        return sendJson(res, 400, { error: 'Podaj imię i nazwisko klientki.' });
      }
      if (!String(clientPhone || '').trim() || String(clientPhone).replace(/\D/g, '').length < 7) {
        return sendJson(res, 400, { error: 'Podaj poprawny numer telefonu.' });
      }

      const bookings = await readBookings();
      const gcal = await getGcalendarBusyIntervalsForDate(date);
      const dayAvailability = computeSlotsForDate(date, service, bookings, gcal.intervals);
      const chosenSlot = dayAvailability.slots.find((s) => s.startTime === startTime);

      if (!chosenSlot || !chosenSlot.available) {
        return sendJson(res, 409, {
          error: 'Wybrany termin nie jest już dostępny. Wybierz inną godzinę.',
        });
      }

      const id = crypto.randomUUID();
      const code = `NT-${id.slice(0, 6).toUpperCase()}`;
      const newBooking = {
        id,
        code,
        status: 'confirmed',
        serviceId: service.id,
        serviceName: service.name,
        durationMinutes: service.durationMinutes,
        durationLabel: service.durationLabel,
        stylistName: STUDIO_CONFIG.stylistName,
        date,
        startTime: chosenSlot.startTime,
        endTime: chosenSlot.endTime,
        clientName: String(clientName).trim(),
        clientPhone: String(clientPhone).trim(),
        clientEmail: String(clientEmail || '').trim(),
        notes: String(notes || '').trim(),
        createdAt: new Date().toISOString(),
        calendarSynced: false,
        calendarEventId: null,
        calendarEventLink: null,
      };

      if (syncToGoogleCalendar) {
        const calResult = await createGcalendarEvent(newBooking, service);
        newBooking.calendarSynced = calResult.synced;
        newBooking.calendarEventId = calResult.eventId;
        newBooking.calendarEventLink = calResult.eventLink;
      }

      bookings.push(newBooking);
      await writeBookings(bookings);

      return sendJson(res, 201, { booking: newBooking });
    }

    const icsMatch = pathname.match(/^\/api\/bookings\/([^/]+)\/ics$/);
    if (req.method === 'GET' && icsMatch) {
      const bookingId = decodeURIComponent(icsMatch[1]);
      const bookings = await readBookings();
      const booking = bookings.find((b) => b.id === bookingId);
      if (!booking) return sendJson(res, 404, { error: 'Nie znaleziono rezerwacji.' });

      const ics = buildIcsContent(booking);
      res.writeHead(200, {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': `attachment; filename="nailtalk-room-${booking.date}-${booking.startTime.replace(':', '')}.ics"`,
      });
      res.end(ics);
      return;
    }

    const deleteMatch = pathname.match(/^\/api\/bookings\/([^/]+)$/);
    if (req.method === 'DELETE' && deleteMatch) {
      if (!(await isAuthorizedStylist(req))) {
        return sendJson(res, 401, { error: 'Dostęp tylko dla stylistki.' });
      }
      const bookingId = decodeURIComponent(deleteMatch[1]);
      const bookings = await readBookings();
      const idx = bookings.findIndex((b) => b.id === bookingId);
      if (idx === -1) return sendJson(res, 404, { error: 'Nie znaleziono rezerwacji.' });

      const booking = bookings[idx];
      booking.status = 'cancelled';
      booking.cancelledAt = new Date().toISOString();

      let calendarRemoved = false;
      if (booking.calendarEventId) {
        calendarRemoved = await deleteGcalendarEvent(booking.calendarEventId, booking.date);
      }

      await writeBookings(bookings);
      return sendJson(res, 200, { booking, calendarRemoved });
    }

    if (req.method === 'GET') {
      return await serveStatic(res, pathname);
    }

    res.writeHead(405);
    res.end('Method Not Allowed');
  } catch (err) {
    console.error('[server error]', err);
    sendJson(res, 500, { error: 'Wystąpił błąd serwera.' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Nailtalk room działa lokalnie pod adresem http://localhost:${PORT}`);
});
