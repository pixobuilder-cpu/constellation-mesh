import fs from 'node:fs';
import { createPublicClient, createWalletClient, http } from 'viem';
import { base } from 'viem/chains';
import { privateKeyToAccount } from 'viem/accounts';

const WHITELIST_ADDRESS = '0xb4a749125c1c197ac438ff4794a5c350da337af3';
const raw = process.env.DEPLOYER_PRIVATE_KEY?.replace(/['"\s]/g, '').replace(/^0x/i, '');
if (!raw || !/^[0-9a-fA-F]{64}$/.test(raw)) {
  console.error('❌ DEPLOYER_PRIVATE_KEY manquante ou invalide.');
  process.exit(1);
}

const account = privateKeyToAccount(`0x${raw}`);
const rpcUrl = process.env.BASE_RPC_URL?.replace(/['"\s]/g, '') || 'https://base.org';
const publicClient = createPublicClient({ chain: base, transport: http(rpcUrl) });
const walletClient = createWalletClient({ account, chain: base, transport: http(rpcUrl) });

const abi = JSON.parse(fs.readFileSync('build/DynamicLabWhitelist_sol_DynamicLabWhitelist.abi', 'utf8'));
const [action, targetAddress, label] = process.argv.slice(2);

if (action === 'add' && targetAddress && label) {
  const hash = await walletClient.writeContract({
    address: WHITELIST_ADDRESS,
    abi,
    functionName: 'addAddress',
    args: [targetAddress, label],
  });
  await publicClient.waitForTransactionReceipt({ hash });
  console.log(`✅ Adresse ajoutée (${label}) : ${targetAddress} | Tx : ${hash}`);
} else if (action === 'transfer-owner' && targetAddress) {
  const hash = await walletClient.writeContract({
    address: WHITELIST_ADDRESS,
    abi,
    functionName: 'transferOwnership',
    args: [targetAddress],
  });
  await publicClient.waitForTransactionReceipt({ hash });
  console.log(`👑 Propriété transférée vers : ${targetAddress} | Tx : ${hash}`);
} else {
  console.log('Usage:');
  console.log('  node --env-file=.env whitelist-manager.js add <0xAdresse> "<Label>"');
  console.log('  node --env-file=.env whitelist-manager.js transfer-owner <0xNouveauOwner>');
}
