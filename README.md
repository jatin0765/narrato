# Narrato — AI Voice Studio (Build Kit)

Script daalo (Hindi, English ya Hinglish), voice chuno, aur ek natural, insaan jaisa voiceover MP3 ya WAV mein download karo. Narrato sirf text padhta nahi hai: comma pe saans leta hai, sawaal pe tone uthata hai, paragraph pe rukta hai, aur jahan tum kaho wahan dramatic pause deta hai. Background mein ek 3D "voice orb" hai jo awaaz ke saath react karta hai.

```
┌──────────────── Browser (Next.js + React Three Fiber) ────────────────┐
│ Script ─► plan pauses (sentences, paragraphs, [pause 2s]) ─► parts    │
│     │                                                                 │
│     │  POST /api/tts  (one part at a time, with progress)             │
│     ▼                                                                 │
│ MASTERING: decode 48 kHz ─► trim silence ─► exact pauses ─► fades     │
│            ─► loudness normalise ─► MP3 192 kbps / WAV 48 kHz         │
│ Player + Download          3D orb ◄── Web Audio analyser              │
└──────────────────────────────────┬────────────────────────────────────┘
                                   │  (API keys live ONLY here)
┌──────────────── Server (Next.js API route on Vercel) ─────────────────┐
│ validate ─► access code ─► rate limit ─► Sarvam / ElevenLabs          │
└───────────────────────────────────────────────────────────────────────┘
```

---

## 1. Narrato natural kaise bolta hai

Zyaadatar TTS tools poori script ek hi lay mein padh dete hain. Narrato isse teen layers mein theek karta hai:

**1. Model ko poore sentences milte hain.** Text kabhi bhi sentence ke beech se nahi toota jaata. Isliye voice model comma pe saans, `?` pe uthti tone, `!` pe energy aur `।` / `.` pe girti tone khud sahi se laata hai.

**2. Pauses planned hain, random nahi.** Har API response ke aage-peeche alag-alag lambai ki silence hoti hai, jisse rhythm toot jaata hai. Narrato woh silence hata deta hai aur apne exact pauses daalta hai:

| Script mein | Natural | Tight | Relaxed |
|---|---|---|---|
| Sentence group ke beech | 0.32 s | 0.18 s | 0.5 s |
| Khaali line (naya paragraph) | 0.8 s | 0.5 s | 1.2 s |
| `[pause]` ya `[ruko]` | 1.0 s | 0.7 s | 1.4 s |
| `[pause 2s]` / `[pause 500ms]` | exact (max 5 s) | exact | exact |

**3. Delivery style.** Teen presets hain, jo har engine ki apni setting se jude hain:

| Delivery | Sarvam `temperature` | ElevenLabs `stability` / `style` | Kab use karein |
|---|---|---|---|
| Calm | 0.35 | 0.70 / 0.00 | Documentary, e-learning |
| Natural | 0.60 (default) | 0.45 / 0.20 | Kahani, explainer |
| Expressive | 0.85 | 0.28 / 0.45 | YouTube, ads, hype |

Upar ki values pehli koshish hain, final nahi. Sarvam ke docs ke mutabik temperature jitna zyada hoga, awaaz utni expressive hogi, par bahut zyada pe artifacts aa sakte hain. Asli awaaz sun ke `lib/providers.ts` mein inhe tune karo.

**Saath mein mastering:** har join pe 6 ms ka fade (taaki click na aaye), aur poore track ki loudness ek jaisi kar di jaati hai (peak ≈ -1 dBFS).

### Script likhne ke tips (UI mein bhi dikhte hain)
- **Comma ( , )** chhoti saans hai, aur **full stop / ।** sentence khatam karta hai.
- **Khaali line** chhodne se naya paragraph aur lamba pause milta hai.
- **[pause]** dramatic pause deta hai. Exact lambai ke liye **[pause 2s]** likho.
- **...** ya **—** se hichkichahat ya sochne wala beat aata hai.
- **Hinglish:** Hindi words Devanagari mein likho, English words English mein (`आपका order confirm हो गया`).

---

## 2. Features

| Feature | Detail |
|---|---|
| Hindi, English aur Hinglish | Devanagari dikhe to `hi-IN` model use hota hai, jo mixed English words bhi padh leta hai. Manual override bhi hai. |
| Male aur female voices | ElevenLabs account ki saari voices sample button ke saath, aur Sarvam ki 8 chuni hui voices. |
| Natural delivery | Planned pauses, `[pause]` tags, Calm/Natural/Expressive aur Tight/Natural/Relaxed presets. |
| Lambi script | Max 12,000 characters (lagbhag 14 minute). Sentence pe todi jaati hai aur ek seamless file mein judti hai. |
| Studio export | MP3 192 kbps ya WAV 48 kHz lossless, dono engines ke liye. |
| 3D UI | Asli jaisi Earth (din, raat ki city lights, baadal, atmosphere) aur ghoomta Chaand. Generate aur playback pe atmosphere chamakti hai, aur mouse pe Earth jhukti hai. |
| Free rakhne ke liye limits | Har visitor ki daily character limit, har engine ka site-wide daily budget, aur tumhare liye owner code. |
| Safe live link | Keys sirf server pe rehti hain. Optional access code aur rate limit hai. |
| Chhoti suvidhayein | Draft auto-save, `+ Pause` button, Ctrl+Enter, sample scripts, session takes, cancel. |

---

## 3. Engines: kaun sa dikhega

**Site pe sirf wahi engine dikhta hai jiski API key Vercel mein set hai.** Ek hi engine ho to "Engine" wala option chhup jaata hai.

| Engine | Kab rakhein | Kaise chalu/band karein |
|---|---|---|
| **ElevenLabs** | English ke liye bahut natural. Hindi bhi bolta hai, par accent thoda videshi ho sakta hai. Free plan mein har mahine 10,000 credits milte hain. | `ELEVENLABS_API_KEY` daalo ya hatao, phir Redeploy |
| **Sarvam Bulbul** | Hindi aur Hinglish ke liye best, Indian awaaz. Iske liye credits chahiye. | `SARVAM_API_KEY` daalo ya hatao, phir Redeploy |

**ElevenLabs voices apne aap aati hain:** site tumhare ElevenLabs account ki saari voices load karti hai (naam, male/female, aur sample button ke saath). Isliye "voice not found" jaisi dikkat nahi aati. Iske liye API key mein **Voices: Read** permission on honi chahiye. Agar list load na ho, to site `ELEVENLABS_MALE_VOICE_ID` aur `ELEVENLABS_FEMALE_VOICE_ID` wali do voices use karti hai.

**ElevenLabs free plan ka niyam:** free plan sirf non-commercial use ke liye hai, aur audio public share karte waqt ElevenLabs ko credit dena padta hai (jaise video description mein "elevenlabs.io"). Site ye yaad-dihani har audio ke neeche dikhati hai.

> Pricing aur free limits badalti rehti hain, isliye sign up se pehle pricing pages check kar lena.

---

## 4. Local setup (15 minute)

**Zaroori:** Node.js 20 ya naya ([nodejs.org](https://nodejs.org)), aur kam se kam ek API key.

```bash
cd narrato
npm install
cp .env.example .env.local
#   SARVAM_API_KEY=...      ← https://dashboard.sarvam.ai
#   ELEVENLABS_API_KEY=...  ← https://elevenlabs.io (optional)
npm run dev
# open http://localhost:3000
```

Jis engine ki key nahi hai, uske button pe laal dot dikhega.

---

## 5. Deploy karke live link lo (Vercel, free)

1. **GitHub:** naya repo banao aur is folder ki files upload karo. Browser se drag and drop bhi chalega. `node_modules` aur `.env.local` upload mat karna.
2. [vercel.com](https://vercel.com) pe GitHub se login karo, **Add New → Project** chuno, aur repo import karo.
3. **Environment Variables** mein `SARVAM_API_KEY`, `OWNER_CODE`, Upstash ki do values aur limits khud paste karo (section 6 dekho).
4. **Deploy** dabao. Lagbhag 1 minute mein `https://narrato-xxxx.vercel.app` jaisa link mil jaayega.
5. Baad mein env var badlo to **Deployments → Redeploy** karna padega.

> Vercel ka free Hobby plan non-commercial use ke liye hai. College, personal aur portfolio project ke liye ye theek hai.

---

## 6. Free rakhna: daily limits aur kharcha

**Sach baat:** API "free" sirf shuru ke credits tak hai. Uske baad har character ka paisa tumhare account se katega, chahe visitor ke liye site free ho. Isliye Narrato mein limits built-in hain.

**Free credits kitne hain (Dec 2026 tak, sign up se pehle khud check karna)**

| Engine | Free | Uske baad | Note |
|---|---|---|---|
| Sarvam Bulbul v3 | Sign up pe ₹100 ke credits (ek baar) | ₹30 per 10,000 characters | ₹100 ≈ 33,000 characters ≈ 40 min audio. Credits expire nahi hote. |
| ElevenLabs | 10,000 credits har mahine | Paid plans | Free plan non-commercial hai aur attribution maangta hai. |

> Sarvam ki apni website pe kahin ₹1,000 likha hai aur docs mein ₹100. Signup ke baad dashboard mein asli balance dekh lena.

**Hisaab:** ~840 characters ≈ 1 minute audio. Sarvam pe 1 minute ≈ ₹2.5.

**Limits (`.env.local` / Vercel env vars mein set karo, 0 = koi limit nahi)**

| Variable | Default | Matlab |
|---|---|---|
| `DAILY_CHARS_PER_USER` | 1500 | Har visitor roz kitne characters (≈ 1.8 min audio) |
| `SARVAM_DAILY_CHARS` | 3000 | Poori site roz Sarvam pe max. ₹100 free credit lagbhag 11 din chalega. |
| `ELEVENLABS_DAILY_CHARS` | 300 | 10k/month ÷ 30 din |
| `OWNER_CODE` | — | Tumhara secret code. Site pe "Owner? Enter code" mein daalo to koi limit nahi lagti. |
| `LIMIT_TIMEZONE` | Asia/Kolkata | Raat 12 baje India time pe reset |

Limits **words mein nahi, characters mein** hain, kyunki APIs characters ka hi bill banati hain. Hindi ka ek word lagbhag 4–6 characters ka hota hai.

**Kaise kaam karta hai:** API call se pehle server characters gin ke quota se kaat leta hai. Call fail ho jaaye to characters wapas mil jaate hain. Script quota se lambi ho to Generate button band ho jaata hai aur UI saaf batata hai ki kitna bacha hai.

**Vercel pe sahi limits ke liye Upstash Redis (free) zaroori hai.** Iske bina counters server memory mein rehte hain, aur Vercel pe har instance ki apni memory hoti hai, isliye limit sirf andaaze se lagegi. Setup (5 minute):
1. [upstash.com](https://upstash.com) pe sign up karo, **Create Database** chuno (Redis, free tier).
2. Database ke **REST API** section se `UPSTASH_REDIS_REST_URL` aur `UPSTASH_REDIS_REST_TOKEN` copy karo.
3. Dono ko Vercel env vars mein daal ke **Redeploy** karo.

**Ek kami jaan lo:** visitor ki pehchaan uske IP address se hoti hai. College ya office wifi pe sab ek hi IP share karte hain, isliye unki limit bhi share hogi. Mobile data pe IP badalta rehta hai. Hard per-person limit ke liye login chahiye (Roadmap dekho).

---

## 7. Security checklist

- **`ACCESS_CODE` set karo.** Iske bina link wala koi bhi tumhare API credits khatam kar sakta hai.
- Keys sirf `.env.local` aur Vercel settings mein rakho. Chat, screenshot ya code mein kabhi mat daalo.
- Server har request check karta hai: text ki lambai, voice, language, delivery aur speed.
- Per-minute rate limiter best-effort hai. Daily limits Upstash ke saath pakke ho jaate hain (section 6).
- Provider dashboard mein monthly spending limit ya alert lagao.

---

## 8. Project structure

```
app/
  page.tsx            Landing page
  layout.tsx          Fonts, metadata
  globals.css         Design system
  api/tts/route.ts    Ek part ko voice mein badalta hai (keys yahin use hoti hain)
  api/config/route.ts UI ko batata hai kaun se engines configured hain
  api/usage/route.ts  Visitor ka aaj ka bacha hua quota
  api/voices/route.ts ElevenLabs account ki voices
components/
  Scene.tsx           3D Earth, Moon, stars, glow
  InfoBadge.tsx       Corner ka "i" button (Designed by Jatin Prakash)
  Studio.tsx          Script editor, controls, generate + mastering flow
  Player.tsx          Custom player + download
lib/
  text.ts             Language detection, pause planning ([pause] tags), chunking
  audio.ts            Decode, silence trim, pauses, fades, normalise, WAV/MP3 encode
  audioBus.ts         Player → 3D scene audio levels
  providers.ts        Sarvam + ElevenLabs calls, delivery presets (server only)
  voices.ts           Voices, engines, delivery labels
  rateLimit.ts        Per-minute limiter
  usage.ts            Daily character limits (Upstash Redis / memory)
```

**Tuning:** pause ki lambai `lib/text.ts` ke `RHYTHMS` mein hai, delivery values `lib/providers.ts` mein, aur voices `lib/voices.ts` mein.

---

## 9. Testing aur evaluation

**Functional checks**
- [ ] Teeno sample scripts generate aur play hote hain, aur `[pause]` wali jagah saaf pause sunai deta hai.
- [ ] `[pause 2s]` ko Audacity mein kholo. Silence lagbhag 2 second honi chahiye.
- [ ] 5000+ character ki script se ek file banti hai, aur joins pe koi click, jhatka ya volume jump nahi hai.
- [ ] Calm, Natural aur Expressive mein saaf farq sunai deta hai.
- [ ] Limit khatam hone pe button band ho jaata hai aur message aata hai. Owner code se limit hat jaati hai.
- [ ] Galat access code pe 401 aata hai. Phone (Android Chrome, iPhone Safari) pe sab kaam karta hai.

**Naturalness ko measure karo (sirf "achha lag raha hai" kaafi nahi)**
1. 10 test lines lo: sawaal, exclamation, list, numbers, Hinglish aur ek emotional line.
2. Har line ko 3 tarah banao: (a) poori script bina Narrato ke pauses ke (seedha engine se), (b) Narrato Natural, (c) Narrato Expressive.
3. 5 log blind mein har clip ko 1–5 rate karein, naturalness aur pronunciation pe. Average nikalo (MOS).
4. Agar (b) aur (c) ka score (a) se zyada nahi aata, to pause values aur delivery presets tune karo aur dobara test karo.

---

## 10. Roadmap

- **Pronunciation dictionary** for brand names (Sarvam `dict_id` support karta hai).
- **Har line pe alag delivery:** jaise `[excited]` ya `[whisper]` tags. ElevenLabs v3/v4 ke audio tags ya alag-alag Sarvam temperature se.
- **Voice preview** har voice card pe.
- **Background music** ducking ke saath (Web Audio se mix).
- **Subtitles (SRT)** ElevenLabs timestamps se.
- **Login aur history** (Supabase ya Firebase), jisse har insaan ki pakki limit lag sake.

---

## 11. Limitations (sach-sach)

- Code ka poora flow nakli test audio ke saath check kiya gaya hai. Asli voices sun ke delivery values tune karni padengi.
- Sarvam voices ki gender aur tone naam ke hisaab se likhi gayi hai. Dashboard pe sun ke confirm karo.
- ElevenLabs free plan pe sirf account ki voices (Default/My Voices) API se chalti hain. Voice Library ki community voices nahi chalti.
- ElevenLabs ka MP3 decode hoke dobara MP3 banta hai, jisse thodi quality jaati hai. Best quality ke liye WAV download karo, ya env mein `ELEVENLABS_OUTPUT_FORMAT=mp3_44100_192` rakho (Creator tier).
- Agar `[pause]` sentence ke beech mein ho, to dono hisse alag bole jaate hain, isliye wahan tone thodi reset ho sakti hai. Pause sentence ke end pe rakhna best hai.
- Ye app API se voice banwata hai, apna model train nahi karta.

**Textures:** Earth aur Moon ki images three.js examples (MIT) se hain, jo NASA ki public-domain imagery se bani hain. Details `public/textures/CREDITS.txt` mein hain.

**Ethics:** kisi asli insaan ki awaaz uski permission ke bina imitate mat karo. Public content mein bata do ki awaaz AI-generated hai.
