# Event Ticketing and Booking

A full-stack event ticketing website where people can discover events, reserve and pay for tickets, and manage bookings. Organizers can create events and ticket tiers; attendees can book tickets, cancel, request refunds, and join waitlists; staff can check in paid tickets using signed QR codes.

Payments are simulated for this capstone. No real money is charged.

## Features

- Event browsing, search, filtering, and ticket availability
- Organizer, attendee, and staff accounts with role-based access
- Ticket booking backed by SQLite, with protection against overselling
- Mock checkout, cancellation, refund rules, and timed waitlist offers
- Signed QR ticket codes and duplicate-scan prevention at check-in
- Security headers, rate limits, API documentation, and automated tests

The staff check-in page accepts a keyboard-enabled QR scanner or decoded QR text; it does not use a camera to scan. Staff-to-event assignments are not configured in this version.

## Technology

- **Frontend:** React, Vite, and Material UI
- **Backend:** Node.js 22.13 or newer, JavaScript HTTP API
- **Database:** SQLite
- **Tests:** Node.js built-in test runner

## Run locally on Windows

Install Node.js 22.13 or newer. Open two PowerShell terminals in the project folder:

```powershell
cd C:\path\to\das-2026-capstone-project
```

### 1. Configure the local secrets

Create `.env` from the example if needed, then open it:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
```

Generate a secret:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Copy the output into `AUTH_SECRET` in `.env`, then run the command again and put the new, different output into `TICKET_SECRET`. Both values must be at least 32 characters. The command only prints a secret; it does not edit `.env`. Never share or upload `.env`.

### 2. Start the API (first terminal)

From the project root:

```powershell
npm.cmd run seed   # Run once for a new database; skip if you already have data
npm.cmd start
```

Keep this terminal open. The API is at `http://localhost:3000`, its health check is `http://localhost:3000/health`, and API documentation is at `http://localhost:3000/docs`.

### 3. Start the website (second terminal)

```powershell
cd C:\path\to\das-2026-capstone-project\event-ui
npm.cmd install    # Run once, or when frontend dependencies change
npm.cmd run dev -- --host 127.0.0.1
```

Keep this terminal open and visit `http://127.0.0.1:5173` in your browser. The Vite development server forwards API requests to the Node API. Press `Ctrl+C` in each terminal to stop the servers.

## Try the website

1. Sign up as an **organizer**. Create an event, add a ticket tier, and publish the event.
2. Sign out and sign up as an **attendee**. Book a ticket, then choose **Card that succeeds** at checkout.
3. Open **My tickets** and find the QR code and event ID for the paid ticket.
4. Sign out and sign up as **staff**. Open `/staff`, enter the event ID, then scan the QR with a keyboard-enabled scanner or paste its decoded text.
5. Try checking in the ticket again; the duplicate scan should be rejected.

For testing a declined payment, select **Card that is declined** at checkout. Payments are simulated.

## Run automated checks

From the project root:

```powershell
npm.cmd test
npm.cmd --prefix event-ui run build
```

The tests cover booking, refunds, waitlists, authentication and roles, forged tickets, duplicate and concurrent check-ins, security headers, and rate limits. GitHub Actions also runs the test suite on pushes and pull requests.

## Team contribution

Although this was assigned as group work, only two group members contributed to completing the project. James Ogundere was one of the contributors (ogunderejames@gmail.com) and Afolabi Faziah Dasola (odasola@gmail.com).

## More information

- [Build milestones and acceptance criteria](docs/milestones.md)
- [User stories](docs/user-stories.md)
- [Security checklist](docs/security-checklist.md)
- [API examples](docs/api-examples.md)
