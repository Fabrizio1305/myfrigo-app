import { useState, useEffect, useRef } from "react";

// Dictée vocale (SpeechRecognition, Cook/Chef). Le texte final reconnu est
// remonté via onChunk — c'est page.jsx qui possède le champ `dictText` et
// décide comment l'y ajouter. La langue de reconnaissance (voiceLang) est posée
// depuis les réglages au chargement (setVoiceLang, exposé).
export function useVoiceDictation({ onChunk, enabled = true }) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [voiceAvail, setVoiceAvail] = useState(false);
  const [voiceError, setVoiceError] = useState("");
  const [voiceLang, setVoiceLang] = useState("fr-FR");
  const recognitionRef = useRef(null);
  const listeningRef = useRef(false);
  const stopTimerRef = useRef(null);

  useEffect(() => {
    setVoiceAvail(!!(window.SpeechRecognition || window.webkitSpeechRecognition));
  }, []);

  const abortVoice = () => {
    clearTimeout(stopTimerRef.current);
    stopTimerRef.current = null;
    listeningRef.current = false;
    setListening(false);
    setInterim("");
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    try { rec?.abort(); } catch {}
  };

  const failVoice = (code) => {
    abortVoice();
    setVoiceError(code);
  };

  const stopVoice = () => {
    listeningRef.current = false;
    // Keep this recognizer alive until onend: stop() may emit a final result first.
    // Some engines never emit onend; bound the wait without dropping normal finals.
    if (!recognitionRef.current || stopTimerRef.current !== null) return;
    stopTimerRef.current = setTimeout(abortVoice, 1500);
    try { recognitionRef.current?.stop(); } catch { abortVoice(); }
  };

  const toggleVoice = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!enabled) return;
    if (listeningRef.current) {
      stopVoice();
      return;
    }
    if (recognitionRef.current) return;
    setVoiceError("");
    if (!SR) { failVoice("unavailable"); return; }
    const startFailed = (error) => failVoice(
      error?.name === "NotAllowedError" ? "permission_denied"
        : error?.name === "NotSupportedError" ? "unavailable" : "start_failed"
    );
    let rec;
    try {
      rec = new SR();
      recognitionRef.current = rec;
      rec.lang = voiceLang;
      rec.continuous = true;
      rec.interimResults = true;
    } catch (error) { startFailed(error); return; }
    rec.onstart = () => { if (recognitionRef.current === rec && listeningRef.current) setListening(true); };
    rec.onresult = (e) => {
      if (recognitionRef.current !== rec) return;
      let pending = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) {
          const chunk = r[0].transcript.trim();
          if (chunk) onChunk(chunk);
        } else {
          pending += r[0].transcript;
        }
      }
      setInterim(pending);
    };
    rec.onerror = (e) => {
      if (recognitionRef.current !== rec) return;
      // Silence is a pause; onend resumes only while listening is requested.
      // An expected abort during stop must still allow final results before onend.
      if (e.error === "no-speech" || (e.error === "aborted" && !listeningRef.current)) {
        setInterim("");
        return;
      }
      // Blocking errors require an explicit retry.
      const code = {
        "not-allowed": "permission_denied",
        "service-not-allowed": "permission_denied",
        "network": "network",
        "audio-capture": "audio_capture",
        "language-not-supported": "language_not_supported",
      }[e.error] || "start_failed";
      failVoice(code);
    };
    rec.onend = () => {
      if (recognitionRef.current !== rec) return;
      // Le navigateur coupe l'écoute après quelques secondes de silence :
      // on relance tant que l'utilisateur n'a pas appuyé sur stop.
      if (listeningRef.current) {
        try { rec.start(); } catch (error) { startFailed(error); }
      } else {
        clearTimeout(stopTimerRef.current);
        stopTimerRef.current = null;
        recognitionRef.current = null;
        setListening(false);
        setInterim("");
      }
    };
    listeningRef.current = true;
    try { rec.start(); } catch (error) { startFailed(error); }
  };

  useEffect(() => {
    if (!enabled) abortVoice();
  }, [enabled]);

  useEffect(() => {
    const hide = () => { if (document.hidden) abortVoice(); };
    document.addEventListener("visibilitychange", hide);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
      listeningRef.current = false;
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      try { rec?.abort(); } catch {}
    };
  }, []);

  return { listening, interim, voiceAvail, voiceError, voiceLang, setVoiceLang, toggleVoice, stopVoice };
}
