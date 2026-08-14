import { useSyncExternalStore, useCallback } from "react";

export interface GlossaryTerm {
  id: string;
  sourceTerm: string;
  targetTerm: string;
  domain: string;
  enabled: boolean;
}

export interface DomainPreset {
  id: string;
  label: string;
  description: string;
  defaultTerms: Array<{ source: string; target: string }>;
}

export const DOMAIN_PRESETS: DomainPreset[] = [
  {
    id: "tech",
    label: "Engenharia de Software & IA",
    description: "Mantém termos canônicos de arquitetura, DevOps e terminologia de código.",
    defaultTerms: [
      { source: "deploy", target: "deploy / implantação" },
      { source: "pipeline", target: "pipeline" },
      { source: "endpoint", target: "endpoint" },
      { source: "framework", target: "framework" },
      { source: "commit", target: "commit" },
      { source: "pull request", target: "pull request (PR)" },
      { source: "backend", target: "backend" },
      { source: "frontend", target: "frontend" },
      { source: "runtime", target: "runtime" },
      { source: "prompt", target: "prompt" }
    ]
  },
  {
    id: "business",
    label: "Finanças & Negócios",
    description: "Vocabulário de métricas executivas, investimentos e governança.",
    defaultTerms: [
      { source: "EBITDA", target: "EBITDA" },
      { source: "stakeholder", target: "parte interessada / stakeholder" },
      { source: "valuation", target: "avaliação de mercado (valuation)" },
      { source: "ROI", target: "retorno sobre investimento (ROI)" },
      { source: "compliance", target: "conformidade (compliance)" },
      { source: "due diligence", target: "diligência prévia (due diligence)" },
      { source: "cash flow", target: "fluxo de caixa" }
    ]
  },
  {
    id: "legal",
    label: "Jurídico & Contratos",
    description: "Precisão terminológica para cláusulas, termos de serviço e conformidade.",
    defaultTerms: [
      { source: "liability", target: "responsabilidade jurídica" },
      { source: "indemnification", target: "indenização" },
      { source: "termination clause", target: "cláusula rescisória" },
      { source: "non-disclosure agreement", target: "acordo de confidencialidade (NDA)" },
      { source: "jurisdiction", target: "foro / jurisdição competente" }
    ]
  },
  {
    id: "medical",
    label: "Saúde & Farmacologia",
    description: "Termos clínicos, anatomia e especificações médicas precisas.",
    defaultTerms: [
      { source: "dosage", target: "posologia / dosagem" },
      { source: "clinical trial", target: "ensaio clínico" },
      { source: "anamnesis", target: "anamnese" },
      { source: "adverse effect", target: "efeito adverso" },
      { source: "outpatient", target: "paciente ambulatorial" }
    ]
  },
  {
    id: "general",
    label: "Geral / Conversacional",
    description: "Fluência natural e cotidiana sem restrições estritas de domínio.",
    defaultTerms: []
  }
];

const STORAGE_KEY = "vozlink_glossary_v1";
const DOMAIN_STORAGE_KEY = "vozlink_active_domain";

let cachedTerms: GlossaryTerm[] | null = null;
let cachedDomain: string | null = null;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) {
    listener();
  }
}

function getInitialTerms(): GlossaryTerm[] {
  // Populate with initial tech preset terms
  return DOMAIN_PRESETS[0].defaultTerms.map((t, idx) => ({
    id: `preset-tech-${idx}`,
    sourceTerm: t.source,
    targetTerm: t.target,
    domain: "tech",
    enabled: true
  }));
}

function getStoredSnapshot(): GlossaryTerm[] {
  if (typeof window === "undefined") return [];
  if (cachedTerms !== null) return cachedTerms;

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    cachedTerms = raw ? JSON.parse(raw) : getInitialTerms();
  } catch {
    cachedTerms = getInitialTerms();
  }

  return cachedTerms || [];
}

const emptyTerms: GlossaryTerm[] = [];
function getServerSnapshot(): GlossaryTerm[] {
  return emptyTerms;
}

function subscribe(callback: () => void) {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}

export function useGlossaryStore() {
  const terms = useSyncExternalStore(subscribe, getStoredSnapshot, getServerSnapshot);

  const updateTerms = useCallback((updater: (prev: GlossaryTerm[]) => GlossaryTerm[]) => {
    const prev = getStoredSnapshot();
    const next = updater(prev);
    cachedTerms = next;
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch (err) {
        console.error("Failed to save glossary:", err);
      }
    }
    notify();
  }, []);

  const addTerm = useCallback((sourceTerm: string, targetTerm: string, domain: string = "custom") => {
    if (!sourceTerm.trim() || !targetTerm.trim()) return;
    updateTerms(prev => [
      {
        id: crypto.randomUUID(),
        sourceTerm: sourceTerm.trim(),
        targetTerm: targetTerm.trim(),
        domain,
        enabled: true
      },
      ...prev
    ]);
  }, [updateTerms]);

  const toggleTerm = useCallback((id: string) => {
    updateTerms(prev => prev.map(t => t.id === id ? { ...t, enabled: !t.enabled } : t));
  }, [updateTerms]);

  const deleteTerm = useCallback((id: string) => {
    updateTerms(prev => prev.filter(t => t.id !== id));
  }, [updateTerms]);

  const loadPreset = useCallback((presetId: string) => {
    const preset = DOMAIN_PRESETS.find(p => p.id === presetId);
    if (!preset || preset.defaultTerms.length === 0) return;

    updateTerms(prev => {
      const existingSources = new Set(prev.map(t => t.sourceTerm.toLowerCase()));
      const newTerms: GlossaryTerm[] = preset.defaultTerms
        .filter(t => !existingSources.has(t.source.toLowerCase()))
        .map((t, idx) => ({
          id: `preset-${presetId}-${Date.now()}-${idx}`,
          sourceTerm: t.source,
          targetTerm: t.target,
          domain: presetId,
          enabled: true
        }));
      return [...newTerms, ...prev];
    });
  }, [updateTerms]);

  const getActiveDictionary = useCallback((): Record<string, string> => {
    const current = getStoredSnapshot();
    const dict: Record<string, string> = {};
    for (const item of current) {
      if (item.enabled) {
        dict[item.sourceTerm] = item.targetTerm;
      }
    }
    return dict;
  }, []);

  return {
    terms,
    addTerm,
    toggleTerm,
    deleteTerm,
    loadPreset,
    updateTerms,
    getActiveDictionary
  };
}
