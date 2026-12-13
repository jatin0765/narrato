# Narrato — AI Voice Studio

Narrato turns written scripts in **Hindi, English, or Hinglish** into natural-sounding AI voiceovers that you can preview and download as studio-quality MP3 or WAV files. The site has a real-time 3D Earth scene in the background that reacts to the voice as it plays.

![Narrato preview](docs/preview-desktop.png)

> **Live demo:** _add your production URL here (Vercel → Project → Settings → Domains)_

---

## Table of contents

1. [Features](#features)
2. [Tech stack](#tech-stack)
3. [How it works](#how-it-works)
4. [Natural delivery](#natural-delivery)
5. [Voice engines](#voice-engines)
6. [Getting started](#getting-started)
7. [Environment variables](#environment-variables)
8. [Deployment](#deployment)
9. [Usage limits and costs](#usage-limits-and-costs)
10. [Security](#security)
11. [Project structure](#project-structure)
12. [Testing and evaluation](#testing-and-evaluation)
13. [Known limitations](#known-limitations)
14. [Roadmap](#roadmap)
15. [Credits](#credits)

---

## Features

| Area | What it does |
|---|---|
| **Multilingual input** | Hindi, English, and Hinglish (code-mixed) scripts in a single editor, with automatic script detection. |
| **Natural delivery** | Sentence-aware chunking, planned pauses, `[pause]` tags, and three delivery styles (Calm, Natural, Expressive). |
| **Account voices** | Loads every voice in the connected ElevenLabs account, grouped by gender, with one-click audio samples. |
| **Long scripts** | Up to 12,000 characters (about 14 minutes of audio), split at sentence boundaries and stitched into one seamless file. |
| **Studio export** | Silence trimming, click-free joins, loudness normalisation, and export as 192 kbps MP3 or lossless 48 kHz WAV. |
| **3D scene** | A realistic Earth (day side, city lights at night, moving clouds, atmospheric glow) with an orbiting Moon. It reacts to playback and to the mouse. |
| **Usage limits** | Per-visitor daily character limits, a site-wide daily budget per engine, and an owner code that bypasses limits. |
| **Secure by design** | API keys stay on the server. Optional site-wide access code. Rate limiting and input validation on every request. |

---

## Tech stack

- **Framework:** Next.js 16 (App Router), React 19, TypeScript
- **3D:** three.js, React Three Fiber, `@react-three/postprocessing` (bloom, vignette, SMAA)
- **Audio:** Web Audio API (decoding, analysis), `@breezystack/lamejs` (in-browser MP3 encoding)
- **Voice APIs:** ElevenLabs Text-to-Speech, Sarvam AI Bulbul v3 (optional)
- **Usage store:** Upstash Redis via REST (optional, recommended in production)
- **Hosting:** Vercel

---

## How it works

```
┌──────────────────── Browser (Next.js + React Three Fiber) ────────────────────┐
│  Script ─► plan pauses (sentences, paragraphs, [pause] tags) ─► parts         │
│     │                                                                         │
│     │  POST /api/tts   (one part per request, with progress)                  │
│     ▼                                                                         │
│  Mastering: decode to 48 kHz ─► trim silence ─► insert exact pauses           │
│             ─► edge fades ─► loudness normalise ─► MP3 (192 kbps) / WAV       │
│  Player + download              3D scene ◄── Web Audio analyser               │
└───────────────────────────────────────┬───────────────────────────────────────┘
                                        │   API keys never leave the server
┌──────────────────── Server (Next.js route handlers on Vercel) ────────────────┐
│  validate ─► access / owner code ─► rate limit ─► daily quota ─► voice engine │
└───────────────────────────────────────────────────────────────────────────────┘
```

Splitting the script on the client keeps each server request short, which avoids serverless timeouts and enables a live progress bar. All mastering and encoding happens in the browser, so the server never stores audio.

---

## Natural delivery

Most text-to-speech tools read a script in one flat pass. Narrato improves on that in three layers.

**1. Whole sentences go to the model.** Text is never split mid-sentence, so the model produces natural intonation: a breath at commas, rising pitch on questions, and falling pitch at full stops (including the Devanagari `।`).

**2. Pauses are planned, not accidental.** Every API response starts and ends with a random amount of silence. Narrato trims it and inserts deliberate pauses instead:

| Script element | Natural | Tight | Relaxed |
|---|---|---|---|
| Between sentence groups | 0.32 s | 0.18 s | 0.50 s |
| Blank line (new paragraph) | 0.80 s | 0.50 s | 1.20 s |
| `[pause]` or `[ruko]` | 1.00 s | 0.70 s | 1.40 s |
| `[pause 2s]`, `[pause 500ms]` | exact (max 5 s) | exact | exact |

**3. Delivery presets** map to each engine's expressiveness controls:

| Delivery | ElevenLabs `stability` / `style` | Sarvam `temperature` | Best for |
|---|---|---|---|
| Calm | 0.70 / 0.00 | 0.35 | Documentaries, e-learning |
| Natural | 0.45 / 0.20 | 0.60 | Storytelling, explainers |
| Expressive | 0.28 / 0.45 | 0.85 | YouTube, ads, high energy |

These values are starting points. Tune them in `lib/providers.ts` after listening tests.

**Writing tips** (also shown in the app): use commas where a speaker would breathe, leave a blank line between ideas, use `...` or `—` for hesitation, and for Hinglish write Hindi words in Devanagari and English words in Latin script (e.g. `आपका order confirm हो गया`).

---

## Voice engines

**Only engines with an API key configured appear on the site.** If only one engine is configured, the engine selector is hidden automatically.

| Engine | Strengths | Enable / disable |
|---|---|---|
| **ElevenLabs** (default) | Very natural English, wide voice selection, multilingual model also speaks Hindi. | Set or remove `ELEVENLABS_API_KEY`, then redeploy. |
| **Sarvam Bulbul v3** (optional) | Trained on Indian speech; strongest for Hindi and Hinglish with an Indian accent. | Set or remove `SARVAM_API_KEY`, then redeploy. |

**ElevenLabs voices load automatically** from the account behind the API key (via `GET /v2/voices`), so voice IDs are always valid. The key needs the **Voices: Read** permission. If the list cannot be loaded, the app falls back to `ELEVENLABS_MALE_VOICE_ID` and `ELEVENLABS_FEMALE_VOICE_ID`.

---

## Getting started

**Prerequisites:** Node.js 20 or later, and at least one voice engine API key.

```bash
# 1. Install dependencies
npm install

# 2. Create your local environment file
cp .env.example .env.local
#    then fill in at least ELEVENLABS_API_KEY

# 3. Start the development server
npm run dev
# open http://localhost:3000
```

Useful scripts:

| Command | Description |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Create a production build |
| `npm run start` | Serve the production build |
| `npm run typecheck` | Run the TypeScript compiler without emitting files |

---

## Environment variables

Set these in `.env.local` for local development and in **Vercel → Project → Settings → Environment Variables** for production. Redeploy after any change.

| Variable | Required | Default | Description |
|---|---|---|---|
| `ELEVENLABS_API_KEY` | One engine key is required | — | ElevenLabs API key. Needs *Text to Speech: Access* and *Voices: Read*. |
| `ELEVENLABS_MODEL` | No | `eleven_multilingual_v2` | ElevenLabs model ID. |
| `ELEVENLABS_OUTPUT_FORMAT` | No | `mp3_44100_128` | Source audio format. `mp3_44100_192` requires a paid tier. |
| `ELEVENLABS_MALE_VOICE_ID` | No | — | Fallback male voice if the account voice list is unavailable. |
| `ELEVENLABS_FEMALE_VOICE_ID` | No | — | Fallback female voice if the account voice list is unavailable. |
| `SARVAM_API_KEY` | One engine key is required | — | Sarvam AI API key. Leave empty to hide Sarvam. |
| `SARVAM_MODEL` | No | `bulbul:v3` | Sarvam TTS model. |
| `DAILY_CHARS_PER_USER` | No | `1500` | Characters each visitor may generate per day. `0` disables the limit. |
| `ELEVENLABS_DAILY_CHARS` | No | `300` | Site-wide daily character budget for ElevenLabs. `0` disables it. |
| `SARVAM_DAILY_CHARS` | No | `3000` | Site-wide daily character budget for Sarvam. `0` disables it. |
| `LIMIT_TIMEZONE` | No | `Asia/Kolkata` | Time zone that defines when "today" resets. |
| `UPSTASH_REDIS_REST_URL` | Recommended | — | Upstash Redis REST URL for reliable usage counters. |
| `UPSTASH_REDIS_REST_TOKEN` | Recommended | — | Upstash Redis REST token. |
| `OWNER_CODE` | No | — | Secret code that bypasses all limits ("Owner? Enter code" in the app). |
| `ACCESS_CODE` | No | — | If set, every visitor must enter this code to generate audio. |
| `RATE_LIMIT_PER_MIN` | No | `40` | Maximum requests per minute per visitor. |

---

## Deployment

Narrato is designed for Vercel's free Hobby plan.

1. **Push the code to GitHub.** Upload the project contents (not the outer folder) to a new repository. Never commit `.env.local`.
2. **Create a free Upstash Redis database** (optional, recommended). Copy the REST URL and token from the database page.
3. **Import the repository in Vercel.** Add New → Project → Import. The framework is detected as Next.js automatically.
4. **Add environment variables** from the table above. Paste values without surrounding quotes.
5. **Deploy.** Vercel builds the site and assigns a production domain.
6. **Verify.** Open the site, enter the owner code, generate a short script, and download the result.

Every subsequent commit to the main branch redeploys automatically. Changing environment variables requires a manual **Redeploy** from the Deployments tab.

> Vercel's Hobby plan is intended for non-commercial use.

---

## Usage limits and costs

Free API credits are limited, and after they run out every generated character is billed to the key owner, even if the site is free for visitors. Narrato includes limits to keep usage predictable.

**Provider allowances (as of December 2026; verify on each provider's pricing page):**

| Engine | Free allowance | Paid rate | Notes |
|---|---|---|---|
| ElevenLabs | 10,000 credits per month | Paid plans | Free plan is non-commercial and requires attribution when audio is shared publicly. |
| Sarvam Bulbul v3 | Signup credits (amount varies; check your dashboard) | ₹30 per 10,000 characters | Credits do not expire. |

**Rule of thumb:** about 840 characters ≈ 1 minute of audio. Limits are counted in **characters**, not words, because providers bill per character.

**How enforcement works:** before calling an engine, the server reserves the request's characters against the visitor's daily limit and the engine's site-wide budget. If the engine call fails, the characters are refunded. The UI shows the remaining quota and disables generation when a script would exceed it.

**Production note:** without Upstash Redis, counters live in server memory. On Vercel each serverless instance has its own memory, so limits become approximate. Configure Upstash for reliable limits. Visitors are identified by IP address, so users on a shared network (e.g. campus Wi-Fi) share one limit.

---

## Security

- API keys are read only on the server and are never sent to the browser.
- Every request is validated: text length, engine, voice ID, language, delivery style, and speed.
- ElevenLabs voice IDs are checked against the account's voice list.
- Per-minute rate limiting and daily quotas protect API credits.
- Set `ACCESS_CODE` to make the whole site private, and set a spending limit or alert in each provider's dashboard.
- If a key is ever exposed, revoke it in the provider dashboard immediately and create a new one. Deleting it from Git history is not enough.

---

## Project structure

```
app/
  page.tsx               Landing page (hero, studio, features, steps)
  layout.tsx             Fonts and metadata
  globals.css            Design system and component styles
  icon.svg               Favicon
  api/
    tts/route.ts         Synthesises one script part (server-side keys)
    voices/route.ts      Lists voices from the ElevenLabs account
    usage/route.ts       Returns the visitor's remaining daily quota
    config/route.ts      Reports which engines and codes are configured
components/
  Scene.tsx              3D Earth, Moon, stars, glow, mouse and audio reactivity
  SceneLoader.tsx        Client-only loader for the 3D scene
  Studio.tsx             Script editor, voice picker, generation and mastering flow
  Player.tsx             Custom audio player with download
  InfoBadge.tsx          Corner "i" button with the designer credit
lib/
  text.ts                Language detection, pause planning, chunking
  audio.ts               Decode, trim, join, normalise, WAV/MP3 encoding
  audioBus.ts            Shares live audio levels with the 3D scene
  providers.ts           ElevenLabs and Sarvam clients, delivery presets
  voices.ts              Engine and voice catalogue
  usage.ts               Daily character limits (Upstash Redis or memory)
  rateLimit.ts           Per-minute rate limiter
public/textures/         Earth and Moon textures (see CREDITS.txt)
```

---

## Testing and evaluation

**Functional checklist**

- [ ] Hindi, English, and Hinglish samples generate, play, and download.
- [ ] `[pause 2s]` produces a gap of about two seconds when inspected in an audio editor.
- [ ] A 5,000+ character script produces one file with no clicks or volume jumps at the joins.
- [ ] Calm, Natural, and Expressive are clearly distinguishable.
- [ ] The quota meter updates, generation is blocked at the limit, and the owner code removes it.
- [ ] An incorrect access code returns HTTP 401.
- [ ] Layout, playback, and download work on Android Chrome and iOS Safari.

**Measuring naturalness (Mean Opinion Score)**

1. Prepare ten test lines covering questions, exclamations, lists, numbers, Hinglish, and emotional content.
2. Generate each line three ways: raw engine output without Narrato's pause planning, Narrato *Natural*, and Narrato *Expressive*.
3. Ask at least five listeners to rate each clip from 1 to 5 for naturalness and pronunciation, without revealing which version they hear.
4. Compare average scores. If Narrato's versions do not outperform the raw output, adjust the pause and delivery presets and repeat.

---

## Known limitations

- The ElevenLabs multilingual model speaks Hindi, but most stock voices have a non-Indian accent. Sarvam produces more authentic Hindi.
- On the ElevenLabs free plan, only voices in the account (Default / My Voices) can be used through the API, not community Voice Library voices.
- ElevenLabs MP3 output is decoded and re-encoded during mastering. Choose WAV for the highest quality.
- A `[pause]` placed mid-sentence splits the sentence into two requests, which can reset intonation. Place pauses at sentence boundaries where possible.
- Visitor limits are IP-based and therefore approximate.
- Narrato uses hosted TTS APIs; it does not train or run its own speech model.

---

## Roadmap

- Pronunciation dictionary for brand names and technical terms
- Per-line delivery tags such as `[excited]` or `[whisper]`
- Background music with automatic ducking
- Subtitle (SRT) export using word-level timestamps
- User accounts with saved history and per-user limits
- Streaming playback that starts before the full file is ready

---

## Credits

- **Design and development:** Jatin Prakash
- **Earth and Moon textures:** from the [three.js examples](https://github.com/mrdoob/three.js/tree/dev/examples/textures/planets) (MIT licence), derived from NASA public-domain imagery. See `public/textures/CREDITS.txt`.
- **Voice synthesis:** [ElevenLabs](https://elevenlabs.io) and [Sarvam AI](https://www.sarvam.ai).

**Responsible use:** do not imitate a real person's voice without their consent, and disclose that published audio is AI-generated. When using the ElevenLabs free plan, credit ElevenLabs when sharing audio publicly.
