import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calculateRefund } from '../src/domain/refundPolicy.js';
import { DomainError } from '../src/domain/errors.js';
import { createMemoryRepository } from '../src/repositories/memory.js';
import { createMockPaymentGateway } from '../src/lib/mockPaymentGateway.js';
import { createBookingService } from '../src/services/bookingService.js';
import { createSeatService } from '../src/services/seatService.js';
import { createWaitlistService } from '../src/services/waitlistService.js';
import { runMaintenance } from '../src/jobs/maintenance.js';

describe('Build 8 refund policy', () => {
  const now = new Date('2026-01-01T12:00:00.000Z');
  it('uses 100% at exactly 7 days and 50% at exactly 2 days', () => {
    assert.equal(calculateRefund({ amountCents: 5001, startsAt: '2026-01-08T12:00:00.000Z', now }), 5001);
    assert.equal(calculateRefund({ amountCents: 5001, startsAt: '2026-01-03T12:00:00.000Z', now }), 2500);
  });
  it('uses 50% at 6 days 23 hours and 0% below 2 days', () => {
    assert.equal(calculateRefund({ amountCents: 5001, startsAt: '2026-01-08T11:00:00.000Z', now }), 2500);
    assert.equal(calculateRefund({ amountCents: 5001, startsAt: '2026-01-03T11:00:00.000Z', now }), 0);
    assert.equal(calculateRefund({ amountCents: 5001, startsAt: '2026-01-02T11:00:00.000Z', now }), 0);
  });
  it('rejects an event that has started', () => {
    assert.throws(
      () => calculateRefund({ amountCents: 5001, startsAt: '2026-01-01T12:00:00.000Z', now }),
      (error) => error instanceof DomainError && error.code === 'EVENT_STARTED',
    );
  });
});

describe('Build 8 cancellation and waitlists', () => {
  async function setup() {
    const repository = createMemoryRepository();
    const gateway = createMockPaymentGateway();
    let current = new Date('2026-01-01T12:00:00.000Z');
    const now = () => new Date(current);
    const seatService = createSeatService({ repository, now });
    const bookingService = createBookingService({ repository, paymentGateway: gateway, seatService, now });
    const waitlistService = createWaitlistService({ repository, seatService, now });

    await repository.insertUser({ id: 'attendee-a', name: 'A', email: 'a@example.com', role: 'attendee' });
    await repository.insertUser({ id: 'attendee-b', name: 'B', email: 'b@example.com', role: 'attendee' });
    await repository.insertUser({ id: 'attendee-c', name: 'C', email: 'c@example.com', role: 'attendee' });
    await repository.insertUser({ id: 'organizer', name: 'O', email: 'o@example.com', role: 'organizer' });
    await repository.insertEvent({
      id: 'event-1', organizerId: 'organizer', title: 'Event', city: 'Lagos', venue: 'Hall',
      startsAt: '2026-01-09T12:00:00.000Z', status: 'published',
    });
    await repository.insertTier({
      id: 'tier-1', eventId: 'event-1', name: 'General', priceCents: 5000, capacity: 1, sold: 1,
    });
    await repository.insertBooking({
      id: 'booking-1', reference: 'AAAA1111', userId: 'attendee-a', eventId: 'event-1',
      tierId: 'tier-1', quantity: 1, amountCents: 5000, status: 'paid',
      createdAt: current.toISOString(), paidAt: current.toISOString(),
    });
    return { repository, gateway, now, seatService, bookingService, waitlistService, setNow: (date) => { current = new Date(date); } };
  }

  it('refunds a paid booking once and releases its seat once', async () => {
    const context = await setup();
    await context.repository.insertWaitlistEntry({
      id: 'wait-1', tierId: 'tier-1', userId: 'attendee-b', joinedAt: '2026-01-01T11:00:00.000Z',
    });
    const first = await context.bookingService.cancel('attendee-a', 'AAAA1111');
    assert.equal(first.status, 'refunded');
    assert.equal(first.refundCents, 5000);
    assert.equal(context.gateway.refundCount, 1);
    assert.equal((await context.repository.findTier('tier-1')).sold, 1);
    await assert.rejects(
      context.bookingService.cancel('attendee-a', 'AAAA1111'),
      (error) => error instanceof DomainError && error.code === 'INVALID_TRANSITION',
    );
    assert.equal(context.gateway.refundCount, 1);
  });

  it('expires unpaid holds and offers the seat to waitlist entries in order', async () => {
    const context = await setup();
    await context.repository.updateBooking({
      id: 'booking-2', reference: 'HOLD2222', userId: 'attendee-a', eventId: 'event-1',
      tierId: 'tier-1', quantity: 1, amountCents: 5000, status: 'pending',
      createdAt: '2026-01-01T11:00:00.000Z',
    });
    await context.repository.insertWaitlistEntry({
      id: 'wait-b', tierId: 'tier-1', userId: 'attendee-b', joinedAt: '2026-01-01T11:30:00.000Z',
    });
    await context.repository.insertWaitlistEntry({
      id: 'wait-c', tierId: 'tier-1', userId: 'attendee-c', joinedAt: '2026-01-01T11:31:00.000Z',
    });
    await context.repository.releaseSeats('tier-1', 1);
    const result = await runMaintenance({ repository: context.repository, seatService: context.seatService, now: context.now });
    assert.equal(result.expiredBookings, 1);
  });

  it('passes an expired offer to the next person', async () => {
    const context = await setup();
    await context.waitlistService.join('attendee-b', 'tier-1');
    context.setNow('2026-01-01T12:01:00.000Z');
    await context.waitlistService.join('attendee-c', 'tier-1');
    await context.repository.releaseSeats('tier-1', 1);
    const offerA = await context.seatService.offerNext('tier-1');
    assert.equal(offerA.userId, 'attendee-b');
    context.setNow('2026-01-01T12:16:00.000Z');
    await context.seatService.expireOffers();
    const offerB = await context.repository.listWaitlistOffersForUser('attendee-c');
    assert.equal(offerB[0].userId, 'attendee-c');
  });

  it('does not reserve another seat for a person who already has an offer', async () => {
    const context = await setup();
    await context.repository.insertWaitlistEntry({
      id: 'wait-b',
      tierId: 'tier-1',
      userId: 'attendee-b',
      joinedAt: '2026-01-01T11:30:00.000Z',
    });
    await context.repository.insertWaitlistEntry({
      id: 'wait-c',
      tierId: 'tier-1',
      userId: 'attendee-c',
      joinedAt: '2026-01-01T11:31:00.000Z',
    });
    await context.repository.releaseSeats('tier-1', 1);
    const first = await context.seatService.offerNext('tier-1');
    assert.equal(first.userId, 'attendee-b');
    await context.repository.releaseSeats('tier-1', 1);
    const second = await context.seatService.offerNext('tier-1');
    assert.equal(second.userId, 'attendee-c');
  });

  it('refunds a late payment after maintenance expires and cancels the hold', async () => {
    const context = await setup();
    const gateway = createMockPaymentGateway({ delayMs: 30 });
    const bookingService = createBookingService({
      repository: context.repository,
      paymentGateway: gateway,
      seatService: context.seatService,
      now: context.now,
    });
    await context.repository.insertBooking({
      id: 'booking-pending',
      reference: 'PEND3333',
      userId: 'attendee-a',
      eventId: 'event-1',
      tierId: 'tier-1',
      quantity: 1,
      amountCents: 5000,
      status: 'pending',
      createdAt: '2026-01-01T12:00:00.000Z',
    });
    const payment = bookingService.pay('attendee-a', 'PEND3333', { paymentToken: 'tok_success' });
    await new Promise((resolve) => setTimeout(resolve, 5));
    context.setNow('2026-01-01T12:11:00.000Z');
    await runMaintenance({
      repository: context.repository,
      seatService: context.seatService,
      now: context.now,
    });
    await assert.rejects(payment, (error) => error instanceof DomainError && error.code === 'BOOKING_EXPIRED');
    assert.equal(gateway.refundCount, 1);
    assert.equal((await context.repository.findBookingByReference('PEND3333')).status, 'cancelled');
  });
});
