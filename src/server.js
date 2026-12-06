import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createAppServer } from './http/app.js';
import { Router } from './http/router.js';
import { registerApiRoutes } from './http/routes.js';
import { createMockPaymentGateway } from './lib/mockPaymentGateway.js';
import { createSqliteRepository } from './repositories/sqlite.js';
import { createBookingService } from './services/bookingService.js';
import { createEventService } from './services/eventService.js';
import { AUTH_SECRET, DATABASE_PATH, PORT, TICKET_SECRET } from './config.js';
import { createAuthService } from './services/authService.js';
import { createSeatService } from './services/seatService.js';
import { createWaitlistService } from './services/waitlistService.js';
import { runMaintenance } from './jobs/maintenance.js';
import { createCheckinService } from './services/checkinService.js';

// The one place where the layers are wired together. Tests call this too, and
// can pass in their own repository or payment gateway. With no repository, it
// uses an empty SQLite database in memory.
export function createTicketingServer({
  repository,
  paymentGateway = createMockPaymentGateway(),
  // The secret that signs login tokens. Tests pass their own.
  authSecret = AUTH_SECRET ?? randomBytes(32).toString('hex'),
  ticketSecret = TICKET_SECRET,
  now = () => new Date(),
} = {}) {
  if (!ticketSecret || ticketSecret.length < 32) {
    throw new TypeError('TICKET_SECRET must be set to at least 32 characters');
  }
  if (authSecret === ticketSecret) {
    throw new TypeError('TICKET_SECRET must be different from AUTH_SECRET');
  }
  const activeRepository = repository ?? createSqliteRepository();
  const eventService = createEventService({ repository: activeRepository });
  const authService = createAuthService({ repository: activeRepository, authSecret });
  const seatService = createSeatService({ repository: activeRepository, now });
  const bookingService = createBookingService({ repository: activeRepository, paymentGateway, seatService, ticketSecret, now });
  const waitlistService = createWaitlistService({ repository: activeRepository, seatService, now });
  const checkinService = createCheckinService({ repository: activeRepository, ticketSecret, now });
  const router = registerApiRoutes(new Router(), {
    eventService,
    bookingService,
    authService,
    waitlistService,
    checkinService,
    authSecret,
    now,
  });
  const server = createAppServer({ router });
  server.maintenance = { run: () => runMaintenance({ repository: activeRepository, seatService, now }) };
  return server;
}

// The real server keeps its data in a SQLite file, so it survives a restart.
export function startServer(port = PORT, databasePath = DATABASE_PATH) {
  if (!TICKET_SECRET || TICKET_SECRET.length < 32) {
    throw new Error('TICKET_SECRET must be set to at least 32 characters before starting the server');
  }
  if (AUTH_SECRET && AUTH_SECRET === TICKET_SECRET) {
    throw new Error('TICKET_SECRET must be different from AUTH_SECRET');
  }
  const repository = createSqliteRepository({ path: databasePath });
  const server = createTicketingServer({ repository });
  const maintenanceTimer = setInterval(() => {
    server.maintenance.run().catch((error) => console.error('Maintenance failed:', error.message));
  }, 30_000);
  maintenanceTimer.unref?.();
  server.on('close', () => {
    clearInterval(maintenanceTimer);
    repository.close();
  });
  server.listen(port, () => {
    console.log(`Event ticketing server listening on port ${port}`);
    console.log(`Data is stored in ${databasePath}`);
    if (!AUTH_SECRET) console.log('AUTH_SECRET is not set: logins end when the server restarts.');
  });

  const shutDown = () => server.close(() => process.exit(0));
  process.once('SIGINT', shutDown);
  process.once('SIGTERM', shutDown);
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startServer();
}
