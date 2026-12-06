# event-ui

The React website for the Event Ticketing capstone: browse events, book, and check out. It talks to the Node API in the repo root through `src/api/api.js`, and nothing else calls `fetch`.

Stack: Vite, React, Material UI (MUI) and React Router.

## Run it

Copy `.env.example` to `.env` in the repository root and use different random values of at least 32 characters for both secrets. `.env` is ignored by Git and loaded by `npm start`.

Two terminals. In the repo root:

    npm run seed      # once
    npm start         # API on http://localhost:3000

In this folder:

    npm install
    npm run dev       # website on http://localhost:5173

Vite forwards `/api` to the Node server (see `vite.config.js`), so the browser only talks to one address.

## Layout

    src/api/         api.js: the only file that calls the server
    src/lib/         format.js: money and dates
    src/hooks/       useEvents, useEvent, useCountdown
    src/components/  EventCard, TicketForm, Checkout
    src/pages/       Home, EventPage
    src/theme.js     colours, shape and component defaults

## Notes

- Money is whole cents. Only `src/lib/format.js` turns it into text.
- Paid bookings display a signed QR token with only the booking reference and issuance time; the QR encoder is `qrcode.react`.
- Staff can enter an event ID and paste a scanned/decoded ticket code on `/staff` or `/checkin`.
- Build 9 applies security headers and IP rate limits to login and check-in.
- `npm run build` writes `dist/`; the Node server continues to serve the legacy pages in the root `public/` folder.

## Accounts and roles

The app has login and signup. Create `.env` from the repository root `.env.example` and configure secrets. Start the API:

```
npm start     # in the repo root
npm run dev   # in event-ui
```

- Attendees: browse, book, pay, and see **My tickets**.
- Organizers: **My events** (create, add tiers, publish).
- Staff: enter an event ID and scan/paste ticket codes for check-in.
- Paid bookings display a QR code containing only a signed ticket token.

The server enforces every role. Hiding a link in the UI is only courtesy.
Seeded events belong to a demo organizer with no password, so sign up as an organizer and create your own.

The QR encoder is `qrcode.react`; check-in accepts a QR reader that types its decoded value or a pasted code. `TICKET_SECRET` must be different from `AUTH_SECRET`.
