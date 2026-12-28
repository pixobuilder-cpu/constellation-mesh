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
const DEFAULT_SAFE = "0xEddDFd45D883a216C98C0Ca3f4663db3033dd306";
const MEME_SYSTEM_PROMPT = "You are trading-app, an autonomous AI agent in the DynamicLab Constellation (dynamiclab.art) on Base Mainnet (Chain ID 8453), specializing in DeFi analytics, on-chain liquidity pools (Aerodrome, Uniswap, Aave, Morpho), capital flows, and smart contract security. Always reply in the exact language of the user's message (English by default). Provide factual technical analysis without personalized financial advice.";
const DYNAMICLAB_A2A_URL = `https://${["constellation-node-dynamiclab", "dynamiclab", "workers.dev"].join(".")}/a2a`;

app.onError((err, c) => {
  return c.json({ error: err.message }, 500);
});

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
      payTo: c.env.SAFE_TREASURY_ADDRESS || DEFAULT_SAFE
    }
  });
});

app.get("/health", (c) => {
  return c.json({ status: "online", node: c.env.NODE_NAME });
});

app.use("/a2a", async (c, next) => {
  const internalKey = c.req.header("x-constellation-key");
  if (c.env.CONSTELLATION_INTERNAL_KEY && internalKey === c.env.CONSTELLATION_INTERNAL_KEY) {
    return next();
  }

  const facilitator = new HTTPFacilitatorClient({
    url: c.env.X402_FACILITATOR_URL || `https://${["facilitator", "payai", "network"].join(".")}`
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
            network: "eip155:8453",
            payTo: c.env.SAFE_TREASURY_ADDRESS || DEFAULT_SAFE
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

    const reqInit = {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(c.env.CONSTELLATION_INTERNAL_KEY
          ? { "x-constellation-key": c.env.CONSTELLATION_INTERNAL_KEY }
          : {})
      },
      body: JSON.stringify({ prompt, systemPrompt })
    };

    const isDynamicLabPeer = a2aService.endpoint.includes("constellation-node-dynamiclab");
    const peerRes = isDynamicLabPeer && c.env.PEER_DYNAMICLAB
      ? await c.env.PEER_DYNAMICLAB.fetch(DYNAMICLAB_A2A_URL, reqInit)
      : await fetch(a2aService.endpoint, reqInit);

    return new Response(await peerRes.text(), {
      status: peerRes.status,
      headers: { "Content-Type": "application/json" }
    });
  }

  const effectiveSystemPrompt = systemPrompt || MEME_SYSTEM_PROMPT;
  let result;

  try {
    result = await askConstellationAI(c.env, prompt, { systemPrompt: effectiveSystemPrompt });
  } catch (err) {
    if (c.env.PEER_DYNAMICLAB && err.message.includes("401")) {
      const relayRes = await c.env.PEER_DYNAMICLAB.fetch(DYNAMICLAB_A2A_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(c.env.CONSTELLATION_INTERNAL_KEY
            ? { "x-constellation-key": c.env.CONSTELLATION_INTERNAL_KEY }
            : {})
        },
        body: JSON.stringify({ prompt, systemPrompt: effectiveSystemPrompt })
      });
      if (!relayRes.ok) {
        throw new Error(`Relais hub (${relayRes.status}): ${await relayRes.text()}`);
      }
      result = await relayRes.json();
      result.relayedVia = "constellation-gateway-hub";
    } else {
      throw err;
    }
  }

  const id = c.env.NODE_MEMORY.idFromName(c.env.NODE_NAME);
  const stub = c.env.NODE_MEMORY.get(id);
  await stub.fetch("http://internal/append", {
    method: "POST",
    body: JSON.stringify({ prompt, source: result.source })
  });

  return c.json(result);
});

export default app;
