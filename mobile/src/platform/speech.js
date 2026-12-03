// Dictée : sur le téléphone, la reconnaissance vocale d'Android (plugin natif ; la vue web
// n'a pas d'API de dictée) ; en mode web (développement, tests), celle du navigateur via le
// hook du site. Le texte reconnu est ajouté au champ par onFinal.
import { useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { useVoiceDictation } from "@/app/[locale]/app/hooks/useVoiceDictation";

const LANGS = { fr: "fr-FR", en: "en-US", it: "it-IT", de: "de-DE" };

// Le plugin est un Proxy : on renvoie le MODULE, jamais le plugin (piège FermPal du 12/09).
let speechModule = null;
async function plugin() {
  speechModule ??= await import("@capacitor-community/speech-recognition");
  return speechModule.SpeechRecognition;
}

export function useSpeech({ locale, enabled = true, onFinal }) {
  const native = Capacitor.isNativePlatform();
  const web = useVoiceDictation({ enabled: enabled && !native, onChunk: onFinal });
  const [available, setAvailable] = useState(false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState("");
  const interimRef = useRef("");
  const onFinalRef = useRef(onFinal);
  onFinalRef.current = onFinal;

  useEffect(() => {
    if (!native) {
      web.setVoiceLang(LANGS[locale] || "fr-FR");
      return undefined;
    }
    let handles = [];
    let alive = true;
    (async () => {
      try {
        const sr = await plugin();
        const { available: ok } = await sr.available();
        if (!alive) return;
        setAvailable(ok);
        handles = await Promise.all([
          sr.addListener("partialResults", (d) => {
            interimRef.current = d?.matches?.[0] || "";
            setInterim(interimRef.current);
          }),
          sr.addListener("listeningState", (d) => {
            if (d?.status !== "stopped") return;
            const text = interimRef.current.trim();
            interimRef.current = "";
            setInterim("");
            setListening(false);
            if (text) onFinalRef.current(text);
          }),
        ]);
      } catch {
        if (alive) setAvailable(false);
      }
    })();
    return () => {
      alive = false;
      handles.forEach((h) => h?.remove?.());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [native, locale]);

  if (!native) {
    return { available: web.voiceAvail, listening: web.listening, interim: web.interim, error: web.voiceError, toggle: web.toggleVoice };
  }

  const toggle = async () => {
    setError("");
    try {
      const sr = await plugin();
      if (listening) {
        await sr.stop();
        return;
      }
      let perm = (await sr.checkPermissions()).speechRecognition;
      if (perm !== "granted") perm = (await sr.requestPermissions()).speechRecognition;
      if (perm !== "granted") {
        setError("permission_denied");
        return;
      }
      interimRef.current = "";
      setListening(true);
      await sr.start({ language: LANGS[locale] || "fr-FR", partialResults: true, popup: false, maxResults: 1 });
    } catch {
      setListening(false);
      setError("generic");
    }
  };

  return { available, listening, interim, error, toggle };
}
