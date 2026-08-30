// ---- Config ----
const API_BASE = "http://localhost:8000"; // change if your backend runs elsewhere

// ---- Elements ----
const chatLog = document.getElementById("chatLog");
const typingIndicator = document.getElementById("typingIndicator");
const messageInput = document.getElementById("messageInput");
const sendBtn = document.getElementById("sendBtn");
const tabs = document.querySelectorAll(".tab");
const attachBtn = document.getElementById("attachBtn");
const fileInput = document.getElementById("fileInput");
const fileNameEl = document.getElementById("fileName");
const micBtn = document.getElementById("micBtn");
const pulsePoly = document.getElementById("pulsePoly");

// ---- State ----
let currentMode = "text";
let selectedFile = null;
let mediaRecorder = null;
let audioChunks = [];
let isRecording = false;

// ---- Mode tabs ----
tabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    tabs.forEach((t) => { t.classList.remove("is-active"); t.setAttribute("aria-selected", "false"); });
    tab.classList.add("is-active");
    tab.setAttribute("aria-selected", "true");
    currentMode = tab.dataset.mode;
    resetAttachment();

    attachBtn.hidden = !(currentMode === "image" || currentMode === "report");
    micBtn.hidden = currentMode !== "audio";

    if (currentMode === "image") {
      fileInput.accept = "image/*";
      messageInput.placeholder = "Attach a photo of a medicine strip, prescription, or condition, add an optional note…";
    } else if (currentMode === "report") {
      fileInput.accept = ".pdf,image/*";
      messageInput.placeholder = "Attach a medical report (PDF or scanned image)…";
    } else if (currentMode === "audio") {
      messageInput.placeholder = "Tap the mic to record a voice note…";
    } else {
      messageInput.placeholder = "Describe a symptom, ask about a medicine, or add a note about your photo…";
    }
  });
});

attachBtn.addEventListener("click", () => fileInput.click());

fileInput.addEventListener("change", () => {
  if (fileInput.files.length) {
    selectedFile = fileInput.files[0];
    fileNameEl.hidden = false;
    fileNameEl.textContent = selectedFile.name;
  }
});

function resetAttachment() {
  selectedFile = null;
  fileInput.value = "";
  fileNameEl.hidden = true;
  fileNameEl.textContent = "";
}

// ---- Voice recording ----
micBtn.addEventListener("click", async () => {
  if (!isRecording) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaRecorder = new MediaRecorder(stream);
      audioChunks = [];
      mediaRecorder.ondataavailable = (e) => audioChunks.push(e.data);
      mediaRecorder.onstop = () => {
        const blob = new Blob(audioChunks, { type: "audio/webm" });
        selectedFile = new File([blob], "voice-note.webm", { type: "audio/webm" });
        fileNameEl.hidden = false;
        fileNameEl.textContent = "voice-note.webm (ready to send)";
        stream.getTracks().forEach((t) => t.stop());
      };
      mediaRecorder.start();
      isRecording = true;
      micBtn.classList.add("is-recording");
      document.getElementById("micIcon").textContent = "■";
    } catch (err) {
      alert("Couldn't access your microphone. Check browser permissions and try again.");
    }
  } else {
    mediaRecorder.stop();
    isRecording = false;
    micBtn.classList.remove("is-recording");
    document.getElementById("micIcon").textContent = "●";
  }
});

// ---- Sending ----
messageInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});
messageInput.addEventListener("input", () => {
  messageInput.style.height = "auto";
  messageInput.style.height = Math.min(messageInput.scrollHeight, 120) + "px";
});
sendBtn.addEventListener("click", sendMessage);

async function sendMessage() {
  const text = messageInput.value.trim();

  if (currentMode === "text" && !text) return;
  if ((currentMode === "image" || currentMode === "report") && !selectedFile && !text) return;
  if (currentMode === "audio" && !selectedFile) {
    alert("Record a voice note first by tapping the mic.");
    return;
  }

  // Render the user's message bubble
  addUserMessage(text, currentMode, selectedFile);

  const formData = new FormData();
  formData.append("mode", currentMode);
  formData.append("message", text);
  if (selectedFile) formData.append("file", selectedFile);

  messageInput.value = "";
  messageInput.style.height = "auto";
  const sentFile = selectedFile;
  resetAttachment();
  setSending(true);

  try {
    const res = await fetch(`${API_BASE}/api/chat`, { method: "POST", body: formData });
    const data = await res.json();

    if (!res.ok) {
      addBotMessage(`⚠️ ${data.detail || "Something went wrong."}`);
    } else {
      addBotMessage(data.reply);
    }
  } catch (err) {
    addBotMessage("⚠️ Couldn't reach the MediBot server. Make sure the backend is running (see README) and try again.");
  } finally {
    setSending(false);
  }
}

function setSending(sending) {
  sendBtn.disabled = sending;
  typingIndicator.hidden = !sending;
  if (sending) {
    chatLog.parentElement.scrollTop = chatLog.parentElement.scrollHeight;
    pulseOnce();
  }
}

function pulseOnce() {
  pulsePoly.style.stroke = "#2F9E8F";
  setTimeout(() => { pulsePoly.style.stroke = "#DCE6E3"; }, 700);
}

// ---- Rendering ----
const BOT_AVATAR_SVG = `
  <svg class="msg__avatar" viewBox="0 0 48 48" aria-hidden="true">
    <circle cx="24" cy="24" r="24" fill="url(#logoGrad)" />
    <path d="M9 26 L16 26 L19 15 L24 33 L28 20 L31 26 L39 26"
          fill="none" stroke="white" stroke-width="2.6"
          stroke-linecap="round" stroke-linejoin="round" />
  </svg>`;

function addUserMessage(text, mode, file) {
  const wrap = document.createElement("div");
  wrap.className = "msg msg--user";

  const col = document.createElement("div");
  col.className = "msg__col";

  const label = document.createElement("div");
  label.className = "msg__label";
  label.textContent = "YOU";

  const bubble = document.createElement("div");
  bubble.className = "msg__bubble";

  let content = "";
  if (mode === "image" || mode === "report") {
    content += file ? `📎 ${file.name}` : "";
    if (text) content += (content ? "\n" : "") + text;
    if (!content) content = mode === "report" ? "Sent a medical report." : "Sent a photo.";
  } else if (mode === "audio") {
    content = "🎤 Voice note sent";
  } else {
    content = text;
  }
  bubble.textContent = content;

  if (mode === "image" && file && file.type.startsWith("image/")) {
    const img = document.createElement("img");
    img.className = "attach-preview";
    img.src = URL.createObjectURL(file);
    bubble.appendChild(img);
  }

  col.appendChild(label);
  col.appendChild(bubble);
  wrap.appendChild(col);
  chatLog.appendChild(wrap);
  scrollToBottom();
}

function addBotMessage(rawText) {
  const wrap = document.createElement("div");
  wrap.className = "msg msg--bot";
  wrap.insertAdjacentHTML("afterbegin", BOT_AVATAR_SVG);

  const col = document.createElement("div");
  col.className = "msg__col";

  const bubble = document.createElement("div");
  bubble.className = "msg__bubble";
  bubble.innerHTML = renderMarkdownLite(rawText);

  col.appendChild(bubble);
  wrap.appendChild(col);
  chatLog.appendChild(wrap);
  scrollToBottom();
}

function scrollToBottom() {
  chatLog.parentElement.scrollTop = chatLog.parentElement.scrollHeight;
}

// Very small, safe markdown-lite renderer: **bold** headings-as-labels, bullet lists, disclaimer line highlight.
function renderMarkdownLite(text) {
  const escape = (s) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const lines = escape(text).split("\n");
  let html = "";
  let inList = false;

  for (let line of lines) {
    const trimmed = line.trim();

    // Section header like **Medicines**
    const headerMatch = trimmed.match(/^\*\*(.+?)\*\*:?$/);
    if (headerMatch) {
      if (inList) { html += "</ul>"; inList = false; }
      html += `<h4>${sectionIcon(headerMatch[1])}${headerMatch[1]}</h4>`;
      continue;
    }

    // Bullet
    if (/^[-*]\s+/.test(trimmed)) {
      if (!inList) { html += "<ul>"; inList = true; }
      html += `<li>${inlineFormat(trimmed.replace(/^[-*]\s+/, ""))}</li>`;
      continue;
    }

    if (inList) { html += "</ul>"; inList = false; }

    if (trimmed === "") {
      html += "<br/>";
    } else if (/not a diagnosis|consult a doctor|confirm with a doctor/i.test(trimmed)) {
      html += `<span class="disclaimer">${inlineFormat(trimmed)}</span>`;
    } else {
      html += `<p style="margin:4px 0">${inlineFormat(trimmed)}</p>`;
    }
  }
  if (inList) html += "</ul>";
  return html;
}

function inlineFormat(s) {
  return s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
}

function sectionIcon(headerText) {
  const t = headerText.toLowerCase();
  if (t.includes("medicine")) return "💊 ";
  if (t.includes("diet")) return "🥗 ";
  if (t.includes("see") || t.includes("understood")) return "🔍 ";
  if (t.includes("answer")) return "🩺 ";
  return "";
}
