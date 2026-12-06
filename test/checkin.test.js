import { after, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createTicketingServer } from '../src/server.js';
import { createMemoryRepository } from '../src/repositories/memory.js';
import { createSqliteRepository } from '../src/repositories/sqlite.js';
import { signToken } from '../src/lib/token.js';
import { signTicketToken, verifyTicketToken } from '../src/lib/ticketToken.js';

const AUTH_SECRET = 'build-nine-login-secret-for-tests';
const TICKET_SECRET = 'build-nine-ticket-secret-for-tests-only';
const REFERENCE = 'ABCD2345';
const NOW = new Date('2026-01-01T12:00:00.000Z');
const REPOSITORIES = { memory: createMemoryRepository, sqlite: createSqliteRepository };

describe('signed ticket tokens', () => {
  it('contains only a booking reference and issuance time', () => {
    const token = signTicketToken(REFERENCE, TICKET_SECRET, { now: () => NOW.getTime() });
    const claims = JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString('utf8'));
    assert.deepEqual(claims, { ref: REFERENCE, iat: Math.floor(NOW.getTime() / 1000) });
  });

  it('rejects a forged or modified token', async () => {
    const token = signTicketToken(REFERENCE, TICKET_SECRET);
    const [payload, signature] = token.split('.');
    assert.equal(verifyTicketToken(`${payload.slice(0, -1)}x.${signature}`, TICKET_SECRET), null);
    assert.equal(verifyTicketToken(`${payload}.${signature.slice(0, -1)}x`, TICKET_SECRET), null);
  });
});

for (const [name, makeRepository] of Object.entries(REPOSITORIES)) {
  describe(`ticket check-in (${name} repository)`, () => {
    let server;
    let repository;
    let baseUrl;
    const staffToken = signToken({ sub: 'staff-1', role: 'staff' }, AUTH_SECRET);
    const attendeeToken = signToken({ sub: 'attendee-1', role: 'attendee' }, AUTH_SECRET);
    const ticketToken = signTicketToken(REFERENCE, TICKET_SECRET, { now: () => NOW.getTime() });

    beforeEach(async () => {
      if (server) await new Promise((resolve) => server.close(resolve));
      repository = makeRepository();
      await repository.insertUser({ id: 'organizer-1', name: 'Organizer', email: 'org@example.com', role: 'organizer' });
      await repository.insertUser({ id: 'staff-1', name: 'Staff', email: 'staff@example.com', role: 'staff' });
      await repository.insertUser({ id: 'attendee-1', name: 'Attendee', email: 'attendee@example.com', role: 'attendee' });
      await repository.insertEvent({
        id: 'event-1',
        organizerId: 'organizer-1',
        title: 'Test event',
        city: 'Lagos',
        venue: 'Hall',
        startsAt: '2026-01-10T12:00:00.000Z',
        status: 'published',
      });
      await repository.insertTier({
        id: 'tier-1', eventId: 'event-1', name: 'General', priceCents: 5000, capacity: 1, sold: 1,
      });
      await repository.insertBooking({
        id: 'booking-1',
        reference: REFERENCE,
        userId: 'attendee-1',
        eventId: 'event-1',
        tierId: 'tier-1',
        quantity: 1,
        amountCents: 5000,
        status: 'paid',
        createdAt: NOW.toISOString(),
        paidAt: NOW.toISOString(),
      });
      server = createTicketingServer({
        repository,
        authSecret: AUTH_SECRET,
        ticketSecret: TICKET_SECRET,
        now: () => new Date(NOW),
      });
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
      });
      baseUrl = `http://127.0.0.1:${server.address().port}`;
    });

    after(async () => {
      if (server) await new Promise((resolve) => server.close(resolve));
      repository?.close();
    });

    async function checkIn({ token = ticketToken, eventId = 'event-1', auth = staffToken } = {}) {
      const response = await fetch(`${baseUrl}/api/checkin`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${auth}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ token, eventId }),
      });
      return { status: response.status, body: await response.json() };
    }

    it('returns a personal-data-free ticket token for a paid booking', async () => {
      const response = await fetch(`${baseUrl}/api/bookings`, {
        headers: { authorization: `Bearer ${attendeeToken}` },
      });
      assert.equal(response.status, 200);
      const [{ ticketToken: issuedToken }] = (await response.json()).bookings;
      assert.deepEqual(verifyTicketToken(issuedToken, TICKET_SECRET).ref, REFERENCE);
    });

    it('admits a valid paid ticket and records its timestamp', async () => {
      const result = await checkIn();
      assert.equal(result.status, 200);
      assert.equal(result.body.status, 'checked_in');
      assert.equal(result.body.checkedInAt, NOW.toISOString());
      const saved = await repository.findBookingByReference(REFERENCE);
      assert.equal(saved.status, 'checked_in');
      assert.equal(saved.checkedInAt, NOW.toISOString());
    });

    it('rejects a forged token and a ticket for another event', async () => {
      const forged = `${ticketToken.slice(0, -1)}x`;
      assert.equal((await checkIn({ token: forged })).body.error.code, 'INVALID');
      assert.equal((await checkIn({ eventId: 'event-other' })).body.error.code, 'INVALID');
    });

    it('rejects cancelled and refunded bookings', async () => {
      for (const status of ['cancelled', 'refunded']) {
        await repository.updateBooking({
          ...(await repository.findBookingByReference(REFERENCE)),
          status,
        });
        const result = await checkIn();
        assert.equal(result.status, 400);
        assert.equal(result.body.error.code, 'INVALID');
        await repository.updateBooking({
          ...(await repository.findBookingByReference(REFERENCE)),
          status: 'paid',
        });
      }
    });

    it('rejects an attendee role', async () => {
      const result = await checkIn({ auth: attendeeToken });
      assert.equal(result.status, 403);
      assert.equal(result.body.error.code, 'FORBIDDEN');
    });

    it('rejects duplicate scans and reports the first check-in time', async () => {
      await checkIn();
      const result = await checkIn();
      assert.equal(result.status, 409);
      assert.equal(result.body.error.code, 'DUPLICATE_CHECKIN');
      assert.match(result.body.error.message, new RegExp(NOW.toISOString()));
    });

    it('admits exactly one of two simultaneous scans', async () => {
      const results = await Promise.all([checkIn(), checkIn()]);
      assert.equal(results.filter((result) => result.status === 200).length, 1);
      assert.equal(results.filter((result) => result.status === 409).length, 1);
    });
  });
}
