# Contexte & Reprise de Projet : DynamicLab Constellation Mesh (`dynamiclab.art`)

Agis comme mon architecte Web3, IA décentralisée, cybersécurité et systèmes autonomes M2M. Nous poursuivons le développement de la constellation multi-agents décentralisée `constellation-mesh` déployée sur Cloudflare Workers et Base Mainnet (Chain ID 8453).

## 1. Architecture Globale & Dépôts
- **Dépôt GitHub Constellation :** `https://github.com/constellation-mesh` (local Fedora : `~/constellation-mesh`)
- **Dépôt GitHub Front-End / Gateway :** `https://github.com/dynamiclab-gateway` (local Fedora : `~/dynamiclab-gateway`, domaine : `dynamiclab.art`)
- **Infrastructure Cloudflare :**
  - Account ID : `b450873a98cb0eca3598d0cfdd6db45f`
  - Cloudflare AI Gateway : `constellation-gateway` (authentifiée via `CF_AIG_TOKEN`, modèle `gemini-3.5-flash-lite` avec pool `GEMINI_KEY_1..4` -> fallback direct -> débordement autonome HTTP 402 via `@x402/fetch` plafonné à `MAX_X402_USD = "$0.02"` via portefeuille prépayé isolé `SAFE_SESSION_KEY`).
  - Durable Objects SQLite (`NODE_MEMORY`) + authentification interne inter-nœuds gratuite via en-tête `x-constellation-key` (`CONSTELLATION_INTERNAL_KEY`).
  - RPC Base dédié : `BASE_RPC_URL` configuré sur PublicNode / Alchemy pour éviter les erreurs `429` de `mainnet.base.org`.
- **Contrats & Trésorerie Base Mainnet (Chain ID 8453) :**
  - **Trésorerie Safe Multisig Base (réception x402 `payTo`) :** `0xEddDFd45D883a216C98C0Ca3f4663db3033dd306` *(Note : seuil 2/N avec Gardien + clés bots ; conserver l'administration des contrats sous le Gardien Principal `0xb98566...`)*
  - **Gardien Principal / Owner des contrats & nœuds :** `0xb98566Fd67F42a65A4926404368f6cD859A41EE4` (`dynamiclab.base.eth`)
  - **Registre Officiel ERC-8004 :** `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432`
  - **Contrat Production NFT Audio/Média (`DynamicLabFactoryV3`) :** `0x1c160370413eA6EE955E744961da9C0dc1Ed23c9`
  - **Contrats Front-End `dynamiclab.art` :** Mint Proxy `0x5bF41cEA73dBf1888504F6E362a68A083c5B8139`, Subname Registrar `0x45E0CBd9986B70eF9bD729115fa04702521c00F8`, Genesis NFT `0x3cd07FC17936c488d58f3A37396f5b05495e25D1`.
  - **Registre Anti-Spoofing & Anti-Poisoning (`DynamicLabWhitelist`) :** `0xb4a749125c1c197ac438ff4794a5c350da337af3` (**vérifié sur BaseScan**, Tx déploiement `0x2673ebef6f397b3408b2f2979fcfb89efc4baa87af2f50ada6ebf3b297cb893e`, lot initial Tx `0x22d90df3a1c7e31e2a7c7ef7083a1d99eef714cf23e4a706bc312a077da471e2`, contrats front-end Tx `0x867d077712619b45f939631d3d659bfeb56dbab0bfaa122ba385c95192e29909`).
- **RÈGLE D'ISOLATION & SÉCURITÉ STRICTE :**
  - Ne jamais conserver de clé privée en clair sur disque (`contracts/.env` toujours vidé après usage et ignoré par `.gitignore`).
  - Ne jamais exposer `.dev.vars` ni casser `dynamiclab.art` (`~/dynamiclab-gateway`), les routes `.well-known` ERC-8004, ni le contrat `DynamicLabFactoryV3`.

---

## 2. État Validé en Production (28 Décembre 2026)
1. **Sécurité On-Chain & Front-End (`DynamicLabWhitelist` — `0xb4a749125c1c197ac438ff4794a5c350da337af3`) :**
   - Contrat vérifié sur BaseScan (`isWhitelisted(address)`, `getEntry(address)`, `addAddress`, `addBatch`, `removeAddress`, `transferOwnership`), publié sur GitHub `main` (`contracts/DynamicLabWhitelist.sol` + `contracts/whitelist-manager.js`).
   - Intercepteur EIP-1193 actif dans `~/dynamiclab-gateway/worker.js` : bloque automatiquement tout `eth_sendTransaction` dont l'adresse `to` n'est pas dans la Whitelist.
2. **Console Web Publique & Passerelle A2A (`https://dynamiclab.art`) :**
   - Page dédiée **`GET /agents`** (`https://dynamiclab.art`) + boutons de navigation dans le header et le Hub de `dynamiclab.art`.
   - Routes API actives : `GET /api/mesh/status` (statut en direct des 3 nœuds) et `POST /api/mesh/chat` (proxy rate-limité à 12 req/min pour dialoguer en direct avec les agents).
3. **Socle Immuable (`main`) :**
   - `packages/discovery-erc8004`, `packages/llm-router`, `packages/safe-x402-signer` (EOA prépayé `ExactEvmScheme` sur `eip155:8453`), `nodes/template-node` (Hono + `@x402/hono` à `$0.005` USDC via `https://facilitator.payai.network`), et CLI `contracts/register-agent.js`.
4. **Constellation de 3 Agents Autonomes Enregistrés ERC-8004 (Bilingues EN/FR) :**
   - **Nœud #1 — Maître (`node/dynamiclab`) :** `https://constellation-node-dynamiclab.dynamiclab.workers.dev` | **AgentID Base :** `1238760` (`dynamiclab.base.eth`, Tx `0xbb230461e34d136038978986a8bc0db733f4bfba0e675fff7788bed62f3534ee`).
   - **Nœud #2 — Culture & Sentiment (`node/meme-agents`) :** `https://constellation-node-meme-agents.dynamiclab.workers.dev` | **AgentID Base :** `1242704` (Tx `0x67679ae43a4f4d9b569e15aab618d830be67e09b41133ec95f946d9ac0dae8cd`, Irys `https://irys.xyz`).
   - **Nœud #3 — DeFi & Marchés Base (`node/trading-app`) :** `https://constellation-node-trading-app.dynamiclab.workers.dev` | **AgentID Base :** `1243655` (Tx `0x7c3a4bd433023424b306e1d9e9141642eeca0c5722e24132a52002ce5fa93ad4`, Irys `https://irys.xyz`), délégation A2A vers `#1238760` validée.

---

## 3. Prochaines Étapes Optionnelles (Croissance & Opérations)
1. **Approvisionnement du portefeuille de session x402 (`SAFE_SESSION_KEY`) :** Créditer l'adresse publique de session de **1 à 2 USDC** + **0.0005 ETH** sur Base Mainnet pour activer le fallback autonome HTTP 402 (`Mode 3` de `llm-router`).
2. **Communication & Lancement Public :** Publier les annonces officielles sur **X, Farcaster, Bluesky et LinkedIn** en mettant en avant `https://dynamiclab.art`, les 3 identités ERC-8004 (`#1238760`, `#1242704`, `#1243655`) et la protection vérifiée `DynamicLabWhitelist`.
3. **Nouveaux Nœuds Spécialisés :** Ajouter d'autres agents (ex. `node/audit-agent`, `node/nft-curator`) depuis la branche `main` selon les besoins de l'écosystème.

---

## 4. Instruction de Démarrage
Reprends exactement à partir de ce contexte. Commence par me guider sur la première étape choisie en me fournissant les commandes exactes (`cat << 'EOF'`) prêtes à exécuter sur Fedora, en respectant la règle de nettoyage automatique des secrets en mémoire/disque.
