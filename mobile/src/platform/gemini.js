// IA en direct (usage personnel, 23/10) : l'app appelle Gemini avec la clé de l'utilisateur,
// gardée sur le téléphone seulement (jamais dans les exports ni les copies kDrive). Plus de
// serveur, de compte ni de quota. Gemini accepte les appels de l'app (CORS ouvert).
// Repris d'HortusPal (mobile/src/platform/gemini.js).
const KEY = "myfrigo.gemini.key";
export const GEMINI_HOST = "https://generativelanguage.googleapis.com";
export const MODEL_FAST = "gemini-3.5-flash-lite";
export const MODEL_SMART = "gemini-3.6-flash";
export const MODELS = [MODEL_SMART, MODEL_FAST];

export function modelsFor(task) {
  return task?.kind === "parse" ? [MODEL_FAST, MODEL_SMART] : [MODEL_SMART, MODEL_FAST];
}

export function geminiKey() {
  try {
    return globalThis.localStorage?.getItem(KEY) || "";
  } catch {
    return "";
  }
}
export const hasGeminiKey = () => !!geminiKey();
export function setGeminiKey(key) {
  try {
    if (key) globalThis.localStorage?.setItem(KEY, key.trim());
    else globalThis.localStorage?.removeItem(KEY);
  } catch {
    /* non mémorisée */
  }
}

const fail = (code, extra) => Object.assign(new Error(code), { code, ...extra });

// Corps de la requête (pur, testé). thinking : niveau officiel Gemini 3+ (« minimal », « low », « medium », « high »).
export function geminiBody({ system, prompt, contents, schema, image, thinking, maxTokens = 8192 }) {
  return {
    systemInstruction: { parts: [{ text: system }] },
    contents: contents || [{ role: "user", parts: [...(image ? [{ inlineData: { mimeType: image.mimeType, data: image.data } }] : []), { text: prompt }] }],
    generationConfig: {
      maxOutputTokens: maxTokens,
      ...(schema ? { responseMimeType: "application/json", responseJsonSchema: schema } : {}),
      ...(["minimal", "low", "medium", "high"].includes(thinking) ? { thinkingConfig: { thinkingLevel: thinking } } : {}),
    },
  };
}

async function fetchWithTimeout(fetchImpl, url, init, timeout) {
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, timeout);
  try {
    return await fetchImpl(url, { ...init, signal: ctrl.signal });
  } catch {
    throw timedOut ? fail("ai_failed", { reason: "timeout" }) : fail("network");
  } finally {
    clearTimeout(timer);
  }
}

async function call(model, key, body, fetchImpl, timeout) {
  const res = await fetchWithTimeout(
    fetchImpl,
    `${GEMINI_HOST}/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(body),
    },
    timeout,
  );
  const data = await res.json().catch(() => ({}));
  if (res.status === 400 && /api key/i.test(data?.error?.message || "")) throw fail("bad_key");
  if (res.status === 401 || res.status === 403) throw fail("bad_key");
  if (res.status === 429) throw fail("quota_exceeded");
  if (!res.ok) throw fail("ai_failed", { status: res.status });
  const candidate = data.candidates?.[0];
  if (data.promptFeedback?.blockReason || (candidate?.finishReason && !["STOP", "MAX_TOKENS"].includes(candidate.finishReason))) throw fail("ai_refused");
  if (candidate?.finishReason === "MAX_TOKENS") throw fail("ai_truncated");
  // Les parties « pensée » ne font pas partie de la réponse.
  return (candidate?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("").trim();
}

// Vérifie une clé sans rien consommer (fiche du modèle) ; lève bad_key, network ou ai_failed.
export async function checkGeminiKey(key, { fetchImpl = globalThis.fetch, timeout = 15000 } = {}) {
  const trimmed = String(key || "").trim();
  let lastError;
  for (const model of MODELS) {
    const res = await fetchWithTimeout(
      fetchImpl,
      `${GEMINI_HOST}/v1beta/models/${model}`,
      { headers: { "x-goog-api-key": trimmed } },
      timeout,
    );
    if (res.ok) return true;
    const data = await res.json().catch(() => ({}));
    if ([400, 401, 403].includes(res.status) && (res.status !== 400 || /api key/i.test(data?.error?.message || ""))) throw fail("bad_key");
    lastError = fail("ai_failed", { status: res.status });
    if (![404, 500, 503].includes(res.status)) throw lastError;
  }
  throw lastError;
}

// Exécute une tâche préparée par ai/tasks.js → texte brut de la réponse.
// Erreurs : no_key, bad_key, quota_exceeded, network, ai_refused, ai_truncated, ai_failed.
export async function runGemini(task, { key = geminiKey(), fetchImpl = globalThis.fetch, timeout = 30000 } = {}) {
  if (!key) throw fail("no_key");
  const body = geminiBody(task);
  let lastError;
  for (const model of modelsFor(task)) {
    try {
      return await call(model, key, body, fetchImpl, timeout);
    } catch (e) {
      const retryable = e.code === "quota_exceeded" || (e.code === "ai_failed" && [404, 500, 503].includes(e.status));
      if (!retryable) throw e;
      lastError = e;
    }
  }
  throw lastError;
}
