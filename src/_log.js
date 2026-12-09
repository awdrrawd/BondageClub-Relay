// One shape for every server-side failure log: "[scope] event" plus a flat fields object.
// Only pass classified reasons and short identifiers. Never pass tokens, account IDs, request Origins or raw upstream bodies.
const MAX = 200;
const brief = value => String(value ?? '').slice(0, MAX);
export function logIssue(level, scope, event, error, fields = {}) {
  const details = {...fields};
  if (error) {
    details.errorName = error.name;
    details.errorMessage = brief(error.message);
    // Wrapped failures (ProbeError etc.) keep the original cause visible in the log.
    if (error.cause) details.causeName = error.cause.name, details.causeMessage = brief(error.cause.message);
    if (level === 'error' && error.stack) details.stack = brief(error.stack);
  }
  console[level](`[${scope}] ${event}`, details);
}
