# Scaling Interview Coach to a whole university

Each point names the current limit, then the fix, in the order they hurt.

1. **College login (the first wall).** Every sign-in makes 4+ sequential requests to the ERP (`info.aec.edu.in`), so a morning rush hits the college server, not ours. Keep the API in Singapore (close to the ERP), skip photo downloads for returning students (done), and cap concurrent portal logins with a queue. Longer term, ask the college for an SSO/OAuth integration so passwords never pass through us.
2. **AI provider limits.** All AI work shares `AI_MAX_CONCURRENT_REQUESTS` and one Groq key's rate limit. Raise per-key concurrency, add a second key or provider (the `AI_PROVIDER` abstraction supports Ollama/OpenAI-compatible), and move report generation to a background queue so the interview itself stays fast.
3. **Stateless API.** Several in-memory caches (auth cache, interview leases, rate limiter in dev) are per instance. Before running more than one Render instance, move leases and caches to Redis. Rate limits already use MongoDB in production.
4. **Database.** Interviews, reports and the GitHub cache can use Supabase now. Move users/sessions/profiles/meetings next, index by `ownerId`/`roll_number`, and use a connection pooler (Supavisor) so instances do not exhaust connections.
5. **Voice.** Mithi Tiny is CPU-only and serializes one synthesis at a time (about 0.4 s warm for a sentence). Scale by running more voice instances behind the private service name, or cache the fixed prompts (greetings, closings). STT stays on Groq Whisper, with local faster-whisper as fallback.
6. **Group discussions.** Capped at 4 members each, so cost is linear in rooms. LiveKit handles media; add TURN and regional SFUs for cross-network reliability. Per-room transcription load is 4 STT streams.
7. **Observability.** Login now logs `portalMs`/`totalMs`. Add p95 latency, AI error rate and queue depth dashboards and alerts before a placement-season launch, and run a load test (k6) at your expected concurrent-student count.

## Load balancing and crash protection (what exists today)

- **Render already load-balances** every service behind its own proxy, and Vercel serves the frontend from a global CDN. The free tier is a single instance, so there is nothing to balance across yet. For real balancing set `plan: starter` (or above) and add `scaling: { minInstances: 2, maxInstances: 4, targetCPUPercent: 70 }` to the API service in `render.yaml`. Before running 2+ instances, move interview leases and the auth cache to Redis (see point 3 above).
- **Backpressure instead of crashes** (`backend/loadShed.ts`): more than `MAX_IN_FLIGHT` (default 150) concurrent requests get `503 SERVER_BUSY` with `Retry-After`; at most `PORTAL_LOGIN_CONCURRENCY` (default 6) ERP logins run at once with a queue of 40, then `PORTAL_BUSY`. `/api/health` is never shed.
- **Time and space**: gzip on all text responses (not on event streams), immutable one-year caching for hashed assets, the Node heap capped (`NODE_OPTIONS=--max-old-space-size=384`) to fit 512 MB, unhandled rejections logged instead of killing the process, graceful drain on SIGTERM.
- **Measured** on the free tier (Singapore, 1 instance): 560 concurrent-70 requests to `/api/health`, 0 errors, p95 574 ms. That only proves the web layer: logins, AI calls and PDF parsing are far heavier and have not been load-tested.
