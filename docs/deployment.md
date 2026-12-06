# Deployment

## Required services

Reuse MongoDB and a Node 22.22+ Express deployment. Configure Groq and an existing LiveKit SFU independently; do not provision or bill infrastructure without operator authorization. LiveKit Cloud or a properly configured self-hosted SFU must expose trusted HTTPS/WSS signaling and reachable media/TURN ports. Configure public DNS, certificates, NAT advertisement and firewalls using [LiveKit deployment guidance](https://docs.livekit.io/home/self-hosting/deployment/) and [ports](https://docs.livekit.io/home/self-hosting/ports-and-firewall/).

Production `LIVEKIT_URL` must use `wss://`. LiveKit API credentials stay server-side; only five-minute room-specific participant tokens reach the browser. Self-hosted removal does not revoke an already-issued token immediately; enforce admission on issuance, remove participants, end the SFU room, and account for the short remaining token lifetime. Host ending must reach LiveKit successfully; an SFU outage is surfaced as a retryable failure.

## Release procedure

1. Back up MongoDB using the existing operator process. Record the current Git revision and deployment configuration.
2. Set environment secrets (`MONGODB_URI`, `GROQ_API_KEY`, LiveKit credentials), model overrides, `APP_URL`, staff allowlists, explicit origins and proxy hop count. Do not build credentials into frontend variables.
3. Run `npm ci`, `npm run lint`, `npm test`, `npm run build`, and appropriate browser/live-provider checks.
4. Run `npm run db:migrate -- --dry-run`; review the additive collections/indexes, then `npm run db:migrate`. It never drops old records. Password scheme updates occur only after successful authentication.
5. Confirm college portal sign-in is the only active login path. Existing staff sessions retain their current expiry, but staff password sign-in is retired.
6. Deploy the reviewed branch through the existing platform. In Docker, the app binds `0.0.0.0:3000`, runs as the non-root node user and uses Node 22. Run `docker build` locally before a release. The app health endpoint is liveness, not proof of working AI or media.
7. Verify login, resume analysis, a complete spoken interview and evidence report, waiting/admission/passcode authorization, four consenting participants from separate networks, STT attribution, report generation, deletion, and network interruption recovery.

## Split deployment: Vercel (frontend) + Render (backend) + Supabase/MongoDB (data)

Order matters: the frontend needs the backend URL at build time.

1. **Render**: create a Blueprint from `render.yaml` (Singapore). It makes `interview-coach-api` (Express, `npm start`) and a private `interview-coach-voice` service (Mithi Tiny, CPU). Fill the `sync: false` secrets: `APP_URL`, `ALLOWED_ORIGINS` (your Vercel URL), `MONGODB_URI`, `GROQ_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, LiveKit keys, staff emails. The free tier sleeps after 15 minutes idle (30-60 s cold start); use Starter or above for students. Build `local-voice/Dockerfile` locally once (`docker build -f local-voice/Dockerfile local-voice`); it has not been built in CI.
2. **Vercel**: set `VITE_API_BASE_URL=https://<your-render-service>.onrender.com` (build-time), then deploy. `vercel.json` now builds only the static client and rewrites SPA routes; `/api/photo/*` is proxied to Render because `<img>` tags cannot send tokens. Update the destination host in `vercel.json` if your Render service name differs.
3. **Supabase**: apply `supabase/migrations/0001_interview_coach.sql`, then set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` on Render. Interviews, reports and the GitHub cache then live in Supabase. Users, sessions, profiles and meetings remain on MongoDB until a separate migration.
4. Rollback: re-deploy the previous Vercel build and Render commit; no destructive database changes are involved.

The browser calls Render directly with a bearer token; CORS is allowed only for `APP_URL`/`ALLOWED_ORIGINS`. Single-origin hosting (Docker, one Express process) still works with `VITE_API_BASE_URL` empty.

### Voice

`LOCAL_TTS_URL` points at `local-voice/tts_server.py` (Mithi Tiny, voice `charvi`). `/api/voice/synthesize` uses it first and falls back to Groq TTS only when it is down. Speech-to-text uses Groq Whisper, then `LOCAL_STT_URL` (faster-whisper) if Groq fails. Locally: `cd local-voice && uv venv --python 3.12 .venv && uv pip install --python .venv/bin/python -r requirements.txt`, `hf download Oomni/mithi-tiny --local-dir models/mithi-tiny`, then `.venv/bin/python tts_server.py --port 8091`. Python 3.13+ is not supported by Mithi's phonemizer dependencies.

## Retention and rollback

Meeting collections have TTL indexes, and API access checks room expiration immediately because TTL cleanup is asynchronous. Existing legacy records remain untouched; establish a separate approved retention policy for old collections. User-owned interviews remain until deletion. Audio chunks are not retained as recordings.

Rollback uses the recorded starting Git revision/deployment without destructive database changes. New collections remain available for a later roll-forward; do not drop them as a rollback shortcut. Rolling back restores insecure old APIs, so do not expose a legacy build without appropriate access restrictions. Restoring previously fabricated reports does not make those reports evidence-based.

## Production check on 14 October 2026

The updated frontend and API were deployed to [Interview Coach](https://interview-coach-nu-coral.vercel.app/). The main production URL is public; Vercel Authentication still protects previews and generated deployment URLs. Unauthenticated `/api/health` returned 200. Production logs recorded a successful MongoDB connection; malformed college input returned `INVALID_PORTAL_INPUT` 400, and a synthetic invalid ACET account returned `INVALID_PORTAL_CREDENTIALS` 401 after reaching the college verifier. The same synthetic AUS request returned `PORTAL_VERIFICATION_REQUIRED` 503 because the official portal requires browser verification. The retired account endpoints returned 410. A credentialed production college login was not attempted; it requires an authorized ECAP account.

Current production URL (checked 15 Nov 2026): [interviewcoach-hub.vercel.app](https://interviewcoach-hub.vercel.app/); `/api/health` reported healthy. The URL above no longer resolves.
