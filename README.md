# Nailtalk room — Rezerwacje wizyt (Maja Michalewska)

Aplikacja webowa do rezerwacji wizyt na stylizację paznokci dla salonu **Nailtalk room** (stylistka: **Maja Michalewska**).

## Funkcje
- **Karty nawigacyjne:** `Home`, `Umów się`, `Moje prace` (galeria z filtrowaniem i szybkim przejściem do rezerwacji).
- **Motyw jasny / ciemny:** przełącznik w nagłówku z minimalistycznym tłem liniowych róż (czarne linie na białym tle / białe linie na czarnym tle).
- **Usługi i dopasowanie slotów:**
  - **Manicure hybrydowy** — 2 godziny
  - **Manicure japoński** — 1 godzina
  - **Przedłużanie** — 4 godziny
- **Godziny pracy:**
  - **Poniedziałek:** 14:00 – 20:00
  - **Wtorek:** nieczynne
  - **Środa:** 07:00 – 12:00
  - **Czwartek:** 08:00 – 14:30
  - **Piątek:** 13:00 – 19:00
  - **Sobota / Niedziela:** nieczynne
- **Ukryty Panel stylistki (chroniony kodem PIN):**
  - Otwieranie: **5× kliknięcie w logo `Nailtalk room`**, skrót **`Ctrl + Shift + M`** lub dopisek `#panel-stylistki` w adresie URL.
  - Domyślny PIN: `2026` (można go zmienić w panelu lub ustawić zmienną środowiskową `STYLIST_PIN`).
- **Kalendarz:** eksport pliku `.ics`, link „Dodaj do Kalendarza Google” dla klientek oraz opcjonalna automatyczna synchronizacja z Kalendarzem Google, jeśli w środowisku dostępny jest zalogowany CLI `gcalendar`.

## Uruchomienie lokalne / własny hosting

Wymagany jest **Node.js 20+** (projekt nie wymaga instalowania żadnych zewnętrznych paczek npm):

```bash
npm start
```

Serwer domyślnie słucha na porcie `3000` (można nadpisać zmienną `PORT`, a kod PIN zmienną `STYLIST_PIN`):

```bash
PORT=8080 STYLIST_PIN=1234 npm start
```
