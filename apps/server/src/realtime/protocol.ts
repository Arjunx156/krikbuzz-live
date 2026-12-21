// close codes; the client reads these to decide whether reconnecting makes sense
export const CLOSE = {
  badParams: { code: 4000, reason: 'bad_params' },
  unknownMatch: { code: 4004, reason: 'unknown_match' },
  slowConsumer: { code: 4008, reason: 'slow_consumer' },
  restarting: { code: 4013, reason: 'server_restarting' },
} as const;
