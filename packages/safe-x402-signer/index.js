import { wrapFetchWithPaymentFromConfig } from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm";
import { privateKeyToAccount } from "viem/accounts";

export function createX402Client(sessionPrivateKey, maxSpendUsd = "$0.05") {
  if (!sessionPrivateKey) {
    throw new Error("SAFE_SESSION_KEY manquante pour le paiement x402");
  }

  const account = privateKeyToAccount(sessionPrivateKey);

  return wrapFetchWithPaymentFromConfig(fetch, {
    schemes: [
      {
        network: "eip155:8453", // Base Mainnet
        client: new ExactEvmScheme(account)
      }
    ],
    spendControls: {
      maxAmountPerPayment: maxSpendUsd
    }
  });
}
