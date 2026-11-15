# Interview Coach deck: sources and open items

Deck: `Interview_Coach.pptx` (10 slides, editable). Preview: `Interview_Coach.pdf`. Built 15 Nov 2026 from commit `51846b9` on branch `codex/interview-meeting-platform`.

Assumed audience and purpose: faculty and judges, project pitch and demo. The brief left both blank.

## Links embedded in slides

| Slide | Link |
| --- | --- |
| 1, 10 | [Live app](https://interviewcoach-hub.vercel.app/) |
| 1, 10 | [GitHub repository](https://github.com/abdulaleemarshad1979/Interview_coach) |
| 2 | [India Skills Report 2025 summary (IASGyan)](https://www.iasgyan.in/daily-current-affairs/india-skills-report-2025) |
| 6 | [iQua public site](https://adityauniversity.iqua.ai/) |
| 7 | [Careers360: AICTE BTech enrolment rate, Oct 2025](https://news.careers360.com/btech-courses-aicte-engineering-enrolment-rise-ai-computer-science-cs-job-decline-civil-mechanical-data-5-yr-high-placement-salary) |

## Other sources (in speaker notes)

- [Groq models](https://console.groq.com/docs/models). The code defaults are `openai/gpt-oss-120b` for chat (`backend/ai/provider.ts`), `whisper-large-v3-turbo` for speech-to-text, and `playai-tts` with the Jade-PlayAI voice for text-to-speech (`server.ts`).
- [LiveKit self-hosting](https://docs.livekit.io/home/self-hosting/deployment/)
- [MediaPipe Face Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker)
- Repository files: `docs/verification-report.md`, `docs/college-portal-login.md`, `docs/feature-gap-analysis.md`, `docs/reference-analysis.md`, `backend/interview/engine.ts`, `backend/interview/delivery.ts`, `src/lib/discussionTypes.ts`.
- Test figures: `npm test` run on 15 Nov 2026 gave 105 tests, 100 passed, 5 skipped (these need a live Groq key) and 0 failed.

## Screenshots

Slides 1 and 3 use real UI captured on 15 Nov 2026 from a local build. It ran on the repository's isolated test harness (`tests/support/runtime.ts`) with an in-memory database, a portal fixture and a synthetic account. No real student data appears. The landing and dashboard pages were not used because their copy is out of date (see below).

## Missing or unverified

- **Live app status.** On 15 Nov 2026, `https://interviewcoach-hub.vercel.app/` served the app and `/api/health` reported healthy. The team says the AI voice works there. The voice endpoint needs a signed-in student, so it was not tested independently.
- **Production may be running an older build.** The live page title (`Interview_Coach`) is not the one in repository HEAD, and the live site has no sitemap. Production probably predates commit `51846b9`.
- **Old URL replaced.** `https://interview-coach-nu-coral.vercel.app/` returns 404. In this working tree, `index.html`, `robots.txt` and `sitemap.xml` now point to the live URL, and `docs/deployment.md` has a note giving the current URL. These changes go live only after the next deploy.
- **Out-of-date AI provider copy.** The landing page, the dashboard and `metadata.json` still say "powered by Gemini", but the app uses Groq. The landing page also makes unsupported claims ("100% Tailored Questions", "Zero Bias Analysis").
- **Live AI quality has not been measured.** Interview and report behaviour is tested with fixtures only. There has been no listening test of voice quality, and no cross-network or TURN test of live rooms.
- **AUS sign-in** sits behind Cloudflare Turnstile. The code has an opt-in third-party CAPTCHA-solver path. The deck instead lists university-approved access as a requirement.
- **Market figures come from secondary sources.** The employability figure (~55% in 2025, 51.2% in 2024) is from a third-party summary, because the primary report page blocked automated access. The enrolment rates are AICTE data as reported by Careers360.
- **No revenue model, pricing or TAM/SAM/SOM** exists in the repository, so none is presented.
- **No pilot data** exists yet. The success metrics on slide 9 are proposals.
- **The TTS config does not match the code.** `.env.example` and the README name `canopylabs/orpheus-v1-english` with voice `hannah`. `server.ts` defaults to `playai-tts` and accepts only PlayAI voices, so a `.env` copied from the example would be rejected. The slides just say "Groq text-to-speech".
- **Some slide 10 items are proposals.** The pilot ask ("one-section pilot") and the plans to pilot and refine the rubric are the presenters' proposals. The repository does not contain them.
