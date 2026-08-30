# MediBot

A ChatGPT-style health assistant website. Accepts **text, photos (medicine strips / prescriptions / skin conditions), voice notes, and medical reports (PDF or scanned image)**, and replies with:

- What it found (condition / medicine / report summary)
- Each medicine's purpose and common drawbacks/side effects
- Diet tips — what to eat, what to avoid
- A direct answer to your question

It's built with:
- **Backend:** Python + FastAPI, calling **Google Gemini** for the actual analysis, `pdfplumber` for reading PDF reports, and `SpeechRecognition` + `pydub` for turning voice notes into text.
- **Frontend:** plain HTML/CSS/JS (no build step, no npm needed) — just open it in a browser.

💰 **This uses Google Gemini instead of a paid API**, because Google gives a genuinely free API key (no credit card required, ever) with generous daily limits — perfect for student/personal projects. Get yours in under a minute at https://aistudio.google.com/apikey.

⚠️ **Important:** MediBot gives general health information, not a diagnosis. It always ends its answers with a reminder to confirm with a doctor or pharmacist — keep that in the product if you customize it.

---

## 1. What you need installed

- **Python 3.10+** (3.11 or 3.12 recommended — very new versions like 3.13/3.14 may need extra backport packages for `SpeechRecognition`, see Troubleshooting)
- **ffmpeg** (required for converting recorded voice notes) — used by the `pydub` library
- A **free Google Gemini API key** — no credit card, no subscription:
  1. Go to https://aistudio.google.com/apikey
  2. Sign in with any Google account
  3. Click "Create API key"
  4. Copy the key (starts with `AIza...`)

### Install ffmpeg
- **Windows:** `winget install ffmpeg` (or download from https://ffmpeg.org/download.html and add it to your PATH)
- **macOS:** `brew install ffmpeg`
- **Linux (Debian/Ubuntu):** `sudo apt install ffmpeg`

---

## 2. Project structure

```
medibot/
  backend/
    main.py            # FastAPI server + Claude logic
    requirements.txt
    .env.example        # copy to .env and add your API key
  frontend/
    index.html
    style.css
    app.js
  README.md            # this file
```

---

## 3. Backend setup (run this first)

Open a terminal in the `medibot/backend` folder:

```bash
# 1. Create and activate a virtual environment
python -m venv venv

# Windows:
venv\Scripts\activate
# macOS/Linux:
source venv/bin/activate

# 2. Install dependencies
pip install -r requirements.txt

# 3. Add your free API key
cp .env.example .env       # on Windows: copy .env.example .env
# now open .env and paste your real Gemini API key (GEMINI_API_KEY=AIza...)

# 4. Run the server
uvicorn main:app --reload --port 8000
```

You should see something like:
```
Uvicorn running on http://0.0.0.0:8000
```

Test it's alive by opening **http://localhost:8000/api/health** in your browser — it should show `"api_key_set": true`.

> Root URL (`http://localhost:8000/`) will correctly show `{"detail":"Not Found"}` — that's expected, the app only has `/api/health` and `/api/chat`. The actual website is `frontend/index.html`, opened separately (see below).

> If `pip install` fails on `pydub`/`SpeechRecognition`, make sure ffmpeg is installed and on your PATH (step above), then retry.

---

## 4. Frontend setup

No installation needed. Just open the file:

```
medibot/frontend/index.html
```

directly in your browser (double-click it, or right-click → Open with → your browser).

If your browser blocks microphone access or file requests from a `file://` page, instead serve the frontend folder locally:

```bash
cd medibot/frontend
python -m http.server 5500
```

Then open **http://localhost:5500** in your browser.

---

## 5. Using MediBot

1. Make sure the backend terminal is still running (`uvicorn main:app ...`).
2. Open the frontend page. The status dot in the header turns **teal/green** when it's connected to your backend.
3. Pick a mode at the bottom: **Text / Photo / Voice / Report**.
   - **Text:** type a symptom or question, hit Enter or the send button.
   - **Photo:** click the 📎 icon, choose a photo (medicine strip, prescription, rash, etc.), optionally add a note, then send.
   - **Voice:** tap the mic, speak, tap it again to stop, then send — it's transcribed automatically.
   - **Report:** click 📎 and upload a PDF (or a photo of a printed report), then send.
4. MediBot replies with a structured, fast answer: what it found, medicines + their uses/drawbacks, diet tips, and a direct answer — always ending with a reminder to check with a doctor.

---

## 6. Making it faster / customizing

- **Response length:** in `backend/main.py`, lower `max_output_tokens` in `call_gemini()` (currently 900) for shorter/faster replies.
- **Model:** change `MODEL_NAME` in `backend/.env` — `gemini-2.5-flash` is the recommended free-tier default; `gemini-2.0-flash` and `gemini-2.5-flash-lite` are other free options with different rate limits.
- **Free tier limits:** Gemini's free tier has a daily request cap and a requests-per-minute limit (check your exact numbers at https://aistudio.google.com/). If you hit a `429` error, you've hit the limit for the day/minute — just wait and try again, no payment needed.
- **Speech recognition:** currently uses Google's free web speech API (no key needed, works out of the box, but requires an internet connection and has light rate limits). For heavier use, swap in a paid speech-to-text API inside `transcribe_audio()`.
- **Styling:** all colors/fonts are CSS variables at the top of `frontend/style.css` — change `--teal`, `--amber`, etc. to re-theme instantly.
- **Deploying online:** host `backend/` on any Python host (Render, Railway, Fly.io, a VPS) and update `API_BASE` at the top of `frontend/app.js` to your deployed backend URL, then host the `frontend/` folder as a static site (Netlify, Vercel, GitHub Pages, etc.).

---

## 7. Troubleshooting

| Problem | Fix |
|---|---|
| Status dot is red / "server offline" | Backend isn't running — check the `uvicorn` terminal for errors. |
| "no API key set on server" | Your `.env` file is missing or the key wasn't pasted in — check `backend/.env` has `GEMINI_API_KEY=AIza...`. |
| `ModuleNotFoundError: No module named 'aifc'` | Python 3.13+ removed this module and `SpeechRecognition` still needs it. Run `pip install standard-aifc audioop-lts` inside your venv, or use Python 3.11/3.12 instead. |
| `429` error from Gemini | You've hit the free tier's rate/daily limit — wait a bit and retry, it resets automatically (no payment needed). |
| Mic button does nothing | Browser blocked microphone permission — check the address bar's permission icon, or serve the frontend via `http://localhost` instead of opening the file directly. |
| PDF upload fails with "couldn't read text" | The PDF is a scanned image, not real text — try uploading it as a photo in **Report** mode instead (it'll be sent as an image). |
| CORS / network errors in the browser console | Confirm `API_BASE` in `frontend/app.js` matches the address the backend printed (default `http://localhost:8000`). |
