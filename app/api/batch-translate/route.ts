import { GoogleGenAI } from "@google/genai";
import { NextRequest, NextResponse } from "next/server";

const CANDIDATE_MODELS = ["gemini-3.7-flash", "gemini-3.1-flash-lite", "gemini-flash-latest"];

export async function POST(req: NextRequest) {
  try {
    const { 
      content, 
      fileName, 
      fileType, 
      sourceLang, 
      targetLang, 
      contextDomain = "tech",
      glossary = {} 
    } = await req.json();

    if (!content || typeof content !== "string") {
      return NextResponse.json({ error: "Missing document content" }, { status: 400 });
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

    let glossaryInstructions = "";
    const glossaryEntries = Object.entries(glossary || {});
    if (glossaryEntries.length > 0) {
      glossaryInstructions = `\nTECHNICAL GLOSSARY RULES (MUST BE STRICTLY OBEYED):\n` +
        glossaryEntries.map(([src, tgt]) => `- "${src}" -> "${tgt}"`).join("\n");
    }

    let formatSpecificRules = "";
    const ext = (fileName || "").split(".").pop()?.toLowerCase() || fileType || "txt";

    if (ext === "srt" || ext === "vtt") {
      formatSpecificRules = `
FILE TYPE: SUBTITLES (${ext.toUpperCase()})
STRICT INSTRUCTIONS:
1. PRESERVE all subtitle sequence indices (1, 2, 3...) exactly.
2. PRESERVE all timestamp lines (e.g. '00:00:01,234 --> 00:00:04,567' or '00:00.000 --> 00:04.000') EXACTLY as written. Do NOT change, omit, or format timestamps.
3. Translate ONLY the spoken dialogue lines into ${targetLang}.
4. Keep natural subtitle reading speeds and line lengths.`;
    } else if (ext === "json") {
      formatSpecificRules = `
FILE TYPE: JSON
STRICT INSTRUCTIONS:
1. Translate the string values into ${targetLang}.
2. Keep all keys, boolean, numeric values, and structural JSON syntax strictly intact.
3. The output MUST be valid, parseable JSON.`;
    } else if (ext === "md" || ext === "markdown") {
      formatSpecificRules = `
FILE TYPE: MARKDOWN
STRICT INSTRUCTIONS:
1. Translate all explanatory text and headings into ${targetLang}.
2. PRESERVE all markdown syntax (#, ##, *, **, backticks, tables, links).
3. Do NOT translate code inside backticks or code blocks unless they are human comments.`;
    } else if (ext === "csv") {
      formatSpecificRules = `
FILE TYPE: CSV
STRICT INSTRUCTIONS:
1. Translate textual cell contents into ${targetLang}.
2. Maintain exact CSV row and column delimitation.`;
    } else {
      formatSpecificRules = `
FILE TYPE: PLAIN TEXT
STRICT INSTRUCTIONS:
1. Translate the entire text into ${targetLang}.
2. Preserve original paragraphs and line structure.`;
    }

    const prompt = `You are an automated document and localization compiler.
Translate the following document from ${sourceLang} to ${targetLang}.
Domain Context: ${contextDomain}
${glossaryInstructions}
${formatSpecificRules}

Do NOT wrap the output in conversational text like "Here is your translation:". Output strictly the translated document content.

DOCUMENT TO TRANSLATE:
${content}`;

    let translatedContent = "";
    let lastError: any = null;

    for (const model of CANDIDATE_MODELS) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
        });
        translatedContent = response.text || "";
        break;
      } catch (err: any) {
        lastError = err;
        const isQuota = err?.status === "RESOURCE_EXHAUSTED" || err?.code === 429 || err?.message?.includes("429") || err?.message?.includes("quota");
        if (isQuota) {
          console.warn(`Batch translate with ${model} hit rate limit. Trying fallback...`);
          continue;
        }
        throw err;
      }
    }

    if (!translatedContent && lastError) {
      throw lastError;
    }
    
    // Clean potential markdown code fence wrappers if the LLM accidentally wrapped json/srt in ```
    if (ext === "json" || ext === "srt" || ext === "vtt") {
      const match = translatedContent.match(/^```(?:json|srt|vtt)?\n([\s\S]*?)\n```$/);
      if (match) {
        translatedContent = match[1];
      }
    }

    return NextResponse.json({
      translatedContent,
      originalLength: content.length,
      translatedLength: translatedContent.length,
      fileType: ext,
    });
  } catch (error: any) {
    console.error("Batch translate error:", error);
    const isQuota = error?.status === "RESOURCE_EXHAUSTED" || error?.code === 429 || error?.message?.includes("429") || error?.message?.includes("quota");
    if (isQuota) {
      return NextResponse.json(
        { 
          error: "Limite de cota de tradução em lote do Gemini atingido. Aguarde alguns segundos.",
          rateLimited: true,
          retryAfter: 20
        },
        { status: 429 }
      );
    }
    return NextResponse.json(
      { error: error?.message || "Failed to batch translate document" },
      { status: 500 }
    );
  }
}

