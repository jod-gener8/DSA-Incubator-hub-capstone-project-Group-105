import { createHmac, timingSafeEqual } from 'node:crypto';

const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const signatureFor = (data, secret) => createHmac('sha256', secret).update(data).digest();

function requireSecret(secret) {
  if (typeof secret !== 'string' || secret.length < 32) {
    throw new TypeError('The ticket signing secret must be at least 32 characters');
  }
}

export function signTicketToken(reference, secret, { now = Date.now } = {}) {
  requireSecret(secret);
  if (typeof reference !== 'string' || !/^[A-Z2-9]{8}$/.test(reference)) {
    throw new TypeError('A valid booking reference is required');
  }
  const issuedAt = Math.floor(now() / 1000);
  const payload = encode({ ref: reference, iat: issuedAt });
  const signature = signatureFor(payload, secret).toString('base64url');
  return `${payload}.${signature}`;
}

export function verifyTicketToken(token, secret) {
  requireSecret(secret);
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, encodedSignature] = parts;

  try {
    const expected = signatureFor(payload, secret);
    const actual = Buffer.from(encodedSignature, 'base64url');
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (
      !claims ||
      typeof claims !== 'object' ||
      Array.isArray(claims) ||
      Object.keys(claims).length !== 2 ||
      typeof claims.ref !== 'string' ||
      !/^[A-Z2-9]{8}$/.test(claims.ref) ||
      !Number.isSafeInteger(claims.iat) ||
      claims.iat < 0
    ) return null;
    return { ref: claims.ref, iat: claims.iat };
  } catch {
    return null;
  }
}
