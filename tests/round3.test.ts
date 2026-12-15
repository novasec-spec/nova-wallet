import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Keypair, PublicKey } from '@solana/web3.js';
import { FEATURED_TOKENS, isFeatured } from '../src/lib/tokens';
import { buildPaymentLink, parseScannedText, pickClosableAccounts } from '../src/lib/solana';

test('KILE and JESUS are built in on mainnet with the exact mint addresses', () => {
  const list = FEATURED_TOKENS['mainnet-beta']!;
  assert.deepEqual(
    list.map((t) => [t.symbol, t.mint]),
    [
      ['KILE', 'AvaP5DWaVbzR2ivd43XpGZhGNgpKmfqSBaAXTTBhBe5E'],
      ['JESUS', '4nC51sNqm5NbJYUea3GvdEGRYr8PTU7EfHkWVmFTpump'],
    ],
  );
  for (const t of list) assert.equal(new PublicKey(t.mint).toBase58(), t.mint); // valid 32-byte address
  assert.equal(isFeatured('mainnet-beta', list[0].mint), true);
  assert.equal(isFeatured('devnet', list[0].mint), false);
});

test('payment links round-trip through the QR reader', () => {
  const me = Keypair.generate().publicKey.toBase58();
  const kile = 'AvaP5DWaVbzR2ivd43XpGZhGNgpKmfqSBaAXTTBhBe5E';
  assert.equal(buildPaymentLink(me), `solana:${me}`);
  const link = buildPaymentLink(me, '12.5', kile);
  assert.equal(link, `solana:${me}?amount=12.5&spl-token=${kile}`);
  assert.deepEqual(parseScannedText(link), { address: me, amount: '12.5', splToken: kile });
  assert.equal(buildPaymentLink(me, 'abc'), `solana:${me}`);
  assert.equal(buildPaymentLink(me, '0'), `solana:${me}`);
});

test('only safe-to-close empty token accounts are picked', () => {
  const owner = Keypair.generate().publicKey;
  const other = Keypair.generate().publicKey.toBase58();
  const me = owner.toBase58();
  const acc = (info: any, lamports = 2_039_280) => ({
    pubkey: Keypair.generate().publicKey,
    account: { lamports, data: { parsed: { info: { owner: me, mint: 'M1', state: 'initialized', tokenAmount: { amount: '0' }, ...info } } } },
  });
  const items = [
    acc({}), // closable
    acc({ tokenAmount: { amount: '5' } }), // still has tokens
    acc({ owner: other }), // not ours
    acc({ closeAuthority: other }), // someone else can close it
    acc({ state: 'frozen' }),
    acc({ mint: 'KEEP' }), // one of your own tokens
    acc({ extensions: [{ extension: 'transferFeeAmount', state: { withheldAmount: 10 } }] }),
    acc({ closeAuthority: me, mint: 'M2' }, 2_100_000), // closable
  ];
  const picked = pickClosableAccounts(owner, items, 'prog', ['KEEP']);
  assert.deepEqual(picked.map((p) => [p.mint, p.lamports]), [
    ['M1', 2_039_280n],
    ['M2', 2_100_000n],
  ]);
});
