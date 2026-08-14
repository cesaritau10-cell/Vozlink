import { GoogleGenAI } from "@google/genai";
import { NextRequest, NextResponse } from "next/server";

const CANDIDATE_MODELS = ["gemini-3.7-flash", "gemini-3.1-flash-lite", "gemini-flash-latest"];

export async function POST(req: NextRequest) {
  try {
    const { base64Data, mimeType, targetLang } = await req.json();

    if (!base64Data || !mimeType) {
      return NextResponse.json({ error: "Missing audio payload" }, { status: 400 });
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

    const prompt = `Analyze the provided audio file carefully:
1. Accurately transcribe the spoken words into text in the original language.
2. Translate that transcription into ${targetLang || "English"}.
3. Return the response STRICTLY in this format:
TRANSCRIPTION: [original transcribed text]
TRANSLATION: [translated text]`;

    let responseText = "";
    let lastError: any = null;

    for (const model of CANDIDATE_MODELS) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: [
            {
              role: "user",
              parts: [
                { text: prompt },
                {
                  inlineData: {
                    data: base64Data,
                    mimeType: mimeType,
                  },
                },
              ],
            },
          ],
        });
        responseText = response.text || "";
        break;
      } catch (err: any) {
        lastError = err;
        const isQuota = err?.status === "RESOURCE_EXHAUSTED" || err?.code === 429 || err?.message?.includes("429") || err?.message?.includes("quota");
        if (isQuota) {
          console.warn(`Audio transcription with ${model} hit rate limit. Trying fallback...`);
          continue;
        }
        throw err;
      }
    }

    if (!responseText && lastError) {
      throw lastError;
    }

    const transcriptionMatch = responseText.match(/TRANSCRIPTION:\s*([\s\S]*?)(?=TRANSLATION:|$)/i);
    const translationMatch = responseText.match(/TRANSLATION:\s*([\s\S]*)/i);

    const transcription = transcriptionMatch ? transcriptionMatch[1].trim() : "";
    const translation = translationMatch ? translationMatch[1].trim() : responseText.trim();

    return NextResponse.json({
      transcription: transcription || "Áudio detectado",
      translation: translation || responseText.trim(),
    });
  } catch (error: any) {
    console.error("Audio API error:", error);
    const isQuota = error?.status === "RESOURCE_EXHAUSTED" || error?.code === 429 || error?.message?.includes("429") || error?.message?.includes("quota");
    if (isQuota) {
      return NextResponse.json(
        { 
          error: "Limite de cota de áudio do Gemini atingido temporariamente. Aguarde alguns segundos.",
          rateLimited: true,
          retryAfter: 20
        },
        { status: 429 }
      );
    }
    return NextResponse.json(
      { error: error?.message || "Failed to transcribe and translate audio" },
      { status: 500 }
    );
  }
}

