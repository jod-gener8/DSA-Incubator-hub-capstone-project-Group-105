export function createClock({ now = () => new Date() } = {}) {
  return {
    now,
  };
}
