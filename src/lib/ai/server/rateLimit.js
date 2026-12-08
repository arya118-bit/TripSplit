/**
 * Sliding-window per-user rate limiter to protect AI provider endpoints from excessive calls.
 */

const requestWindows = new Map();

export function checkAiRateLimit(userId, { maxRequests = 12, windowMs = 10 * 60 * 1000 } = {}) {
  const now = Date.now();
  const timestamps = (requestWindows.get(userId) || []).filter((ts) => now - ts < windowMs);

  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0];
    const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    requestWindows.set(userId, timestamps);
    return { allowed: false, retryAfterSeconds };
  }

  timestamps.push(now);
  requestWindows.set(userId, timestamps);
  return { allowed: true, retryAfterSeconds: 0 };
}
