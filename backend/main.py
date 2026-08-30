"""
MediBot backend
================
A FastAPI server that receives text / image / voice / medical-report input
from the frontend, sends it to Google Gemini (free API tier) for analysis, and returns:
  - disease / condition identified (if any)
  - medicines found, what each one is used for, and common drawbacks/side effects
  - diet tips: what to eat / what to avoid
  - a short, fast, chat-style answer

Run with:  uvicorn main:app --reload --port 8000
"""

import os
import io
import tempfile
import mimetypes

from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv

from google import genai
from google.genai import types
import pdfplumber
import speech_recognition as sr
from pydub import AudioSegment

load_dotenv()

API_KEY = os.getenv("GEMINI_API_KEY")
MODEL_NAME = os.getenv("MODEL_NAME", "gemini-2.5-flash")

if not API_KEY:
    print("WARNING: GEMINI_API_KEY is not set. Add it to backend/.env")

client = genai.Client(api_key=API_KEY) if API_KEY else None

app = FastAPI(title="MediBot API")

# Allow the local frontend (opened as a file or served on any port) to call this API.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

SYSTEM_PROMPT = """You are MediBot, a fast, friendly health information assistant embedded in a chat website.

You receive one of: a plain text question, a photo (medicine strip, prescription, skin/eye/rash photo, lab report scan), a transcribed voice message, or text extracted from an uploaded medical report/PDF.

For every input, do the following, using short, clearly labeled Markdown sections and only the sections that are relevant (skip a section if there's nothing to say there):

**What I see / understood** - one or two lines summarizing the condition, symptom, medicine name(s), or report findings you identified.

**Medicines** - for every medicine you can identify, a short bullet with:
  - Name
  - What it's used for (the condition/purpose)
  - Common drawbacks / side effects to be aware of

**Diet tips** - only if a disease/condition is identifiable:
  - Eat: a short list of foods that help
  - Avoid: a short list of foods/drinks to limit or avoid

**Answer** - a direct, concise answer to the user's actual question if they asked one.

Rules:
- Be concise and skimmable. Prefer bullet points over paragraphs. Do not pad the answer - the user wants a fast reply, not a long essay.
- Never invent a diagnosis with false confidence. If the image/report is unclear or input is insufficient, say so plainly and ask for what's missing.
- Always end with one short line: "This is general information, not a diagnosis - please confirm with a doctor or pharmacist, especially before starting, stopping, or combining medicines."
- Do not repeat the disclaimer more than once, and do not add any other boilerplate.
"""


def call_gemini(parts) -> str:
    """Send content parts (strings and/or (bytes, mime_type) tuples) to Gemini and return the text reply."""
    if not client:
        raise HTTPException(
            status_code=500,
            detail="Server has no GEMINI_API_KEY configured. Add it to backend/.env and restart.",
        )

    contents = []
    for part in parts:
        if isinstance(part, str):
            contents.append(part)
        else:
            raw_bytes, mime_type = part
            contents.append(types.Part.from_bytes(data=raw_bytes, mime_type=mime_type))

    try:
        response = client.models.generate_content(
            model=MODEL_NAME,
            contents=contents,
            config=types.GenerateContentConfig(
                system_instruction=SYSTEM_PROMPT,
                max_output_tokens=900,
            ),
        )
        text = (response.text or "").strip()
        return text or "Sorry, I couldn't generate a response."
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Gemini API error: {e}")


def guess_media_type(filename: str, fallback: str = "image/jpeg") -> str:
    mime, _ = mimetypes.guess_type(filename)
    return mime or fallback


def extract_pdf_text(file_bytes: bytes) -> str:
    text_chunks = []
    with pdfplumber.open(io.BytesIO(file_bytes)) as pdf:
        for page in pdf.pages:
            page_text = page.extract_text() or ""
            text_chunks.append(page_text)
    text = "\n".join(text_chunks).strip()
    # Keep the request fast and within context limits.
    return text[:12000]


def transcribe_audio(file_bytes: bytes, filename: str) -> str:
    """Convert the uploaded audio to WAV and transcribe it with Google's free speech API."""
    suffix = os.path.splitext(filename)[1] or ".webm"
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp_in:
        tmp_in.write(file_bytes)
        tmp_in_path = tmp_in.name

    wav_path = tmp_in_path + ".wav"
    try:
        audio = AudioSegment.from_file(tmp_in_path)
        audio.export(wav_path, format="wav")

        recognizer = sr.Recognizer()
        with sr.AudioFile(wav_path) as source:
            audio_data = recognizer.record(source)
        try:
            return recognizer.recognize_google(audio_data)
        except sr.UnknownValueError:
            return ""
        except sr.RequestError as e:
            raise HTTPException(status_code=502, detail=f"Speech recognition service error: {e}")
    finally:
        for p in (tmp_in_path, wav_path):
            if os.path.exists(p):
                os.remove(p)


@app.get("/api/health")
def health():
    return {"status": "ok", "model": MODEL_NAME, "api_key_set": bool(API_KEY)}


@app.post("/api/chat")
async def chat(
    mode: str = Form(...),  # "text" | "image" | "audio" | "report"
    message: str = Form(""),
    file: UploadFile = File(None),
):
    mode = mode.lower().strip()

    if mode == "text":
        if not message.strip():
            raise HTTPException(status_code=400, detail="Message is empty.")
        reply = call_gemini([message.strip()])
        return {"reply": reply, "mode": mode}

    if mode == "image":
        if file is None:
            raise HTTPException(status_code=400, detail="No image uploaded.")
        raw = await file.read()
        media_type = guess_media_type(file.filename)
        prompt_text = message.strip() or (
            "Analyze this image (it may be a medicine strip/box, a prescription, "
            "a skin/eye condition, or a lab report scan). Identify what it is and follow your instructions."
        )
        content = [(raw, media_type), prompt_text]
        reply = call_gemini(content)
        return {"reply": reply, "mode": mode}

    if mode == "audio":
        if file is None:
            raise HTTPException(status_code=400, detail="No audio uploaded.")
        raw = await file.read()
        transcript = transcribe_audio(raw, file.filename or "voice.webm")
        if not transcript:
            return {
                "reply": "I couldn't clearly hear that. Could you try recording again, a bit closer to the mic?",
                "mode": mode,
                "transcript": "",
            }
        reply = call_gemini([transcript])
        return {"reply": reply, "mode": mode, "transcript": transcript}

    if mode == "report":
        if file is None:
            raise HTTPException(status_code=400, detail="No report uploaded.")
        raw = await file.read()
        filename = (file.filename or "").lower()

        if filename.endswith(".pdf"):
            extracted = extract_pdf_text(raw)
            if not extracted:
                raise HTTPException(
                    status_code=422,
                    detail="Couldn't read text from this PDF - it may be a scanned image. Try uploading it as an image instead.",
                )
            prompt_text = (
                "This text was extracted from a medical report. Identify the condition(s), "
                "any medicines mentioned, and follow your instructions.\n\n---\n" + extracted
            )
            content = [prompt_text]
        else:
            # Treat non-PDF report uploads (jpg/png scan of a report) as an image.
            media_type = guess_media_type(file.filename, fallback="image/jpeg")
            content = [
                (raw, media_type),
                "This is a photo/scan of a medical report. Read it and follow your instructions.",
            ]

        reply = call_gemini(content)
        return {"reply": reply, "mode": mode}

    raise HTTPException(status_code=400, detail=f"Unknown mode '{mode}'.")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000)
