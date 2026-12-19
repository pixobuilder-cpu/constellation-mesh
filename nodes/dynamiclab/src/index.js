import { askConstellationAI } from "@constellation/llm-router";
import { resolveAgentManifest } from "@constellation/discovery-erc8004";
import { NodeMemory } from "./agent-state.js";

export { NodeMemory };

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Endpoint de santé & identité du nœud
    if (url.pathname === "/health") {
      return Response.json({ status: "online", node: env.NODE_NAME });
    }

    // Endpoint principal A2A (Agent-to-Agent)
    if (url.pathname === "/a2a" && request.method === "POST") {
      const { prompt, systemPrompt, delegateToAgentId } = await request.json();

      // Délégation décentralisée vers un autre agent via ERC-8004
      if (delegateToAgentId) {
        const manifest = await resolveAgentManifest(
          env.BASE_RPC_URL,
          env.ERC8004_REGISTRY,
          delegateToAgentId
        );
        const a2aService = manifest.services?.find((s) => s.name === "A2A");
        if (!a2aService) {
          return Response.json({ error: "Service A2A introuvable" }, { status: 404 });
        }

        const peerRes = await fetch(a2aService.endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt, systemPrompt })
        });
        return new Response(await peerRes.text(), {
          headers: { "Content-Type": "application/json" }
        });
      }

      // Exécution locale avec cascade Gemini -> x402
      const result = await askConstellationAI(env, prompt, { systemPrompt });

      // Sauvegarde dans la mémoire locale (Durable Object)
      const id = env.NODE_MEMORY.idFromName(env.NODE_NAME);
      const stub = env.NODE_MEMORY.get(id);
      await stub.fetch("http://internal/append", {
        method: "POST",
        body: JSON.stringify({ prompt, source: result.source })
      });

      return Response.json(result);
    }

    return new Response("Constellation Node Ready", { status: 200 });
  }
};
