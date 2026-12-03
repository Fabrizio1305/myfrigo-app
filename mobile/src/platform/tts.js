// Lecture à voix haute : synthèse vocale native Android (TtsPlugin) sur le téléphone,
// Web Speech API sur navigateur (développement/tests). Aucun appel réseau ni coût API.
import { Capacitor, registerPlugin } from "@capacitor/core";

const NativeTts = registerPlugin("NativeTts");
const LANGS = { fr: "fr-FR", en: "en-US", de: "de-DE", it: "it-IT" };

// Nettoie le markdown avant lecture pour éviter que la voix lise « astérisque » ou « dièse ».
export function cleanTextForSpeech(text) {
  return String(text || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*_~>—–-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function ttsAvailable() {
  if (Capacitor.isNativePlatform()) return true;
  return typeof globalThis.speechSynthesis !== "undefined";
}

export async function speakText(text, locale = "fr", { onDone } = {}) {
  const cleaned = cleanTextForSpeech(text);
  if (!cleaned) return;
  const lang = LANGS[locale] || "fr-FR";

  if (Capacitor.isNativePlatform()) {
    let handle = null;
    if (onDone) {
      handle = await NativeTts.addListener("done", () => {
        handle?.remove?.();
        onDone();
      });
    }
    try {
      await NativeTts.speak({ text: cleaned, lang });
    } catch {
      handle?.remove?.();
      onDone?.();
    }
    return;
  }

  const synth = globalThis.speechSynthesis;
  if (!synth || typeof SpeechSynthesisUtterance === "undefined") {
    onDone?.();
    return;
  }
  synth.cancel();
  const u = new SpeechSynthesisUtterance(cleaned);
  u.lang = lang;
  u.onend = () => onDone?.();
  u.onerror = () => onDone?.();
  synth.speak(u);
}

export async function stopSpeaking() {
  if (Capacitor.isNativePlatform()) {
    await NativeTts.stop().catch(() => {});
    return;
  }
  globalThis.speechSynthesis?.cancel?.();
}
