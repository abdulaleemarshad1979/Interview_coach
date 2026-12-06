import type { RequestHandler } from 'express';

export class GateFull extends Error { constructor() { super('Too many concurrent operations'); } }

/** At most `max` run at once, `maxQueue` wait their turn, the rest are rejected fast instead of exhausting memory. */
export function createGate(max: number, maxQueue: number) {
  let active = 0;
  const waiting: Array<() => void> = [];
  return async function run<T>(task: () => Promise<T>): Promise<T> {
    if (active < max) active++;
    else if (waiting.length >= maxQueue) throw new GateFull();
    else await new Promise<void>(resolve => waiting.push(resolve)); // the finishing task hands its slot over
    try { return await task(); }
    finally { const next = waiting.shift(); if (next) next(); else active--; }
  };
}

/** Whole-server backpressure: past `limit` in-flight requests, answer 503 + Retry-After rather than queueing until the process dies. */
export function shedLoad(limit: number): RequestHandler {
  let inFlight = 0;
  return (req, res, next) => {
    if (req.path === '/api/health') return next();
    if (inFlight >= limit) { res.setHeader('Retry-After', '5'); return void res.status(503).json({ error: 'The server is busy. Please retry in a few seconds.', code: 'SERVER_BUSY' }); }
    inFlight++;
    let done = false;
    const release = () => { if (!done) { done = true; inFlight--; } };
    res.on('finish', release); res.on('close', release);
    next();
  };
}
