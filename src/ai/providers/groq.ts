import { AIUnavailableError, type AICompletion, type AIProvider, type AIRequest, type AIStreamHandlers } from "./types";

/** Modèle par défaut (surchargé par AI_MODEL). Remplaçant conseillé par Groq de llama-3.3-70b-versatile, retiré de l'offre gratuite. */
export const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";

const GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions";

/**
 * Plafond de la réponse. L'offre gratuite de Groq limite aussi les jetons par minute :
 * prompt (≈ 3 000 à 5 000 jetons) + réponse doivent tenir dedans. 3 000 jetons ≈ 2 000 mots, largement assez.
 */
export const GROQ_MAX_COMPLETION_TOKENS = 3000;

/** Groq n'a pas de recherche web : on l'interdit d'inventer ce qu'il ne peut pas vérifier. */
const NO_WEB_NOTICE =
  "IMPORTANT : tu n'as PAS accès à internet ni à la recherche web. N'invente aucune tendance récente, aucune source, aucun lien, aucun chiffre externe. Pour ce qui change vite (tendances, sons, prix des concurrents), donne les bonnes pratiques durables et dis clairement que c'est à vérifier.";

interface GroqChunk {
  model?: string;
  choices?: { delta?: { content?: string | null }; finish_reason?: string | null }[];
  error?: { message?: string; code?: string };
}

/** Longueur de la fin de `text` qui pourrait être le début de `tag` (balise coupée entre deux morceaux). */
function partialTagSuffix(text: string, tag: string): number {
  for (let k = Math.min(tag.length - 1, text.length); k > 0; k--) if (tag.startsWith(text.slice(-k))) return k;
  return 0;
}

/**
 * Certains modèles « qui réfléchissent » écrivent leur raisonnement entre <think> et </think> dans la réponse.
 * Ce filtre l'enlève au fil du flux (même si une balise est coupée entre deux morceaux).
 */
export function createThinkFilter() {
  const OPEN = "<think>";
  const CLOSE = "</think>";
  let buffer = "";
  let inThink = false;
  return {
    push(chunk: string): string {
      buffer += chunk;
      let out = "";
      for (;;) {
        if (inThink) {
          const end = buffer.indexOf(CLOSE);
          if (end === -1) {
            buffer = buffer.slice(buffer.length - partialTagSuffix(buffer, CLOSE));
            return out;
          }
          buffer = buffer.slice(end + CLOSE.length);
          inThink = false;
        } else {
          const start = buffer.indexOf(OPEN);
          if (start === -1) {
            const keep = partialTagSuffix(buffer, OPEN);
            out += buffer.slice(0, buffer.length - keep);
            buffer = buffer.slice(buffer.length - keep);
            return out;
          }
          out += buffer.slice(0, start);
          buffer = buffer.slice(start + OPEN.length);
          inThink = true;
        }
      }
    },
    flush(): string {
      const rest = inThink ? "" : buffer;
      buffer = "";
      return rest;
    },
  };
}

/** Message d'erreur lisible, sans jamais reprendre la clé ni le contenu envoyé. */
async function httpError(res: Response): Promise<AIUnavailableError> {
  let code = "";
  try {
    const body = (await res.json()) as { error?: { code?: string; type?: string } };
    code = body.error?.code ?? body.error?.type ?? "";
  } catch {
    // Corps illisible : on garde seulement le statut HTTP.
  }
  if (res.status === 401 || res.status === 403) return new AIUnavailableError("Clé Groq refusée (GROQ_API_KEY).");
  if (res.status === 429) return new AIUnavailableError("Limite gratuite Groq atteinte : réessaie dans quelques minutes.");
  if (res.status === 413) return new AIUnavailableError("Demande trop longue pour la limite gratuite Groq.");
  if (code === "model_not_found" || code === "model_decommissioned" || res.status === 404)
    return new AIUnavailableError(`Modèle Groq indisponible (AI_MODEL)${code ? ` : ${code}` : ""}.`);
  return new AIUnavailableError(`Groq a répondu ${res.status}${code ? ` (${code})` : ""}.`);
}

/**
 * Fournisseur Groq (gratuit, API compatible OpenAI), réponse en flux SSE. La clé reste côté serveur.
 * Pas de recherche web : aucune source n'est renvoyée et le modèle est prévenu de ne rien inventer.
 */
export function createGroqProvider(apiKey: string | undefined, model = DEFAULT_GROQ_MODEL, fetchImpl: typeof fetch = fetch): AIProvider {
  async function run(input: AIRequest, handlers: AIStreamHandlers): Promise<AICompletion> {
    if (!apiKey) throw new AIUnavailableError("GROQ_API_KEY manquante.");
    const res = await fetchImpl(GROQ_CHAT_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        messages: [{ role: "system", content: `${input.system}\n\n${NO_WEB_NOTICE}` }, ...input.messages.map((m) => ({ role: m.role, content: m.content }))],
        max_completion_tokens: Math.min(input.maxTokens ?? GROQ_MAX_COMPLETION_TOKENS, GROQ_MAX_COMPLETION_TOKENS),
        temperature: 0.6,
        stream: true,
      }),
      signal: AbortSignal.timeout(120_000),
    });
    if (!res.ok || !res.body) throw await httpError(res);

    const filter = createThinkFilter();
    const decoder = new TextDecoder();
    const reader = res.body.getReader();
    let pending = "";
    let text = "";
    let servedBy = model;
    const emit = (visible: string) => {
      if (!visible) return;
      text += visible;
      handlers.onText?.(visible);
    };
    const handleLine = (line: string): boolean => {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) return false;
      const data = trimmed.slice(5).trim();
      if (data === "[DONE]") return true;
      let chunk: GroqChunk;
      try {
        chunk = JSON.parse(data) as GroqChunk;
      } catch {
        return false; // Ligne incomplète ou de service : ignorée.
      }
      if (chunk.error) throw new AIUnavailableError(`Erreur Groq pendant la réponse${chunk.error.code ? ` (${chunk.error.code})` : ""}.`);
      if (chunk.model) servedBy = chunk.model;
      // Seul `content` est affiché : un éventuel raisonnement séparé (`reasoning`) n'est jamais montré.
      const delta = chunk.choices?.[0]?.delta?.content;
      if (delta) emit(filter.push(delta));
      return false;
    };

    let done = false;
    while (!done) {
      const { value, done: finished } = await reader.read();
      if (finished) break;
      pending += decoder.decode(value, { stream: true });
      const lines = pending.split("\n");
      pending = lines.pop() ?? "";
      for (const line of lines) {
        if (handleLine(line)) {
          done = true;
          break;
        }
      }
    }
    if (!done && pending) handleLine(pending);
    if (done) await reader.cancel().catch(() => undefined);
    emit(filter.flush());

    if (!text.trim()) throw new AIUnavailableError("Réponse vide du modèle.");
    return { text: text.trim(), model: servedBy, provider: "groq" };
  }

  return {
    name: "groq",
    isConfigured: () => Boolean(apiKey),
    complete: (input) => run(input, {}),
    stream: (input, handlers) => run(input, handlers),
  };
}
