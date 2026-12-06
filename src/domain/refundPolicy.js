import { DomainError } from './errors.js';

export function calculateRefund({ amountCents, startsAt, now }) {
  if (!Number.isInteger(amountCents) || amountCents < 0) {
    throw new DomainError('VALIDATION', 'amountCents must be a whole number');
  }

  const start = new Date(startsAt);
  const current = now instanceof Date ? now : new Date(now);
  if (Number.isNaN(start.getTime()) || Number.isNaN(current.getTime())) {
    throw new DomainError('VALIDATION', 'Refund dates must be valid');
  }
  if (current.getTime() >= start.getTime()) {
    throw new DomainError('EVENT_STARTED', 'The event has already started');
  }

  const millisecondsPerDay = 24 * 60 * 60 * 1000;
  const daysBefore = (start.getTime() - current.getTime()) / millisecondsPerDay;
  const percentage = daysBefore >= 7 ? 1 : daysBefore >= 2 ? 0.5 : 0;
  return Math.floor(amountCents * percentage);
}
