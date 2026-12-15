/**
 * Runs the app's own send code against a real Solana runtime (LiteSVM, in-process, no network):
 * SOL sends, token sends that open the receiver's token account, Token-2022, and the safety checks.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LiteSVM as KitSVM, FailedTransactionMetadata } from 'litesvm';
import { Keypair, PublicKey, SystemProgram, VersionedTransaction, AccountInfo, TransactionInstruction } from '@solana/web3.js';
import {
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  MINT_SIZE,
  createInitializeMint2Instruction,
  createAssociatedTokenAccountInstruction,
  createMintToInstruction,
  getAssociatedTokenAddressSync,
  unpackAccount,
  getMintLen,
} from '@solana/spl-token';
import { planSend, buildTransaction, TokenHolding } from '../src/lib/solana';
import { checkSwapTransaction } from '../src/lib/jupiter';
import { keypairFromMnemonic, generateMnemonic } from '../src/lib/keys';
import { parseMetaplexMetadata } from '../src/lib/tokens';

const LAMPORTS = 1_000_000_000n;

/** Small adapter so the tests can speak web3.js 1.x to LiteSVM (which speaks @solana/kit). */
class SVM {
  inner = new KitSVM();
  private a = (pk: PublicKey) => pk.toBase58() as any;
  private wire(tx: VersionedTransaction): any {
    const signatures: Record<string, Uint8Array> = {};
    tx.message.staticAccountKeys
      .slice(0, tx.message.header.numRequiredSignatures)
      .forEach((k, i) => (signatures[k.toBase58()] = tx.signatures[i]));
    return { messageBytes: tx.message.serialize(), signatures };
  }
  latestBlockhash(): string {
    return this.inner.latestBlockhash() as unknown as string;
  }
  airdrop(pk: PublicKey, lamports: bigint) {
    this.inner.airdrop(this.a(pk), lamports as any);
  }
  getBalance(pk: PublicKey): bigint | null {
    return this.inner.getBalance(this.a(pk)) as unknown as bigint | null;
  }
  rent(size: number): bigint {
    return this.inner.minimumBalanceForRentExemption(BigInt(size)) as unknown as bigint;
  }
  getAccount(pk: PublicKey): AccountInfo<Buffer> | null {
    const acc: any = this.inner.getAccount(this.a(pk));
    if (!acc.exists) return null;
    return { lamports: Number(acc.lamports), owner: new PublicKey(acc.programAddress), data: Buffer.from(acc.data), executable: acc.executable, rentEpoch: 0 };
  }
  send(tx: VersionedTransaction): string | null {
    const r = this.inner.sendTransaction(this.wire(tx));
    this.inner.expireBlockhash();
    return r instanceof FailedTransactionMetadata ? r.toString() : null;
  }
  simulate(tx: VersionedTransaction): string | null {
    const r = this.inner.simulateTransaction(this.wire(tx));
    return r instanceof FailedTransactionMetadata ? r.toString() : null;
  }
}

/** The few Connection methods the app's code uses, served from LiteSVM. */
function fakeConnection(svm: SVM): any {
  return {
    getAccountInfo: async (pk: PublicKey) => svm.getAccount(pk),
    getParsedAccountInfo: async (pk: PublicKey) => {
      const info = svm.getAccount(pk);
      if (!info) return { value: null };
      if (info.owner.equals(TOKEN_PROGRAM_ID) || info.owner.equals(TOKEN_2022_PROGRAM_ID)) {
        try {
          const acc = unpackAccount(pk, info, info.owner);
          return { value: { ...info, data: { program: 'spl-token', parsed: { type: 'account', info: { mint: acc.mint.toBase58() } }, space: info.data.length } } };
        } catch {
          return { value: { ...info, data: { program: 'spl-token', parsed: { type: 'mint', info: {} }, space: info.data.length } } };
        }
      }
      return { value: info };
    },
    getMinimumBalanceForRentExemption: async (n: number) => Number(svm.rent(n)),
    simulateTransaction: async (tx: VersionedTransaction) => ({ value: { err: svm.simulate(tx), logs: [] } }),
  };
}

function send(svm: SVM, payer: Keypair, ixs: TransactionInstruction[], extraSigners: Keypair[] = []) {
  const tx = buildTransaction(payer.publicKey, ixs, svm.latestBlockhash());
  tx.sign([payer, ...extraSigners]);
  const err = svm.send(tx);
  if (err) throw new Error('setup tx failed: ' + err);
}

function runPlan(svm: SVM, signer: Keypair, plan: Awaited<ReturnType<typeof planSend>>) {
  const tx = buildTransaction(signer.publicKey, plan.instructions, svm.latestBlockhash());
  tx.sign([signer]);
  const err = svm.send(tx);
  if (err) throw new Error('send failed: ' + err);
}

function setupMint(svm: SVM, payer: Keypair, programId: PublicKey, decimals: number) {
  const mint = Keypair.generate();
  const size = programId.equals(TOKEN_2022_PROGRAM_ID) ? getMintLen([]) : MINT_SIZE;
  send(svm, payer, [
    SystemProgram.createAccount({
      fromPubkey: payer.publicKey,
      newAccountPubkey: mint.publicKey,
      lamports: Number(svm.rent(size)),
      space: size,
      programId,
    }),
    createInitializeMint2Instruction(mint.publicKey, decimals, payer.publicKey, null, programId),
  ], [mint]);
  const ata = getAssociatedTokenAddressSync(mint.publicKey, payer.publicKey, false, programId);
  send(svm, payer, [
    createAssociatedTokenAccountInstruction(payer.publicKey, ata, payer.publicKey, mint.publicKey, programId),
    createMintToInstruction(mint.publicKey, ata, payer.publicKey, 1_000_000_000n, [], programId),
  ]);
  return { mint: mint.publicKey, ata };
}

function tokenBalance(svm: SVM, account: PublicKey, programId: PublicKey): bigint {
  return unpackAccount(account, svm.getAccount(account)!, programId).amount;
}

test('SOL send from a seed-phrase wallet reaches a brand new address', async () => {
  const svm = new SVM();
  const me = keypairFromMnemonic(generateMnemonic());
  svm.airdrop(me.publicKey, 2n * LAMPORTS);
  const to = Keypair.generate().publicKey;
  const plan = await planSend(fakeConnection(svm), { from: me.publicKey, to, mint: 'SOL', amount: LAMPORTS / 4n });
  assert.equal(plan.createsTokenAccount, false);
  assert.ok(plan.warnings.some((w) => w.includes('never been used')));
  runPlan(svm, me, plan);
  assert.equal(svm.getBalance(to), LAMPORTS / 4n);
  assert.ok(svm.getBalance(me.publicKey)! < 2n * LAMPORTS - LAMPORTS / 4n);
});

test('SOL send below the minimum to a new address is stopped before signing', async () => {
  const svm = new SVM();
  const me = Keypair.generate();
  svm.airdrop(me.publicKey, LAMPORTS);
  const to = Keypair.generate().publicKey;
  await assert.rejects(planSend(fakeConnection(svm), { from: me.publicKey, to, mint: 'SOL', amount: 1000n }), /at least/);
});

for (const [label, programId] of [['SPL Token', TOKEN_PROGRAM_ID], ['Token-2022', TOKEN_2022_PROGRAM_ID]] as const) {
  test(`${label} send opens the receiver's token account the first time, not the second`, async () => {
    const svm = new SVM();
    const me = Keypair.generate();
    svm.airdrop(me.publicKey, 2n * LAMPORTS);
    const { mint, ata } = setupMint(svm, me, programId, 6);
    const holding: TokenHolding = { mint: mint.toBase58(), tokenAccount: ata.toBase58(), programId: programId.toBase58(), amount: 1_000_000_000n, decimals: 6 };
    const friend = Keypair.generate().publicKey;
    const conn = fakeConnection(svm);

    const first = await planSend(conn, { from: me.publicKey, to: friend, mint: mint.toBase58(), amount: 2_500_000n, holding });
    assert.equal(first.createsTokenAccount, true);
    assert.ok(first.rentLamports > 0n);
    runPlan(svm, me, first);
    const friendAta = getAssociatedTokenAddressSync(mint, friend, false, programId);
    assert.equal(tokenBalance(svm, friendAta, programId), 2_500_000n);

    const second = await planSend(conn, { from: me.publicKey, to: friend, mint: mint.toBase58(), amount: 500_000n, holding });
    assert.equal(second.createsTokenAccount, false);
    runPlan(svm, me, second);
    assert.equal(tokenBalance(svm, friendAta, programId), 3_000_000n);

    // Pasting the friend's token account address directly also works.
    const third = await planSend(conn, { from: me.publicKey, to: friendAta, mint: mint.toBase58(), amount: 1n, holding });
    runPlan(svm, me, third);
    assert.equal(tokenBalance(svm, friendAta, programId), 3_000_001n);
    assert.equal(tokenBalance(svm, ata, programId), 1_000_000_000n - 3_000_001n);
  });
}

test('a token account for a different token is refused', async () => {
  const svm = new SVM();
  const me = Keypair.generate();
  svm.airdrop(me.publicKey, 2n * LAMPORTS);
  const a = setupMint(svm, me, TOKEN_PROGRAM_ID, 6);
  const b = setupMint(svm, me, TOKEN_PROGRAM_ID, 6);
  const holding: TokenHolding = { mint: a.mint.toBase58(), tokenAccount: a.ata.toBase58(), programId: TOKEN_PROGRAM_ID.toBase58(), amount: 1n, decimals: 6 };
  await assert.rejects(planSend(fakeConnection(svm), { from: me.publicKey, to: b.ata, mint: a.mint.toBase58(), amount: 1n, holding }), /different token/);
});

test('a swap transaction that is not ours is refused before signing; ours passes the simulation', async () => {
  const svm = new SVM();
  const me = Keypair.generate();
  const stranger = Keypair.generate();
  svm.airdrop(me.publicKey, LAMPORTS);
  svm.airdrop(stranger.publicKey, LAMPORTS);
  const conn = fakeConnection(svm);
  const theirs = buildTransaction(stranger.publicKey, [SystemProgram.transfer({ fromPubkey: stranger.publicKey, toPubkey: me.publicKey, lamports: 1 })], svm.latestBlockhash());
  await assert.rejects(checkSwapTransaction(conn, theirs, me.publicKey), /does not belong/);
  const ours = buildTransaction(me.publicKey, [SystemProgram.transfer({ fromPubkey: me.publicKey, toPubkey: stranger.publicKey, lamports: 1_000_000 })], svm.latestBlockhash());
  ours.sign([me]); // LiteSVM always checks signatures; the real RPC call skips that check
  await checkSwapTransaction(conn, ours, me.publicKey);
  const tooMuch = buildTransaction(me.publicKey, [SystemProgram.transfer({ fromPubkey: me.publicKey, toPubkey: stranger.publicKey, lamports: Number(5n * LAMPORTS) })], svm.latestBlockhash());
  tooMuch.sign([me]);
  await assert.rejects(checkSwapTransaction(conn, tooMuch, me.publicKey), /would fail/);
});

test('Metaplex metadata parsing', () => {
  const enc = (s: string, pad: number) => {
    const b = Buffer.alloc(4 + pad);
    b.writeUInt32LE(pad, 0);
    Buffer.from(s).copy(b, 4);
    return b;
  };
  const data = Buffer.concat([Buffer.from([4]), Buffer.alloc(64), enc('Kilele', 32), enc('KILE', 10), enc('https://x.example/k.json', 200)]);
  const meta = parseMetaplexMetadata(data);
  assert.deepEqual(meta, { name: 'Kilele', symbol: 'KILE', uri: 'https://x.example/k.json' });
  assert.equal(parseMetaplexMetadata(Buffer.alloc(10)), null);
});

test('closing an empty token account gives its SOL deposit back', async () => {
  const { buildCloseInstructions } = await import('../src/lib/solana');
  const svm = new SVM();
  const me = Keypair.generate();
  svm.airdrop(me.publicKey, 5n * LAMPORTS);
  for (const programId of [TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID]) {
    const mint = Keypair.generate();
    const size = programId.equals(TOKEN_2022_PROGRAM_ID) ? getMintLen([]) : MINT_SIZE;
    send(svm, me, [
      SystemProgram.createAccount({ fromPubkey: me.publicKey, newAccountPubkey: mint.publicKey, lamports: Number(svm.rent(size)), space: size, programId }),
      createInitializeMint2Instruction(mint.publicKey, 6, me.publicKey, null, programId),
    ], [mint]);
    const ata = getAssociatedTokenAddressSync(mint.publicKey, me.publicKey, false, programId);
    send(svm, me, [createAssociatedTokenAccountInstruction(me.publicKey, ata, me.publicKey, mint.publicKey, programId)]);
    const deposit = BigInt(svm.getAccount(ata)!.lamports);
    const before = svm.getBalance(me.publicKey)!;
    send(svm, me, buildCloseInstructions(me.publicKey, [{ address: ata.toBase58(), mint: mint.publicKey.toBase58(), programId: programId.toBase58(), lamports: deposit }]));
    assert.equal(svm.getAccount(ata), null, 'account is gone');
    assert.equal(svm.getBalance(me.publicKey)! - before, deposit - 5000n, 'deposit came back, minus the fee');
  }
});
