// Booking rules for the API: book, pay (mock), cancel.
//
// Overselling (Build 5): in Build 4 we read the tier, checked for room, and then
// saved `sold + quantity`. With an `await` between the read and the save, fifty
// requests could all read "1 seat left" and all succeed. Now the repository
// checks and takes the seats in one atomic step (`reserveSeats`), and the
// number of rows it changed tells us whether we won the seat.

import { assertTransition } from '../domain/bookingStateMachine.js';
import { DomainError } from '../domain/errors.js';
import { newId, referenceCode } from '../domain/ids.js';
import { requireQuantity, requireText, soldOutError } from '../domain/validation.js';
import { requireActor } from './eventService.js';
import { calculateRefund } from '../domain/refundPolicy.js';
import { signTicketToken } from '../lib/ticketToken.js';

export const HOLD_TIME_MS = 10 * 60 * 1000;

function toPublicBooking(booking) {
  const { id, userId, chargeId, ...visible } = booking;
  return visible;
}

export function createBookingService({ repository, paymentGateway, seatService, ticketSecret, now = () => new Date() }) {
  const withTicket = (booking) => {
    const visible = toPublicBooking(booking);
    if (ticketSecret && (booking.status === 'paid' || booking.status === 'checked_in')) {
      visible.ticketToken = signTicketToken(booking.reference, ticketSecret, {
        now: () => new Date(now()).getTime(),
      });
    }
    return visible;
  };
  async function getOwnBooking(actorId, reference) {
    const booking = await repository.findBookingByReference(String(reference).toUpperCase());
    if (!booking) throw new DomainError('NOT_FOUND', 'Booking not found');
    if (booking.userId !== actorId) {
      throw new DomainError('FORBIDDEN', 'Only the person who made this booking can do that');
    }
    return booking;
  }

  async function uniqueReference() {
    let reference;
    do {
      reference = referenceCode();
    } while (await repository.findBookingByReference(reference));
    return reference;
  }

  return {
    async book(actorId, input) {
      const userId = requireActor(actorId);
      if (input === null || typeof input !== 'object' || Array.isArray(input)) {
        throw new DomainError('VALIDATION', 'Request body must be a JSON object');
      }
      const { tierId, quantity } = input;
      requireText(tierId, 'tierId');
      requireQuantity(quantity);

      const tier = await repository.findTier(tierId);
      if (!tier) throw new DomainError('NOT_FOUND', 'Ticket tier not found');
      const event = await repository.findEvent(tier.eventId);
      if (!event || event.status !== 'published') {
        throw new DomainError('INVALID_STATE', 'This event is not open for booking');
      }

      // One atomic step decides who gets the seats. No check before it: a check
      // here would read a number that may already be out of date.
      if (!(await repository.reserveSeats(tierId, quantity))) {
        // Read again only to say how many seats are left in the message.
        throw soldOutError((await repository.findTier(tierId)) ?? tier);
      }

      const booking = {
        id: newId(),
        reference: await uniqueReference(),
        userId,
        eventId: event.id,
        tierId,
        quantity,
        amountCents: tier.priceCents * quantity,
        status: 'pending',
        createdAt: now().toISOString(),
      };
      try {
        return toPublicBooking(await repository.insertBooking(booking));
      } catch (error) {
        // The seats are ours but the booking was not saved: give them back.
        await repository.releaseSeats(tierId, quantity);
        throw error;
      }
    },

    // The caller's own bookings, newest first, each with enough about the event
    // and tier to show a ticket without another request.
    async listMine(actorId) {
      const bookings = await repository.listBookingsForUser(requireActor(actorId));
      return Promise.all(
        bookings.map(async (booking) => {
          const [event, tier] = await Promise.all([
            repository.findEvent(booking.eventId),
            repository.findTier(booking.tierId),
          ]);
          return {
            ...withTicket(booking),
            event: event && { title: event.title, city: event.city, venue: event.venue, startsAt: event.startsAt },
            tierName: tier?.name,
          };
        }),
      );
    },

    async getBooking(actorId, reference) {
      return withTicket(await getOwnBooking(requireActor(actorId), reference));
    },

    async pay(actorId, reference, input) {
      const booking = await getOwnBooking(requireActor(actorId), reference);
      const current = now();
      const currentTime = current instanceof Date ? current.getTime() : new Date(current).getTime();
      if (booking.status === 'pending' && currentTime - new Date(booking.createdAt).getTime() >= HOLD_TIME_MS) {
        throw new DomainError('BOOKING_EXPIRED', 'This booking hold has expired');
      }
      // Paying a paid or cancelled booking is refused before any money moves.
      assertTransition(booking.status, 'paid');
      const paymentToken = requireText(input?.paymentToken, 'paymentToken');

      // The booking reference is the idempotency key: even if two pay requests
      // race past the check above, the gateway charges only once.
      const charge = await paymentGateway.charge({
        amountCents: booking.amountCents,
        paymentToken,
        idempotencyKey: booking.reference,
      });
      if (charge.status !== 'succeeded') {
        // The booking stays pending, so the attendee can try again.
        throw new DomainError('PAYMENT_DECLINED', 'The card was declined. Try another card.');
      }

      const paid = { ...booking, status: 'paid', chargeId: charge.chargeId, paidAt: now().toISOString() };
      if (!(await repository.payBookingIfPending(reference, paid))) {
        const latest = await repository.findBookingByReference(reference);
        if (latest?.status === 'paid') {
          return toPublicBooking(latest);
        }
        await paymentGateway.refund({
          amountCents: booking.amountCents,
          idempotencyKey: `refund:late-payment:${booking.reference}`,
        });
        throw new DomainError('BOOKING_EXPIRED', 'This booking hold has expired');
      }
      return toPublicBooking(await repository.findBookingByReference(reference));
    },

    async cancel(actorId, reference) {
      const booking = await getOwnBooking(requireActor(actorId), reference);
      if (booking.status === 'pending') {
        assertTransition(booking.status, 'cancelled');
        if (!(await repository.cancelBookingIfStatus(reference, 'pending', {
          ...booking,
          status: 'cancelled',
          cancelledAt: now().toISOString(),
        }))) throw new DomainError('INVALID_TRANSITION', 'The booking has already changed');
        await repository.releaseSeats(booking.tierId, booking.quantity);
        await seatService?.offerNext(booking.tierId);
        return toPublicBooking(await repository.findBookingByReference(reference));
      }

      if (booking.status !== 'paid') {
        throw new DomainError('INVALID_TRANSITION', `Cannot transition booking from ${booking.status}`);
      }
      assertTransition(booking.status, 'refunded');

      const event = await repository.findEvent(booking.eventId);
      const refundCents = calculateRefund({
        amountCents: booking.amountCents,
        startsAt: event.startsAt,
        now: now(),
      });
      const refund = await paymentGateway.refund({
        amountCents: refundCents,
        idempotencyKey: `refund:${booking.reference}`,
      });
      if (refund.status !== 'refunded') {
        throw new DomainError('PAYMENT_DECLINED', 'The refund could not be processed');
      }

      const refunded = {
        ...booking,
        status: 'refunded',
        refundCents,
        refundedAt: now().toISOString(),
      };
      if (!(await repository.cancelBookingIfStatus(reference, 'paid', refunded))) {
        throw new DomainError('INVALID_TRANSITION', 'The booking has already changed');
      }
      await repository.releaseSeats(booking.tierId, booking.quantity);
      await seatService?.offerNext(booking.tierId);
      return toPublicBooking(await repository.findBookingByReference(reference));
    },

    async previewCancellation(actorId, reference) {
      const booking = await getOwnBooking(requireActor(actorId), reference);
      if (booking.status !== 'pending' && booking.status !== 'paid') {
        throw new DomainError('INVALID_TRANSITION', `Cannot cancel booking from ${booking.status}`);
      }
      if (booking.status === 'pending') return { refundable: false, refundCents: 0 };
      const event = await repository.findEvent(booking.eventId);
      return {
        refundable: true,
        refundCents: calculateRefund({
          amountCents: booking.amountCents,
          startsAt: event.startsAt,
          now: now(),
        }),
      };
    },
  };
}
