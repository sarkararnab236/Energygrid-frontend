import { HttpErrorResponse } from '@angular/common/http';

/**
 * Extract the most useful error string out of an HttpErrorResponse.
 *
 * Different services return errors in different shapes — Spring Boot's
 * `ResponseEntity.badRequest().body(Map.of("error", "..."))` produces
 * `error.error`, our identity-service handler produces `error.error`,
 * Spring's default for an exception is a plain string body, and field
 * validation handlers return field→message maps. This helper walks all
 * of those and falls back to a caller-supplied default.
 */
export function extractErrorMessage(err: unknown, fallback: string): string {
  if (!err) return fallback;
  const e = err as HttpErrorResponse & { error?: any; message?: string };
  const body = e.error;

  // (1) Server returned a string body
  if (typeof body === 'string' && body.trim().length > 0) return body.trim();

  if (body && typeof body === 'object') {
    // (2a) Field-level validation map. workorder-service (and a few
    //      other services) return:
    //        { error: "VALIDATION_FAILED", messages: { field: "msg" } }
    //      Surfacing "VALIDATION_FAILED" alone is useless to the user;
    //      the per-field messages are what they need to fix.
    const messages = body.messages ?? body.fieldErrors ?? body.errors;
    if (messages && typeof messages === 'object' && !Array.isArray(messages)) {
      const pairs = Object.entries(messages as Record<string, unknown>)
        .filter(([, v]) => typeof v === 'string' && v)
        .map(([k, v]) => `${k}: ${v}`);
      if (pairs.length > 0) return pairs.join('; ');
    }

    // (2b) Common JSON shapes we use across services
    if (typeof body.message === 'string' && body.message) return body.message;
    // Skip the generic VALIDATION_FAILED code when we already failed
    // to extract a useful field message above; fall through to the
    // top-level field-map scan below.
    if (typeof body.error === 'string' && body.error && body.error !== 'VALIDATION_FAILED') {
      return body.error;
    }
    if (typeof body.detail === 'string' && body.detail) return body.detail;

    // (3) Top-level field→message shape: { field: "message", ... }
    const firstField = Object.entries(body).find(
      ([k, v]) => typeof v === 'string' && v && !['error', 'status', 'timestamp', 'path'].includes(k)
    );
    if (firstField) return `${firstField[0]}: ${firstField[1] as string}`;

    // (4) Last resort: surface the bare error code if that's all we have.
    if (typeof body.error === 'string' && body.error) return body.error;
  }

  // (4) Last resort — Angular's HttpErrorResponse.message
  if (typeof e.message === 'string' && e.message) return e.message;
  return fallback;
}
