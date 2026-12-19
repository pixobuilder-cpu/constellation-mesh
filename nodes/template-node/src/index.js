import { Hono } from "hono";
import { paymentMiddleware, x402ResourceServer } from "@x402/hono";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { askConstellationAI } from "@constellation/llm-router";
import { resolveAgentManifest } from "@constellation/discovery-erc8004";
import { NodeMemory } from "./agent-state.js";
import manifest from "../manifest.json" with { type: "json" };

export { NodeMemory };

const app = new Hono();

// 1. Route publique de découverte A2A / ERC-8004
app.get("/.well-known/agent.json", (c) => {
  const origin = new URL(c.req.url).origin;
  return c.json({
    ...manifest,
    name: c.env.NODE_NAME || manifest.name,
    services: [
      {
        name: "A2A",
        endpoint: `${origin}/a2a`,
        version: "0.3.0"
      }
    ],
    payments: {
      x402Support: true,
      network: "eip155:8453",
      payTo: c.env.SAFE_TREASURY_ADDRESS || "0x0000000000000000000000000000000000000000"
    }
  });
});

// 2. Endpoint de santé
app.get("/health", (c) => {
  return c.json({ status: "online", node: c.env.NODE_NAME });
});

// 3. Protection hybride x402 sur /a2a :
// Gratuit pour votre constellation interne (x-constellation-key), payant en USDC sur Base sinon
app.use("/a2a", async (c, next) => {
  const internalKey = c.req.header("x-constellation-key");
  if (c.env.CONSTELLATION_INTERNAL_KEY && internalKey === c.env.CONSTELLATION_INTERNAL_KEY) {
    return next();
  }

  const facilitator = new HTTPFacilitatorClient({
    url: c.env.X402_FACILITATOR_URL || "https://facilitator.payai.network"
  });
  const server = new x402ResourceServer(facilitator).register(
    "eip155:8453",
    new ExactEvmScheme()
  );

  const guard = paymentMiddleware(
    {
      "POST /a2a": {
        accepts: [
          {
            scheme: "exact",
            price: c.env.A2A_PRICE_USD || "$0.005",
            network: "eip155:8453", // Base Mainnet (USDC)
            payTo: c.env.SAFE_TREASURY_ADDRESS
          }
        ],
        description: `Requête IA autonome sur le nœud ${c.env.NODE_NAME || "constellation"}`,
        mimeType: "application/json"
      }
    },
    server
  );

  return guard(c, next);
});

// 4. Traitement A2A (Exécution locale ou délégation ERC-8004)
app.post("/a2a", async (c) => {
  const { prompt, systemPrompt, delegateToAgentId } = await c.req.json();

  if (delegateToAgentId) {
    const peerManifest = await resolveAgentManifest(
      c.env.BASE_RPC_URL,
      c.env.ERC8004_REGISTRY,
      delegateToAgentId
    );
    const a2aService = peerManifest.services?.find((s) => s.name === "A2A");
    if (!a2aService) {
      return c.json({ error: "Service A2A introuvable" }, 404);
    }

    const peerRes = await fetch(a2aService.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(c.env.CONSTELLATION_INTERNAL_KEY
          ? { "x-constellation-key": c.env.CONSTELLATION_INTERNAL_KEY }
          : {})
      },
      body: JSON.stringify({ prompt, systemPrompt })
    });
    return new Response(await peerRes.text(), {
      headers: { "Content-Type": "application/json" }
    });
  }

  const result = await askConstellationAI(c.env, prompt, { systemPrompt });

  const id = c.env.NODE_MEMORY.idFromName(c.env.NODE_NAME);
  const stub = c.env.NODE_MEMORY.get(id);
  await stub.fetch("http://internal/append", {
    method: "POST",
    body: JSON.stringify({ prompt, source: result.source })
  });

  return c.json(result);
});

export default app;
