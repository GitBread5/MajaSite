const MONTH_NAMES = [
  'styczeń',
  'luty',
  'marzec',
  'kwiecień',
  'maj',
  'czerwiec',
  'lipiec',
  'sierpień',
  'wrzesień',
  'październik',
  'listopad',
  'grudzień',
];

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const THEME_STORAGE_KEY = 'nailtalk_theme';

const PORTFOLIO_ITEMS = [
  {
    id: 'work-milky-nude',
    title: 'Milky Nude Gloss',
    serviceId: 'manicure-hybrydowy',
    serviceLabel: 'Manicure hybrydowy',
    durationLabel: '2 godz.',
    image: '/assets/hero-manicure.jpg',
    description:
      'Mleczna baza budująca z perfekcyjnym opracowaniem skórek i miękkim, szklistym połyskiem.',
  },
  {
    id: 'work-micro-french',
    title: 'Minimalist Micro French',
    serviceId: 'manicure-hybrydowy',
    serviceLabel: 'Manicure hybrydowy',
    durationLabel: '2 godz.',
    image: '/assets/portfolio-french.jpg',
    description:
      'Ultra cienka biała linia uśmiechu na półtransparentnej bazie w naturalnym odcieniu.',
  },
  {
    id: 'work-japanese',
    title: 'Natural Pearl Shine',
    serviceId: 'manicure-japonski',
    serviceLabel: 'Manicure japoński',
    durationLabel: '1 godz.',
    image: '/assets/portfolio-japanese.jpg',
    description:
      'Regeneracja i wypolerowanie naturalnej płytki pastą witaminową oraz pudrem pszczelim.',
  },
  {
    id: 'work-almond-extensions',
    title: 'Soft Almond Baby Boomer',
    serviceId: 'przedluzanie',
    serviceLabel: 'Przedłużanie',
    durationLabel: '4 godz.',
    image: '/assets/portfolio-extensions.jpg',
    description:
      'Architektoniczne przedłużenie na formie w kształcie smukłego migdała z delikatnym cieniowaniem.',
  },
];

const state = {
  config: null,
  activeTab: 'home',
  portfolioFilter: 'all',
  selectedServiceId: null,
  viewYear: null,
  viewMonth: null, // 1..12
  monthDays: {},
  selectedDate: null,
  dayAvailability: null,
  selectedSlot: null,
  bookings: [],
  stylistFilter: 'upcoming',
  stylistPin: null,
};

const els = {
  brandLogo: document.getElementById('brand-logo'),
  serviceList: document.getElementById('service-list'),
  selectedServiceHint: document.getElementById('selected-service-hint'),
  calMonthLabel: document.getElementById('cal-month-label'),
  calDays: document.getElementById('calendar-days'),
  calPrev: document.getElementById('cal-prev-month'),
  calNext: document.getElementById('cal-next-month'),
  slotsDateHeading: document.getElementById('slots-date-heading'),
  slotsWorkingHours: document.getElementById('slots-working-hours'),
  slotsContainer: document.getElementById('slots-container'),
  bookingForm: document.getElementById('booking-form'),
  submitBtn: document.getElementById('submit-booking'),
  formError: document.getElementById('form-error'),
  syncCheckbox: document.getElementById('sync-gcalendar'),
  calendarSyncIndicator: document.getElementById('calendar-sync-indicator'),
  summaryService: document.getElementById('summary-service'),
  summaryDuration: document.getElementById('summary-duration'),
  summaryDate: document.getElementById('summary-date'),
  summaryTime: document.getElementById('summary-time'),
  bookingFlow: document.getElementById('booking-flow'),
  confirmationView: document.getElementById('confirmation-view'),
  confirmLead: document.getElementById('confirm-lead'),
  confirmDetails: document.getElementById('confirm-details'),
  confirmSyncStatus: document.getElementById('confirm-sync-status'),
  confirmDownloadIcs: document.getElementById('confirm-download-ics'),
  confirmAddGcal: document.getElementById('confirm-add-gcal'),
  bookAnotherBtn: document.getElementById('book-another-btn'),
  workingHoursList: document.getElementById('working-hours-list'),
  portfolioGrid: document.getElementById('portfolio-grid'),
  closeStylistBtn: document.getElementById('close-stylist-panel'),
  stylistModal: document.getElementById('stylist-modal'),
  stylistPinForm: document.getElementById('stylist-pin-form'),
  stylistPinInput: document.getElementById('stylist-pin-input'),
  pinError: document.getElementById('pin-error'),
  stylistUnlocked: document.getElementById('stylist-unlocked'),
  stylistBookingsList: document.getElementById('stylist-bookings-list'),
  modalSyncStatus: document.getElementById('modal-sync-status'),
  changePinForm: document.getElementById('change-pin-form'),
  newPinInput: document.getElementById('new-pin-input'),
  pinChangeMsg: document.getElementById('pin-change-msg'),
  stylistLogoutBtn: document.getElementById('stylist-logout-btn'),
  themeToggle: document.getElementById('theme-toggle'),
  themeIcon: document.getElementById('theme-icon'),
  themeLabel: document.getElementById('theme-label'),
};

function applyTheme(theme) {
  const isDark = theme === 'dark';
  document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
  if (els.themeToggle) {
    els.themeToggle.setAttribute('aria-pressed', String(isDark));
    els.themeIcon.innerHTML = isDark ? '&#9728;' : '&#9790;';
    els.themeLabel.textContent = isDark ? 'Jasny' : 'Ciemny';
  }
}

function initTheme() {
  let saved = null;
  try {
    saved = localStorage.getItem(THEME_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  applyTheme(saved || (prefersDark ? 'dark' : 'light'));

  els.themeToggle?.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    const next = current === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  });
}

function switchTab(tabName) {
  const valid = ['home', 'book', 'portfolio'];
  const next = valid.includes(tabName) ? tabName : 'home';
  state.activeTab = next;

  document.querySelectorAll('.nav-tab').forEach((btn) => {
    const active = btn.dataset.tab === next;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  document.querySelectorAll('.tab-panel').forEach((panel) => {
    panel.hidden = panel.id !== `tab-${next}`;
  });

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderPortfolio() {
  const items =
    state.portfolioFilter === 'all'
      ? PORTFOLIO_ITEMS
      : PORTFOLIO_ITEMS.filter((item) => item.serviceId === state.portfolioFilter);

  els.portfolioGrid.innerHTML = '';
  for (const item of items) {
    const card = document.createElement('article');
    card.className = 'portfolio-card';
    card.innerHTML = `
      <div class="portfolio-media">
        <img src="${item.image}" alt="${item.title} — ${item.serviceLabel}" loading="lazy" />
      </div>
      <div class="portfolio-body">
        <div class="portfolio-meta">
          <span>${item.serviceLabel}</span>
          <span>${item.durationLabel}</span>
        </div>
        <h3 class="portfolio-title">${item.title}</h3>
        <p class="portfolio-desc">${item.description}</p>
        <div class="portfolio-footer">
          <button type="button" class="btn btn-ghost btn-sm" data-book-service="${item.serviceId}">
            Umów ten zabieg
          </button>
        </div>
      </div>
    `;
    card.querySelector('[data-book-service]').addEventListener('click', async () => {
      switchTab('book');
      await selectService(item.serviceId);
    });
    els.portfolioGrid.appendChild(card);
  }
}

function getSelectedService() {
  return state.config?.services.find((s) => s.id === state.selectedServiceId) || null;
}

function formatPolishDate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('pl-PL', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

function buildGoogleCalendarTemplateUrl(booking) {
  const startClean = `${booking.date.replace(/-/g, '')}T${booking.startTime.replace(':', '')}00`;
  const endClean = `${booking.date.replace(/-/g, '')}T${booking.endTime.replace(':', '')}00`;
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `${booking.serviceName} — Nailtalk room`,
    dates: `${startClean}/${endClean}`,
    ctz: 'Europe/Warsaw',
    location: 'Nailtalk room',
    details: `Stylistka: ${booking.stylistName}\nUsługa: ${booking.serviceName} (${booking.durationLabel})\nKod rezerwacji: ${booking.code}`,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function renderWorkingHours() {
  els.workingHoursList.innerHTML = '';
  for (const dow of DAY_ORDER) {
    const info = state.config.workingHours[String(dow)];
    const li = document.createElement('li');
    li.innerHTML = `
      <span class="hours-day">${info.dayName}</span>
      <span class="hours-time ${info.open ? '' : 'is-closed'}">
        ${info.open ? `${info.start} – ${info.end}` : 'Nieczynne'}
      </span>
    `;
    els.workingHoursList.appendChild(li);
  }
}

function renderServices() {
  els.serviceList.innerHTML = '';
  for (const service of state.config.services) {
    const isSelected = service.id === state.selectedServiceId;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = `service-${service.id}`;
    btn.className = `service-option${isSelected ? ' is-selected' : ''}`;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(isSelected));
    btn.innerHTML = `
      <div>
        <div class="service-top">
          <span class="service-tag">${service.tag}</span>
          <span class="service-duration">${service.shortDuration}</span>
        </div>
        <h4 class="service-title">${service.name}</h4>
        <p class="service-desc">${service.description}</p>
      </div>
    `;
    btn.addEventListener('click', () => selectService(service.id));
    els.serviceList.appendChild(btn);
  }
}

function updateSummary() {
  const service = getSelectedService();
  els.summaryService.textContent = service ? service.name : '—';
  els.summaryDuration.textContent = service ? service.durationLabel : '—';
  els.summaryDate.textContent = state.selectedDate
    ? formatPolishDate(state.selectedDate)
    : 'Wybierz dzień';
  els.summaryTime.textContent = state.selectedSlot
    ? `${state.selectedSlot.startTime} – ${state.selectedSlot.endTime}`
    : 'Wybierz godzinę';

  if (service) {
    els.selectedServiceHint.textContent = `Wybrana usługa: ${service.name} (${service.durationLabel}).`;
  }
}

async function fetchMonthAvailability(year, month) {
  const service = getSelectedService();
  if (!service) return;
  const res = await fetch(
    `/api/month-availability?year=${year}&month=${month}&serviceId=${encodeURIComponent(service.id)}`
  );
  if (!res.ok) return;
  const data = await res.json();
  state.monthDays = data.days || {};
  renderCalendar();
}

function renderCalendar() {
  const year = state.viewYear;
  const month = state.viewMonth;
  els.calMonthLabel.textContent = `${MONTH_NAMES[month - 1]} ${year}`;
  els.calDays.innerHTML = '';

  const firstDayUtc = new Date(Date.UTC(year, month - 1, 1));
  const jsDow = firstDayUtc.getUTCDay();
  const mondayOffset = (jsDow + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

  for (let i = 0; i < mondayOffset; i += 1) {
    const empty = document.createElement('span');
    empty.setAttribute('aria-hidden', 'true');
    els.calDays.appendChild(empty);
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const meta = state.monthDays[dateStr] || { status: 'closed', availableCount: 0 };
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = String(day);
    btn.dataset.date = dateStr;

    const classes = ['cal-day', `is-${meta.status}`];
    if (dateStr === state.config.today) classes.push('is-today');
    if (dateStr === state.selectedDate) classes.push('is-selected');
    btn.className = classes.join(' ');

    const clickable = meta.status === 'available';
    btn.disabled = !clickable;
    btn.title =
      meta.status === 'available'
        ? `${meta.availableCount} wolnych terminów`
        : meta.status === 'closed'
          ? 'Salon nieczynny'
          : meta.status === 'full'
            ? 'Brak wolnych miejsc'
            : 'Termin minął';

    if (clickable) {
      btn.addEventListener('click', () => selectDate(dateStr));
    }
    els.calDays.appendChild(btn);
  }
}

async function selectDate(dateStr) {
  state.selectedDate = dateStr;
  state.selectedSlot = null;
  renderCalendar();
  updateSummary();

  els.slotsDateHeading.textContent = formatPolishDate(dateStr);
  els.slotsWorkingHours.textContent = 'Sprawdzanie dostępnych godzin…';
  els.slotsContainer.innerHTML = '<p class="slots-empty">Ładowanie wolnych terminów…</p>';

  const service = getSelectedService();
  const res = await fetch(
    `/api/availability?date=${encodeURIComponent(dateStr)}&serviceId=${encodeURIComponent(service.id)}`
  );
  if (!res.ok) {
    els.slotsContainer.innerHTML =
      '<p class="slots-empty">Nie udało się pobrać godzin dla tego dnia.</p>';
    return;
  }

  const data = await res.json();
  state.dayAvailability = data;
  renderSlots();
}

function renderSlots() {
  const data = state.dayAvailability;
  if (!data) return;

  if (!data.open) {
    els.slotsWorkingHours.textContent = 'Salon nieczynny w tym dniu';
    els.slotsContainer.innerHTML =
      '<p class="slots-empty">W tym dniu salon jest zamknięty. Wybierz inny dzień.</p>';
    return;
  }

  const syncNote = data.calendarChecked ? ' • zweryfikowano z Kalendarzem Google' : '';
  els.slotsWorkingHours.textContent = `Godziny otwarcia: ${data.workingHours.start} – ${data.workingHours.end}${syncNote}`;
  els.slotsContainer.innerHTML = '';

  const availableSlots = data.slots.filter((s) => s.available);
  if (availableSlots.length === 0) {
    els.slotsContainer.innerHTML =
      '<p class="slots-empty">Brak wolnych terminów na tę usługę w wybranym dniu. Wybierz inny dzień.</p>';
    return;
  }

  for (const slot of data.slots) {
    if (slot.reason === 'past') continue;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `slot-btn${state.selectedSlot?.startTime === slot.startTime ? ' is-selected' : ''}`;
    btn.disabled = !slot.available;
    btn.innerHTML = `
      <span class="slot-start">${slot.startTime}</span>
      <span class="slot-range">${slot.available ? `do ${slot.endTime}` : 'Zajęte'}</span>
    `;
    if (slot.available) {
      btn.addEventListener('click', () => {
        state.selectedSlot = slot;
        renderSlots();
        updateSummary();
        hideFormError();
      });
    }
    els.slotsContainer.appendChild(btn);
  }
}

async function selectService(serviceId) {
  state.selectedServiceId = serviceId;
  state.selectedSlot = null;
  renderServices();
  updateSummary();
  await fetchMonthAvailability(state.viewYear, state.viewMonth);

  if (state.selectedDate && state.monthDays[state.selectedDate]?.status === 'available') {
    await selectDate(state.selectedDate);
  } else {
    const firstAvailable = Object.entries(state.monthDays).find(
      ([, info]) => info.status === 'available'
    );
    if (firstAvailable) {
      await selectDate(firstAvailable[0]);
    } else {
      state.selectedDate = null;
      els.slotsDateHeading.textContent = 'Brak wolnych dni w tym miesiącu';
      els.slotsWorkingHours.textContent = 'Przejdź do kolejnego miesiąca w kalendarzu.';
      els.slotsContainer.innerHTML =
        '<p class="slots-empty">Brak wolnych terminów w tym miesiącu.</p>';
      updateSummary();
    }
  }
}

function showFormError(msg) {
  els.formError.textContent = msg;
  els.formError.hidden = false;
}

function hideFormError() {
  els.formError.textContent = '';
  els.formError.hidden = true;
}

function showConfirmation(booking) {
  els.bookingFlow.hidden = true;
  els.confirmationView.hidden = false;

  els.confirmLead.textContent = `${booking.clientName}, Twoja wizyta na ${booking.serviceName.toLowerCase()} została zapisana.`;
  els.confirmDetails.innerHTML = `
    <div>
      <dt>Kod rezerwacji</dt>
      <dd>${booking.code}</dd>
    </div>
    <div>
      <dt>Stylistka</dt>
      <dd>${booking.stylistName}</dd>
    </div>
    <div>
      <dt>Usługa</dt>
      <dd>${booking.serviceName} (${booking.durationLabel})</dd>
    </div>
    <div>
      <dt>Termin</dt>
      <dd>${formatPolishDate(booking.date)}, ${booking.startTime} – ${booking.endTime}</dd>
    </div>
  `;

  if (booking.calendarSynced) {
    els.confirmSyncStatus.className = 'confirmation-sync-status';
    els.confirmSyncStatus.innerHTML = booking.calendarEventLink
      ? `Wizyta została automatycznie dodana do Kalendarza Google salonu. <a href="${booking.calendarEventLink}" target="_blank" rel="noopener noreferrer">Zobacz wydarzenie</a>`
      : 'Wizyta została automatycznie dodana do Kalendarza Google salonu.';
  } else {
    els.confirmSyncStatus.className = 'confirmation-sync-status is-local';
    els.confirmSyncStatus.textContent =
      'Wizyta została zapisana w lokalnym harmonogramie salonu. Możesz pobrać plik .ics lub dodać ją do własnego Kalendarza Google.';
  }

  els.confirmDownloadIcs.href = `/api/bookings/${encodeURIComponent(booking.id)}/ics`;
  els.confirmAddGcal.href = buildGoogleCalendarTemplateUrl(booking);

  els.confirmationView.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

async function handleSubmit(event) {
  event.preventDefault();
  hideFormError();

  const service = getSelectedService();
  if (!service) return showFormError('Wybierz usługę.');
  if (!state.selectedDate) return showFormError('Wybierz dzień w kalendarzu.');
  if (!state.selectedSlot) return showFormError('Wybierz godzinę wizyty.');

  const formData = new FormData(els.bookingForm);
  const clientName = String(formData.get('clientName') || '').trim();
  const clientPhone = String(formData.get('clientPhone') || '').trim();
  const clientEmail = String(formData.get('clientEmail') || '').trim();
  const notes = String(formData.get('notes') || '').trim();
  const syncToGoogleCalendar = els.syncCheckbox.checked;

  if (clientName.length < 2) return showFormError('Podaj swoje imię i nazwisko.');
  if (clientPhone.replace(/\D/g, '').length < 7) {
    return showFormError('Podaj poprawny numer telefonu.');
  }

  els.submitBtn.disabled = true;
  els.submitBtn.textContent = 'Zapisywanie rezerwacji…';

  try {
    const res = await fetch('/api/bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        serviceId: service.id,
        date: state.selectedDate,
        startTime: state.selectedSlot.startTime,
        clientName,
        clientPhone,
        clientEmail,
        notes,
        syncToGoogleCalendar,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showFormError(data.error || 'Nie udało się zapisać rezerwacji.');
      await selectDate(state.selectedDate);
      return;
    }

    els.bookingForm.reset();
    els.syncCheckbox.checked = true;
    showConfirmation(data.booking);
  } catch {
    showFormError('Błąd połączenia z serwerem. Spróbuj ponownie.');
  } finally {
    els.submitBtn.disabled = false;
    els.submitBtn.textContent = 'Potwierdź rezerwację';
  }
}

/* HIDDEN STYLIST PANEL */
function openHiddenStylistPanel() {
  els.stylistModal.hidden = false;
  els.pinError.hidden = true;
  els.pinChangeMsg.hidden = true;

  if (state.stylistPin) {
    els.stylistPinForm.hidden = true;
    els.stylistUnlocked.hidden = false;
    fetchStylistBookings();
  } else {
    els.stylistPinForm.hidden = false;
    els.stylistUnlocked.hidden = true;
    els.stylistPinInput.value = '';
    setTimeout(() => els.stylistPinInput.focus(), 50);
  }
}

function lockStylistPanel() {
  state.stylistPin = null;
  state.bookings = [];
  els.stylistPinForm.hidden = false;
  els.stylistUnlocked.hidden = true;
  els.stylistPinInput.value = '';
}

async function fetchStylistBookings() {
  if (!state.stylistPin) return;
  const res = await fetch('/api/bookings', {
    headers: { 'X-Stylist-Pin': state.stylistPin },
  });
  if (res.status === 401) {
    lockStylistPanel();
    return;
  }
  if (!res.ok) return;
  const data = await res.json();
  state.bookings = data.bookings || [];
  renderStylistBookings();
}

function renderStylistBookings() {
  const filtered = state.bookings.filter((b) => {
    if (state.stylistFilter === 'upcoming') {
      return b.status !== 'cancelled' && b.date >= state.config.today;
    }
    return true;
  });

  if (filtered.length === 0) {
    els.stylistBookingsList.innerHTML =
      '<p class="slots-empty">Brak rezerwacji w wybranym widoku.</p>';
    return;
  }

  els.stylistBookingsList.innerHTML = '';
  for (const b of filtered) {
    const isCancelled = b.status === 'cancelled';
    const card = document.createElement('article');
    card.className = `booking-item${isCancelled ? ' is-cancelled' : ''}`;
    card.innerHTML = `
      <div class="booking-item-top">
        <div>
          <h3 class="booking-item-title">${b.serviceName}</h3>
          <div class="booking-item-meta">
            <span><strong>${formatPolishDate(b.date)}</strong> • ${b.startTime} – ${b.endTime}</span>
            <span>Klientka: <strong>${b.clientName}</strong> • <a href="tel:${b.clientPhone}">${b.clientPhone}</a></span>
            ${b.clientEmail ? `<span>E-mail: ${b.clientEmail}</span>` : ''}
            ${b.notes ? `<span>Notatka: ${b.notes}</span>` : ''}
          </div>
        </div>
        <span class="status-chip ${isCancelled ? 'is-cancelled' : ''}">
          ${isCancelled ? 'Odwołana' : b.code}
        </span>
      </div>
      <div class="booking-item-actions">
        <span>
          ${
            b.calendarSynced
              ? b.calendarEventLink
                ? `<a href="${b.calendarEventLink}" target="_blank" rel="noopener noreferrer" style="text-decoration:underline;">W Kalendarzu Google</a>`
                : 'Zsynchronizowano z Kalendarzem Google'
              : 'Zapis lokalny'
          }
        </span>
        ${
          !isCancelled
            ? `<button type="button" class="btn-cancel-booking" data-cancel-id="${b.id}">Odwołaj wizytę</button>`
            : ''
        }
      </div>
    `;

    const cancelBtn = card.querySelector('[data-cancel-id]');
    if (cancelBtn) {
      cancelBtn.addEventListener('click', async () => {
        cancelBtn.disabled = true;
        cancelBtn.textContent = 'Odwoływanie…';
        await fetch(`/api/bookings/${encodeURIComponent(b.id)}`, {
          method: 'DELETE',
          headers: { 'X-Stylist-Pin': state.stylistPin },
        });
        await fetchStylistBookings();
        await fetchMonthAvailability(state.viewYear, state.viewMonth);
        if (state.selectedDate === b.date) {
          await selectDate(state.selectedDate);
        }
      });
    }
    els.stylistBookingsList.appendChild(card);
  }
}

function setupSecretStylistTriggers() {
  let clickCount = 0;
  let resetTimer = null;

  els.brandLogo.addEventListener('click', () => {
    clickCount += 1;
    clearTimeout(resetTimer);
    if (clickCount >= 5) {
      clickCount = 0;
      openHiddenStylistPanel();
      return;
    }
    if (clickCount === 1) {
      switchTab('home');
    }
    resetTimer = setTimeout(() => {
      clickCount = 0;
    }, 2500);
  });

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'm') {
      e.preventDefault();
      openHiddenStylistPanel();
    }
    if (e.key === 'Escape' && !els.stylistModal.hidden) {
      els.stylistModal.hidden = true;
    }
  });

  const checkHash = () => {
    if (window.location.hash === '#panel-stylistki') {
      openHiddenStylistPanel();
      history.replaceState(null, '', window.location.pathname);
    }
  };
  window.addEventListener('hashchange', checkHash);
  checkHash();
}

async function init() {
  initTheme();
  setupSecretStylistTriggers();
  renderPortfolio();

  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  document.querySelectorAll('[data-goto-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.gotoTab));
  });

  document.querySelectorAll('[data-portfolio-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document
        .querySelectorAll('[data-portfolio-filter]')
        .forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      state.portfolioFilter = btn.dataset.portfolioFilter;
      renderPortfolio();
    });
  });

  const res = await fetch('/api/config');
  state.config = await res.json();

  const [y, m] = state.config.today.split('-').map(Number);
  state.viewYear = y;
  state.viewMonth = m;

  els.calendarSyncIndicator.textContent = state.config.calendarSync.connected
    ? 'Połączono z Google Calendar'
    : 'Tryb lokalny + eksport .ics';

  els.modalSyncStatus.textContent = state.config.calendarSync.connected
    ? 'Google Calendar: aktywny'
    : 'Google Calendar: tryb lokalny';
  els.modalSyncStatus.classList.toggle('is-offline', !state.config.calendarSync.connected);

  renderWorkingHours();
  await selectService(state.config.services[0].id);

  els.calPrev.addEventListener('click', async () => {
    state.viewMonth -= 1;
    if (state.viewMonth < 1) {
      state.viewMonth = 12;
      state.viewYear -= 1;
    }
    await fetchMonthAvailability(state.viewYear, state.viewMonth);
  });

  els.calNext.addEventListener('click', async () => {
    state.viewMonth += 1;
    if (state.viewMonth > 12) {
      state.viewMonth = 1;
      state.viewYear += 1;
    }
    await fetchMonthAvailability(state.viewYear, state.viewMonth);
  });

  els.bookingForm.addEventListener('submit', handleSubmit);

  els.bookAnotherBtn.addEventListener('click', async () => {
    els.confirmationView.hidden = true;
    els.bookingFlow.hidden = false;
    state.selectedSlot = null;
    await fetchMonthAvailability(state.viewYear, state.viewMonth);
    if (state.selectedDate) await selectDate(state.selectedDate);
  });

  els.closeStylistBtn.addEventListener('click', () => {
    els.stylistModal.hidden = true;
  });

  els.stylistModal.addEventListener('click', (e) => {
    if (e.target === els.stylistModal) els.stylistModal.hidden = true;
  });

  els.stylistPinForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.pinError.hidden = true;
    const pin = els.stylistPinInput.value.trim();
    const authRes = await fetch('/api/stylist/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin }),
    });
    if (!authRes.ok) {
      els.pinError.textContent = 'Nieprawidłowy kod PIN.';
      els.pinError.hidden = false;
      return;
    }
    state.stylistPin = pin;
    els.stylistPinForm.hidden = true;
    els.stylistUnlocked.hidden = false;
    await fetchStylistBookings();
  });

  els.changePinForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    els.pinChangeMsg.hidden = true;
    const newPin = els.newPinInput.value.trim();
    if (newPin.length < 4) return;
    const pinRes = await fetch('/api/stylist/pin', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Stylist-Pin': state.stylistPin,
      },
      body: JSON.stringify({ newPin }),
    });
    if (pinRes.ok) {
      state.stylistPin = newPin;
      els.newPinInput.value = '';
      els.pinChangeMsg.textContent = 'Kod PIN został zaktualizowany.';
      els.pinChangeMsg.hidden = false;
    }
  });

  els.stylistLogoutBtn.addEventListener('click', () => {
    lockStylistPanel();
    els.stylistModal.hidden = true;
  });

  document.querySelectorAll('.filter-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.filter-tab').forEach((t) => t.classList.remove('is-active'));
      tab.classList.add('is-active');
      state.stylistFilter = tab.dataset.filter;
      renderStylistBookings();
    });
  });
}

init();
