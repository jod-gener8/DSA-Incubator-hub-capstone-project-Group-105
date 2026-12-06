import { DomainError } from '../domain/errors.js';
import { verifyTicketToken } from '../lib/ticketToken.js';

export function createCheckinService({ repository, ticketSecret, now = () => new Date() }) {
  return {
    async checkIn({ token, eventId }) {
      const claims = verifyTicketToken(token, ticketSecret);
      if (!claims) throw new DomainError('INVALID', 'Ticket code is invalid');
      if (typeof eventId !== 'string' || !eventId.trim()) {
        throw new DomainError('VALIDATION', 'eventId is required');
      }

      const booking = await repository.findBookingByReference(claims.ref);
      if (!booking || booking.eventId !== eventId) {
        throw new DomainError('INVALID', 'Ticket is not valid for this event');
      }

      const checkedInAt = now().toISOString();
      if (await repository.checkInBookingIfPaid(claims.ref, eventId, checkedInAt)) {
        return { reference: claims.ref, status: 'checked_in', checkedInAt };
      }

      const latest = await repository.findBookingByReference(claims.ref);
      if (latest?.eventId === eventId && latest.status === 'checked_in') {
        throw new DomainError('DUPLICATE_CHECKIN', `Ticket was already checked in at ${latest.checkedInAt}`);
      }
      throw new DomainError('INVALID', 'Ticket is not valid for check-in');
    },
  };
}
