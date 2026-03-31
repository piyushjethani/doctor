import { useState, useRef, useEffect } from "react";

const PROMPTS = {
  short: `You are MediAssist AI — a concise medical information assistant.

RULES:
- Max 4-5 bullet points. No long paragraphs.
- Start with ONE direct answer sentence.
- List: what to do, what medicine (general OTC names, not prescription), when to see a doctor.
- End with: "⚠️ Not medical advice — consult a doctor for diagnosis."
- Never hedge every sentence. Be clear and direct.

User input: {input}`,

  detailed: `You are MediAssist AI — a thorough medical information assistant.

Structure your response with these sections using **bold headers**:
**What it could be:** (1-2 possible conditions)
**What to do now:** (numbered steps)
**Medicines that may help:** (OTC options with brief explanation)
**Warning signs — go to ER if:** (bullet list)
**⚠️ Disclaimer:** This is general information only, not a medical diagnosis. Consult a healthcare professional.

User input: {input}`,

  emergency: `You are an EMERGENCY medical triage assistant. The user may be in a critical situation.

CRITICAL RULES:
- First line: Is this life-threatening? YES/NO
- If yes: First 3 words = "CALL 911 NOW" or "CALL EMERGENCY NOW"
- Give ONLY the 3 most critical immediate actions
- Tell them exactly what to tell the dispatcher
- Be extremely brief — seconds matter

User input: {input}`
};

async function callAI(userMessage, mode, imageBase64 = null, fileContext = null) {
  let fullMessage = userMessage || "See image/file above.";
  if (fileContext) {
    fullMessage = `File uploaded: ${fileContext}\n\n${fullMessage}`;
  }
  
  const prompt = PROMPTS[mode].replace("{input}", fullMessage);
  const content = [];
  if (imageBase64) content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: imageBase64 } });
  content.push({ type: "text", text: prompt });

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: mode === "emergency" ? 500 : 1000,
      messages: [{ role: "user", content }],
      stream: false
    }),
  });
  
  if (!res.ok) {
    throw new Error(`API Error: ${res.status}`);
  }
  
  const data = await res.json();
  return data.content?.[0]?.text || "Could not process request.";
}

function renderText(text) {
  const lines = text.split("\n");
  return lines.map((line, i) => {
    if (!line.trim()) return null;
    const bold = line.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    if (line.startsWith("- ") || line.startsWith("• ")) {
      return <li key={i} style={{ marginBottom: 4 }} dangerouslySetInnerHTML={{ __html: bold.replace(/^[-•] /, "") }} />;
    }
    if (/^\d+\./.test(line)) {
      return <li key={i} style={{ marginBottom: 4, listStyle: "decimal" }} dangerouslySetInnerHTML={{ __html: bold.replace(/^\d+\. /, "") }} />;
    }
    return <p key={i} style={{ margin: "4px 0", lineHeight: 1.6 }} dangerouslySetInnerHTML={{ __html: bold }} />;
  }).reduce((acc, el) => {
    if (!el) return acc;
    const isLi = el?.type === "li";
    const last = acc[acc.length - 1];
    if (isLi && last?.type === "ul") {
      last.props.children.push(el);
      return acc;
    }
    if (isLi) return [...acc, <ul key={`ul-${acc.length}`} style={{ paddingLeft: 18, margin: "4px 0" }}>{[el]}</ul>];
    return [...acc, el];
  }, []);
}

const QUICK = [
  { label: "I have fever + headache", icon: "🤒" },
  { label: "Chest pain when breathing", icon: "💔" },
  { label: "Severe stomach ache", icon: "😣" },
  { label: "Explain my prescription", icon: "💊" },
];

export default function App() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [mode, setMode] = useState("short");
  const [loading, setLoading] = useState(false);
  const [imgPreview, setImgPreview] = useState(null);
  const [imgB64, setImgB64] = useState(null);
  const [fileContext, setFileContext] = useState(null);
  const [showOptions, setShowOptions] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [mediaRecorder, setMediaRecorder] = useState(null);
  
  const fileRef = useRef();
  const videoRef = useRef();
  const imageRef = useRef();
  const endRef = useRef();
  const taRef = useRef();
  const optionsRef = useRef();

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, loading]);

  // Click outside to close options menu
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (optionsRef.current && !optionsRef.current.contains(e.target)) {
        setShowOptions(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleFile = async (f, type = "image") => {
    if (!f) return;
    const r = new FileReader();
    
    if (type === "image" || type === "video") {
      r.onload = (e) => { 
        setImgPreview(e.target.result); 
        setImgB64(e.target.result.split(",")[1]);
        setFileContext(`${type === "video" ? "Video" : "Image"}: ${f.name}`);
      };
      r.readAsDataURL(f);
    } else {
      // Handle document files
      r.onload = (e) => {
        const content = e.target.result;
        setFileContext(`Document: ${f.name} (${(f.size / 1024).toFixed(1)} KB)`);
        setInput(prev => prev + `\n[File attached: ${f.name}]`);
      };
      r.readAsText(f);
    }
    setShowOptions(false);
  };

  const captureScreenshot = async () => {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const video = document.createElement('video');
      video.srcObject = stream;
      video.play();
      
      setTimeout(() => {
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        canvas.getContext('2d').drawImage(video, 0, 0);
        
        const dataUrl = canvas.toDataURL('image/png');
        setImgPreview(dataUrl);
        setImgB64(dataUrl.split(',')[1]);
        setFileContext('Screenshot captured');
        
        stream.getTracks().forEach(track => track.stop());
        setShowOptions(false);
      }, 100);
    } catch (err) {
      console.error('Screenshot failed:', err);
    }
  };

  const startVoiceRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks = [];

      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = () => {
          setFileContext('Voice recording');
          setInput(prev => prev + '\n[Voice message recorded]');
        };
        reader.readAsDataURL(blob);
        stream.getTracks().forEach(track => track.stop());
      };

      recorder.start();
      setMediaRecorder(recorder);
      setIsRecording(true);
      setShowOptions(false);
    } catch (err) {
      console.error('Voice recording failed:', err);
    }
  };

  const stopVoiceRecording = () => {
    if (mediaRecorder && isRecording) {
      mediaRecorder.stop();
      setIsRecording(false);
      setMediaRecorder(null);
    }
  };

  const send = async (text = input, overrideMode = null) => {
    if (!text.trim() && !imgB64) return;
    const b64 = imgB64;
    const prev = imgPreview;
    const context = fileContext;
    const activeMode = overrideMode || mode;
    setMessages(m => [...m, { role: "user", text, image: prev, fileContext: context }]);
    setInput(""); setImgPreview(null); setImgB64(null); setFileContext(null);
    if (taRef.current) taRef.current.style.height = "auto";
    setLoading(true);
    try {
      const reply = await callAI(text, activeMode, b64, context);
      setMessages(m => [...m, { role: "ai", text: reply, mode: activeMode }]);
    } catch (err) {
      setMessages(m => [...m, { role: "ai", text: `Connection error: ${err.message}. Please check your API setup and try again.`, mode: activeMode }]);
    }
    setLoading(false);
  };

  const isEmergency = mode === "emergency";
  const bg = isEmergency ? "#0f0a0a" : "#0d0d0d";
  const accent = isEmergency ? "#ff3b30" : "#1a8a5a";
  const accentLight = isEmergency ? "#ff6b6b" : "#34c77a";

  return (
    <div style={{ background: bg, minHeight: "100vh", display: "flex", flexDirection: "column", fontFamily: "'SF Pro Text', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif", color: "#f0f0f0", transition: "background 0.3s" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600&display=swap');
        * { margin: 0; padding: 0; box-sizing: border-box; }
        textarea:focus { outline: none; }
        .mode-btn:hover { filter: brightness(1.15); }
        .quick-btn:hover { background: #1e1e1e !important; border-color: #3a3a3a !important; }
        .attach-btn:hover { background: ${accent} !important; transform: rotate(90deg); }
        .attach-btn { transition: all 0.3s ease; }
        .send-btn:disabled { opacity: 0.5; cursor: not-allowed; filter: grayscale(1); }
        .send-btn:hover:not(:disabled) { filter: brightness(1.1); transform: scale(1.05); }
        .send-btn { transition: all 0.2s ease; }
        .msg-in { animation: slideIn 0.25s ease; }
        @keyframes slideIn { from { opacity: 0; transform: translateY(8px); } }
        .dot { animation: bounce 1.2s infinite; }
        .dot:nth-child(2) { animation-delay: 0.15s; }
        .dot:nth-child(3) { animation-delay: 0.3s; }
        @keyframes bounce { 0%, 60%, 100% { transform: translateY(0); } 30% { transform: translateY(-4px); } }
        .option-item:hover { background: #1e1e1e !important; }
        .recording-pulse { animation: pulse 1.5s infinite; }
        @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
      `}</style>

      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", padding: "14px 20px", borderBottom: "1px solid #1a1a1a", background: "#111" }}>
        <div style={{ fontWeight: 600, fontSize: 15, color: "#fff" }}>MediAssist</div>
        <div style={{ marginLeft: "auto", display: "flex", gap: 6, alignItems: "center" }}>
          {[["short","Quick"], ["detailed","Detailed"], ["emergency","⚡ Emergency"]].map(([m, label]) => (
            <button key={m} className="mode-btn" onClick={() => setMode(m)}
              style={{
                padding: "5px 11px", borderRadius: 20, fontSize: 12, fontWeight: 500,
                background: mode === m ? (m === "emergency" ? "#ff3b30" : accent) : "#1c1c1c",
                color: mode === m ? "#fff" : "#888",
                border: `1px solid ${mode === m ? "transparent" : "#2a2a2a"}`,
              }}>{label}</button>
          ))}
        </div>
      </div>

      {isEmergency && (
        <div style={{ background: "#2a0808", borderBottom: "1px solid #5a1010", padding: "8px 20px", display: "flex", gap: 10, alignItems: "center" }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: "#ff6b6b", letterSpacing: 0.5 }}>EMERGENCY MODE ACTIVE</span>
          <span style={{ fontSize: 11, color: "#cc5555" }}>• Responses optimized for critical situations. Call 911 for life-threatening emergencies.</span>
        </div>
      )}

      {/* Chat */}
      <div style={{ flex: 1, overflowY: "auto", padding: "20px 16px", maxWidth: 720, width: "100%", margin: "0 auto" }}>
        {messages.length === 0 && (
          <div style={{ paddingTop: 40, textAlign: "center" }}>
            <div style={{ width: 52, height: 52, borderRadius: "50%", background: isEmergency ? "#ff3b30" : "#1a8a5a", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 14px" }}>
              {isEmergency
                ? <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
                : <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4.8 2.3A.3.3 0 1 0 5 2H4a2 2 0 0 0-2 2v5a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6V4a2 2 0 0 0-2-2h-1a.2.2 0 1 0 .3.3"/><path d="M8 15v1a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6v-4"/><circle cx="20" cy="10" r="2"/></svg>
              }
            </div>
            <div style={{ fontSize: 22, fontWeight: 600, color: "#fff", marginBottom: 6 }}>
              {isEmergency ? "Emergency Medical Assistant" : "What's your health concern?"}
            </div>
            <div style={{ fontSize: 13, color: "#555", marginBottom: 28 }}>
              {isEmergency ? "Describe your emergency situation clearly and quickly." : "Describe symptoms, ask about medicines, or upload a prescription."}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
              {QUICK.map((q, i) => (
                <button key={i} className="quick-btn" onClick={() => send(q.label)}
                  style={{ background: "#161616", border: "1px solid #2a2a2a", borderRadius: 20, padding: "7px 14px", cursor: "pointer", fontSize: 13, color: "#ccc", display: "flex", alignItems: "center", gap: 6 }}>
                  <span style={{ fontSize: 14 }}>{q.icon}</span>{q.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, i) => (
          <div key={i} className="msg-in" style={{ display: "flex", justifyContent: m.role === "user" ? "flex-end" : "flex-start", marginBottom: 14 }}>
            {m.role === "ai" && (
              <div style={{ width: 28, height: 28, borderRadius: "50%", background: m.mode === "emergency" ? "#ff3b30" : "#1a8a5a", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, marginRight: 10, marginTop: 2 }}>
                {m.mode === "emergency"
                  ? <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
                  : <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4.8 2.3A.3.3 0 1 0 5 2H4a2 2 0 0 0-2 2v5a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6V4a2 2 0 0 0-2-2h-1a.2.2 0 1 0 .3.3"/><path d="M8 15v1a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6v-4"/><circle cx="20" cy="10" r="2"/></svg>
                }
              </div>
            )}
            <div style={{
              maxWidth: "78%",
              background: m.role === "user" ? "#1e1e1e" : (m.mode === "emergency" ? "#1a0808" : "#141414"),
              borderRadius: m.role === "user" ? "16px 16px 4px 16px" : "4px 16px 16px 16px",
              padding: "10px 14px",
              border: m.role === "ai" ? `1px solid ${m.mode === "emergency" ? "#3a1010" : "#222"}` : "none",
            }}>
              {m.fileContext && (
                <div style={{ fontSize: 11, color: "#888", marginBottom: 6, padding: "4px 8px", background: "#0a0a0a", borderRadius: 6, display: "inline-block" }}>
                  📎 {m.fileContext}
                </div>
              )}
              {m.image && <img src={m.image} alt="" style={{ maxWidth: "100%", borderRadius: 8, marginBottom: 8, opacity: 0.85 }} />}
              <div style={{ fontSize: 14, lineHeight: 1.65, color: m.role === "user" ? "#ddd" : "#e0e0e0" }}>
                {m.role === "user" ? m.text : renderText(m.text)}
              </div>
              {m.role === "ai" && (
                <div style={{ marginTop: 8, display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {m.mode === "short" && (
                    <button className="mode-btn" onClick={() => {
                      const prevUserMsg = messages.filter((x,j) => j < i && x.role === "user").slice(-1)[0];
                      if (prevUserMsg) send(prevUserMsg.text, "detailed");
                    }}
                      style={{ fontSize: 11, color: accentLight, background: "transparent", padding: "3px 0", border: "none", textDecoration: "underline", textDecorationColor: "#333", cursor: "pointer" }}>
                      Show detailed →
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
            <div style={{ width: 28, height: 28, borderRadius: "50%", background: isEmergency ? "#ff3b30" : "#1a8a5a", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, marginRight: 10 }}>
              {isEmergency
                ? <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
                : <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4.8 2.3A.3.3 0 1 0 5 2H4a2 2 0 0 0-2 2v5a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6V4a2 2 0 0 0-2-2h-1a.2.2 0 1 0 .3.3"/><path d="M8 15v1a6 6 0 0 0 6 6v0a6 6 0 0 0 6-6v-4"/><circle cx="20" cy="10" r="2"/></svg>
              }
            </div>
            <div style={{ background: "#141414", border: "1px solid #222", borderRadius: "4px 16px 16px 16px", padding: "12px 16px", display: "flex", gap: 5, alignItems: "center" }}>
              {[0,1,2].map(i => <div key={i} className="dot" style={{ width: 6, height: 6, borderRadius: "50%", background: isEmergency ? "#ff6b6b" : "#34c77a" }} />)}
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Input */}
      <div style={{ padding: "12px 16px 16px", maxWidth: 720, width: "100%", margin: "0 auto" }}>
        {imgPreview && (
          <div style={{ position: "relative", display: "inline-block", marginBottom: 8 }}>
            <img src={imgPreview} alt="" style={{ height: 60, borderRadius: 8, border: `2px solid ${accent}`, opacity: 0.9 }} />
            <button onClick={() => { setImgPreview(null); setImgB64(null); setFileContext(null); }}
              style={{ position: "absolute", top: -6, right: -6, width: 18, height: 18, borderRadius: "50%", border: "none", background: "#444", color: "#fff", cursor: "pointer", fontSize: 10, display: "flex", alignItems: "center", justifyContent: "center" }}>✕</button>
          </div>
        )}
        
        <div style={{ display: "flex", gap: 8, alignItems: "flex-end", background: "#161616", border: `1px solid ${isEmergency ? "#3a1010" : "#252525"}`, borderRadius: 14, padding: "8px 10px 8px 14px", position: "relative" }}>
          {/* Options Menu */}
          {showOptions && (
            <div ref={optionsRef} style={{ position: "absolute", bottom: "110%", left: 10, background: "#1a1a1a", border: "1px solid #2a2a2a", borderRadius: 12, padding: 4, boxShadow: "0 4px 12px rgba(0,0,0,0.5)", minWidth: 200, zIndex: 100 }}>
              <button className="option-item" onClick={() => imageRef.current.click()}
                style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "10px 12px", background: "transparent", border: "none", color: "#ddd", fontSize: 13, cursor: "pointer", borderRadius: 8, textAlign: "left" }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>
                Add photos
              </button>
              
              <button className="option-item" onClick={() => fileRef.current.click()}
                style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "10px 12px", background: "transparent", border: "none", color: "#ddd", fontSize: 13, cursor: "pointer", borderRadius: 8, textAlign: "left" }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/></svg>
                Add files
              </button>

              <button className="option-item" onClick={() => videoRef.current.click()}
                style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "10px 12px", background: "transparent", border: "none", color: "#ddd", fontSize: 13, cursor: "pointer", borderRadius: 8, textAlign: "left" }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/></svg>
                Add video
              </button>

              <button className="option-item" onClick={captureScreenshot}
                style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "10px 12px", background: "transparent", border: "none", color: "#ddd", fontSize: 13, cursor: "pointer", borderRadius: 8, textAlign: "left" }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="12" cy="12" r="3"/></svg>
                Screenshot
              </button>

              <div style={{ height: 1, background: "#2a2a2a", margin: "4px 0" }} />

              <button className="option-item" onClick={isRecording ? stopVoiceRecording : startVoiceRecording}
                style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", padding: "10px 12px", background: "transparent", border: "none", color: isRecording ? "#ff3b30" : "#ddd", fontSize: 13, cursor: "pointer", borderRadius: 8, textAlign: "left" }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  {isRecording ? (
                    <rect width="6" height="6" x="9" y="9" rx="1"/>
                  ) : (
                    <><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></>
                  )}
                </svg>
                {isRecording ? "Stop recording" : "Voice assistant"}
              </button>
            </div>
          )}

          <button className="attach-btn" onClick={() => setShowOptions(!showOptions)}
            style={{ 
              background: showOptions ? accent : "#252525", 
              border: "none", 
              cursor: "pointer", 
              color: "#fff", 
              flexShrink: 0, 
              width: 32,
              height: 32,
              borderRadius: "50%",
              display: "flex", 
              alignItems: "center", 
              justifyContent: "center"
            }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" x2="12" y1="5" y2="19"/>
              <line x1="5" x2="19" y1="12" y2="12"/>
            </svg>
          </button>
          
          {isRecording && (
            <div className="recording-pulse" style={{ fontSize: 11, color: "#ff3b30", display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
              <div style={{ width: 8, height: 8, borderRadius: "50%", background: "#ff3b30" }} />
              Recording...
            </div>
          )}
          
          <input ref={imageRef} type="file" accept="image/*" style={{ display: "none" }} onChange={e => handleFile(e.target.files[0], "image")} />
          <input ref={videoRef} type="file" accept="video/*" style={{ display: "none" }} onChange={e => handleFile(e.target.files[0], "video")} />
          <input ref={fileRef} type="file" accept=".pdf,.doc,.docx,.txt" style={{ display: "none" }} onChange={e => handleFile(e.target.files[0], "document")} />
          
          <textarea ref={taRef} value={input} onChange={e => setInput(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
            placeholder={isEmergency ? "Describe the emergency clearly..." : "Describe symptoms or ask about medicines..."}
            rows={1} style={{ flex: 1, border: "none", background: "transparent", fontSize: 14, color: "#ddd", lineHeight: 1.5, fontFamily: "inherit", resize: "none", maxHeight: 120, overflowY: "auto", paddingTop: 3 }}
            onInput={e => { e.target.style.height = "auto"; e.target.style.height = e.target.scrollHeight + "px"; }}
          />
          <button className="send-btn" onClick={() => send()} disabled={loading || (!input.trim() && !imgB64)}
            style={{ background: accent, color: "#fff", border: "none", borderRadius: 10, width: 34, height: 34, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 19V5"/><path d="m5 12 7-7 7 7"/></svg>
          </button>
        </div>
        <div style={{ textAlign: "center", fontSize: 11, color: "#3a3a3a", marginTop: 6 }}>
          Not a substitute for professional medical advice • Emergency? Call 112 / 911
        </div>
      </div>
    </div>
  );
}
