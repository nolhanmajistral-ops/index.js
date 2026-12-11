import { describe, expect, it } from "vitest";
import { createGroqProvider, createThinkFilter, GROQ_MAX_COMPLETION_TOKENS } from "@/ai/providers/groq";
import { AIUnavailableError } from "@/ai/providers/types";
import { envSchema } from "@/lib/env";

/** Réponse SSE factice, découpée en morceaux arbitraires (comme sur le réseau). */
function sseResponse(events: unknown[], cut = 7): Response {
  const raw = events.map((e) => `data: ${typeof e === "string" ? e : JSON.stringify(e)}\n\n`).join("");
  const bytes = new TextEncoder().encode(raw);
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let i = 0; i < bytes.length; i += cut) controller.enqueue(bytes.slice(i, i + cut));
      controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

const delta = (content: string, model = "llama-3.3-70b-versatile") => ({ model, choices: [{ delta: { content } }] });

describe("fournisseur Groq", () => {
  it("lit le flux SSE, affiche le texte au fil de l'eau et envoie la bonne requête", async () => {
    let sent: { url: string; init: RequestInit } | null = null;
    const fake = (async (url: string, init: RequestInit) => {
      sent = { url, init };
      return sseResponse([delta("Remplis "), delta("jeudi."), "[DONE]"]);
    }) as unknown as typeof fetch;
    const provider = createGroqProvider("gsk_test", "llama-3.3-70b-versatile", fake);
    const parts: string[] = [];
    const out = await provider.stream!({ system: "SYS", messages: [{ role: "user", content: "Q" }], maxTokens: 16000, webSearch: true }, { onText: (d) => parts.push(d) });
    expect(out).toEqual({ text: "Remplis jeudi.", model: "llama-3.3-70b-versatile", provider: "groq" });
    expect(parts.join("")).toBe("Remplis jeudi.");
    expect(sent!.url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect((sent!.init.headers as Record<string, string>).Authorization).toBe("Bearer gsk_test");
    const body = JSON.parse(sent!.init.body as string);
    expect(body.stream).toBe(true);
    expect(body.max_completion_tokens).toBe(GROQ_MAX_COMPLETION_TOKENS);
    expect(body.messages[0].role).toBe("system");
    expect(body.messages[0].content).toContain("PAS accès à internet");
    expect(body.messages[1]).toEqual({ role: "user", content: "Q" });
    expect(body).not.toHaveProperty("tools");
  });

  it("n'affiche jamais le raisonnement <think>, même coupé entre deux morceaux", async () => {
    const fake = (async () => sseResponse([delta("<thi"), delta("nk>je réfléchis</th"), delta("ink>Réponse"), delta(" finale"), "[DONE]"], 3)) as unknown as typeof fetch;
    const out = await createGroqProvider("k", "m", fake).complete({ system: "s", messages: [{ role: "user", content: "q" }] });
    expect(out.text).toBe("Réponse finale");
  });

  it("sans clé : non configuré et aucune requête", async () => {
    const provider = createGroqProvider(undefined, "m", (async () => { throw new Error("ne doit pas être appelé"); }) as unknown as typeof fetch);
    expect(provider.isConfigured()).toBe(false);
    await expect(provider.complete({ system: "s", messages: [] })).rejects.toBeInstanceOf(AIUnavailableError);
  });

  it("limite atteinte (429) et modèle retiré : erreur claire, sans la clé", async () => {
    const limited = (async () => new Response(JSON.stringify({ error: { code: "rate_limit_exceeded" } }), { status: 429 })) as unknown as typeof fetch;
    await expect(createGroqProvider("gsk_secret", "m", limited).complete({ system: "s", messages: [] })).rejects.toThrow(/Limite gratuite Groq/);
    const gone = (async () => new Response(JSON.stringify({ error: { code: "model_decommissioned" } }), { status: 400 })) as unknown as typeof fetch;
    const err = await createGroqProvider("gsk_secret", "m", gone).complete({ system: "s", messages: [] }).catch((e: Error) => e);
    expect(err).toBeInstanceOf(AIUnavailableError);
    expect((err as Error).message).toMatch(/Modèle Groq indisponible/);
    expect((err as Error).message).not.toContain("gsk_secret");
  });

  it("gpt-oss : le raisonnement envoyé à part (champ reasoning) n'est jamais affiché", async () => {
    const fake = (async () =>
      sseResponse([
        { model: "openai/gpt-oss-120b", choices: [{ delta: { reasoning: "Je calcule le panier moyen…" } }] },
        { model: "openai/gpt-oss-120b", choices: [{ delta: { content: "Publie ta transformation ce soir." } }] },
        "[DONE]",
      ])) as unknown as typeof fetch;
    const out = await createGroqProvider("k", "openai/gpt-oss-120b", fake).complete({ system: "s", messages: [{ role: "user", content: "q" }] });
    expect(out).toEqual({ text: "Publie ta transformation ce soir.", model: "openai/gpt-oss-120b", provider: "groq" });
  });

  it("filtre <think> : texte normal intact", () => {
    const f = createThinkFilter();
    expect(f.push("Prix : 40 CHF <") + f.push("b>ok") + f.flush()).toBe("Prix : 40 CHF <b>ok");
  });

  it("AI_PROVIDER accepte groq et GROQ_API_KEY", () => {
    const base = { DATABASE_URL: "postgresql://x", AUTH_SECRET: "a".repeat(32), ENCRYPTION_KEY: Buffer.alloc(32).toString("base64") };
    const env = envSchema.parse({ ...base, AI_PROVIDER: "groq", GROQ_API_KEY: "gsk_x" });
    expect(env.AI_PROVIDER).toBe("groq");
    expect(env.GROQ_API_KEY).toBe("gsk_x");
    expect(envSchema.parse({ ...base, GROQ_API_KEY: "" }).GROQ_API_KEY).toBeUndefined();
  });
});
