import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { createPublicClient, createWalletClient, http } from 'viem';
import { base } from 'viem/chains';
import { privateKeyToAccount } from 'viem/accounts';

const raw = process.env.DEPLOYER_PRIVATE_KEY?.replace(/['"\s]/g, '').replace(/^0x/i, '');
if (!raw || !/^[0-9a-fA-F]{64}$/.test(raw)) {
  console.error('❌ DEPLOYER_PRIVATE_KEY invalide ou manquante dans .env');
  process.exit(1);
}

const account = privateKeyToAccount(`0x${raw}`);
const rpcUrl = process.env.BASE_RPC_URL?.replace(/['"\s]/g, '') || 'https://base.org';

const publicClient = createPublicClient({ chain: base, transport: http(rpcUrl) });
const walletClient = createWalletClient({ account, chain: base, transport: http(rpcUrl) });

console.log('🔨 Compilation de DynamicLabWhitelist.sol...');
execSync('rm -rf build && npx --yes solc@0.8.24 --optimize --bin --abi DynamicLabWhitelist.sol -o build', { stdio: 'inherit' });

const files = fs.readdirSync('build');
const abiFile = files.find((f) => f.endsWith('.abi'));
const binFile = files.find((f) => f.endsWith('.bin'));

if (!abiFile || !binFile) {
  console.error('❌ Fichiers compilés introuvables dans build/ :', files);
  process.exit(1);
}

const abi = JSON.parse(fs.readFileSync(path.join('build', abiFile), 'utf8'));
const bytecode = `0x${fs.readFileSync(path.join('build', binFile), 'utf8').trim()}`;

console.log(`🚀 Déploiement sur Base Mainnet depuis ${account.address}...`);
const deployHash = await walletClient.deployContract({
  abi,
  bytecode,
  args: [account.address],
});

console.log(`⏳ Transaction envoyée : ${deployHash}`);
const receipt = await publicClient.waitForTransactionReceipt({ hash: deployHash });
const whitelistAddress = receipt.contractAddress;
console.log(`✅ DynamicLabWhitelist déployé à l'adresse : ${whitelistAddress}`);

const initialAddresses = [
  '0xEddDFd45D883a216C98C0Ca3f4663db3033dd306',
  '0xb98566Fd67F42a65A4926404368f6cD859A41EE4',
  '0x1c160370413eA6EE955E744961da9C0dc1Ed23c9',
  '0x8004A169FB4a3325136EB29fA0ceB6D2e539a432',
];

const initialLabels = [
  'DynamicLab Safe Multisig Treasury',
  'DynamicLab Primary Guardian',
  'DynamicLabFactoryV3 Production',
  'ERC-8004 Official Registry Base',
];

console.log('🛡️ Inscription du lot initial dans la Whitelist...');
const batchHash = await walletClient.writeContract({
  address: whitelistAddress,
  abi,
  functionName: 'addBatch',
  args: [initialAddresses, initialLabels],
});
await publicClient.waitForTransactionReceipt({ hash: batchHash });
console.log(`✅ Lot initial enregistré ! Tx : ${batchHash}`);
console.log(`\n👉 Adresse du contrat à copier : ${whitelistAddress}`);
