import { NextRequest, NextResponse } from "next/server";

// Helper to convert language tags (e.g. "pt-BR", "en-US") to short codes or valid TTS codes
function normalizeLangCode(lang: string): string {
  if (!lang) return "en";
  const map: Record<string, string> = {
    "pt-BR": "pt",
    "en-US": "en",
    "es-ES": "es",
    "fr-FR": "fr",
    "de-DE": "de",
    "it-IT": "it",
    "ja-JP": "ja",
    "zh-CN": "zh-CN",
    "ru-RU": "ru",
    "ar-SA": "ar",
    "ko-KR": "ko",
    "hi-IN": "hi",
    "nl-NL": "nl",
    "pl-PL": "pl",
    "tr-TR": "tr",
  };
  return map[lang] || lang.split("-")[0] || "en";
}

// Split text into chunks to respect TTS character limits per request
function chunkText(text: string, maxChunkLength: number = 160): string[] {
  if (text.length <= maxChunkLength) return [text];
  
  const sentences = text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [text];
  const chunks: string[] = [];
  let currentChunk = "";

  for (const sentence of sentences) {
    const trimmed = sentence.trim();
    if (!trimmed) continue;

    if (currentChunk.length + trimmed.length + 1 <= maxChunkLength) {
      currentChunk = currentChunk ? `${currentChunk} ${trimmed}` : trimmed;
    } else {
      if (currentChunk) chunks.push(currentChunk);
      
      if (trimmed.length > maxChunkLength) {
        // Break long words / phrases
        const words = trimmed.split(" ");
        let subChunk = "";
        for (const word of words) {
          if (subChunk.length + word.length + 1 <= maxChunkLength) {
            subChunk = subChunk ? `${subChunk} ${word}` : word;
          } else {
            if (subChunk) chunks.push(subChunk);
            subChunk = word;
          }
        }
        if (subChunk) currentChunk = subChunk;
        else currentChunk = "";
      } else {
        currentChunk = trimmed;
      }
    }
  }

  if (currentChunk) chunks.push(currentChunk);
  return chunks.length > 0 ? chunks : [text.slice(0, maxChunkLength)];
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const text = searchParams.get("text") || "";
    const lang = searchParams.get("lang") || "en";
    const download = searchParams.get("download") === "true";

    if (!text.trim()) {
      return NextResponse.json({ error: "Text parameter is required" }, { status: 400 });
    }

    const ttsLang = normalizeLangCode(lang);
    const textChunks = chunkText(text.trim(), 150);
    const audioBuffers: Buffer[] = [];

    for (const chunk of textChunks) {
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(chunk)}&tl=${ttsLang}&total=1&idx=0&textlen=${chunk.length}&client=tw-ob&prev=input`;
      
      const res = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "Referer": "https://translate.google.com/",
        },
      });

      if (!res.ok) {
        throw new Error(`TTS provider returned status ${res.status}`);
      }

      const arrayBuffer = await res.arrayBuffer();
      audioBuffers.push(Buffer.from(arrayBuffer));
    }

    const combinedBuffer = Buffer.concat(audioBuffers);
    const safeFilename = `traducao_${ttsLang}_${Date.now()}.mp3`;

    const headers: Record<string, string> = {
      "Content-Type": "audio/mpeg",
      "Content-Length": combinedBuffer.length.toString(),
      "Cache-Control": "public, max-age=86400, stale-while-revalidate=43200",
    };

    if (download) {
      headers["Content-Disposition"] = `attachment; filename="${safeFilename}"`;
    }

    return new NextResponse(combinedBuffer, {
      status: 200,
      headers,
    });
  } catch (error: any) {
    console.error("TTS generation error:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to generate speech audio" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const { text, lang } = await req.json();
    if (!text || !text.trim()) {
      return NextResponse.json({ error: "Text is required" }, { status: 400 });
    }

    const ttsLang = normalizeLangCode(lang || "en");
    const textChunks = chunkText(text.trim(), 150);
    const audioBuffers: Buffer[] = [];

    for (const chunk of textChunks) {
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(chunk)}&tl=${ttsLang}&total=1&idx=0&textlen=${chunk.length}&client=tw-ob&prev=input`;
      
      const res = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "Referer": "https://translate.google.com/",
        },
      });

      if (!res.ok) {
        throw new Error(`TTS provider returned status ${res.status}`);
      }

      const arrayBuffer = await res.arrayBuffer();
      audioBuffers.push(Buffer.from(arrayBuffer));
    }

    const combinedBuffer = Buffer.concat(audioBuffers);
    const base64Audio = combinedBuffer.toString("base64");

    return NextResponse.json({
      audioBase64: `data:audio/mp3;base64,${base64Audio}`,
      mimeType: "audio/mpeg",
      fileName: `traducao_${ttsLang}_${Date.now()}.mp3`,
    });
  } catch (error: any) {
    console.error("TTS POST generation error:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to synthesize speech audio" },
      { status: 500 }
    );
  }
}
