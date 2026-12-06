import { DomainError } from '../domain/errors.js';
import { newId, referenceCode } from '../domain/ids.js';
import { requireActor } from './eventService.js';

export function createWaitlistService({ repository, seatService, now = () => new Date() }) {
  async function uniqueReference() {
    let reference;
    do reference = referenceCode();
    while (await repository.findBookingByReference(reference));
    return reference;
  }

  return {
    async join(actorId, tierId) {
      const userId = requireActor(actorId);
      const tier = await repository.findTier(tierId);
      if (!tier) throw new DomainError('NOT_FOUND', 'Ticket tier not found');
      if (tier.sold < tier.capacity) throw new DomainError('NOT_SOLD_OUT', 'The tier still has seats available');
      if (await repository.findWaitlistEntry(tierId, userId)) {
        throw new DomainError('ALREADY_ON_WAITLIST', 'You are already on this waitlist');
      }
      const current = now();
      const date = current instanceof Date ? current : new Date(current);
      return repository.insertWaitlistEntry({
        id: newId(),
        tierId,
        userId,
        joinedAt: date.toISOString(),
      });
    },

    async accept(actorId, offerId) {
      const userId = requireActor(actorId);
      const offer = await repository.findWaitlistOffer(offerId);
      if (!offer) throw new DomainError('NOT_FOUND', 'Waitlist offer not found');
      if (offer.userId !== userId) throw new DomainError('FORBIDDEN', 'This waitlist offer is not yours');
      if (offer.status !== 'pending') throw new DomainError('OFFER_EXPIRED', 'This waitlist offer has expired');

      const current = now();
      const date = current instanceof Date ? current : new Date(current);
      if (date.toISOString() > offer.expiresAt) {
        await repository.updateWaitlistOffer({ ...offer, status: 'expired' });
        await repository.removeWaitlistEntry(offer.tierId, offer.userId);
        await repository.releaseSeats(offer.tierId, offer.quantity);
        await seatService.offerNext(offer.tierId);
        throw new DomainError('OFFER_EXPIRED', 'This waitlist offer has expired');
      }

      const tier = await repository.findTier(offer.tierId);
      const event = await repository.findEvent(tier.eventId);
      const booking = await repository.insertBooking({
        id: newId(),
        reference: await uniqueReference(),
        userId,
        eventId: event.id,
        tierId: tier.id,
        quantity: offer.quantity,
        amountCents: tier.priceCents * offer.quantity,
        status: 'pending',
        createdAt: date.toISOString(),
      });
      await repository.updateWaitlistOffer({ ...offer, status: 'accepted' });
      await repository.removeWaitlistEntry(offer.tierId, offer.userId);
      const { id, userId: bookingUserId, chargeId, ...visible } = booking;
      return visible;
    },

    async listMine(actorId) {
      const userId = requireActor(actorId);
      return (await repository.listWaitlistOffersForUser(userId)).filter((offer) => offer.status === 'pending');
    },
  };
}
