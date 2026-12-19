import { createX402Client } from "@constellation/safe-x402-signer";

export async function askConstellationAI(env, prompt, options = {}) {
  const geminiBody = {
    systemInstruction: options.systemPrompt
      ? { parts: [{ text: options.systemPrompt }] }
      : undefined,
    contents: [{ parts: [{ text: prompt }] }]
  };

  // Mode 1 : Pool de clés Gemini (x1..x4) via Cloudflare AI Gateway (Universal Endpoint)
  if (env.CF_ACCOUNT_ID && env.CF_GATEWAY_NAME) {
    const gwHost = ["gateway", "ai", "cloudflare", "com"].join(".");
    const gwUrl = `https://${gwHost}/v1/${env.CF_ACCOUNT_ID}/${env.CF_GATEWAY_NAME}`;
    const keys = [env.GEMINI_KEY_1, env.GEMINI_KEY_2, env.GEMINI_KEY_3, env.GEMINI_KEY_4].filter(Boolean);
    const model = options.model || "gemini-3.5-flash-lite";

    const cascadeSteps = keys.length > 0
      ? keys.map((key) => ({
          provider: "google-ai-studio",
          endpoint: `v1beta/models/${model}:generateContent?key=${key}`,
          headers: { "Content-Type": "application/json" },
          query: geminiBody
        }))
      : [
          {
            provider: "google-ai-studio",
            endpoint: `v1beta/models/${model}:generateContent`,
            headers: { "Content-Type": "application/json" },
            query: geminiBody
          }
        ];

    const gwRes = await fetch(gwUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(env.CF_AIG_TOKEN ? { "cf-aig-authorization": `Bearer ${env.CF_AIG_TOKEN}` } : {})
      },
      body: JSON.stringify(cascadeSteps)
    });

    const rawText = await gwRes.text();

    if (gwRes.ok) {
      try {
        return { source: "gemini-gateway-pool", data: JSON.parse(rawText) };
      } catch {
        throw new Error(`Réponse non-JSON de AI Gateway : ${rawText.slice(0, 120)}`);
      }
    }

    if (gwRes.status !== 429) {
      throw new Error(`Erreur AI Gateway (${gwRes.status}): ${rawText.slice(0, 200)}`);
    }
  }

  // Mode 2 : Fallback URL directe (si configurée à la place du pool)
  if (env.CF_AI_GATEWAY_URL) {
    const directRes = await fetch(env.CF_AI_GATEWAY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(geminiBody)
    });

    if (directRes.ok) {
      return { source: "gemini-direct", data: await directRes.json() };
    }
    if (directRes.status !== 429) {
      throw new Error(`Erreur Gemini Direct (${directRes.status}): ${await directRes.text()}`);
    }
  }

  // Mode 3 : Débordement décentralisé via x402 (USDC sur Base) si toutes les clés sont saturées (429)
  if (env.ENABLE_X402_FALLBACK === "true" && env.X402_LLM_ENDPOINT) {
    const fetchWithPayment = createX402Client(
      env.SAFE_SESSION_KEY,
      options.maxSpendUsd || env.MAX_X402_USD || "$0.02"
    );

    const paidRes = await fetchWithPayment(env.X402_LLM_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: options.fallbackModel || "google/gemini-3.5-flash-lite",
        messages: [
          ...(options.systemPrompt ? [{ role: "system", content: options.systemPrompt }] : []),
          { role: "user", content: prompt }
        ]
      })
    });

    if (!paidRes.ok) {
      throw new Error(`Erreur Fallback x402 (${paidRes.status}): ${await paidRes.text()}`);
    }

    return { source: "x402-usdc", data: await paidRes.json() };
  }

  throw new Error("Quotas Gemini x1..x4 épuisés et fallback x402 désactivé.");
}
