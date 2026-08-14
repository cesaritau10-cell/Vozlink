"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "motion/react";
import { 
  Mic, 
  MicOff, 
  Volume2, 
  VolumeX, 
  Copy, 
  Check, 
  Settings2, 
  ShieldCheck, 
  Cpu, 
  ChevronRight, 
  Languages, 
  RotateCcw, 
  Upload, 
  FileAudio, 
  Sparkles, 
  Zap, 
  Trash2, 
  Download, 
  FileJson, 
  FileText, 
  MessageSquare, 
  FileCode, 
  BookOpen, 
  Plus, 
  ArrowRightLeft, 
  FileCheck, 
  FolderUp, 
  RefreshCw, 
  Sliders, 
  CheckCircle2,
  Sun,
  Moon,
  AlertTriangle,
  Clock,
  Play
} from "lucide-react";
import { 
  translateText, 
  translateTechnical, 
  processAudio, 
  batchTranslateDocument,
  downloadTranslationAudio,
  TranslationRateLimitError
} from "@/lib/gemini";
import { useHistoryStore, HistoryItem } from "@/lib/historyStore";
import { useGlossaryStore, DOMAIN_PRESETS } from "@/lib/glossaryStore";

interface LanguageItem {
  code: string;
  name: string;
  nativeName: string;
  flag: string;
}

const LANGUAGES: LanguageItem[] = [
  { code: "pt-BR", name: "Português", nativeName: "Português (Brasil)", flag: "🇧🇷" },
  { code: "en-US", name: "Inglês", nativeName: "English (US)", flag: "🇺🇸" },
  { code: "es-ES", name: "Espanhol", nativeName: "Español", flag: "🇪🇸" },
  { code: "fr-FR", name: "Francês", nativeName: "Français", flag: "🇫🇷" },
  { code: "de-DE", name: "Alemão", nativeName: "Deutsch", flag: "🇩🇪" },
  { code: "zh-CN", name: "Chinês (Mandarim)", nativeName: "简体中文", flag: "🇨🇳" },
  { code: "ja-JP", name: "Japonês", nativeName: "日本語", flag: "🇯🇵" },
  { code: "it-IT", name: "Italiano", nativeName: "Italiano", flag: "🇮🇹" },
  { code: "ko-KR", name: "Coreano", nativeName: "한국어", flag: "🇰🇷" },
  { code: "ru-RU", name: "Russo", nativeName: "Русский", flag: "🇷🇺" },
  { code: "ar-SA", name: "Árabe", nativeName: "العربية", flag: "🇸🇦" },
  { code: "nl-NL", name: "Holandês", nativeName: "Nederlands", flag: "🇳🇱" },
  { code: "hi-IN", name: "Hindi", nativeName: "हिन्दी", flag: "🇮🇳" },
  { code: "tr-TR", name: "Turco", nativeName: "Türkçe", flag: "🇹🇷" },
  { code: "pl-PL", name: "Polonês", nativeName: "Polski", flag: "🇵🇱" },
  { code: "sv-SE", name: "Sueco", nativeName: "Svenska", flag: "🇸🇪" },
  { code: "vi-VN", name: "Vietnamita", nativeName: "Tiếng Việt", flag: "🇻🇳" },
  { code: "id-ID", name: "Indonésio", nativeName: "Bahasa Indonesia", flag: "🇮🇩" }
];

type ActiveTab = "studio" | "conversation" | "batch" | "glossary";
type ThemeMode = "dark" | "light";

interface ConversationMessage {
  id: string;
  sender: "A" | "B";
  sourceText: string;
  translatedText: string;
  sourceLang: string;
  targetLang: string;
  timestamp: number;
}

export default function Translator() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("studio");
  const [theme, setTheme] = useState<ThemeMode>(() => {
    if (typeof window !== "undefined") {
      const savedTheme = localStorage.getItem("vozlink_theme") as ThemeMode | null;
      if (savedTheme === "light" || savedTheme === "dark") {
        return savedTheme;
      }
    }
    return "dark";
  });
  
  // Translation Core States
  const [sourceText, setSourceText] = useState("");
  const [translatedText, setTranslatedText] = useState("");
  const [sourceLang, setSourceLang] = useState("pt-BR");
  const [targetLang, setTargetLang] = useState("en-US");
  const [activeDomain, setActiveDomain] = useState("tech");
  
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isRealtimeTranslating, setIsRealtimeTranslating] = useState(false);
  const [realtimeEnabled, setRealtimeEnabled] = useState(true);
  const [currentAgent, setCurrentAgent] = useState<string | null>(null);

  // Audio Playback States
  const [isSpeakingTarget, setIsSpeakingTarget] = useState(false);
  const [isSpeakingSource, setIsSpeakingSource] = useState(false);
  const [copiedTarget, setCopiedTarget] = useState(false);
  const [copiedSource, setCopiedSource] = useState(false);
  const [audioFile, setAudioFile] = useState<File | null>(null);

  // Stores
  const { history, updateHistory, clearHistory, importHistory } = useHistoryStore();
  const { terms, addTerm, toggleTerm, deleteTerm, loadPreset, getActiveDictionary } = useGlossaryStore();

  // Conversation Mode States
  const [conversationHistory, setConversationHistory] = useState<ConversationMessage[]>([]);
  const [convActiveSpeaker, setConvActiveSpeaker] = useState<"A" | "B" | null>(null);
  const [convAutoTTS, setConvAutoTTS] = useState(true);
  const [convLiveTranscript, setConvLiveTranscript] = useState("");
  const [convIsProcessing, setConvIsProcessing] = useState(false);

  // Batch Translation States
  const [batchFile, setBatchFile] = useState<{ name: string; content: string; type: string } | null>(null);
  const [batchTranslatedContent, setBatchTranslatedContent] = useState("");
  const [isBatchProcessing, setIsBatchProcessing] = useState(false);
  const [batchProgress, setBatchProgress] = useState(0);

  // Custom Glossary Input States
  const [newSourceTerm, setNewSourceTerm] = useState("");
  const [newTargetTerm, setNewTargetTerm] = useState("");

  // Audio Download State
  const [downloadingAudioId, setDownloadingAudioId] = useState<string | null>(null);

  // Rate Limit & Resilience States
  const [rateLimitCooldown, setRateLimitCooldown] = useState<number>(0);
  const [rateLimitMessage, setRateLimitMessage] = useState<string | null>(null);

  // Refs
  const recognitionRef = useRef<any>(null);
  const convRecognitionRef = useRef<any>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const historyImportInputRef = useRef<HTMLInputElement>(null);
  const batchFileInputRef = useRef<HTMLInputElement>(null);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const lastTranslatedTextRef = useRef<string>("");
  const conversationBottomRef = useRef<HTMLDivElement>(null);

  // Countdown timer for API rate limits
  useEffect(() => {
    if (rateLimitCooldown <= 0) return;
    const timer = setInterval(() => {
      setRateLimitCooldown((prev) => {
        if (prev <= 1) {
          setRateLimitMessage(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [rateLimitCooldown]);

  // Synchronize document attribute and localStorage on theme changes
  useEffect(() => {
    if (typeof window !== "undefined") {
      document.documentElement.setAttribute("data-theme", theme);
      localStorage.setItem("vozlink_theme", theme);
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme(prev => (prev === "dark" ? "light" : "dark"));
  };

  // Clean up audio speech on unmount
  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // Handle source text input and reset
  const handleSourceChange = useCallback((val: string) => {
    setSourceText(val);
    if (!val.trim()) {
      setTranslatedText("");
      lastTranslatedTextRef.current = "";
      setIsRealtimeTranslating(false);
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    }
  }, []);

  // Studio Speech Recognition setup with debounced sentence capture
  useEffect(() => {
    if (typeof window !== "undefined") {
      const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRecognition) {
        try {
          recognitionRef.current = new SpeechRecognition();
          recognitionRef.current.continuous = true;
          recognitionRef.current.interimResults = true;
          recognitionRef.current.lang = sourceLang;

          recognitionRef.current.onresult = (event: any) => {
            let transcript = "";
            for (let i = event.resultIndex; i < event.results.length; i++) {
              transcript += event.results[i][0].transcript;
            }
            if (transcript) {
              handleSourceChange(transcript);
            }
          };

          recognitionRef.current.onerror = (event: any) => {
            console.error("Speech Recognition Error:", event.error);
            setIsRecording(false);
          };

          recognitionRef.current.onend = () => {
            setIsRecording(false);
          };
        } catch (e) {
          console.warn("Speech Recognition initialization error:", e);
        }
      }
    }
  }, [sourceLang, handleSourceChange]);

  // Instant Real-time translation as the user types (with optimal debouncing and rate limit resilience)
  useEffect(() => {
    if (!realtimeEnabled || activeTab !== "studio") return;

    const trimmed = sourceText.trim();
    if (!trimmed || trimmed.length < 2) {
      return;
    }

    if (trimmed === lastTranslatedTextRef.current) {
      return;
    }

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(async () => {
      setIsRealtimeTranslating(true);
      try {
        const dict = getActiveDictionary();
        const result = await translateText(trimmed, sourceLang, targetLang, "realtime", activeDomain, dict);
        if (result && result.translation !== undefined) {
          setTranslatedText(result.translation);
          lastTranslatedTextRef.current = trimmed;
          setRateLimitCooldown(0);
          setRateLimitMessage(null);

          // Add to history gracefully after typing finishes
          if (trimmed.length > 2) {
            updateHistory(prev => {
              const existingIndex = prev.findIndex(h => h.source === trimmed && h.targetLang === targetLang);
              if (existingIndex === 0) return prev;
              const newEntry = {
                id: crypto.randomUUID(),
                source: trimmed,
                target: result.translation,
                sourceLang,
                targetLang,
                timestamp: Date.now(),
                mode: "realtime"
              };
              return [newEntry, ...prev.filter(h => h.source !== trimmed).slice(0, 24)];
            });
          }
        }
      } catch (err: any) {
        if (err instanceof TranslationRateLimitError || (err?.message && err.message.includes("429"))) {
          setRateLimitCooldown(err.retryAfter || 20);
          setRateLimitMessage("Limite do plano gratuito atingido (5 req/min). Aguarde o cooldown ou utilize a tradução sob demanda.");
        } else {
          console.error("Real-time translation error:", err);
        }
      } finally {
        setIsRealtimeTranslating(false);
      }
    }, 750);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [sourceText, sourceLang, targetLang, realtimeEnabled, activeTab, activeDomain, getActiveDictionary, updateHistory]);

  const toggleRecording = () => {
    if (isRecording) {
      recognitionRef.current?.stop();
      setIsRecording(false);
    } else {
      setSourceText("");
      try {
        recognitionRef.current?.start();
        setIsRecording(true);
      } catch (err) {
        console.error("Failed to start speech recognition:", err);
        setIsRecording(false);
      }
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("audio/")) {
      alert("Por favor, selecione um arquivo de áudio válido (MP3, WAV, OGG, etc).");
      return;
    }

    setAudioFile(file);
    setIsProcessing(true);
    setCurrentAgent("Analisador de Áudio Multimodal");

    try {
      const reader = new FileReader();
      const promise = new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve((reader.result as string).split(",")[1]);
        reader.onerror = reject;
      });
      reader.readAsDataURL(file);
      const base64 = await promise;

      const result = await processAudio(base64, file.type, targetLang);

      if (result.transcription) setSourceText(result.transcription);
      if (result.translation) {
        setTranslatedText(result.translation);
        lastTranslatedTextRef.current = result.transcription || "";
      }

      const newEntry = {
        id: crypto.randomUUID(),
        source: result.transcription || `Arquivo de áudio (${file.name})`,
        target: result.translation || "Tradução gerada",
        sourceLang: "auto",
        targetLang,
        timestamp: Date.now(),
        mode: "audio"
      };
      updateHistory(prev => [newEntry, ...prev.slice(0, 24)]);
    } catch (error: any) {
      console.error("Audio processing error:", error);
      if (error instanceof TranslationRateLimitError || (error?.message && error.message.includes("429"))) {
        setRateLimitCooldown(error.retryAfter || 20);
        setRateLimitMessage("Limite de requisições temporariamente atingido. Aguarde alguns segundos.");
      } else {
        alert("Erro ao processar o arquivo de áudio. Verifique se o formato é suportado.");
      }
    } finally {
      setIsProcessing(false);
      setAudioFile(null);
      setCurrentAgent(null);
      if (e.target) e.target.value = "";
    }
  };

  const handleSwap = () => {
    const prevSource = sourceLang;
    const prevTarget = targetLang;
    setSourceLang(prevTarget);
    setTargetLang(prevSource);

    if (translatedText && sourceText) {
      const prevSourceText = sourceText;
      setSourceText(translatedText);
      setTranslatedText(prevSourceText);
      lastTranslatedTextRef.current = translatedText;
    }
  };

  // Instant Direct Translate (Manual Trigger)
  const handleManualTranslate = async () => {
    const trimmed = sourceText.trim();
    if (!trimmed) return;

    setIsProcessing(true);
    try {
      const dict = getActiveDictionary();
      const result = await translateText(trimmed, sourceLang, targetLang, "realtime", activeDomain, dict);
      if (result && result.translation !== undefined) {
        setTranslatedText(result.translation);
        lastTranslatedTextRef.current = trimmed;
        setRateLimitCooldown(0);
        setRateLimitMessage(null);

        const newEntry = {
          id: crypto.randomUUID(),
          source: trimmed,
          target: result.translation,
          sourceLang,
          targetLang,
          timestamp: Date.now(),
          mode: "standard"
        };
        updateHistory(prev => [newEntry, ...prev.slice(0, 24)]);
      }
    } catch (error: any) {
      console.error("Direct translation error:", error);
      if (error instanceof TranslationRateLimitError || (error?.message && error.message.includes("429"))) {
        setRateLimitCooldown(error.retryAfter || 20);
        setRateLimitMessage("Cota de requisições atingida no plano gratuito. Aguarde o término do contador.");
      }
    } finally {
      setIsProcessing(false);
    }
  };

  // Explicit Deep Multi-Agent Refinement
  const handleDeepTranslate = async () => {
    if (!sourceText.trim()) return;

    setIsProcessing(true);
    try {
      setCurrentAgent("Agente 1: Especialista em Domínio & Terminologia");
      await new Promise(resolve => setTimeout(resolve, 350));

      setCurrentAgent("Agente 2: Editor Linguístico & Cadência Nativa");
      const dict = getActiveDictionary();
      const result = await translateTechnical(sourceText, sourceLang, targetLang, activeDomain, dict);

      setTranslatedText(result.translation || "");
      lastTranslatedTextRef.current = sourceText.trim();
      setRateLimitCooldown(0);
      setRateLimitMessage(null);

      const newEntry = {
        id: crypto.randomUUID(),
        source: sourceText,
        target: result.translation || "",
        sourceLang,
        targetLang,
        timestamp: Date.now(),
        mode: "multi-agent"
      };
      updateHistory(prev => [newEntry, ...prev.slice(0, 24)]);
    } catch (error: any) {
      console.error("Translation error:", error);
      if (error instanceof TranslationRateLimitError || (error?.message && error.message.includes("429"))) {
        setRateLimitCooldown(error.retryAfter || 20);
        setRateLimitMessage("Limite de requisições de IA atingido (5 req/min). Aguarde o cooldown.");
      }
    } finally {
      setIsProcessing(false);
      setCurrentAgent(null);
    }
  };

  // Text-To-Speech Functionality
  const speakText = (text: string, langCode: string, isTarget: boolean = true) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      alert("Seu navegador não suporta Text-to-Speech (Síntese de Voz).");
      return;
    }

    if ((isTarget && isSpeakingTarget) || (!isTarget && isSpeakingSource)) {
      window.speechSynthesis.cancel();
      setIsSpeakingTarget(false);
      setIsSpeakingSource(false);
      return;
    }

    window.speechSynthesis.cancel();
    setIsSpeakingTarget(false);
    setIsSpeakingSource(false);

    if (!text.trim()) return;

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = langCode;
    utterance.rate = 1.0;

    const voices = window.speechSynthesis.getVoices();
    if (voices.length > 0) {
      const baseLang = langCode.split("-")[0].toLowerCase();
      const exactMatch = voices.find(v => v.lang.replace("_", "-").toLowerCase() === langCode.toLowerCase());
      const prefixMatch = voices.find(v => v.lang.toLowerCase().startsWith(baseLang));
      if (exactMatch) {
        utterance.voice = exactMatch;
      } else if (prefixMatch) {
        utterance.voice = prefixMatch;
      }
    }

    utterance.onstart = () => {
      if (isTarget) setIsSpeakingTarget(true);
      else setIsSpeakingSource(true);
    };

    utterance.onend = () => {
      if (isTarget) setIsSpeakingTarget(false);
      else setIsSpeakingSource(false);
    };

    utterance.onerror = (e) => {
      console.error("TTS Speech error:", e);
      if (isTarget) setIsSpeakingTarget(false);
      else setIsSpeakingSource(false);
    };

    window.speechSynthesis.speak(utterance);
  };

  // Audio File Downloader (Synthesized MP3)
  const handleDownloadAudio = async (text: string, langCode: string, id: string = "target") => {
    const trimmed = text.trim();
    if (!trimmed) {
      alert("Nenhum texto disponível para download de áudio.");
      return;
    }

    setDownloadingAudioId(id);
    try {
      await downloadTranslationAudio(trimmed, langCode);
    } catch (err: any) {
      console.error("Audio download error:", err);
      alert(err?.message || "Não foi possível realizar o download do áudio. Verifique sua conexão.");
    } finally {
      setDownloadingAudioId(null);
    }
  };

  const copyToClipboard = (text: string, isTarget: boolean = true) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    if (isTarget) {
      setCopiedTarget(true);
      setTimeout(() => setCopiedTarget(false), 2000);
    } else {
      setCopiedSource(true);
      setTimeout(() => setCopiedSource(false), 2000);
    }
  };

  const loadFromHistory = (item: HistoryItem) => {
    setSourceText(item.source);
    setTranslatedText(item.target);
    lastTranslatedTextRef.current = item.source;
    if (item.sourceLang && item.sourceLang !== "auto") {
      setSourceLang(item.sourceLang);
    }
    if (item.targetLang) {
      setTargetLang(item.targetLang);
    }
  };

  const handleClearHistory = () => {
    if (confirm("Deseja limpar todo o histórico de processamento?")) {
      clearHistory();
    }
  };

  // Export History Handlers
  const exportHistoryAsJSON = () => {
    if (history.length === 0) {
      alert("Nenhum histórico para exportar.");
      return;
    }
    const exportData = {
      app: "VozLink",
      exportedAt: new Date().toISOString(),
      totalEntries: history.length,
      history: history.map(item => {
        const sLang = LANGUAGES.find(l => l.code === item.sourceLang);
        const tLang = LANGUAGES.find(l => l.code === item.targetLang);
        return {
          id: item.id,
          sourceText: item.source,
          translatedText: item.target,
          sourceLanguage: sLang ? `${sLang.name} (${sLang.code})` : item.sourceLang,
          targetLanguage: tLang ? `${tLang.name} (${tLang.code})` : item.targetLang,
          timestamp: new Date(item.timestamp).toISOString(),
          mode: item.mode || "standard"
        };
      })
    };
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `vozlink_history_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const exportHistoryAsText = () => {
    if (history.length === 0) {
      alert("Nenhum histórico para exportar.");
      return;
    }
    let content = `========================================\nVOZLINK - HISTÓRICO DE TRADUÇÕES\nExportado em: ${new Date().toLocaleString()}\nTotal de registros: ${history.length}\n========================================\n\n`;

    history.forEach((item, idx) => {
      const sLang = LANGUAGES.find(l => l.code === item.sourceLang);
      const tLang = LANGUAGES.find(l => l.code === item.targetLang);
      const dateStr = new Date(item.timestamp).toLocaleString();
      content += `[#${idx + 1}] - ${dateStr}\n`;
      content += `ORIGEM (${sLang ? sLang.name : item.sourceLang}):\n${item.source}\n\n`;
      content += `DESTINO (${tLang ? tLang.name : item.targetLang}):\n${item.target}\n`;
      content += `Modo: ${item.mode || "standard"}\n`;
      content += `----------------------------------------\n\n`;
    });

    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `vozlink_history_${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Import JSON History Handler
  const handleImportHistoryJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const raw = event.target?.result as string;
        const parsed = JSON.parse(raw);
        const listToImport = Array.isArray(parsed) ? parsed : parsed.history;

        if (!Array.isArray(listToImport) || listToImport.length === 0) {
          alert("Arquivo JSON inválido ou vazio.");
          return;
        }

        const formattedItems: HistoryItem[] = listToImport.map((item: any) => ({
          id: item.id || crypto.randomUUID(),
          source: item.sourceText || item.source || "",
          target: item.translatedText || item.target || "",
          sourceLang: item.sourceLang || item.sourceLanguage || "pt-BR",
          targetLang: item.targetLang || item.targetLanguage || "en-US",
          timestamp: item.timestamp ? new Date(item.timestamp).getTime() : Date.now(),
          mode: item.mode || "imported"
        })).filter(i => i.source && i.target);

        importHistory(formattedItems, false);
        alert(`Sucesso! ${formattedItems.length} registros de histórico importados.`);
      } catch (err) {
        console.error("Failed to parse imported JSON:", err);
        alert("Erro ao ler o arquivo JSON. Certifique-se de que é um backup válido.");
      } finally {
        if (e.target) e.target.value = "";
      }
    };
    reader.readAsText(file);
  };

  // ==========================================
  // CONVERSATION MODE HANDLERS
  // ==========================================
  const startConversationSpeaker = (speaker: "A" | "B") => {
    if (typeof window === "undefined") return;
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Reconhecimento de voz não suportado neste navegador.");
      return;
    }

    if (convActiveSpeaker === speaker) {
      convRecognitionRef.current?.stop();
      setConvActiveSpeaker(null);
      return;
    }

    convRecognitionRef.current?.stop();
    setConvActiveSpeaker(speaker);
    setConvLiveTranscript("");

    const activeSpeakerLang = speaker === "A" ? sourceLang : targetLang;

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = activeSpeakerLang;

      recognition.onresult = (event: any) => {
        let text = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          text += event.results[i][0].transcript;
        }
        setConvLiveTranscript(text);
      };

      recognition.onend = async () => {
        setConvActiveSpeaker(null);
      };

      recognition.onerror = () => {
        setConvActiveSpeaker(null);
      };

      convRecognitionRef.current = recognition;
      recognition.start();
    } catch (err) {
      console.error("Conversation recognition error:", err);
      setConvActiveSpeaker(null);
    }
  };

  // Finish conversation speech turn
  const commitConversationTurn = async (speaker: "A" | "B", text: string) => {
    if (!text.trim()) return;

    setConvIsProcessing(true);
    const sLang = speaker === "A" ? sourceLang : targetLang;
    const tLang = speaker === "A" ? targetLang : sourceLang;

    try {
      const dict = getActiveDictionary();
      const result = await translateText(text, sLang, tLang, "realtime", activeDomain, dict);
      const translated = result.translation;

      const newMsg: ConversationMessage = {
        id: crypto.randomUUID(),
        sender: speaker,
        sourceText: text,
        translatedText: translated,
        sourceLang: sLang,
        targetLang: tLang,
        timestamp: Date.now()
      };

      setConversationHistory(prev => [...prev, newMsg]);
      setConvLiveTranscript("");
      setRateLimitCooldown(0);
      setRateLimitMessage(null);

      // Auto-TTS if enabled
      if (convAutoTTS && translated) {
        speakText(translated, tLang, true);
      }

      setTimeout(() => {
        conversationBottomRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 100);
    } catch (err: any) {
      console.error("Failed to translate conversation turn:", err);
      if (err instanceof TranslationRateLimitError || (err?.message && err.message.includes("429"))) {
        setRateLimitCooldown(err.retryAfter || 20);
        setRateLimitMessage("Limite de requisições de voz atingido. Aguarde alguns instantes.");
      }
    } finally {
      setConvIsProcessing(false);
    }
  };

  // ==========================================
  // BATCH DOCUMENT TRANSLATION HANDLERS
  // ==========================================
  const handleBatchFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      const ext = file.name.split(".").pop()?.toLowerCase() || "txt";
      setBatchFile({
        name: file.name,
        content,
        type: ext
      });
      setBatchTranslatedContent("");
      setBatchProgress(0);
    };
    reader.readAsText(file);
  };

  const processBatchDocument = async () => {
    if (!batchFile) return;

    setIsBatchProcessing(true);
    setBatchProgress(20);

    try {
      const dict = getActiveDictionary();
      setBatchProgress(45);
      const res = await batchTranslateDocument(
        batchFile.content,
        batchFile.name,
        batchFile.type,
        sourceLang,
        targetLang,
        activeDomain,
        dict
      );

      setBatchProgress(85);
      setBatchTranslatedContent(res.translatedContent);
      setBatchProgress(100);
      setRateLimitCooldown(0);
      setRateLimitMessage(null);
    } catch (err: any) {
      console.error("Batch document processing error:", err);
      if (err instanceof TranslationRateLimitError || (err?.message && err.message.includes("429"))) {
        setRateLimitCooldown(err.retryAfter || 20);
        setRateLimitMessage("Cota de requisições excedida durante o processamento em lote. Tente novamente em instantes.");
      } else {
        alert("Erro ao processar o documento. Tente novamente.");
      }
    } finally {
      setIsBatchProcessing(false);
    }
  };

  const downloadTranslatedDocument = () => {
    if (!batchFile || !batchTranslatedContent) return;

    const nameParts = batchFile.name.split(".");
    const ext = nameParts.pop();
    const baseName = nameParts.join(".");
    const newFileName = `${baseName}_${targetLang}.${ext}`;

    let mimeType = "text/plain;charset=utf-8";
    if (ext === "json") mimeType = "application/json";
    if (ext === "srt" || ext === "vtt") mimeType = "text/vtt;charset=utf-8";

    const blob = new Blob([batchTranslatedContent], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = newFileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // ==========================================
  // GLOSSARY HANDLERS
  // ==========================================
  const handleAddNewTerm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSourceTerm.trim() || !newTargetTerm.trim()) return;
    addTerm(newSourceTerm, newTargetTerm, activeDomain);
    setNewSourceTerm("");
    setNewTargetTerm("");
  };

  const sourceLangObj = LANGUAGES.find(l => l.code === sourceLang) || LANGUAGES[0];
  const targetLangObj = LANGUAGES.find(l => l.code === targetLang) || LANGUAGES[1];

  const isDark = theme === "dark";

  return (
    <div className={`min-h-screen p-3 md:p-6 font-mono flex flex-col gap-5 max-w-7xl mx-auto relative overflow-hidden transition-colors duration-200 ${
      isDark 
        ? "bg-grid-dark text-[#E4E3E0]" 
        : "bg-grid-light text-slate-900"
    }`}>
      <div className={`absolute inset-0 pointer-events-none ${isDark ? "bg-radial-dark" : "bg-radial-light"}`} />

      {/* App Header & Navigation */}
      <header className={`flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b pb-4 transition-colors ${
        isDark ? "border-zinc-800/80" : "border-slate-300"
      }`}>
        <div className="flex items-center gap-3">
          <div className={`p-2 rounded-xl text-emerald-500 shadow-sm transition-colors ${
            isDark 
              ? "bg-emerald-500/10 border border-emerald-500/30 shadow-[0_0_15px_rgba(16,185,129,0.2)]" 
              : "bg-emerald-100 border border-emerald-300 text-emerald-700 shadow-emerald-100"
          }`}>
            <Cpu className="w-6 h-6" />
          </div>
          <div>
            <h1 className={`text-xl md:text-2xl font-bold tracking-tight flex items-center gap-2 ${
              isDark ? "text-white" : "text-slate-900"
            }`}>
              VOZLINK
              <span className={`text-[10px] px-2 py-0.5 rounded-full uppercase tracking-widest font-bold ${
                isDark 
                  ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30" 
                  : "bg-emerald-100 text-emerald-800 border border-emerald-300"
              }`}>
                Autonomous Engine
              </span>
            </h1>
            <p className={`text-xs mt-0.5 ${isDark ? "text-zinc-400" : "text-slate-600"}`}>
              Hub Neural: Tradução em Tempo Real, Voz Dual-Speech, Sublegendagem em Lote & Auto-Glossário
            </p>
          </div>
        </div>

        {/* Global Controls & Status */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* THEME TOGGLE: Deep Dark vs High Contrast Light */}
          <button
            onClick={toggleTheme}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all shadow-sm ${
              isDark
                ? "bg-[#151619] border-zinc-700 text-amber-300 hover:bg-zinc-800 hover:border-amber-400/50"
                : "bg-white border-slate-300 text-indigo-900 hover:bg-slate-100 hover:border-slate-400"
            }`}
            title={`Alternar tema atual: ${isDark ? "Deep Dark (Escuro Profundo)" : "High Contrast Light (Claro Alto Contraste)"}`}
            id="theme-toggle-btn"
          >
            {isDark ? (
              <>
                <Moon className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                <span>Deep Dark</span>
              </>
            ) : (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-600 fill-amber-500" />
                <span>High Contrast Light</span>
              </>
            )}
          </button>

          {/* Active Domain Selector */}
          <div className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs border transition-colors ${
            isDark 
              ? "bg-[#151619] border-zinc-800 text-zinc-300" 
              : "bg-white border-slate-300 text-slate-800 shadow-sm"
          }`}>
            <Sliders className="w-3.5 h-3.5 text-emerald-500" />
            <select
              value={activeDomain}
              onChange={(e) => setActiveDomain(e.target.value)}
              className={`bg-transparent font-semibold outline-none cursor-pointer text-xs ${
                isDark ? "text-zinc-300" : "text-slate-800"
              }`}
              id="global-domain-select"
            >
              {DOMAIN_PRESETS.map(p => (
                <option 
                  key={p.id} 
                  value={p.id} 
                  className={isDark ? "bg-[#151619] text-zinc-200" : "bg-white text-slate-800"}
                >
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          {/* Model Status */}
          <div className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs transition-colors ${
            isDark 
              ? "bg-[#151619] border-zinc-800 text-zinc-400" 
              : "bg-white border-slate-300 text-slate-700 shadow-sm"
          }`}>
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            <span className="text-[11px] font-medium">Gemini 3.7 Flash</span>
          </div>
        </div>
      </header>

      {/* Navigation Tabs Bar */}
      <nav className={`flex items-center gap-2 overflow-x-auto pb-1 border-b transition-colors ${
        isDark ? "border-zinc-800/60" : "border-slate-300"
      }`}>
        <button
          onClick={() => setActiveTab("studio")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
            activeTab === "studio"
              ? isDark
                ? "bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 shadow-[0_0_15px_rgba(16,185,129,0.15)]"
                : "bg-emerald-100 border border-emerald-400 text-emerald-900 shadow-sm"
              : isDark
                ? "bg-zinc-900/60 border border-zinc-800 text-zinc-400 hover:text-white hover:bg-zinc-800"
                : "bg-white border border-slate-300 text-slate-700 hover:text-slate-950 hover:bg-slate-100"
          }`}
          id="nav-tab-studio"
        >
          <Zap className="w-4 h-4" />
          <span>Estúdio de Tradução</span>
        </button>

        <button
          onClick={() => setActiveTab("conversation")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
            activeTab === "conversation"
              ? isDark
                ? "bg-blue-500/15 border border-blue-500/40 text-blue-400 shadow-[0_0_15px_rgba(59,130,246,0.15)]"
                : "bg-blue-100 border border-blue-400 text-blue-900 shadow-sm"
              : isDark
                ? "bg-zinc-900/60 border border-zinc-800 text-zinc-400 hover:text-white hover:bg-zinc-800"
                : "bg-white border border-slate-300 text-slate-700 hover:text-slate-950 hover:bg-slate-100"
          }`}
          id="nav-tab-conversation"
        >
          <MessageSquare className="w-4 h-4" />
          <span>Conversação Contínua</span>
          <span className={`px-1.5 py-0.2 text-[9px] rounded font-semibold ${
            isDark ? "bg-blue-500/20 text-blue-300" : "bg-blue-200 text-blue-900"
          }`}>
            Dual-Mic
          </span>
        </button>

        <button
          onClick={() => setActiveTab("batch")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
            activeTab === "batch"
              ? isDark
                ? "bg-purple-500/15 border border-purple-500/40 text-purple-400 shadow-[0_0_15px_rgba(168,85,247,0.15)]"
                : "bg-purple-100 border border-purple-400 text-purple-900 shadow-sm"
              : isDark
                ? "bg-zinc-900/60 border border-zinc-800 text-zinc-400 hover:text-white hover:bg-zinc-800"
                : "bg-white border border-slate-300 text-slate-700 hover:text-slate-950 hover:bg-slate-100"
          }`}
          id="nav-tab-batch"
        >
          <FileCode className="w-4 h-4" />
          <span>Documentos & Legendas</span>
          <span className={`px-1.5 py-0.2 text-[9px] rounded font-semibold ${
            isDark ? "bg-purple-500/20 text-purple-300" : "bg-purple-200 text-purple-900"
          }`}>
            .srt/.json/.md
          </span>
        </button>

        <button
          onClick={() => setActiveTab("glossary")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
            activeTab === "glossary"
              ? isDark
                ? "bg-amber-500/15 border border-amber-500/40 text-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.15)]"
                : "bg-amber-100 border border-amber-400 text-amber-900 shadow-sm"
              : isDark
                ? "bg-zinc-900/60 border border-zinc-800 text-zinc-400 hover:text-white hover:bg-zinc-800"
                : "bg-white border border-slate-300 text-slate-700 hover:text-slate-950 hover:bg-slate-100"
          }`}
          id="nav-tab-glossary"
        >
          <BookOpen className="w-4 h-4" />
          <span>Glossário Técnico</span>
          <span className={`px-1.5 py-0.2 text-[9px] rounded font-semibold ${
            isDark ? "bg-amber-500/20 text-amber-300" : "bg-amber-200 text-amber-900"
          }`}>
            {terms.length} termos
          </span>
        </button>
      </nav>

      {/* Language Selector Bar (Common for Studio & Conversation) */}
      <div className={`flex flex-col sm:flex-row items-center justify-between gap-3 border p-3 rounded-2xl shadow-md transition-colors ${
        isDark 
          ? "bg-[#151619] border-zinc-800" 
          : "bg-white border-slate-300"
      }`}>
        {/* Source Language Selector */}
        <div className={`flex items-center gap-3 flex-1 w-full sm:w-auto border rounded-xl px-3 py-2 transition-colors ${
          isDark 
            ? "bg-zinc-900/70 border-zinc-800/80" 
            : "bg-slate-50 border-slate-200"
        }`}>
          <div className={`p-1.5 rounded-lg shrink-0 ${
            isDark ? "bg-emerald-500/10 text-emerald-400" : "bg-emerald-100 text-emerald-700"
          }`}>
            <Languages className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0">
            <div className={`text-[9px] uppercase tracking-wider font-bold ${
              isDark ? "text-zinc-500" : "text-slate-500"
            }`}>Idioma A (Origem)</div>
            <select 
              value={sourceLang}
              onChange={(e) => setSourceLang(e.target.value)}
              className={`w-full bg-transparent text-sm font-bold outline-none cursor-pointer pt-0.5 truncate ${
                isDark ? "text-zinc-100" : "text-slate-900"
              }`}
              id="source-lang-select"
            >
              {LANGUAGES.map(lang => (
                <option 
                  key={lang.code} 
                  value={lang.code} 
                  className={isDark ? "bg-[#151619] text-zinc-200" : "bg-white text-slate-800"}
                >
                  {lang.flag} {lang.name} ({lang.nativeName})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Swap Languages Button */}
        <motion.button 
          whileHover={{ rotate: 180, scale: 1.1 }}
          whileTap={{ scale: 0.9 }}
          onClick={handleSwap}
          title="Inverter Idiomas (Origem ⇄ Destino)"
          className={`p-3 rounded-full border transition-colors shadow-md shrink-0 ${
            isDark 
              ? "bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border-zinc-700" 
              : "bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300"
          }`}
          id="swap-languages-btn"
        >
          <RotateCcw className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
        </motion.button>

        {/* Target Language Selector */}
        <div className={`flex items-center gap-3 flex-1 w-full sm:w-auto border rounded-xl px-3 py-2 transition-colors ${
          isDark 
            ? "bg-zinc-900/70 border-zinc-800/80" 
            : "bg-slate-50 border-slate-200"
        }`}>
          <div className={`p-1.5 rounded-lg shrink-0 ${
            isDark ? "bg-blue-500/10 text-blue-400" : "bg-blue-100 text-blue-700"
          }`}>
            <Languages className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0">
            <div className={`text-[9px] uppercase tracking-wider font-bold ${
              isDark ? "text-zinc-500" : "text-slate-500"
            }`}>Idioma B (Destino)</div>
            <select 
              value={targetLang}
              onChange={(e) => setTargetLang(e.target.value)}
              className={`w-full bg-transparent text-sm font-bold outline-none cursor-pointer pt-0.5 truncate ${
                isDark ? "text-zinc-100" : "text-slate-900"
              }`}
              id="target-lang-select"
            >
              {LANGUAGES.map(lang => (
                <option 
                  key={lang.code} 
                  value={lang.code} 
                  className={isDark ? "bg-[#151619] text-zinc-200" : "bg-white text-slate-800"}
                >
                  {lang.flag} {lang.name} ({lang.nativeName})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Rate Limit & Resilience Cooldown Notification Banner */}
      <AnimatePresence>
        {(rateLimitCooldown > 0 || rateLimitMessage) && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className={`p-3.5 rounded-xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs shadow-md transition-colors ${
              isDark
                ? "bg-amber-950/40 border-amber-500/40 text-amber-200"
                : "bg-amber-50 border-amber-300 text-amber-900"
            }`}
            id="rate-limit-warning-banner"
          >
            <div className="flex items-center gap-2.5">
              <div className={`p-1.5 rounded-lg shrink-0 ${isDark ? "bg-amber-500/20 text-amber-400" : "bg-amber-200 text-amber-800"}`}>
                <AlertTriangle className="w-4 h-4 animate-bounce" />
              </div>
              <div>
                <div className="font-bold flex items-center gap-2">
                  <span>Modo Econômico Ativado</span>
                  {rateLimitCooldown > 0 && (
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-extrabold border flex items-center gap-1 ${
                      isDark 
                        ? "bg-amber-500/20 text-amber-300 border-amber-500/40" 
                        : "bg-amber-100 text-amber-800 border-amber-300"
                    }`}>
                      <Clock className="w-3 h-3" />
                      Cooldown: {rateLimitCooldown}s
                    </span>
                  )}
                </div>
                <p className={`text-[11px] mt-0.5 ${isDark ? "text-amber-300/80" : "text-amber-700"}`}>
                  {rateLimitMessage || "O plano gratuito do Gemini possui cota de requisições por minuto. A tradução sob demanda continua disponível."}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-end sm:self-auto">
              <button
                onClick={handleManualTranslate}
                disabled={isProcessing || !sourceText.trim()}
                className={`px-3 py-1.5 rounded-lg font-bold transition-colors text-xs flex items-center gap-1.5 ${
                  isDark
                    ? "bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40"
                    : "bg-amber-200 hover:bg-amber-300 text-amber-900 border border-amber-400"
                }`}
                id="retry-translate-btn"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Traduzir Agora</span>
              </button>

              <button
                onClick={() => {
                  setRateLimitCooldown(0);
                  setRateLimitMessage(null);
                }}
                className={`px-2 py-1.5 rounded-lg transition-colors text-[11px] ${
                  isDark ? "hover:bg-amber-500/20 text-zinc-400" : "hover:bg-amber-200/60 text-amber-800"
                }`}
                title="Dispensar aviso"
              >
                ✕
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* TAB 1: STUDIO TRANSLATOR */}
      {activeTab === "studio" && (
        <main className="grid grid-cols-1 lg:grid-cols-2 gap-6 flex-1">
          {/* Source Section */}
          <section className="flex flex-col gap-3">
            <div className={`flex justify-between items-center p-3 rounded-t-xl border transition-colors ${
              isDark 
                ? "bg-[#151619] border-zinc-800" 
                : "bg-white border-slate-300"
            }`}>
              <div className="flex items-center gap-2">
                <span className={`text-[10px] uppercase tracking-widest font-bold ${
                  isDark ? "text-zinc-400" : "text-slate-600"
                }`}>Origem</span>
                <div className={`px-2 py-0.5 rounded text-[10px] border flex items-center gap-1 font-bold ${
                  isDark 
                    ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30" 
                    : "bg-emerald-100 text-emerald-800 border-emerald-300"
                }`}>
                  <span>{sourceLangObj.flag}</span>
                  <span>{sourceLangObj.name.toUpperCase()}</span>
                </div>
              </div>
              
              <div className="flex items-center gap-1.5">
                {/* Real-time sync indicator toggle */}
                <button
                  onClick={() => setRealtimeEnabled(!realtimeEnabled)}
                  title={realtimeEnabled ? "Desativar tradução em tempo real" : "Ativar tradução em tempo real ao digitar"}
                  className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                    realtimeEnabled
                      ? isDark
                        ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/30"
                        : "bg-emerald-100 text-emerald-800 border border-emerald-300"
                      : isDark
                        ? "bg-zinc-800 text-zinc-500 border border-zinc-700"
                        : "bg-slate-100 text-slate-500 border border-slate-300"
                  }`}
                  id="realtime-toggle-btn"
                >
                  <Zap size={13} className={realtimeEnabled ? "fill-emerald-500 text-emerald-500" : ""} />
                  <span className="hidden sm:inline">Tempo Real:</span>
                  <span>{realtimeEnabled ? "ON" : "OFF"}</span>
                </button>

                {/* TTS for source text */}
                <button 
                  onClick={() => speakText(sourceText, sourceLang, false)}
                  disabled={!sourceText.trim()}
                  title={isSpeakingSource ? "Parar leitura em voz alta" : "Ouvir texto de origem (Text-to-Speech)"}
                  className={`p-2 rounded-lg transition-all disabled:opacity-30 disabled:cursor-not-allowed ${
                    isSpeakingSource 
                      ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/40 animate-pulse" 
                      : isDark
                        ? "bg-zinc-800/80 text-zinc-400 hover:text-white hover:bg-zinc-700"
                        : "bg-slate-100 text-slate-700 hover:text-slate-950 hover:bg-slate-200 border border-slate-200"
                  }`}
                  id="tts-source-btn"
                >
                  {isSpeakingSource ? <VolumeX size={16} /> : <Volume2 size={16} />}
                </button>

                {/* Download Source Audio */}
                <button
                  onClick={() => handleDownloadAudio(sourceText, sourceLang === "auto" ? "pt-BR" : sourceLang, "source")}
                  disabled={!sourceText.trim() || downloadingAudioId === "source"}
                  title="Baixar áudio do texto de origem (.mp3)"
                  className={`p-2 rounded-lg transition-all disabled:opacity-30 disabled:cursor-not-allowed ${
                    downloadingAudioId === "source"
                      ? "bg-blue-500/20 text-blue-500 border border-blue-500/40"
                      : isDark
                        ? "bg-zinc-800/80 text-zinc-400 hover:text-white hover:bg-zinc-700"
                        : "bg-slate-100 text-slate-700 hover:text-slate-950 hover:bg-slate-200 border border-slate-200"
                  }`}
                  id="download-source-audio-btn"
                >
                  {downloadingAudioId === "source" ? (
                    <RefreshCw size={16} className="animate-spin text-blue-500" />
                  ) : (
                    <Download size={16} />
                  )}
                </button>

                {/* Copy Source */}
                <button 
                  onClick={() => copyToClipboard(sourceText, false)}
                  disabled={!sourceText.trim()}
                  title="Copiar texto original"
                  className={`p-2 rounded-lg transition-all disabled:opacity-30 disabled:cursor-not-allowed ${
                    copiedSource 
                      ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-bold" 
                      : isDark
                        ? "bg-zinc-800/80 text-zinc-400 hover:text-white hover:bg-zinc-700"
                        : "bg-slate-100 text-slate-700 hover:text-slate-950 hover:bg-slate-200 border border-slate-200"
                  }`}
                  id="copy-source-btn"
                >
                  {copiedSource ? <Check size={16} /> : <Copy size={16} />}
                </button>

                {/* Upload audio */}
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  onChange={handleFileUpload} 
                  accept="audio/*" 
                  className="hidden" 
                  id="audio-file-input"
                />
                <button 
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isProcessing}
                  title="Fazer upload de arquivo de áudio (MP3, WAV, M4A)"
                  className={`p-2 rounded-lg transition-colors disabled:opacity-30 flex items-center gap-1 text-xs ${
                    isDark
                      ? "bg-zinc-800/80 text-zinc-400 hover:text-white hover:bg-zinc-700"
                      : "bg-slate-100 text-slate-700 hover:text-slate-950 hover:bg-slate-200 border border-slate-200"
                  }`}
                  id="upload-audio-btn"
                >
                  <Upload size={16} />
                </button>

                {/* Microphone STT */}
                <button 
                  onClick={toggleRecording}
                  title={isRecording ? "Parar gravação de voz" : "Falar no microfone (Speech-to-Text)"}
                  className={`p-2 rounded-lg transition-all ${
                    isRecording 
                      ? "bg-red-500/20 text-red-500 border border-red-500/40 shadow-[0_0_15px_rgba(239,68,68,0.3)] animate-pulse" 
                      : isDark
                        ? "bg-zinc-800/80 text-zinc-400 hover:text-white hover:bg-zinc-700"
                        : "bg-slate-100 text-slate-700 hover:text-slate-950 hover:bg-slate-200 border border-slate-200"
                  }`}
                  id="mic-record-btn"
                >
                  {isRecording ? <MicOff size={16} /> : <Mic size={16} />}
                </button>
              </div>
            </div>
            
            <div className="relative group flex-1 min-h-[260px]">
              <textarea
                value={sourceText}
                onChange={(e) => handleSourceChange(e.target.value)}
                placeholder="Digite o texto aqui para traduzir em tempo real, ou clique no microfone / upload de áudio..."
                className={`w-full h-full min-h-[260px] rounded-b-xl p-4 text-base md:text-lg focus:outline-none transition-all resize-none leading-relaxed font-sans border ${
                  isDark
                    ? "bg-[#151619]/60 border-zinc-800 text-zinc-100 focus:border-emerald-500/50 placeholder:text-zinc-600"
                    : "bg-white border-slate-300 text-slate-900 focus:border-emerald-600 placeholder:text-slate-400 shadow-sm"
                }`}
                id="source-textarea"
              />
              
              {/* Audio Processing Pill */}
              {audioFile && (
                <div className={`absolute top-4 left-4 flex items-center gap-2 px-3 py-1.5 border rounded-full text-xs font-semibold animate-pulse ${
                  isDark
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                    : "bg-emerald-100 border-emerald-300 text-emerald-800"
                }`}>
                  <FileAudio size={14} />
                  <span>Transcrevendo: {audioFile.name}</span>
                </div>
              )}

              {/* Recording wave visualizer */}
              {isRecording && (
                <div className="absolute top-3 right-3 flex items-center gap-1 bg-red-950/40 border border-red-800/50 px-2 py-1 rounded-md">
                  <span className="text-[9px] text-red-400 font-mono mr-1 uppercase">Ouvindo</span>
                  {[1, 2, 3, 4].map(i => (
                    <motion.div 
                      key={i}
                      animate={{ height: [4, 14, 4] }}
                      transition={{ repeat: Infinity, duration: 0.5, delay: i * 0.1 }}
                      className="w-1 bg-red-500 rounded-full"
                    />
                  ))}
                </div>
              )}

              {/* Character & word counter */}
              <div className={`absolute bottom-3 right-4 text-[10px] font-mono ${
                isDark ? "text-zinc-600" : "text-slate-500"
              }`}>
                {sourceText.length} caracteres • {sourceText.trim() ? sourceText.trim().split(/\s+/).length : 0} palavras
              </div>
            </div>
            
            <div className="flex flex-wrap gap-2">
              <button
                onClick={handleManualTranslate}
                disabled={isProcessing || !sourceText.trim()}
                className={`px-4 py-3 rounded-xl font-bold text-xs md:text-sm flex items-center justify-center gap-2 transition-all shadow-md ${
                  isDark
                    ? "bg-zinc-800 hover:bg-zinc-700 text-white border border-zinc-700 disabled:opacity-40"
                    : "bg-slate-100 hover:bg-slate-200 text-slate-900 border border-slate-300 disabled:opacity-40"
                }`}
                title="Executar tradução imediata"
                id="manual-translate-btn"
              >
                <Zap className="w-4 h-4 text-emerald-500" />
                <span>TRADUZIR</span>
              </button>

              <button
                onClick={handleDeepTranslate}
                disabled={isProcessing || !sourceText.trim()}
                className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-300 dark:disabled:bg-zinc-800/70 disabled:text-slate-500 dark:disabled:text-zinc-600 rounded-xl font-bold text-xs md:text-sm text-white flex items-center justify-center gap-2 transition-all group shadow-md min-w-[200px]"
                id="deep-translate-btn"
              >
                {isProcessing ? (
                  <>
                    <RotateCcw className="animate-spin w-4 h-4" />
                    <span>PROCESSANDO MULTI-AGENTE...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-emerald-200" />
                    <span>REFINAR MULTI-AGENTE & GLOSSÁRIO</span>
                    <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                  </>
                )}
              </button>

              {sourceText && (
                <button
                  onClick={() => {
                    handleSourceChange("");
                  }}
                  className={`px-3 py-3 rounded-xl transition-colors text-xs font-semibold ${
                    isDark
                      ? "bg-zinc-800/80 hover:bg-zinc-700 text-zinc-400 hover:text-red-400"
                      : "bg-slate-200 hover:bg-slate-300 text-slate-700 hover:text-red-600"
                  }`}
                  title="Limpar texto"
                >
                  LIMPAR
                </button>
              )}
            </div>
          </section>

          {/* Target Section */}
          <section className="flex flex-col gap-3">
            <div className={`flex justify-between items-center p-3 rounded-t-xl border transition-colors ${
              isDark 
                ? "bg-[#151619] border-zinc-800" 
                : "bg-white border-slate-300"
            }`}>
              <div className="flex items-center gap-2">
                <span className={`text-[10px] uppercase tracking-widest font-bold ${
                  isDark ? "text-zinc-400" : "text-slate-600"
                }`}>Tradução</span>
                <div className={`px-2 py-0.5 rounded text-[10px] border flex items-center gap-1 font-bold ${
                  isDark 
                    ? "bg-blue-500/10 text-blue-400 border-blue-500/30" 
                    : "bg-blue-100 text-blue-800 border-blue-300"
                }`}>
                  <span>{targetLangObj.flag}</span>
                  <span>{targetLangObj.name.toUpperCase()}</span>
                </div>
                {isRealtimeTranslating && (
                  <span className="text-[9px] text-emerald-500 animate-pulse flex items-center gap-1 font-mono font-semibold">
                    <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full inline-block animate-ping" />
                    sincronizando...
                  </span>
                )}
              </div>
              
              <div className="flex items-center gap-1.5">
                {/* Text-To-Speech Button for Translated Text */}
                <button 
                  onClick={() => speakText(translatedText, targetLang, true)}
                  disabled={!translatedText.trim()}
                  title={isSpeakingTarget ? "Parar áudio da tradução" : "Ler tradução em voz alta (Text-to-Speech)"}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all disabled:opacity-30 disabled:cursor-not-allowed ${
                    isSpeakingTarget 
                      ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 border border-emerald-500/40 shadow-sm" 
                      : isDark
                        ? "bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/20"
                        : "bg-emerald-100 hover:bg-emerald-200 text-emerald-800 border border-emerald-300"
                  }`}
                  id="tts-target-btn"
                >
                  {isSpeakingTarget ? (
                    <>
                      <VolumeX size={15} />
                      <span>Parar Voz</span>
                    </>
                  ) : (
                    <>
                      <Volume2 size={15} />
                      <span>Ouvir</span>
                    </>
                  )}
                </button>

                {/* Download Translated Audio Button */}
                <button
                  onClick={() => handleDownloadAudio(translatedText, targetLang, "target")}
                  disabled={!translatedText.trim() || downloadingAudioId === "target"}
                  title="Baixar áudio da tradução (.mp3)"
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all disabled:opacity-30 disabled:cursor-not-allowed ${
                    downloadingAudioId === "target"
                      ? "bg-blue-500/20 text-blue-500 border border-blue-500/40"
                      : isDark
                        ? "bg-blue-500/10 hover:bg-blue-500/20 text-blue-400 border border-blue-500/20"
                        : "bg-blue-100 hover:bg-blue-200 text-blue-800 border border-blue-300"
                  }`}
                  id="download-target-audio-btn"
                >
                  {downloadingAudioId === "target" ? (
                    <>
                      <RefreshCw size={14} className="animate-spin text-blue-500" />
                      <span className="hidden sm:inline">Baixando...</span>
                    </>
                  ) : (
                    <>
                      <Download size={14} />
                      <span className="hidden sm:inline">Baixar Áudio</span>
                      <span className="sm:hidden">Áudio</span>
                    </>
                  )}
                </button>

                {/* Copy Target Button */}
                <button 
                  onClick={() => copyToClipboard(translatedText, true)}
                  disabled={!translatedText.trim()}
                  title="Copiar texto traduzido"
                  className={`p-2 transition-all rounded-lg disabled:opacity-30 disabled:cursor-not-allowed ${
                    copiedTarget 
                      ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-bold" 
                      : isDark
                        ? "bg-zinc-800/80 text-zinc-400 hover:text-white hover:bg-zinc-700"
                        : "bg-slate-100 text-slate-700 hover:text-slate-950 hover:bg-slate-200 border border-slate-200"
                  }`}
                  id="copy-target-btn"
                >
                  {copiedTarget ? <Check size={16} /> : <Copy size={16} />}
                </button>
              </div>
            </div>
            
            <div className={`flex-1 min-h-[260px] rounded-b-xl p-4 relative flex flex-col justify-between border transition-colors ${
              isDark
                ? "bg-[#151619]/60 border-zinc-800"
                : "bg-white border-slate-300 shadow-sm"
            }`}>
              <AnimatePresence mode="wait">
                {isProcessing ? (
                  <motion.div 
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className={`absolute inset-0 flex flex-col items-center justify-center p-8 text-center rounded-b-xl z-10 ${
                      isDark ? "bg-[#151619]/90" : "bg-white/95 backdrop-blur-sm"
                    }`}
                  >
                    <div className="w-10 h-10 border-2 border-emerald-500/20 border-t-emerald-500 rounded-full animate-spin mb-3" />
                    <p className={`font-bold uppercase tracking-wider text-xs ${
                      isDark ? "text-emerald-400" : "text-emerald-800"
                    }`}>
                      {currentAgent}
                    </p>
                    <div className="mt-4 space-y-2 w-full max-w-xs">
                      <div className={`h-1 rounded-full overflow-hidden ${isDark ? "bg-zinc-800" : "bg-slate-200"}`}>
                        <motion.div 
                          initial={{ width: 0 }}
                          animate={{ width: "100%" }}
                          transition={{ duration: 1.2, repeat: Infinity }}
                          className="h-full bg-emerald-500"
                        />
                      </div>
                      <p className={`text-[10px] uppercase font-semibold ${isDark ? "text-zinc-500" : "text-slate-500"}`}>
                        Consultando regras do glossário...
                      </p>
                    </div>
                  </motion.div>
                ) : null}
              </AnimatePresence>

              <div className={`text-base md:text-lg leading-relaxed font-sans ${
                isDark ? "text-zinc-100" : "text-slate-900"
              }`}>
                {translatedText ? (
                  <motion.div
                    key={translatedText}
                    initial={{ opacity: 0.8 }}
                    animate={{ opacity: 1 }}
                    className="whitespace-pre-wrap font-medium"
                    id="translated-output-text"
                  >
                    {translatedText}
                  </motion.div>
                ) : (
                  <div className={`italic select-none pt-2 font-mono text-sm ${
                    isDark ? "text-zinc-600" : "text-slate-400"
                  }`}>
                    {realtimeEnabled 
                      ? "Comece a digitar no campo ao lado para ver a tradução instantânea em tempo real..."
                      : "Clique em REFINAR para gerar o resultado..."}
                  </div>
                )}
              </div>

              {/* Audio Speech Playing Badge */}
              {isSpeakingTarget && (
                <div className={`mt-4 flex items-center justify-between border px-3 py-2 rounded-lg ${
                  isDark 
                    ? "bg-emerald-950/30 border-emerald-500/30 text-emerald-400" 
                    : "bg-emerald-50 border-emerald-300 text-emerald-800"
                }`}>
                  <div className="flex items-center gap-2 text-xs font-bold">
                    <Volume2 className="w-4 h-4 animate-bounce" />
                    <span>Reproduzindo voz em {targetLangObj.name}...</span>
                  </div>
                  <button
                    onClick={() => speakText("", targetLang, true)}
                    className={`text-[10px] uppercase font-bold ${
                      isDark ? "text-zinc-400 hover:text-white" : "text-slate-600 hover:text-slate-950"
                    }`}
                  >
                    Interromper
                  </button>
                </div>
              )}
            </div>
            
            {/* History / Synchronized Logs with Export & Import */}
            <div className={`border rounded-xl p-3.5 flex flex-col gap-3 transition-colors ${
              isDark 
                ? "bg-[#151619] border-zinc-800" 
                : "bg-white border-slate-300 shadow-sm"
            }`}>
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <Settings2 className={`w-3.5 h-3.5 ${isDark ? "text-zinc-500" : "text-slate-500"}`} />
                  <span className={`text-[10px] uppercase tracking-widest font-bold ${
                    isDark ? "text-zinc-400" : "text-slate-700"
                  }`}>Histórico</span>
                  <span className={`text-[9px] px-1.5 py-0.2 rounded font-mono font-bold ${
                    isDark ? "bg-zinc-800 text-zinc-400" : "bg-slate-200 text-slate-800"
                  }`}>
                    {history.length}
                  </span>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {/* Import JSON file input */}
                  <input
                    type="file"
                    ref={historyImportInputRef}
                    onChange={handleImportHistoryJSON}
                    accept=".json"
                    className="hidden"
                    id="history-import-input"
                  />
                  <button
                    onClick={() => historyImportInputRef.current?.click()}
                    className={`text-[10px] px-2 py-1 flex items-center gap-1 transition-colors uppercase rounded border font-semibold ${
                      isDark
                        ? "text-zinc-400 hover:text-emerald-400 bg-zinc-900 border-zinc-800 hover:border-emerald-500/30"
                        : "text-slate-700 hover:text-emerald-800 bg-slate-100 border-slate-300 hover:bg-slate-200"
                    }`}
                    title="Importar e restaurar histórico de arquivo JSON"
                    id="import-json-btn"
                  >
                    <FolderUp size={11} className="text-emerald-600 dark:text-emerald-400" />
                    Importar
                  </button>

                  {history.length > 0 && (
                    <>
                      <div className={`flex items-center border rounded-md p-0.5 ${
                        isDark ? "bg-zinc-900 border-zinc-800" : "bg-slate-100 border-slate-300"
                      }`}>
                        <button
                          onClick={exportHistoryAsJSON}
                          className={`text-[10px] px-2 py-1 flex items-center gap-1 transition-colors uppercase rounded font-semibold ${
                            isDark
                              ? "text-zinc-400 hover:text-emerald-400 hover:bg-zinc-800"
                              : "text-slate-700 hover:text-emerald-800 hover:bg-slate-200"
                          }`}
                          title="Exportar histórico como arquivo JSON"
                          id="export-json-btn"
                        >
                          <FileJson size={11} className="text-emerald-600 dark:text-emerald-400" />
                          JSON
                        </button>
                        <div className={`w-px h-3 ${isDark ? "bg-zinc-800" : "bg-slate-300"}`} />
                        <button
                          onClick={exportHistoryAsText}
                          className={`text-[10px] px-2 py-1 flex items-center gap-1 transition-colors uppercase rounded font-semibold ${
                            isDark
                              ? "text-zinc-400 hover:text-blue-400 hover:bg-zinc-800"
                              : "text-slate-700 hover:text-blue-800 hover:bg-slate-200"
                          }`}
                          title="Exportar histórico como arquivo TXT"
                          id="export-txt-btn"
                        >
                          <FileText size={11} className="text-blue-600 dark:text-blue-400" />
                          TXT
                        </button>
                      </div>

                      <button 
                        onClick={handleClearHistory}
                        className={`text-[10px] flex items-center gap-1 transition-colors uppercase px-1.5 py-1 rounded font-semibold ${
                          isDark
                            ? "text-zinc-500 hover:text-red-400 hover:bg-red-500/10"
                            : "text-slate-500 hover:text-red-700 hover:bg-red-50"
                        }`}
                        title="Limpar histórico"
                        id="clear-history-btn"
                      >
                        <Trash2 size={11} />
                        Limpar
                      </button>
                    </>
                  )}
                </div>
              </div>
              
              <div className="space-y-2 max-h-[130px] overflow-y-auto pr-1">
                {history.length > 0 ? history.map((item) => {
                  const sLang = LANGUAGES.find(l => l.code === item.sourceLang);
                  const tLang = LANGUAGES.find(l => l.code === item.targetLang);
                  return (
                    <div 
                      key={item.id} 
                      role="button"
                      tabIndex={0}
                      onClick={() => loadFromHistory(item)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          loadFromHistory(item);
                        }
                      }}
                      className={`w-full flex items-center gap-3 text-xs p-2 rounded-lg transition-all group text-left border cursor-pointer select-none ${
                        isDark
                          ? "text-zinc-300 bg-zinc-900/60 hover:bg-zinc-800/80 border-zinc-800/60 hover:border-zinc-700"
                          : "text-slate-800 bg-slate-50 hover:bg-slate-100 border-slate-200 hover:border-slate-300 shadow-sm"
                      }`}
                    >
                      <div className={`flex flex-col gap-0.5 min-w-[50px] border-r pr-2 ${
                        isDark ? "border-zinc-800" : "border-slate-200"
                      }`}>
                        <span className={`font-mono text-[9px] font-bold ${
                          isDark ? "text-emerald-400/90" : "text-emerald-700"
                        }`}>
                          {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                        <span className={`font-mono text-[8px] flex items-center gap-1 ${
                          isDark ? "text-zinc-500" : "text-slate-500"
                        }`}>
                          {sLang?.flag || "🌐"} → {tLang?.flag || "🌐"}
                        </span>
                      </div>
                      
                      <div className="flex-1 truncate">
                        <span className={`truncate block text-xs ${isDark ? "text-zinc-400" : "text-slate-600"}`}>
                          {item.source}
                        </span>
                        <span className={`truncate block text-[11px] font-bold ${
                          isDark ? "text-blue-400/90" : "text-blue-700"
                        }`}>
                          {item.target}
                        </span>
                      </div>

                      {/* Download audio for this history entry */}
                      <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => handleDownloadAudio(item.target, item.targetLang || "en-US", item.id)}
                          disabled={downloadingAudioId === item.id}
                          className={`p-1.5 rounded transition-colors opacity-70 group-hover:opacity-100 ${
                            downloadingAudioId === item.id
                              ? "text-blue-500 bg-blue-500/20"
                              : isDark 
                                ? "text-zinc-400 hover:text-blue-400 hover:bg-zinc-800" 
                                : "text-slate-500 hover:text-blue-700 hover:bg-slate-200"
                          }`}
                          title="Baixar áudio da tradução (.mp3)"
                          id={`download-history-audio-${item.id}`}
                        >
                          {downloadingAudioId === item.id ? (
                            <RefreshCw size={12} className="animate-spin text-blue-500" />
                          ) : (
                            <Download size={12} />
                          )}
                        </button>
                      </div>
                      
                      <ChevronRight className={`w-3 h-3 group-hover:translate-x-0.5 transition-all shrink-0 ${
                        isDark 
                          ? "text-zinc-600 group-hover:text-emerald-400" 
                          : "text-slate-400 group-hover:text-emerald-600"
                      }`} />
                    </div>
                  );
                }) : (
                  <div className={`flex flex-col items-center justify-center py-3 border border-dashed rounded-lg ${
                    isDark ? "border-zinc-800 text-zinc-600" : "border-slate-300 text-slate-500"
                  }`}>
                    <p className="text-[10px] uppercase tracking-widest font-semibold">Nenhuma tradução no histórico ainda</p>
                  </div>
                )}
              </div>
            </div>
          </section>
        </main>
      )}

      {/* TAB 2: CONVERSATION MODE (DUAL MIC & LIVE SPEECH-TO-SPEECH LOOP) */}
      {activeTab === "conversation" && (
        <main className={`flex flex-col gap-4 flex-1 border rounded-2xl p-4 md:p-6 transition-colors ${
          isDark 
            ? "bg-[#151619]/80 border-zinc-800" 
            : "bg-white border-slate-300 shadow-md"
        }`}>
          <div className={`flex items-center justify-between flex-wrap gap-3 border-b pb-3 ${
            isDark ? "border-zinc-800/80" : "border-slate-200"
          }`}>
            <div>
              <h2 className={`text-lg font-bold flex items-center gap-2 ${
                isDark ? "text-white" : "text-slate-900"
              }`}>
                <MessageSquare className="text-blue-600 dark:text-blue-400 w-5 h-5" />
                Modo Conversação Bidirecional Autônoma
              </h2>
              <p className={`text-xs ${isDark ? "text-zinc-400" : "text-slate-600"}`}>
                Diálogo contínuo entre duas pessoas com tradução neural instantânea e síntese de voz automática.
              </p>
            </div>

            <div className="flex items-center gap-3">
              {/* Auto-TTS Toggle */}
              <button
                onClick={() => setConvAutoTTS(!convAutoTTS)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold transition-all ${
                  convAutoTTS
                    ? isDark
                      ? "bg-blue-500/10 border-blue-500/30 text-blue-400"
                      : "bg-blue-100 border-blue-400 text-blue-900"
                    : isDark
                      ? "bg-zinc-900 border-zinc-800 text-zinc-500"
                      : "bg-slate-100 border-slate-300 text-slate-500"
                }`}
                title="Reproduzir automaticamente a tradução em voz alta"
              >
                <Volume2 className={`w-3.5 h-3.5 ${convAutoTTS ? "text-blue-600 dark:text-blue-400" : "text-slate-400"}`} />
                <span>Auto-Falar: {convAutoTTS ? "ON" : "OFF"}</span>
              </button>

              {conversationHistory.length > 0 && (
                <button
                  onClick={() => setConversationHistory([])}
                  className={`p-1.5 text-xs flex items-center gap-1 font-semibold transition-colors ${
                    isDark ? "text-zinc-500 hover:text-red-400" : "text-slate-500 hover:text-red-600"
                  }`}
                >
                  <Trash2 size={13} />
                  Limpar Conversa
                </button>
              )}
            </div>
          </div>

          {/* Dialogue Feed */}
          <div className={`flex-1 min-h-[350px] max-h-[480px] overflow-y-auto space-y-4 pr-2 p-4 rounded-xl border ${
            isDark 
              ? "bg-zinc-950/40 border-zinc-800/60" 
              : "bg-slate-50 border-slate-200"
          }`}>
            {conversationHistory.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-16 gap-3">
                <div className={`p-4 rounded-full ${
                  isDark ? "bg-blue-500/10 border border-blue-500/20 text-blue-400" : "bg-blue-100 border border-blue-300 text-blue-800"
                }`}>
                  <ArrowRightLeft className="w-8 h-8" />
                </div>
                <div className="max-w-md">
                  <h3 className={`text-sm font-bold ${isDark ? "text-zinc-200" : "text-slate-900"}`}>
                    Pronto para Conversar
                  </h3>
                  <p className={`text-xs mt-1 ${isDark ? "text-zinc-500" : "text-slate-600"}`}>
                    Pressione o microfone da Pessoa A ({sourceLangObj.name}) ou Pessoa B ({targetLangObj.name}) abaixo para falar. A fala será traduzida e narrada em voz alta automaticamente.
                  </p>
                </div>
              </div>
            ) : (
              conversationHistory.map((msg) => {
                const isSpeakerA = msg.sender === "A";
                const sObj = LANGUAGES.find(l => l.code === msg.sourceLang);

                return (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`flex flex-col gap-1.5 max-w-xl ${isSpeakerA ? "mr-auto" : "ml-auto items-end"}`}
                  >
                    <div className={`flex items-center gap-2 text-[10px] font-mono ${
                      isDark ? "text-zinc-500" : "text-slate-500"
                    }`}>
                      <span className={`px-1.5 py-0.5 rounded font-bold ${
                        isSpeakerA 
                          ? isDark ? "bg-emerald-500/20 text-emerald-400" : "bg-emerald-100 text-emerald-800 border border-emerald-300"
                          : isDark ? "bg-blue-500/20 text-blue-400" : "bg-blue-100 text-blue-800 border border-blue-300"
                      }`}>
                        Pessoa {msg.sender} ({sObj?.name})
                      </span>
                      <span>{new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                    </div>

                    <div className={`p-4 rounded-2xl border text-sm shadow-sm ${
                      isDark
                        ? isSpeakerA 
                          ? "bg-zinc-900/90 border-emerald-500/30 text-zinc-200 rounded-tl-sm"
                          : "bg-zinc-900/90 border-blue-500/30 text-zinc-200 rounded-tr-sm"
                        : isSpeakerA
                          ? "bg-white border-emerald-400 text-slate-900 rounded-tl-sm"
                          : "bg-white border-blue-400 text-slate-900 rounded-tr-sm"
                    }`}>
                      {/* Original Speech */}
                      <p className={`text-xs font-sans ${isDark ? "text-zinc-400" : "text-slate-600"}`}>{msg.sourceText}</p>
                      
                      {/* Translated Speech Output */}
                      <div className={`mt-2 pt-2 border-t flex items-start justify-between gap-3 ${
                        isDark ? "border-zinc-800/80" : "border-slate-200"
                      }`}>
                        <p className={`font-bold text-sm font-sans ${
                          isSpeakerA 
                            ? isDark ? "text-emerald-300" : "text-emerald-700" 
                            : isDark ? "text-blue-300" : "text-blue-700"
                        }`}>
                          {msg.translatedText}
                        </p>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => speakText(msg.translatedText, msg.targetLang, true)}
                            className={`p-1.5 rounded transition-colors ${
                              isDark ? "text-zinc-400 hover:text-white hover:bg-zinc-800" : "text-slate-600 hover:text-slate-950 hover:bg-slate-100"
                            }`}
                            title="Ouvir áudio da tradução"
                          >
                            <Volume2 size={15} />
                          </button>
                          <button
                            onClick={() => handleDownloadAudio(msg.translatedText, msg.targetLang, msg.id)}
                            disabled={downloadingAudioId === msg.id}
                            className={`p-1.5 rounded transition-colors ${
                              downloadingAudioId === msg.id
                                ? "text-blue-500 bg-blue-500/20"
                                : isDark 
                                  ? "text-zinc-400 hover:text-blue-400 hover:bg-zinc-800" 
                                  : "text-slate-600 hover:text-blue-700 hover:bg-slate-100"
                            }`}
                            title="Baixar áudio da tradução (.mp3)"
                            id={`download-conv-audio-${msg.id}`}
                          >
                            {downloadingAudioId === msg.id ? (
                              <RefreshCw size={14} className="animate-spin text-blue-500" />
                            ) : (
                              <Download size={14} />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                );
              })
            )}

            {/* Live Streaming Audio Indicator */}
            {convActiveSpeaker && (
              <div className={`p-3 rounded-xl border flex items-center gap-3 animate-pulse ${
                convActiveSpeaker === "A" 
                  ? isDark 
                    ? "bg-emerald-950/30 border-emerald-500/40 text-emerald-400" 
                    : "bg-emerald-50 border-emerald-400 text-emerald-800"
                  : isDark 
                    ? "bg-blue-950/30 border-blue-500/40 text-blue-400" 
                    : "bg-blue-50 border-blue-400 text-blue-800"
              }`}>
                <Mic className="w-5 h-5 animate-bounce" />
                <div className="flex-1 min-w-0">
                  <span className="text-xs font-bold block">
                    Ouvindo Pessoa {convActiveSpeaker} ({convActiveSpeaker === "A" ? sourceLangObj.name : targetLangObj.name})...
                  </span>
                  <p className={`text-xs truncate italic ${isDark ? "text-zinc-300" : "text-slate-700"}`}>
                    {convLiveTranscript || "Fale agora..."}
                  </p>
                </div>
                {convLiveTranscript && (
                  <button
                    onClick={() => commitConversationTurn(convActiveSpeaker, convLiveTranscript)}
                    className="px-3 py-1 bg-emerald-600 text-white font-bold text-xs rounded-lg shadow-sm"
                  >
                    Enviar
                  </button>
                )}
              </div>
            )}

            <div ref={conversationBottomRef} />
          </div>

          {/* Dual Microphone Action Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Person A Mic */}
            <button
              onClick={() => {
                if (convActiveSpeaker === "A" && convLiveTranscript) {
                  commitConversationTurn("A", convLiveTranscript);
                } else {
                  startConversationSpeaker("A");
                }
              }}
              disabled={convActiveSpeaker === "B" || convIsProcessing}
              className={`p-4 rounded-xl border flex items-center justify-center gap-3 transition-all ${
                convActiveSpeaker === "A"
                  ? "bg-red-500/20 border-red-500/50 text-red-500 shadow-[0_0_20px_rgba(239,68,68,0.2)] animate-pulse font-bold"
                  : isDark
                    ? "bg-emerald-600/10 hover:bg-emerald-600/20 border-emerald-500/30 text-emerald-400"
                    : "bg-emerald-50 hover:bg-emerald-100 border-emerald-300 text-emerald-900 shadow-sm"
              }`}
              id="conv-speaker-a-btn"
            >
              <div className={`p-2 rounded-full ${
                isDark ? "bg-emerald-500/20" : "bg-emerald-200"
              }`}>
                {convActiveSpeaker === "A" ? <MicOff size={20} /> : <Mic size={20} />}
              </div>
              <div className="text-left">
                <span className="text-xs font-bold block">
                  {convActiveSpeaker === "A" ? "Finalizar Fala (Pessoa A)" : `Falar em ${sourceLangObj.name} (Pessoa A)`}
                </span>
                <span className={`text-[10px] block ${isDark ? "text-zinc-500" : "text-slate-600"}`}>
                  {sourceLangObj.flag} {sourceLangObj.nativeName}
                </span>
              </div>
            </button>

            {/* Person B Mic */}
            <button
              onClick={() => {
                if (convActiveSpeaker === "B" && convLiveTranscript) {
                  commitConversationTurn("B", convLiveTranscript);
                } else {
                  startConversationSpeaker("B");
                }
              }}
              disabled={convActiveSpeaker === "A" || convIsProcessing}
              className={`p-4 rounded-xl border flex items-center justify-center gap-3 transition-all ${
                convActiveSpeaker === "B"
                  ? "bg-red-500/20 border-red-500/50 text-red-500 shadow-[0_0_20px_rgba(239,68,68,0.2)] animate-pulse font-bold"
                  : isDark
                    ? "bg-blue-600/10 hover:bg-blue-600/20 border-blue-500/30 text-blue-400"
                    : "bg-blue-50 hover:bg-blue-100 border-blue-300 text-blue-900 shadow-sm"
              }`}
              id="conv-speaker-b-btn"
            >
              <div className={`p-2 rounded-full ${
                isDark ? "bg-blue-500/20" : "bg-blue-200"
              }`}>
                {convActiveSpeaker === "B" ? <MicOff size={20} /> : <Mic size={20} />}
              </div>
              <div className="text-left">
                <span className="text-xs font-bold block">
                  {convActiveSpeaker === "B" ? "Finalizar Fala (Pessoa B)" : `Falar em ${targetLangObj.name} (Pessoa B)`}
                </span>
                <span className={`text-[10px] block ${isDark ? "text-zinc-500" : "text-slate-600"}`}>
                  {targetLangObj.flag} {targetLangObj.nativeName}
                </span>
              </div>
            </button>
          </div>
        </main>
      )}

      {/* TAB 3: BATCH DOCUMENT & SUBTITLE TRANSLATOR */}
      {activeTab === "batch" && (
        <main className={`flex flex-col gap-4 flex-1 border rounded-2xl p-4 md:p-6 transition-colors ${
          isDark 
            ? "bg-[#151619]/80 border-zinc-800" 
            : "bg-white border-slate-300 shadow-md"
        }`}>
          <div className={`border-b pb-3 ${isDark ? "border-zinc-800/80" : "border-slate-200"}`}>
            <h2 className={`text-lg font-bold flex items-center gap-2 ${
              isDark ? "text-white" : "text-slate-900"
            }`}>
              <FileCode className="text-purple-600 dark:text-purple-400 w-5 h-5" />
              Tradução e Sublegendagem em Lote de Documentos
            </h2>
            <p className={`text-xs ${isDark ? "text-zinc-400" : "text-slate-600"}`}>
              Traduza arquivos inteiros de legendas (<code className="font-bold text-purple-600 dark:text-purple-300">.srt</code>, <code className="font-bold text-purple-600 dark:text-purple-300">.vtt</code>), markdown (<code className="font-bold text-purple-600 dark:text-purple-300">.md</code>), <code className="font-bold text-purple-600 dark:text-purple-300">.json</code>, <code className="font-bold text-purple-600 dark:text-purple-300">.csv</code> ou texto sem quebrar marcações ou timecodes.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Input Document Section */}
            <div className="flex flex-col gap-3">
              <input
                type="file"
                ref={batchFileInputRef}
                onChange={handleBatchFileSelect}
                accept=".srt,.vtt,.json,.md,.txt,.csv"
                className="hidden"
                id="batch-document-input"
              />

              <div className={`flex items-center justify-between p-3 rounded-xl border ${
                isDark ? "bg-zinc-900/80 border-zinc-800" : "bg-slate-50 border-slate-200"
              }`}>
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="w-4 h-4 text-purple-500 shrink-0" />
                  <span className={`text-xs font-bold truncate ${
                    isDark ? "text-zinc-200" : "text-slate-900"
                  }`}>
                    {batchFile ? batchFile.name : "Nenhum arquivo selecionado"}
                  </span>
                </div>
                <button
                  onClick={() => batchFileInputRef.current?.click()}
                  className={`px-3 py-1.5 border rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all shrink-0 ${
                    isDark
                      ? "bg-purple-600/20 hover:bg-purple-600/30 text-purple-300 border-purple-500/30"
                      : "bg-purple-100 hover:bg-purple-200 text-purple-900 border-purple-300"
                  }`}
                  id="select-batch-file-btn"
                >
                  <Upload size={13} />
                  Selecionar Arquivo
                </button>
              </div>

              {/* Document Preview Box */}
              <div className={`relative min-h-[300px] flex-1 rounded-xl p-4 overflow-y-auto max-h-[380px] border ${
                isDark ? "bg-zinc-950/60 border-zinc-800" : "bg-slate-50 border-slate-200"
              }`}>
                {batchFile ? (
                  <pre className={`text-xs font-mono whitespace-pre-wrap leading-relaxed ${
                    isDark ? "text-zinc-300" : "text-slate-800"
                  }`}>
                    {batchFile.content}
                  </pre>
                ) : (
                  <div className="h-full flex flex-col items-center justify-center text-center p-8 gap-3">
                    <FolderUp className={`w-10 h-10 ${isDark ? "text-zinc-700" : "text-slate-400"}`} />
                    <div>
                      <p className={`text-xs font-bold ${isDark ? "text-zinc-400" : "text-slate-700"}`}>
                        Arraste ou selecione um arquivo para traduzir
                      </p>
                      <p className={`text-[10px] mt-0.5 ${isDark ? "text-zinc-600" : "text-slate-500"}`}>
                        Suporta .srt (legendas com timecodes), .vtt, .json, .md, .csv e .txt
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <button
                onClick={processBatchDocument}
                disabled={!batchFile || isBatchProcessing}
                className="py-3 bg-purple-600 hover:bg-purple-500 disabled:bg-slate-300 dark:disabled:bg-zinc-800 disabled:text-slate-500 dark:disabled:text-zinc-600 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 transition-all shadow-md"
                id="process-batch-btn"
              >
                {isBatchProcessing ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>PROCESSANDO COMPILAÇÃO ({batchProgress}%)...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-purple-200" />
                    <span>TRADUZIR DOCUMENTO COMPLETO ({sourceLangObj.name} → {targetLangObj.name})</span>
                  </>
                )}
              </button>
            </div>

            {/* Output Document Section */}
            <div className="flex flex-col gap-3">
              <div className={`flex items-center justify-between p-3 rounded-xl border ${
                isDark ? "bg-zinc-900/80 border-zinc-800" : "bg-slate-50 border-slate-200"
              }`}>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  <span className={`text-xs font-bold ${
                    isDark ? "text-zinc-200" : "text-slate-900"
                  }`}>Documento Traduzido</span>
                </div>
                {batchTranslatedContent && (
                  <button
                    onClick={downloadTranslatedDocument}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm"
                    id="download-translated-doc-btn"
                  >
                    <Download size={13} />
                    Baixar Arquivo
                  </button>
                )}
              </div>

              {/* Translated Output Box */}
              <div className={`relative min-h-[300px] flex-1 rounded-xl p-4 overflow-y-auto max-h-[380px] border ${
                isDark ? "bg-zinc-950/60 border-zinc-800" : "bg-slate-50 border-slate-200"
              }`}>
                {batchTranslatedContent ? (
                  <pre className={`text-xs font-mono whitespace-pre-wrap leading-relaxed font-semibold ${
                    isDark ? "text-emerald-300" : "text-emerald-800"
                  }`}>
                    {batchTranslatedContent}
                  </pre>
                ) : (
                  <div className="h-full flex flex-col items-center justify-center text-center p-8 gap-2">
                    <FileCheck className={`w-10 h-10 ${isDark ? "text-zinc-800" : "text-slate-400"}`} />
                    <p className={`text-xs ${isDark ? "text-zinc-600" : "text-slate-500"}`}>
                      O resultado compilado da tradução aparecerá aqui.
                    </p>
                  </div>
                )}
              </div>

              {batchTranslatedContent && (
                <div className={`p-3 border rounded-xl flex items-center justify-between text-xs font-bold ${
                  isDark ? "bg-emerald-950/20 border-emerald-500/30 text-emerald-400" : "bg-emerald-50 border-emerald-300 text-emerald-900"
                }`}>
                  <span>Documento processado e verificado com sucesso!</span>
                  <button
                    onClick={downloadTranslatedDocument}
                    className="underline font-bold hover:opacity-80"
                  >
                    Salvar no dispositivo
                  </button>
                </div>
              )}
            </div>
          </div>
        </main>
      )}

      {/* TAB 4: TECHNICAL GLOSSARY & CONTEXT DICTIONARY */}
      {activeTab === "glossary" && (
        <main className={`flex flex-col gap-5 flex-1 border rounded-2xl p-4 md:p-6 transition-colors ${
          isDark 
            ? "bg-[#151619]/80 border-zinc-800" 
            : "bg-white border-slate-300 shadow-md"
        }`}>
          <div className={`flex items-center justify-between flex-wrap gap-3 border-b pb-3 ${
            isDark ? "border-zinc-800/80" : "border-slate-200"
          }`}>
            <div>
              <h2 className={`text-lg font-bold flex items-center gap-2 ${
                isDark ? "text-white" : "text-slate-900"
              }`}>
                <BookOpen className="text-amber-500 w-5 h-5" />
                Auto-Glossário & Dicionário de Terminologia
              </h2>
              <p className={`text-xs ${isDark ? "text-zinc-400" : "text-slate-600"}`}>
                Regras e restrições terminológicas estritas injetadas diretamente no modelo neural Gemini para evitar traduções errôneas de jargões técnicos.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => loadPreset(activeDomain)}
                className={`px-3 py-1.5 border rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
                  isDark
                    ? "bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border-amber-500/30"
                    : "bg-amber-100 hover:bg-amber-200 text-amber-900 border-amber-300"
                }`}
                title="Carregar termos padrão do domínio ativo"
              >
                <RefreshCw size={12} />
                Carregar Preset ({activeDomain})
              </button>
            </div>
          </div>

          {/* Add New Custom Term Form */}
          <form onSubmit={handleAddNewTerm} className={`grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl border ${
            isDark ? "bg-zinc-900/90 border-zinc-800" : "bg-slate-50 border-slate-200"
          }`}>
            <div>
              <label className={`text-[10px] uppercase font-bold block mb-1 ${
                isDark ? "text-zinc-400" : "text-slate-700"
              }`}>Termo de Origem</label>
              <input
                type="text"
                value={newSourceTerm}
                onChange={(e) => setNewSourceTerm(e.target.value)}
                placeholder="Ex: Pull Request, Liability, Posologia"
                className={`w-full border rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-amber-500 font-semibold ${
                  isDark 
                    ? "bg-zinc-950 border-zinc-800 text-white placeholder:text-zinc-600" 
                    : "bg-white border-slate-300 text-slate-900 placeholder:text-slate-400"
                }`}
                id="new-source-term-input"
              />
            </div>
            <div>
              <label className={`text-[10px] uppercase font-bold block mb-1 ${
                isDark ? "text-zinc-400" : "text-slate-700"
              }`}>Tradução Obrigatória</label>
              <input
                type="text"
                value={newTargetTerm}
                onChange={(e) => setNewTargetTerm(e.target.value)}
                placeholder="Ex: Pull Request (PR), Responsabilidade"
                className={`w-full border rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-amber-500 font-semibold ${
                  isDark 
                    ? "bg-zinc-950 border-zinc-800 text-white placeholder:text-zinc-600" 
                    : "bg-white border-slate-300 text-slate-900 placeholder:text-slate-400"
                }`}
                id="new-target-term-input"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                className="w-full py-2 bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs rounded-lg flex items-center justify-center gap-1.5 transition-all shadow-sm"
                id="add-term-btn"
              >
                <Plus size={14} />
                Adicionar ao Glossário
              </button>
            </div>
          </form>

          {/* Terms Table */}
          <div className={`flex-1 rounded-xl overflow-hidden border ${
            isDark ? "bg-zinc-950/60 border-zinc-800" : "bg-white border-slate-300 shadow-sm"
          }`}>
            <div className={`p-3 border-b flex items-center justify-between text-xs font-bold uppercase tracking-wider ${
              isDark ? "bg-zinc-900 border-zinc-800 text-zinc-400" : "bg-slate-100 border-slate-200 text-slate-700"
            }`}>
              <span>Termos Registrados ({terms.length})</span>
              <span className={`text-[10px] ${isDark ? "text-zinc-500" : "text-slate-500"}`}>Status Ativo na IA</span>
            </div>

            <div className={`divide-y max-h-[320px] overflow-y-auto ${
              isDark ? "divide-zinc-800/80" : "divide-slate-200"
            }`}>
              {terms.length === 0 ? (
                <div className={`p-8 text-center text-xs ${isDark ? "text-zinc-600" : "text-slate-500"}`}>
                  Nenhum termo no glossário. Adicione termos acima ou clique em &quot;Carregar Preset&quot;.
                </div>
              ) : (
                terms.map((item) => (
                  <div key={item.id} className={`p-3 flex items-center justify-between gap-4 transition-colors text-xs ${
                    isDark ? "hover:bg-zinc-900/40" : "hover:bg-slate-50"
                  }`}>
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <button
                        onClick={() => toggleTerm(item.id)}
                        className={`w-4 h-4 rounded flex items-center justify-center border transition-all ${
                          item.enabled 
                            ? "bg-amber-500 border-amber-500 text-black" 
                            : isDark 
                              ? "border-zinc-700 bg-transparent text-transparent"
                              : "border-slate-300 bg-transparent text-transparent"
                        }`}
                        title={item.enabled ? "Termo ativo" : "Termo desativado"}
                      >
                        <Check size={12} />
                      </button>
                      <div className="truncate font-semibold">
                        <span className={isDark ? "text-zinc-200" : "text-slate-800"}>&ldquo;{item.sourceTerm}&rdquo;</span>
                        <span className={`mx-2 ${isDark ? "text-zinc-500" : "text-slate-400"}`}>→</span>
                        <span className={isDark ? "text-amber-400 font-bold" : "text-amber-700 font-bold"}>&ldquo;{item.targetTerm}&rdquo;</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className={`text-[9px] px-2 py-0.5 rounded uppercase font-mono font-bold ${
                        isDark ? "bg-zinc-800 text-zinc-400" : "bg-slate-100 text-slate-700 border border-slate-200"
                      }`}>
                        {item.domain}
                      </span>
                      <button
                        onClick={() => deleteTerm(item.id)}
                        className={`p-1 transition-colors ${
                          isDark ? "text-zinc-600 hover:text-red-400" : "text-slate-400 hover:text-red-600"
                        }`}
                        title="Remover termo"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </main>
      )}

      {/* Footer / System Telemetry */}
      <footer className={`border-t pt-3 flex flex-col sm:flex-row justify-between items-center text-[10px] uppercase tracking-wider gap-2 transition-colors ${
        isDark ? "border-zinc-800/80 text-zinc-500" : "border-slate-300 text-slate-600"
      }`}>
        <div className="flex flex-wrap gap-4 font-semibold">
          <span className="flex items-center gap-1.5">
            <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full" /> 
            Motor: Gemini 3.7 Flash
          </span>
          <span className="flex items-center gap-1.5">
            <div className="w-1.5 h-1.5 bg-blue-500 rounded-full" /> 
            Síntese de Voz: Web Speech Synthesis
          </span>
          <span className="flex items-center gap-1.5">
            <div className="w-1.5 h-1.5 bg-amber-500 rounded-full" /> 
            Domínio: {DOMAIN_PRESETS.find(d => d.id === activeDomain)?.label}
          </span>
        </div>
        <div className={`font-bold ${isDark ? "text-zinc-600" : "text-slate-500"}`}>
          VOZLINK • AUTONOMOUS NEURAL TRANSLATION HUB
        </div>
      </footer>
    </div>
  );
}
