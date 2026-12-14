/**
 * Token swaps through Jupiter (mainnet only).
 *
 * Two ways in, picked by whether you saved a Jupiter API key in Settings:
 *  - With a key: Swap API V2 on api.jup.ag (GET /swap/v2/order, then POST /swap/v2/execute, Jupiter broadcasts).
 *  - Without a key: the older keyless Metis API on lite-api.jup.ag (/swap/v1/quote + /swap/v1/swap), we broadcast.
 *    Jupiter says lite-api is being phased out, so a free key from https://developers.jup.ag/portal is the lasting option.
 *
 * Either way the app signs locally. The private key never leaves the phone; only the signed transaction does.
 */
import { Connection, Keypair, PublicKey, VersionedTransaction } from '@solana/web3.js';
import { Buffer } from 'buffer';
import { fetchWithTimeout, NATIVE_SOL, WSOL_MINT } from './tokens';

export interface SwapQuote {
  source: 'v2' | 'v1';
  inputMint: string;
  outputMint: string;
  inAmount: bigint;
  outAmount: bigint;
  minOut: bigint;
  priceImpactPct: number; // percent, e.g. 0.12 means 0.12%
  slippageBps: number;
  routeLabels: string[];
  fetchedAt: number;
  /** V2 only: unsigned transaction + request id, ready to sign. */
  transaction?: string;
  requestId?: string;
  lastValidBlockHeight?: number;
  /** V1 only: the raw quote to send back to /swap. */
  raw?: unknown;
}

const V2 = 'https://api.jup.ag/swap/v2';
const V1 = 'https://lite-api.jup.ag/swap/v1';

export function toJupiterMint(mint: string): string {
  return mint === NATIVE_SOL ? WSOL_MINT : mint;
}

async function readJson(res: Response): Promise<any> {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Jupiter answered with something unexpected (HTTP ${res.status}).`);
  }
}

export async function getSwapQuote(opts: {
  inputMint: string;
  outputMint: string;
  amount: bigint;
  slippageBps: number;
  taker: PublicKey;
  apiKey?: string;
}): Promise<SwapQuote> {
  const inputMint = toJupiterMint(opts.inputMint);
  const outputMint = toJupiterMint(opts.outputMint);
  if (inputMint === outputMint) throw new Error('Pick two different tokens.');
  if (opts.amount <= 0n) throw new Error('Enter an amount.');

  if (opts.apiKey) {
    const qs = new URLSearchParams({
      inputMint,
      outputMint,
      amount: opts.amount.toString(),
      taker: opts.taker.toBase58(),
      slippageBps: String(opts.slippageBps),
    });
    const res = await fetchWithTimeout(`${V2}/order?${qs}`, 15000, { headers: { 'x-api-key': opts.apiKey } });
    const data = await readJson(res);
    if (!res.ok) throw new Error(data?.error || `Jupiter refused the quote (HTTP ${res.status}).`);
    if (!data.transaction) throw new Error(data.errorMessage || data.error || 'Jupiter found no route for this swap.');
    return {
      source: 'v2',
      inputMint,
      outputMint,
      inAmount: BigInt(data.inAmount),
      outAmount: BigInt(data.outAmount),
      minOut: BigInt(data.otherAmountThreshold ?? data.outAmount),
      priceImpactPct: Math.abs(Number(data.priceImpact ?? Number(data.priceImpactPct ?? 0) * 100)),
      slippageBps: Number(data.slippageBps ?? opts.slippageBps),
      routeLabels: (data.routePlan ?? []).map((s: any) => s?.swapInfo?.label).filter(Boolean),
      fetchedAt: Date.now(),
      transaction: data.transaction,
      requestId: data.requestId,
      lastValidBlockHeight: data.lastValidBlockHeight ? Number(data.lastValidBlockHeight) : undefined,
    };
  }

  const qs = new URLSearchParams({
    inputMint,
    outputMint,
    amount: opts.amount.toString(),
    slippageBps: String(opts.slippageBps),
    restrictIntermediateTokens: 'true',
  });
  const res = await fetchWithTimeout(`${V1}/quote?${qs}`, 15000);
  const data = await readJson(res);
  if (!res.ok || data?.error) throw new Error(data?.error || `Jupiter refused the quote (HTTP ${res.status}).`);
  return {
    source: 'v1',
    inputMint,
    outputMint,
    inAmount: BigInt(data.inAmount),
    outAmount: BigInt(data.outAmount),
    minOut: BigInt(data.otherAmountThreshold),
    priceImpactPct: Math.abs(Number(data.priceImpactPct ?? 0) * 100),
    slippageBps: Number(data.slippageBps ?? opts.slippageBps),
    routeLabels: (data.routePlan ?? []).map((s: any) => s?.swapInfo?.label).filter(Boolean),
    fetchedAt: Date.now(),
    raw: data,
  };
}

/**
 * Checks a transaction Jupiter built before we sign it:
 *  - we must be one of its signers,
 *  - if we pay the fee, simulate it and stop on any error.
 */
export async function checkSwapTransaction(connection: Connection, tx: VersionedTransaction, owner: PublicKey): Promise<void> {
  const signers = tx.message.staticAccountKeys.slice(0, tx.message.header.numRequiredSignatures);
  if (!signers.some((k) => k.equals(owner))) throw new Error('This swap does not belong to your wallet. Stopped.');
  const sim = await connection.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: false, commitment: 'confirmed' });
  if (sim.value.err) {
    const last = (sim.value.logs ?? []).slice(-3).join(' ');
    throw new Error(`The swap would fail right now (${JSON.stringify(sim.value.err)}). ${last}`.trim());
  }
}

export async function executeSwap(opts: {
  connection: Connection;
  quote: SwapQuote;
  signer: Keypair;
  apiKey?: string;
}): Promise<string> {
  const { connection, quote, signer } = opts;
  if (quote.source === 'v2') {
    if (!quote.transaction || !quote.requestId) throw new Error('This quote has no transaction. Get a new quote.');
    const tx = VersionedTransaction.deserialize(Buffer.from(quote.transaction, 'base64'));
    await checkSwapTransaction(connection, tx, signer.publicKey);
    tx.sign([signer]);
    const res = await fetchWithTimeout(`${V2}/execute`, 60000, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': opts.apiKey ?? '' },
      body: JSON.stringify({
        signedTransaction: Buffer.from(tx.serialize()).toString('base64'),
        requestId: quote.requestId,
        ...(quote.lastValidBlockHeight ? { lastValidBlockHeight: String(quote.lastValidBlockHeight) } : {}),
      }),
    });
    const data = await readJson(res);
    if (data?.status === 'Success' && data.signature) return data.signature;
    throw new Error(data?.error || `The swap did not go through (code ${data?.code ?? res.status}).`);
  }

  const res = await fetchWithTimeout(`${V1}/swap`, 20000, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      quoteResponse: quote.raw,
      userPublicKey: signer.publicKey.toBase58(),
      wrapAndUnwrapSol: true,
      dynamicComputeUnitLimit: true,
      prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: 1_000_000, priorityLevel: 'high' } },
    }),
  });
  const data = await readJson(res);
  if (!res.ok || !data?.swapTransaction) throw new Error(data?.error || `Jupiter could not build the swap (HTTP ${res.status}).`);
  const tx = VersionedTransaction.deserialize(Buffer.from(data.swapTransaction, 'base64'));
  if (!tx.message.staticAccountKeys[0].equals(signer.publicKey)) throw new Error('This swap would be paid by another account. Stopped.');
  await checkSwapTransaction(connection, tx, signer.publicKey);
  tx.sign([signer]);
  const signature = await connection.sendRawTransaction(tx.serialize(), { skipPreflight: true, maxRetries: 3 });
  const result = await connection.confirmTransaction(
    { signature, blockhash: tx.message.recentBlockhash, lastValidBlockHeight: Number(data.lastValidBlockHeight) },
    'confirmed',
  );
  if (result.value.err) throw new Error(`The swap failed on-chain: ${JSON.stringify(result.value.err)}`);
  return signature;
}

/** Quotes go stale fast. The screen asks for a fresh one after this many ms. */
export const QUOTE_TTL_MS = 30_000;
