import { createX402Client } from "@constellation/safe-x402-signer";

export async function askConstellationAI(env, prompt, options = {}) {
  const payload = {
    systemInstruction: options.systemPrompt
      ? { parts: [{ text: options.systemPrompt }] }
      : undefined,
    contents: [{ parts: [{ text: prompt }] }]
  };

  if (env.CF_AI_GATEWAY_URL) {
    const gwRes = await fetch(env.CF_AI_GATEWAY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(env.CF_AIG_TOKEN ? { "cf-aig-authorization": `Bearer ${env.CF_AIG_TOKEN}` } : {})
      },
      body: JSON.stringify(payload)
    });

    const rawText = await gwRes.text();

    if (gwRes.ok) {
      try {
        return { source: "gemini-gateway", data: JSON.parse(rawText) };
      } catch {
        throw new Error(`Réponse non-JSON reçue de l'URL IA : ${rawText.slice(0, 120)}`);
      }
    }

    if (gwRes.status !== 429) {
      throw new Error(`Erreur AI Gateway (${gwRes.status}): ${rawText.slice(0, 200)}`);
    }
  }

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

  throw new Error("Quota Gemini dépassé et fallback x402 désactivé.");
}
