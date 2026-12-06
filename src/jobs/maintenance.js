import { HOLD_TIME_MS } from '../services/bookingService.js';

export async function runMaintenance({ repository, seatService, now = () => new Date() }) {
  const current = now();
  const date = current instanceof Date ? current : new Date(current);
  const cutoff = new Date(date.getTime() - HOLD_TIME_MS).toISOString();
  const expiredBookings = await repository.listPendingBookingsOlderThan(cutoff);

  for (const booking of expiredBookings) {
    const cancelled = {
      ...booking,
      status: 'cancelled',
      cancelledAt: date.toISOString(),
    };
    if (await repository.cancelBookingIfStatus(booking.reference, 'pending', cancelled)) {
      await repository.releaseSeats(booking.tierId, booking.quantity);
      await seatService.offerNext(booking.tierId);
    }
  }

  await seatService.expireOffers();
  return { expiredBookings: expiredBookings.length };
}
