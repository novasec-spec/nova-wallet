import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  ParsedAccountData,
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js';
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  createCloseAccountInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import { NATIVE_SOL } from './tokens';

export const DEFAULT_FEE_LAMPORTS = 5000n;

export function makeConnection(rpcUrl: string): Connection {
  return new Connection(rpcUrl, { commitment: 'confirmed' });
}

export function parseAddress(input: string): PublicKey | null {
  const text = input.trim();
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(text)) return null;
  try {
    const key = new PublicKey(text);
    return key.toBase58() === text ? key : null;
  } catch {
    return null;
  }
}

/** Reads "solana:<address>?amount=..&spl-token=.." (Solana Pay) or a plain address out of a scanned QR. */
export function parseScannedText(text: string): { address: string; amount?: string; splToken?: string } | null {
  const raw = text.trim();
  if (raw.toLowerCase().startsWith('solana:')) {
    const rest = raw.slice('solana:'.length);
    const [addr, query = ''] = rest.split('?');
    if (!parseAddress(decodeURIComponent(addr))) return null;
    const params: Record<string, string> = {};
    for (const part of query.split('&')) {
      if (!part) continue;
      const [k, v = ''] = part.split('=');
      params[decodeURIComponent(k)] = decodeURIComponent(v);
    }
    return {
      address: decodeURIComponent(addr),
      amount: params.amount && /^\d*(\.\d*)?$/.test(params.amount) ? params.amount : undefined,
      splToken: params['spl-token'] && parseAddress(params['spl-token']) ? params['spl-token'] : undefined,
    };
  }
  return parseAddress(raw) ? { address: raw } : null;
}

/** Builds a Solana Pay link (solana:<address>?amount=..&spl-token=..) that wallets read when scanned. */
export function buildPaymentLink(address: string, amount?: string, splToken?: string, label?: string): string {
  const q: string[] = [];
  if (amount && /^\d*(\.\d*)?$/.test(amount) && Number(amount) > 0) q.push(`amount=${amount.replace(/\.$/, '')}`);
  if (splToken) q.push(`spl-token=${splToken}`);
  if (label) q.push(`label=${encodeURIComponent(label)}`);
  return `solana:${address}${q.length ? '?' + q.join('&') : ''}`;
}

export interface TokenHolding {
  mint: string;
  tokenAccount: string;
  programId: string;
  amount: bigint;
  decimals: number;
}

export interface Balances {
  lamports: bigint;
  tokens: TokenHolding[];
}

export async function fetchBalances(connection: Connection, owner: PublicKey): Promise<Balances> {
  const [lamports, legacy, t22] = await Promise.all([
    connection.getBalance(owner),
    connection.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_PROGRAM_ID }),
    connection.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_2022_PROGRAM_ID }).catch(() => ({ value: [] })),
  ]);
  const tokens: TokenHolding[] = [];
  for (const [programId, list] of [
    [TOKEN_PROGRAM_ID, legacy.value],
    [TOKEN_2022_PROGRAM_ID, t22.value],
  ] as const) {
    for (const item of list) {
      const info = (item.account.data as ParsedAccountData).parsed?.info;
      if (!info?.tokenAmount) continue;
      tokens.push({
        mint: info.mint,
        tokenAccount: item.pubkey.toBase58(),
        programId: programId.toBase58(),
        amount: BigInt(info.tokenAmount.amount),
        decimals: info.tokenAmount.decimals,
      });
    }
  }
  // One row per token. If a mint somehow has several accounts, use the biggest one (that is the one we spend from).
  const best = new Map<string, TokenHolding>();
  for (const t of tokens) {
    const prev = best.get(t.mint);
    if (!prev || t.amount > prev.amount) best.set(t.mint, t);
  }
  return { lamports: BigInt(lamports), tokens: [...best.values()].sort((a, b) => (b.amount > a.amount ? 1 : b.amount < a.amount ? -1 : 0)) };
}

export interface SendPlan {
  instructions: TransactionInstruction[];
  /** Extra SOL this send costs besides the network fee, e.g. opening the receiver's token account. */
  rentLamports: bigint;
  createsTokenAccount: boolean;
  warnings: string[];
}

export interface SendParams {
  from: PublicKey;
  to: PublicKey;
  mint: string; // 'SOL' or a token mint
  amount: bigint; // base units
  /** For tokens: the holding being spent. */
  holding?: TokenHolding;
  priorityMicroLamports?: number;
}

/** Builds the instructions for a send. Pure except for the RPC reads it needs. */
export async function planSend(connection: Connection, p: SendParams): Promise<SendPlan> {
  const warnings: string[] = [];
  const instructions: TransactionInstruction[] = [];
  const isToken = p.mint !== NATIVE_SOL;
  const budget = (units: number): TransactionInstruction[] => {
    const list = [ComputeBudgetProgram.setComputeUnitLimit({ units })];
    if (p.priorityMicroLamports && p.priorityMicroLamports > 0) {
      list.push(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: p.priorityMicroLamports }));
    }
    return list;
  };
  if (p.from.equals(p.to)) warnings.push('This is your own address.');

  if (!isToken) {
    const toInfo = await connection.getAccountInfo(p.to);
    if (!toInfo) {
      const rentMin = BigInt(await connection.getMinimumBalanceForRentExemption(0));
      if (p.amount < rentMin) {
        throw new Error(
          `This address has no SOL yet, so the first send must be at least ${Number(rentMin) / LAMPORTS_PER_SOL} SOL.`,
        );
      }
      warnings.push('This address has never been used on this network. Check it carefully.');
    }
    instructions.push(...budget(3_000), SystemProgram.transfer({ fromPubkey: p.from, toPubkey: p.to, lamports: p.amount }));
    return { instructions, rentLamports: 0n, createsTokenAccount: false, warnings };
  }

  if (!p.holding) throw new Error('Missing token account');
  const mint = new PublicKey(p.mint);
  const programId = new PublicKey(p.holding.programId);
  let destination: PublicKey;
  let createsTokenAccount = false;
  let rentLamports = 0n;

  const toInfo = await connection.getParsedAccountInfo(p.to);
  const toOwner = toInfo.value?.owner;
  const parsed = (toInfo.value?.data as ParsedAccountData | undefined)?.parsed;
  if (toOwner && toOwner.equals(programId) && parsed?.type === 'account') {
    // They gave a token account address directly. Only allowed if it holds this token.
    if (parsed.info?.mint !== p.mint) throw new Error('That address is a token account for a different token.');
    destination = p.to;
  } else {
    if (!PublicKey.isOnCurve(p.to.toBytes())) {
      warnings.push('This address is a program-owned address, not a normal wallet. Only continue if you are sure.');
    }
    destination = getAssociatedTokenAddressSync(mint, p.to, true, programId, ASSOCIATED_TOKEN_PROGRAM_ID);
    const destInfo = await connection.getAccountInfo(destination);
    if (!destInfo) {
      createsTokenAccount = true;
      // Token-2022 accounts can be bigger with extensions; 170 bytes covers the common case.
      const size = programId.equals(TOKEN_2022_PROGRAM_ID) ? 170 : 165;
      rentLamports = BigInt(await connection.getMinimumBalanceForRentExemption(size));
      instructions.push(
        createAssociatedTokenAccountIdempotentInstruction(p.from, destination, p.to, mint, programId, ASSOCIATED_TOKEN_PROGRAM_ID),
      );
    }
  }
  instructions.push(
    createTransferCheckedInstruction(
      new PublicKey(p.holding.tokenAccount),
      mint,
      destination,
      p.from,
      p.amount,
      p.holding.decimals,
      [],
      programId,
    ),
  );
  instructions.unshift(...budget(createsTokenAccount ? 80_000 : 30_000));
  return { instructions, rentLamports, createsTokenAccount, warnings };
}

export function buildTransaction(payer: PublicKey, instructions: TransactionInstruction[], blockhash: string): VersionedTransaction {
  const message = new TransactionMessage({ payerKey: payer, recentBlockhash: blockhash, instructions }).compileToV0Message();
  return new VersionedTransaction(message);
}

export async function estimateFee(connection: Connection, tx: VersionedTransaction): Promise<bigint> {
  try {
    const res = await connection.getFeeForMessage(tx.message, 'confirmed');
    return res.value != null ? BigInt(res.value) : DEFAULT_FEE_LAMPORTS;
  } catch {
    return DEFAULT_FEE_LAMPORTS;
  }
}

/** A modest priority fee on mainnet so sends land when the network is busy. 0 elsewhere. */
export async function suggestPriorityFee(connection: Connection, isMainnet: boolean): Promise<number> {
  if (!isMainnet) return 0;
  try {
    const fees = await connection.getRecentPrioritizationFees();
    const values = fees.map((f) => f.prioritizationFee).filter((v) => v > 0).sort((a, b) => a - b);
    if (!values.length) return 1000;
    const median = values[Math.floor(values.length / 2)];
    return Math.min(Math.max(median, 1000), 200_000); // cap: at most 0.000012 SOL extra for a 60k CU send
  } catch {
    return 1000;
  }
}

export async function signAndSend(
  connection: Connection,
  tx: VersionedTransaction,
  signer: Keypair,
  lastValidBlockHeight: number,
): Promise<string> {
  const payer = tx.message.staticAccountKeys[0];
  if (!payer.equals(signer.publicKey)) throw new Error('This transaction would be paid by another account. Stopped.');
  tx.sign([signer]);
  const signature = await connection.sendRawTransaction(tx.serialize(), { maxRetries: 3, preflightCommitment: 'confirmed' });
  const blockhash = tx.message.recentBlockhash;
  const result = await connection.confirmTransaction({ signature, blockhash, lastValidBlockHeight }, 'confirmed');
  if (result.value.err) throw new Error(`The transaction failed on-chain: ${JSON.stringify(result.value.err)}`);
  return signature;
}

export async function requestAirdrop(connection: Connection, to: PublicKey, sol = 1): Promise<string> {
  const signature = await connection.requestAirdrop(to, sol * LAMPORTS_PER_SOL);
  const latest = await connection.getLatestBlockhash('confirmed');
  await connection.confirmTransaction({ signature, ...latest }, 'confirmed');
  return signature;
}

export interface HistoryItem {
  signature: string;
  time: number | null;
  ok: boolean;
  feeLamports: bigint;
  solChange: bigint; // lamports, includes the fee when you paid it
  tokenChanges: { mint: string; change: bigint; decimals: number }[];
}

export async function fetchHistory(connection: Connection, owner: PublicKey, limit = 20, before?: string): Promise<HistoryItem[]> {
  const sigs = await connection.getSignaturesForAddress(owner, { limit, before });
  if (!sigs.length) return [];
  const txs = await connection.getParsedTransactions(
    sigs.map((s) => s.signature),
    { maxSupportedTransactionVersion: 0, commitment: 'confirmed' },
  );
  const me = owner.toBase58();
  return sigs.map((s, i) => {
    const tx = txs[i];
    const item: HistoryItem = {
      signature: s.signature,
      time: s.blockTime ?? null,
      ok: !s.err,
      feeLamports: 0n,
      solChange: 0n,
      tokenChanges: [],
    };
    if (!tx?.meta) return item;
    item.feeLamports = BigInt(tx.meta.fee);
    const idx = tx.transaction.message.accountKeys.findIndex((k) => k.pubkey.toBase58() === me);
    if (idx >= 0) item.solChange = BigInt(tx.meta.postBalances[idx]) - BigInt(tx.meta.preBalances[idx]);
    const byMint = new Map<string, { pre: bigint; post: bigint; decimals: number }>();
    for (const b of tx.meta.preTokenBalances ?? []) {
      if (b.owner !== me) continue;
      const e = byMint.get(b.mint) ?? { pre: 0n, post: 0n, decimals: b.uiTokenAmount.decimals };
      e.pre += BigInt(b.uiTokenAmount.amount);
      byMint.set(b.mint, e);
    }
    for (const b of tx.meta.postTokenBalances ?? []) {
      if (b.owner !== me) continue;
      const e = byMint.get(b.mint) ?? { pre: 0n, post: 0n, decimals: b.uiTokenAmount.decimals };
      e.post += BigInt(b.uiTokenAmount.amount);
      byMint.set(b.mint, e);
    }
    for (const [mint, e] of byMint) if (e.post !== e.pre) item.tokenChanges.push({ mint, change: e.post - e.pre, decimals: e.decimals });
    return item;
  });
}

/** An empty token account of yours. Closing it gives back the SOL deposit it holds. */
export interface EmptyTokenAccount {
  address: string;
  mint: string;
  programId: string;
  lamports: bigint;
}

/**
 * Picks the token accounts that are safe to close: no tokens in them, owned by you, nobody else
 * set as close authority, not frozen, and (Token-2022) no fees held back in them. Exported for tests.
 */
export function pickClosableAccounts(
  owner: PublicKey,
  items: Array<{ pubkey: PublicKey; account: { lamports: number; data: unknown } }>,
  programId: string,
  keepMints: string[] = [],
): EmptyTokenAccount[] {
  const out: EmptyTokenAccount[] = [];
  const me = owner.toBase58();
  for (const item of items) {
    const info = (item.account.data as ParsedAccountData)?.parsed?.info;
    if (!info?.tokenAmount || info.tokenAmount.amount !== '0') continue;
    if (info.owner !== me || info.state === 'frozen') continue;
    if (info.closeAuthority && info.closeAuthority !== me) continue;
    if (keepMints.includes(info.mint)) continue;
    const withheld = (info.extensions ?? []).find((e: any) => e?.extension === 'transferFeeAmount')?.state?.withheldAmount;
    if (withheld && Number(withheld) > 0) continue;
    out.push({ address: item.pubkey.toBase58(), mint: info.mint, programId, lamports: BigInt(item.account.lamports) });
  }
  return out;
}

export async function findEmptyTokenAccounts(connection: Connection, owner: PublicKey, keepMints: string[] = []): Promise<EmptyTokenAccount[]> {
  const [legacy, t22] = await Promise.all([
    connection.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_PROGRAM_ID }),
    connection.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_2022_PROGRAM_ID }).catch(() => ({ value: [] })),
  ]);
  return [
    ...pickClosableAccounts(owner, legacy.value, TOKEN_PROGRAM_ID.toBase58(), keepMints),
    ...pickClosableAccounts(owner, t22.value, TOKEN_2022_PROGRAM_ID.toBase58(), keepMints),
  ];
}

/** Instructions that close the given empty accounts and send their deposits back to you. */
export function buildCloseInstructions(owner: PublicKey, accounts: EmptyTokenAccount[]): TransactionInstruction[] {
  return accounts.map((a) => createCloseAccountInstruction(new PublicKey(a.address), owner, owner, [], new PublicKey(a.programId)));
}

export const CLOSE_BATCH = 8;

/**
 * Closes empty token accounts a few per transaction. If a batch fails, its accounts are tried one by one
 * so one odd account doesn't block the rest. Returns what was closed and what wasn't.
 */
export async function closeEmptyTokenAccounts(
  connection: Connection,
  signer: Keypair,
  accounts: EmptyTokenAccount[],
  priorityMicroLamports = 0,
): Promise<{ closed: EmptyTokenAccount[]; failed: EmptyTokenAccount[]; signatures: string[] }> {
  const closed: EmptyTokenAccount[] = [];
  const failed: EmptyTokenAccount[] = [];
  const signatures: string[] = [];
  const run = async (batch: EmptyTokenAccount[]) => {
    const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
    const ixs = [ComputeBudgetProgram.setComputeUnitLimit({ units: 10_000 + 5_000 * batch.length })];
    if (priorityMicroLamports > 0) ixs.push(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: priorityMicroLamports }));
    const tx = buildTransaction(signer.publicKey, [...ixs, ...buildCloseInstructions(signer.publicKey, batch)], blockhash);
    signatures.push(await signAndSend(connection, tx, signer, lastValidBlockHeight));
    closed.push(...batch);
  };
  for (let i = 0; i < accounts.length; i += CLOSE_BATCH) {
    const batch = accounts.slice(i, i + CLOSE_BATCH);
    try {
      await run(batch);
    } catch {
      for (const one of batch) {
        try {
          await run([one]);
        } catch {
          failed.push(one);
        }
      }
    }
  }
  return { closed, failed, signatures };
}

export async function getMintInfo(connection: Connection, mint: string): Promise<{ decimals: number; programId: string } | null> {
  try {
    const res = await connection.getParsedAccountInfo(new PublicKey(mint));
    const parsed = (res.value?.data as ParsedAccountData | undefined)?.parsed;
    if (!res.value || parsed?.type !== 'mint') return null;
    return { decimals: parsed.info.decimals, programId: res.value.owner.toBase58() };
  } catch {
    return null;
  }
}

/** Turns RPC and network errors into something a person can act on. */
export function friendlyError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/429|Too Many Requests|rate limit|airdrop.*(limit|faucet)/i.test(msg)) {
    return 'The network is limiting requests right now. Wait a minute and try again, or set your own RPC link in Settings.';
  }
  if (/Network request failed|Failed to fetch|aborted|timeout/i.test(msg)) return 'Could not reach the network. Check your internet connection.';
  if (/insufficient (funds|lamports)|0x1\b/i.test(msg)) return 'Not enough SOL to cover this and the network fee.';
  if (/block height exceeded|expired/i.test(msg)) return 'The network took too long and the transaction expired. Nothing was sent. Try again.';
  return msg.length > 300 ? msg.slice(0, 300) + '…' : msg;
}
