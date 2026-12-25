/** An expected failure with a status code and a stable error name the client can switch on. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

/** 429. The error handler puts the wait in a Retry-After header too. */
export const tooMany = (waitMs: number, message: string): HttpError =>
  new HttpError(429, 'rate_limited', `${message} in ${Math.ceil(waitMs / 1000)} s.`, {
    retryAfterMs: waitMs,
  });
