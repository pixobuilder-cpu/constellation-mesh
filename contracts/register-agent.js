import { createPublicClient, createWalletClient, http, parseAbi, decodeEventLog } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { base } from 'viem/chains';
import { Uploader } from '@irys/upload';
import { BaseEth } from '@irys/upload-ethereum';

const REGISTRY_ADDRESS = '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432';
const WORKER_HOST = ['constellation-node-dynamiclab', 'dynamiclab', 'workers.dev'].join('.');
const DEFAULT_MANIFEST_URL = `https://${WORKER_HOST}/.well-known/agent.json`;
const IRYS_GATEWAY = ['gateway', 'irys', 'xyz'].join('.');
const BASESCAN_HOST = ['basescan', 'org'].join('.');
const RPC_URL = process.env.BASE_RPC_URL || `https://${['mainnet', 'base', 'org'].join('.')}`;

const REGISTRY_ABI = parseAbi([
  'function register(string agentURI) external returns (uint256 agentId)',
  'event Registered(uint256 indexed agentId, string agentURI, address indexed owner)',
  'event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)'
]);

async function uploadToIrys(manifest, rawPrivateKey) {
  const irysUploader = await Uploader(BaseEth)
    .withWallet(rawPrivateKey)
    .withRpc(RPC_URL);

  const payload = JSON.stringify(manifest, null, 2);
  const tags = [
    { name: 'Content-Type', value: 'application/json' },
    { name: 'App-Name', value: 'DynamicLab-Constellation-Mesh' },
    { name: 'Standard', value: 'ERC-8004' }
  ];

  const receipt = await irysUploader.upload(payload, { tags });
  return `https://${IRYS_GATEWAY}/${receipt.id}`;
}

async function main() {
  const envKey = (process.env.DEPLOYER_PRIVATE_KEY || '').replace(/['"\s)]/g, '');
  const manifestUrl = process.env.AGENT_MANIFEST_URL || DEFAULT_MANIFEST_URL;

  if (!envKey) {
    console.error('❌ Variable requise manquante dans .env : DEPLOYER_PRIVATE_KEY');
    process.exit(1);
  }

  const rawPrivateKey = envKey.startsWith('0x') ? envKey.slice(2) : envKey;
  const hexPrivateKey = `0x${rawPrivateKey}`;

  if (!/^[a-fA-F0-9]{64}$/.test(rawPrivateKey)) {
    console.error(`❌ Clé privée invalide : longueur attendue 64 caractères hexadécimaux (reçu ${rawPrivateKey.length})`);
    process.exit(1);
  }

  console.log(`1. Récupération du manifeste depuis ${manifestUrl}...`);
  const res = await fetch(manifestUrl);
  if (!res.ok) {
    throw new Error(`Impossible de récupérer agent.json (${res.status})`);
  }
  const manifest = await res.json();
  console.log('   ✅ Manifeste chargé :', manifest.name || 'dynamiclab');

  console.log('2. Upload permanent sur Irys (paiement natif Base ETH)...');
  const agentUri = await uploadToIrys(manifest, rawPrivateKey);
  console.log(`   ✅ Stocké sur Irys : ${agentUri}`);

  console.log(`3. Enregistrement on-chain sur Base Mainnet (${REGISTRY_ADDRESS})...`);
  const account = privateKeyToAccount(hexPrivateKey);
  const publicClient = createPublicClient({ chain: base, transport: http(RPC_URL) });
  const walletClient = createWalletClient({ account, chain: base, transport: http(RPC_URL) });

  const { request } = await publicClient.simulateContract({
    address: REGISTRY_ADDRESS,
    abi: REGISTRY_ABI,
    functionName: 'register',
    args: [agentUri],
    account
  });

  const txHash = await walletClient.writeContract(request);
  console.log(`   Transaction envoyée : https://${BASESCAN_HOST}/tx/${txHash}`);

  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
  console.log(`   ✅ Confirmée au bloc #${receipt.blockNumber}`);

  let agentId = null;
  for (const log of receipt.logs) {
    try {
      const parsed = decodeEventLog({
        abi: REGISTRY_ABI,
        data: log.data,
        topics: log.topics
      });
      if (parsed.eventName === 'Registered') {
        agentId = parsed.args.agentId.toString();
        break;
      }
      if (parsed.eventName === 'Transfer' && parsed.args.from === '0x0000000000000000000000000000000000000000') {
        agentId = parsed.args.tokenId.toString();
      }
    } catch {
      // Ignorer les autres événements
    }
  }

  console.log('\n==================================================');
  console.log(`🎉 AGENT ENREGISTRÉ AVEC SUCCÈS`);
  console.log(`   Owner    : ${account.address}`);
  console.log(`   AgentURI : ${agentUri}`);
  console.log(`   AgentID  : ${agentId || 'Vérifier sur Basescan'}`);
  console.log('==================================================');
}

main().catch((err) => {
  console.error('❌ Erreur :', err.message);
  process.exit(1);
});
