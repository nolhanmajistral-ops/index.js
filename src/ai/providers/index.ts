import { getEnv } from "@/lib/env";
import { createAnthropicProvider, DEFAULT_ANTHROPIC_MODEL } from "./anthropic";
import { createGroqProvider, DEFAULT_GROQ_MODEL } from "./groq";
import { noneProvider } from "./none";
import type { AIProvider } from "./types";

export * from "./types";

let override: AIProvider | null = null;
/** Tests uniquement : injecter un fournisseur factice. */
export function setAIProviderForTests(p: AIProvider | null) {
  override = p;
}

export function getAIProvider(): AIProvider {
  if (override) return override;
  const env = getEnv();
  if (env.AI_PROVIDER === "anthropic") return createAnthropicProvider(env.ANTHROPIC_API_KEY, env.AI_MODEL ?? DEFAULT_ANTHROPIC_MODEL);
  if (env.AI_PROVIDER === "groq") return createGroqProvider(env.GROQ_API_KEY, env.AI_MODEL ?? DEFAULT_GROQ_MODEL);
  return noneProvider;
}

const PROVIDER_LABEL: Record<string, string> = { anthropic: "Claude (Anthropic)", groq: "Groq" };

/**
 * État RÉEL de l'IA, pour les badges : fournisseur effectivement configuré, modèle, recherche web.
 * Groq ne fait pas de recherche web ; Claude seulement si AI_WEB_SEARCH est activé.
 */
export function aiStatus() {
  const p = getAIProvider();
  const env = getEnv();
  const configured = p.isConfigured();
  const name = PROVIDER_LABEL[p.name] ?? p.name;
  const model = p.name === "anthropic" ? env.AI_MODEL ?? DEFAULT_ANTHROPIC_MODEL : p.name === "groq" ? env.AI_MODEL ?? DEFAULT_GROQ_MODEL : null;
  const webSearch = configured && p.name === "anthropic" && env.AI_WEB_SEARCH;
  const label = configured
    ? `IA : ${name}${model ? ` · ${model}` : ""} · ${webSearch ? "avec recherche web" : "sans recherche web"}`
    : p.name === "anthropic" || p.name === "groq"
      ? `Mode sans IA (clé ${name} manquante)`
      : "Mode sans IA (aucun fournisseur configuré)";
  return { provider: p.name, providerLabel: name, configured, model, webSearch, label };
}
