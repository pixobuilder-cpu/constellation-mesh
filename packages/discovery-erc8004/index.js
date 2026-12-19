import { createPublicClient, http, parseAbi } from "viem";
import { base } from "viem/chains";

const IDENTITY_ABI = parseAbi([
  "function tokenURI(uint256 agentId) view returns (string)",
  "function ownerOf(uint256 agentId) view returns (address)"
]);

export async function resolveAgentManifest(rpcUrl, registryAddress, agentId) {
  const client = createPublicClient({
    chain: base,
    transport: http(rpcUrl || "https://base.org")
  });

  const uri = await client.readContract({
    address: registryAddress,
    abi: IDENTITY_ABI,
    functionName: "tokenURI",
    args: [BigInt(agentId)]
  });

  const resolvedUrl = uri.startsWith("ipfs://")
    ? uri.replace("ipfs://", "https://ipfs.io/ipfs/")
    : uri;

  const res = await fetch(resolvedUrl);
  if (!res.ok) throw new Error(`Échec lecture agentURI #${agentId}: ${res.status}`);
  return await res.json();
}
