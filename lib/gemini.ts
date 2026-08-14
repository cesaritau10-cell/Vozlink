export interface TranslationResult {
  translation: string;
  agentsUsed?: string[];
  mode?: string;
  cached?: boolean;
}

export interface AudioProcessResult {
  transcription: string;
  translation: string;
}

export interface BatchTranslateResult {
  translatedContent: string;
  originalLength: number;
  translatedLength: number;
  fileType: string;
}

export class TranslationRateLimitError extends Error {
  retryAfter: number;
  constructor(message: string, retryAfter: number = 20) {
    super(message);
    this.name = "TranslationRateLimitError";
    this.retryAfter = retryAfter;
  }
}

// Client-side in-memory translation cache to avoid re-requesting identical inputs
const clientCache = new Map<string, { result: TranslationResult; timestamp: number }>();
const CLIENT_CACHE_TTL = 1000 * 60 * 30; // 30 minutes

function getClientCacheKey(text: string, sourceLang: string, targetLang: string, mode: string, domain: string, glossary?: Record<string, string>): string {
  const glossKey = Object.entries(glossary || {}).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}:${v}`).join("|");
  return `${sourceLang}->${targetLang}|${mode}|${domain}|${glossKey}|${text.trim()}`;
}

export async function translateText(
  text: string,
  sourceLang: string,
  targetLang: string,
  mode: "realtime" | "refined" = "realtime",
  contextDomain: string = "tech",
  glossary?: Record<string, string>
): Promise<TranslationResult> {
  const trimmed = text.trim();
  if (!trimmed) {
    return { translation: "" };
  }

  // Check client memory cache
  const cacheKey = getClientCacheKey(trimmed, sourceLang, targetLang, mode, contextDomain, glossary);
  const cached = clientCache.get(cacheKey);
  if (cached && (Date.now() - cached.timestamp < CLIENT_CACHE_TTL)) {
    return { ...cached.result, cached: true };
  }

  const response = await fetch("/api/translate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text: trimmed,
      sourceLang,
      targetLang,
      mode,
      contextDomain,
      glossary: glossary || {},
    }),
  });

  if (response.status === 429) {
    const errorData = await response.json().catch(() => ({}));
    const retryAfter = errorData.retryAfter || 20;
    throw new TranslationRateLimitError(
      errorData.error || "Limite de cota de requisições do Gemini atingido temporariamente (5 req/min no plano gratuito).",
      retryAfter
    );
  }

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error || `HTTP ${response.status}: Failed to translate`);
  }

  const data: TranslationResult = await response.json();
  clientCache.set(cacheKey, { result: data, timestamp: Date.now() });
  return data;
}

export async function translateTechnical(
  text: string,
  sourceLang: string,
  targetLang: string,
  contextDomain: string = "tech",
  glossary?: Record<string, string>
): Promise<TranslationResult> {
  return translateText(text, sourceLang, targetLang, "refined", contextDomain, glossary);
}

export async function processAudio(
  base64Data: string,
  mimeType: string,
  targetLang: string
): Promise<AudioProcessResult> {
  const response = await fetch("/api/audio", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      base64Data,
      mimeType,
      targetLang,
    }),
  });

  if (response.status === 429) {
    const errorData = await response.json().catch(() => ({}));
    throw new TranslationRateLimitError(
      errorData.error || "Limite de cota de áudio do Gemini atingido temporariamente.",
      errorData.retryAfter || 20
    );
  }

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error || `HTTP ${response.status}: Failed to process audio`);
  }

  return response.json();
}

export async function batchTranslateDocument(
  content: string,
  fileName: string,
  fileType: string,
  sourceLang: string,
  targetLang: string,
  contextDomain: string = "tech",
  glossary?: Record<string, string>
): Promise<BatchTranslateResult> {
  const response = await fetch("/api/batch-translate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      content,
      fileName,
      fileType,
      sourceLang,
      targetLang,
      contextDomain,
      glossary: glossary || {},
    }),
  });

  if (response.status === 429) {
    const errorData = await response.json().catch(() => ({}));
    throw new TranslationRateLimitError(
      errorData.error || "Limite de cota de tradução em lote do Gemini atingido.",
      errorData.retryAfter || 20
    );
  }

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error || `HTTP ${response.status}: Failed to translate document`);
  }

  return response.json();
}

export async function downloadTranslationAudio(
  text: string,
  lang: string,
  customFileName?: string
): Promise<void> {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error("Nenhum texto para converter em áudio.");
  }

  const url = `/api/tts?text=${encodeURIComponent(trimmed)}&lang=${encodeURIComponent(lang)}&download=true`;
  const response = await fetch(url);

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || `Erro ${response.status} ao gerar arquivo de áudio`);
  }

  const blob = await response.blob();
  const blobUrl = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.style.display = "none";
  a.href = blobUrl;
  const langCode = lang.split("-")[0] || "audio";
  a.download = customFileName || `traducao_${langCode}_${Date.now()}.mp3`;
  document.body.appendChild(a);
  a.click();
  
  setTimeout(() => {
    document.body.removeChild(a);
    window.URL.revokeObjectURL(blobUrl);
  }, 2000);
}


