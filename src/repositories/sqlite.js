// Build 5: the same repository as memory.js, stored in SQLite.
// It only reads and writes. Every rule lives in the services (and the
// constraints in src/db/schema.sql).
//
// Every query uses ? placeholders, so a value can never be read as SQL.
// The statements are prepared once, when the repository is created.

import { openDatabase } from '../db/connection.js';

// Rows use snake_case columns; the rest of the app uses camelCase objects.
// Empty optional columns (NULL) are left out, the same as in memory.js.
function withoutNulls(record) {
  return Object.fromEntries(Object.entries(record).filter(([, value]) => value !== null));
}

const toUser = (row) =>
  row && {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    passwordHash: row.password_hash,
  };

const toEvent = (row) =>
  row && {
    id: row.id,
    organizerId: row.organizer_id,
    title: row.title,
    city: row.city,
    venue: row.venue,
    startsAt: row.starts_at,
    status: row.status,
  };

const toTier = (row) =>
  row && {
    id: row.id,
    eventId: row.event_id,
    name: row.name,
    priceCents: row.price_cents,
    capacity: row.capacity,
    sold: row.sold,
  };

const toWaitlistEntry = (row) =>
  row && {
    id: row.id,
    tierId: row.tier_id,
    userId: row.user_id,
    joinedAt: row.joined_at,
  };

const toWaitlistOffer = (row) =>
  row && {
    id: row.id,
    tierId: row.tier_id,
    userId: row.user_id,
    quantity: row.quantity,
    status: row.status,
    offeredAt: row.offered_at,
    expiresAt: row.expires_at,
  };

const toBooking = (row) =>
  row &&
  withoutNulls({
    id: row.id,
    reference: row.reference,
    userId: row.user_id,
    eventId: row.event_id,
    tierId: row.tier_id,
    quantity: row.quantity,
    amountCents: row.amount_cents,
    status: row.status,
    chargeId: row.charge_id,
    createdAt: row.created_at,
    paidAt: row.paid_at,
    cancelledAt: row.cancelled_at,
    refundCents: row.refund_cents,
    refundedAt: row.refunded_at,
    checkedInAt: row.checked_in_at,
  });

export function createSqliteRepository({ path, db = openDatabase(path) } = {}) {
  const sql = {
    ensureUser: db.prepare('INSERT OR IGNORE INTO users (id) VALUES (?)'),
    insertUser: db.prepare(
      'INSERT INTO users (id, name, email, role, password_hash) VALUES (?, ?, ?, ?, ?)',
    ),
    findUserByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
    findUserById: db.prepare('SELECT * FROM users WHERE id = ?'),

    insertEvent: db.prepare(
      `INSERT INTO events (id, organizer_id, title, city, venue, starts_at, status)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ),
    findEvent: db.prepare('SELECT * FROM events WHERE id = ?'),
    updateEvent: db.prepare(
      `UPDATE events SET title = ?, city = ?, venue = ?, starts_at = ?, status = ?
       WHERE id = ?`,
    ),
    listEvents: db.prepare('SELECT * FROM events ORDER BY rowid'),
    listEventsByOrganizer: db.prepare('SELECT * FROM events WHERE organizer_id = ? ORDER BY rowid'),

    insertTier: db.prepare(
      `INSERT INTO ticket_tiers (id, event_id, name, price_cents, capacity, sold)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ),
    findTier: db.prepare('SELECT * FROM ticket_tiers WHERE id = ?'),
    updateTier: db.prepare(
      'UPDATE ticket_tiers SET name = ?, price_cents = ?, capacity = ?, sold = ? WHERE id = ?',
    ),
    listTiersForEvent: db.prepare('SELECT * FROM ticket_tiers WHERE event_id = ? ORDER BY rowid'),

    // THE OVERSELLING FIX. Checking for room and taking the seats happen in one
    // statement, so SQLite does both or neither. If two requests race for the
    // last seat, the second one finds `sold + ? <= capacity` is false and
    // changes no row.
    reserveSeats: db.prepare(
      'UPDATE ticket_tiers SET sold = sold + ? WHERE id = ? AND sold + ? <= capacity',
    ),
    releaseSeats: db.prepare('UPDATE ticket_tiers SET sold = sold - ? WHERE id = ? AND sold >= ?'),

    insertBooking: db.prepare(
      `INSERT INTO bookings (id, reference, user_id, event_id, tier_id, quantity, amount_cents,
                             status, charge_id, created_at, paid_at, cancelled_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ),
    findBookingByReference: db.prepare('SELECT * FROM bookings WHERE reference = ?'),
    listBookingsForUser: db.prepare('SELECT * FROM bookings WHERE user_id = ? ORDER BY created_at DESC, rowid DESC'),
    updateBooking: db.prepare(
      `UPDATE bookings SET status = ?, charge_id = ?, paid_at = ?, cancelled_at = ?
       WHERE reference = ?`,
    ),
    payBookingIfPending: db.prepare(
      `UPDATE bookings SET status = ?, charge_id = ?, paid_at = ?, cancelled_at = ?
       WHERE reference = ? AND status = 'pending'`,
    ),
    checkInBookingIfPaid: db.prepare(
      `UPDATE bookings SET status = 'checked_in', checked_in_at = ?
       WHERE reference = ? AND event_id = ? AND status = 'paid'`,
    ),
    cancelBookingIfStatus: db.prepare(
      `UPDATE bookings SET status = ?, charge_id = ?, paid_at = ?, cancelled_at = ?, refund_cents = ?, refunded_at = ?
       WHERE reference = ? AND status = ?`,
    ),
    listPendingBookingsOlderThan: db.prepare(
      `SELECT * FROM bookings WHERE status = 'pending' AND created_at < ? ORDER BY created_at`,
    ),
    insertWaitlistEntry: db.prepare(
      'INSERT OR IGNORE INTO waitlist_entries (id, tier_id, user_id, joined_at) VALUES (?, ?, ?, ?)',
    ),
    findWaitlistEntry: db.prepare(
      'SELECT * FROM waitlist_entries WHERE tier_id = ? AND user_id = ?',
    ),
    listWaitlistEntries: db.prepare(
      'SELECT * FROM waitlist_entries WHERE tier_id = ? ORDER BY joined_at, id',
    ),
    removeWaitlistEntry: db.prepare(
      'DELETE FROM waitlist_entries WHERE tier_id = ? AND user_id = ?',
    ),
    insertWaitlistOffer: db.prepare(
      `INSERT INTO waitlist_offers (id, tier_id, user_id, quantity, status, offered_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ),
    findWaitlistOffer: db.prepare('SELECT * FROM waitlist_offers WHERE id = ?'),
    findWaitlistOfferForUser: db.prepare(
      `SELECT * FROM waitlist_offers WHERE tier_id = ? AND user_id = ? AND status = 'pending'`,
    ),
    listWaitlistOffersForUser: db.prepare(
      `SELECT * FROM waitlist_offers WHERE user_id = ? ORDER BY offered_at DESC`,
    ),
    listExpiredOffers: db.prepare(
      `SELECT * FROM waitlist_offers WHERE status = 'pending' AND expires_at <= ? ORDER BY expires_at`,
    ),
    updateWaitlistOffer: db.prepare(
      `UPDATE waitlist_offers SET status = ? WHERE id = ?`,
    ),
  };

  const findEvent = (id) => toEvent(sql.findEvent.get(id));
  const findTier = (id) => toTier(sql.findTier.get(id));
  const findBooking = (reference) => toBooking(sql.findBookingByReference.get(reference));

  return {
    async insertUser(user) {
      sql.insertUser.run(user.id, user.name, user.email, user.role, user.passwordHash);
      return toUser(sql.findUserById.get(user.id));
    },
    async findUserByEmail(email) {
      return toUser(sql.findUserByEmail.get(email));
    },
    async findUserById(id) {
      return toUser(sql.findUserById.get(id));
    },

    async insertEvent(event) {
      sql.ensureUser.run(event.organizerId);
      sql.insertEvent.run(
        event.id,
        event.organizerId,
        event.title,
        event.city,
        event.venue,
        event.startsAt,
        event.status,
      );
      return findEvent(event.id);
    },
    async findEvent(id) {
      return findEvent(id);
    },
    async updateEvent(event) {
      sql.updateEvent.run(event.title, event.city, event.venue, event.startsAt, event.status, event.id);
      return findEvent(event.id);
    },
    async listEvents() {
      return sql.listEvents.all().map(toEvent);
    },
    async listEventsByOrganizer(organizerId) {
      return sql.listEventsByOrganizer.all(organizerId).map(toEvent);
    },

    async insertTier(tier) {
      sql.insertTier.run(tier.id, tier.eventId, tier.name, tier.priceCents, tier.capacity, tier.sold);
      return findTier(tier.id);
    },
    async findTier(id) {
      return findTier(id);
    },
    async updateTier(tier) {
      sql.updateTier.run(tier.name, tier.priceCents, tier.capacity, tier.sold, tier.id);
      return findTier(tier.id);
    },
    async listTiersForEvent(eventId) {
      return sql.listTiersForEvent.all(eventId).map(toTier);
    },

    // true if the seats were taken, false if there was not enough room.
    async reserveSeats(tierId, quantity) {
      return sql.reserveSeats.run(quantity, tierId, quantity).changes === 1;
    },
    // true if the seats were given back.
    async releaseSeats(tierId, quantity) {
      return sql.releaseSeats.run(quantity, tierId, quantity).changes === 1;
    },

    async insertBooking(booking) {
      sql.ensureUser.run(booking.userId);
      sql.insertBooking.run(
        booking.id,
        booking.reference,
        booking.userId,
        booking.eventId,
        booking.tierId,
        booking.quantity,
        booking.amountCents,
        booking.status,
        booking.chargeId ?? null,
        booking.createdAt,
        booking.paidAt ?? null,
        booking.cancelledAt ?? null,
      );
      return findBooking(booking.reference);
    },
    async findBookingByReference(reference) {
      return findBooking(reference);
    },
    async listBookingsForUser(userId) {
      return sql.listBookingsForUser.all(userId).map(toBooking);
    },
    async updateBooking(booking) {
      sql.updateBooking.run(
        booking.status,
        booking.chargeId ?? null,
        booking.paidAt ?? null,
        booking.cancelledAt ?? null,
        booking.reference,
      );
      return findBooking(booking.reference);
    },
    async payBookingIfPending(reference, paid) {
      return sql.payBookingIfPending.run(
        paid.status,
        paid.chargeId ?? null,
        paid.paidAt ?? null,
        paid.cancelledAt ?? null,
        reference,
      ).changes === 1;
    },
    async checkInBookingIfPaid(reference, eventId, checkedInAt) {
      return sql.checkInBookingIfPaid.run(checkedInAt, reference, eventId).changes === 1;
    },
    async cancelBookingIfStatus(reference, expectedStatus, cancelled) {
      return sql.cancelBookingIfStatus.run(
        cancelled.status,
        cancelled.chargeId ?? null,
        cancelled.paidAt ?? null,
        cancelled.cancelledAt ?? null,
        cancelled.refundCents ?? null,
        cancelled.refundedAt ?? null,
        reference,
        expectedStatus,
      ).changes === 1;
    },
    async listPendingBookingsOlderThan(cutoffIso) {
      return sql.listPendingBookingsOlderThan.all(cutoffIso).map(toBooking);
    },
    async insertWaitlistEntry(entry) {
      sql.ensureUser.run(entry.userId);
      sql.insertWaitlistEntry.run(entry.id, entry.tierId, entry.userId, entry.joinedAt);
      return toWaitlistEntry(sql.findWaitlistEntry.get(entry.tierId, entry.userId));
    },
    async findWaitlistEntry(tierId, userId) {
      return toWaitlistEntry(sql.findWaitlistEntry.get(tierId, userId));
    },
    async listWaitlistForTier(tierId) {
      return sql.listWaitlistEntries.all(tierId).map(toWaitlistEntry);
    },
    async removeWaitlistEntry(tierId, userId) {
      return sql.removeWaitlistEntry.run(tierId, userId).changes === 1;
    },
    async insertWaitlistOffer(offer) {
      sql.insertWaitlistOffer.run(
        offer.id,
        offer.tierId,
        offer.userId,
        offer.quantity,
        offer.status,
        offer.offeredAt,
        offer.expiresAt,
      );
      return toWaitlistOffer(sql.findWaitlistOffer.get(offer.id));
    },
    async findWaitlistOffer(id) {
      return toWaitlistOffer(sql.findWaitlistOffer.get(id));
    },
    async findWaitlistOfferForUser(tierId, userId) {
      return toWaitlistOffer(sql.findWaitlistOfferForUser.get(tierId, userId));
    },
    async listWaitlistOffersForUser(userId) {
      return sql.listWaitlistOffersForUser.all(userId).map(toWaitlistOffer);
    },
    async listPendingWaitlistOffers(nowIso) {
      return sql.listExpiredOffers.all(nowIso).map(toWaitlistOffer);
    },
    async updateWaitlistOffer(offer) {
      sql.updateWaitlistOffer.run(offer.status, offer.id);
      return toWaitlistOffer(sql.findWaitlistOffer.get(offer.id));
    },

    close() {
      if (db.isOpen) db.close();
    },
  };
}
