import { GoogleGenAI } from "@google/genai";
import { NextRequest, NextResponse } from "next/server";

// In-memory cache for recent translations to prevent redundant API calls
const translationCache = new Map<string, { translation: string; agentsUsed?: string[]; timestamp: number }>();
const CACHE_TTL_MS = 1000 * 60 * 60; // 1 hour

function getCacheKey(text: string, sourceLang: string, targetLang: string, domain: string, glossary: Record<string, string>): string {
  const glossKey = Object.entries(glossary || {}).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}:${v}`).join("|");
  return `${sourceLang}->${targetLang}|${domain}|${glossKey}|${text.trim()}`;
}

const CANDIDATE_MODELS = ["gemini-3.7-flash", "gemini-3.1-flash-lite", "gemini-flash-latest"];

async function generateWithFallback(ai: GoogleGenAI, contents: string) {
  let lastError: any = null;

  for (const model of CANDIDATE_MODELS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents,
      });
      return { text: response.text, modelUsed: model };
    } catch (err: any) {
      lastError = err;
      const isQuotaError = 
        err?.status === "RESOURCE_EXHAUSTED" || 
        err?.code === 429 || 
        err?.message?.includes("429") || 
        err?.message?.includes("quota") ||
        err?.message?.includes("RESOURCE_EXHAUSTED");

      if (isQuotaError) {
        console.warn(`Model ${model} hit rate limit/quota. Attempting fallback model...`);
        continue;
      }
      throw err;
    }
  }

  throw lastError;
}

export async function POST(req: NextRequest) {
  try {
    const { 
      text, 
      sourceLang, 
      targetLang, 
      mode = "realtime", 
      contextDomain = "tech",
      glossary = {} 
    } = await req.json();

    if (!text || typeof text !== "string" || !text.trim()) {
      return NextResponse.json({ translation: "" });
    }

    const trimmedText = text.trim();

    // Check server memory cache
    const cacheKey = getCacheKey(trimmedText, sourceLang, targetLang, contextDomain, glossary);
    const cached = translationCache.get(cacheKey);
    if (cached && (Date.now() - cached.timestamp < CACHE_TTL_MS)) {
      return NextResponse.json({
        translation: cached.translation,
        agentsUsed: cached.agentsUsed,
        mode: `${mode} (cached)`,
        cached: true
      });
    }

    const apiKey = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "Gemini API Key is not configured." }, { status: 500 });
    }

    const ai = new GoogleGenAI({ 
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        }
      }
    });

    // Format glossary instructions if available
    let glossaryInstructions = "";
    const glossaryEntries = Object.entries(glossary || {});
    if (glossaryEntries.length > 0) {
      glossaryInstructions = `\nCRITICAL TECHNICAL GLOSSARY CONSTRAINTS:\nYou MUST translate the following specific terms exactly as specified when encountered:\n` +
        glossaryEntries.map(([src, tgt]) => `- "${src}" -> "${tgt}"`).join("\n");
    }

    if (mode === "realtime") {
      const prompt = `You are a high-speed, fluent professional translator and localization engine.
Source Language: ${sourceLang}
Target Language: ${targetLang}
Domain Context: ${contextDomain}
${glossaryInstructions}

Translate the following text from ${sourceLang} to ${targetLang}.
Preserve technical jargon, natural phrasing, and tone.
Do NOT output markdown code blocks, quotes, or conversational explanations. Output ONLY the translated text.

Source text:
${trimmedText}`;

      const { text: resultText, modelUsed } = await generateWithFallback(ai, prompt);
      const translated = resultText?.trim() || "";

      // Store in cache
      translationCache.set(cacheKey, {
        translation: translated,
        timestamp: Date.now()
      });

      return NextResponse.json({
        translation: translated,
        mode: "realtime",
        modelUsed
      });
    } else {
      // Multi-Agent refined pipeline
      const translatorPrompt = `You are a specialized technical translator.
Source Language: ${sourceLang}
Target Language: ${targetLang}
Domain Context: ${contextDomain}
${glossaryInstructions}

Translate the following text accurately, strictly honoring the technical glossary and preserving domain nuances.
Text: ${trimmedText}`;

      const initialResult = await generateWithFallback(ai, translatorPrompt);
      const initialTranslation = initialResult.text?.trim() || "";

      const reviewerPrompt = `You are an expert technical linguist and native localization editor.
Source Text (${sourceLang}): ${trimmedText}
Initial Translation (${targetLang}): ${initialTranslation}
Domain Context: ${contextDomain}
${glossaryInstructions}

Review and polish the translation for native cadence, idiomatic accuracy, and absolute consistency with the glossary.
Output ONLY the finalized translation without notes or conversational wrapping.`;

      const finalResult = await generateWithFallback(ai, reviewerPrompt);
      const finalized = finalResult.text?.trim() || initialTranslation;

      // Store in cache
      translationCache.set(cacheKey, {
        translation: finalized,
        agentsUsed: ["Domain Specialist", "Technical Lexicographer", "Linguistic Editor"],
        timestamp: Date.now()
      });

      return NextResponse.json({
        translation: finalized,
        agentsUsed: ["Domain Specialist", "Technical Lexicographer", "Linguistic Editor"],
        mode: "refined",
      });
    }
  } catch (error: any) {
    console.error("Translation API error:", error);

    const isQuotaError = 
      error?.status === "RESOURCE_EXHAUSTED" || 
      error?.code === 429 || 
      error?.message?.includes("429") || 
      error?.message?.includes("quota") ||
      error?.message?.includes("RESOURCE_EXHAUSTED");

    if (isQuotaError) {
      return NextResponse.json(
        { 
          error: "Limite de cota de requisições do Gemini atingido temporariamente (Plano Gratuito: 5 req/min). Aguarde alguns instantes antes de enviar nova requisição.",
          rateLimited: true,
          retryAfter: 20
        },
        { status: 429 }
      );
    }

    return NextResponse.json(
      { error: error?.message || "Failed to process translation" },
      { status: 500 }
    );
  }
}

