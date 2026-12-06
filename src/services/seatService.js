import { DomainError } from '../domain/errors.js';
import { newId } from '../domain/ids.js';

export const OFFER_TIME_MS = 15 * 60 * 1000;

export function createSeatService({ repository, now = () => new Date() }) {
  async function offerNext(tierId) {
    const tier = await repository.findTier(tierId);
    if (!tier || tier.sold >= tier.capacity) return null;

    const waitlist = await repository.listWaitlistForTier(tierId);
    let person;
    for (const candidate of waitlist) {
      if (!(await repository.findWaitlistOfferForUser(tierId, candidate.userId))) {
        person = candidate;
        break;
      }
    }
    if (!person) return null;
    if (!(await repository.reserveSeats(tierId, 1))) return null;

    const offeredAt = now();
    const offeredDate = offeredAt instanceof Date ? offeredAt : new Date(offeredAt);
    try {
      return await repository.insertWaitlistOffer({
        id: newId(),
        tierId,
        userId: person.userId,
        quantity: 1,
        status: 'pending',
        offeredAt: offeredDate.toISOString(),
        expiresAt: new Date(offeredDate.getTime() + OFFER_TIME_MS).toISOString(),
      });
    } catch (error) {
      await repository.releaseSeats(tierId, 1);
      throw error;
    }
  }

  async function expireOffers() {
    const nowDate = now();
    const nowIso = (nowDate instanceof Date ? nowDate : new Date(nowDate)).toISOString();
    const expired = await repository.listPendingWaitlistOffers(nowIso);
    for (const offer of expired) {
      await repository.updateWaitlistOffer({ ...offer, status: 'expired' });
      await repository.removeWaitlistEntry(offer.tierId, offer.userId);
      await repository.releaseSeats(offer.tierId, offer.quantity);
      await offerNext(offer.tierId);
    }
  }

  return { offerNext, expireOffers };
}
