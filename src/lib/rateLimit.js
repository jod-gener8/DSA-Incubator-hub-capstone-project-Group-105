export function createRateLimiter({ limit, windowMs, now = Date.now }) {
  if (!Number.isInteger(limit) || limit < 1 || !Number.isFinite(windowMs) || windowMs < 1) {
    throw new TypeError('Rate limit and window must be positive values');
  }

  const requestsByKey = new Map();
  let calls = 0;
  return {
    allow(key) {
      const currentTime = now();
      calls += 1;
      if (calls % 256 === 0) {
        for (const [storedKey, timestamps] of requestsByKey) {
          if (timestamps.at(-1) <= currentTime - windowMs) requestsByKey.delete(storedKey);
        }
      }
      const requests = (requestsByKey.get(key) ?? []).filter((timestamp) => currentTime - timestamp < windowMs);
      if (requests.length >= limit) {
        requestsByKey.set(key, requests);
        return false;
      }
      requests.push(currentTime);
      requestsByKey.set(key, requests);
      return true;
    },
  };
}
