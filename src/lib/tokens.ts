import { Connection, PublicKey } from '@solana/web3.js';
import { TOKEN_2022_PROGRAM_ID, getTokenMetadata } from '@solana/spl-token';
import type { NetworkId } from './networks';

export const NATIVE_SOL = 'SOL';
export const WSOL_MINT = 'So11111111111111111111111111111111111111112';

export interface TokenInfo {
  mint: string; // 'SOL' for native SOL
  symbol: string;
  name: string;
  decimals: number;
  icon?: string;
}

export const SOL_INFO: TokenInfo = { mint: NATIVE_SOL, symbol: 'SOL', name: 'Solana', decimals: 9 };

/** Well-known tokens so the common ones show a proper name without any lookup. */
const KNOWN: Record<NetworkId, TokenInfo[]> = {
  'mainnet-beta': [
    { mint: WSOL_MINT, symbol: 'wSOL', name: 'Wrapped SOL', decimals: 9 },
    { mint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', symbol: 'USDC', name: 'USD Coin', decimals: 6 },
    { mint: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', symbol: 'USDT', name: 'Tether USD', decimals: 6 },
    { mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', symbol: 'JUP', name: 'Jupiter', decimals: 6 },
    { mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', symbol: 'BONK', name: 'Bonk', decimals: 5 },
    { mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', symbol: 'WIF', name: 'dogwifhat', decimals: 6 },
    { mint: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R', symbol: 'RAY', name: 'Raydium', decimals: 6 },
    { mint: 'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn', symbol: 'JitoSOL', name: 'Jito Staked SOL', decimals: 9 },
    { mint: 'mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So', symbol: 'mSOL', name: 'Marinade Staked SOL', decimals: 9 },
  ],
  devnet: [
    { mint: WSOL_MINT, symbol: 'wSOL', name: 'Wrapped SOL', decimals: 9 },
    { mint: '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU', symbol: 'USDC', name: 'USD Coin (devnet)', decimals: 6 },
  ],
  testnet: [{ mint: WSOL_MINT, symbol: 'wSOL', name: 'Wrapped SOL', decimals: 9 }],
};

/**
 * Your own tokens. They always show in the wallet on Mainnet, even before you hold any,
 * and can be bought, sold and swapped through Jupiter. Decimals and names are read from the chain;
 * the symbol and name here are only used until that lookup answers.
 */
export const FEATURED_TOKENS: Partial<Record<NetworkId, Array<{ mint: string; symbol: string; name: string }>>> = {
  'mainnet-beta': [
    { mint: 'AvaP5DWaVbzR2ivd43XpGZhGNgpKmfqSBaAXTTBhBe5E', symbol: 'KILE', name: 'Kilele' },
    { mint: '4nC51sNqm5NbJYUea3GvdEGRYr8PTU7EfHkWVmFTpump', symbol: 'JESUS', name: 'JESUS' },
  ],
};

export function featuredTokens(network: NetworkId) {
  return FEATURED_TOKENS[network] ?? [];
}

export function isFeatured(network: NetworkId, mint: string): boolean {
  return featuredTokens(network).some((t) => t.mint === mint);
}

export function knownTokens(network: NetworkId): TokenInfo[] {
  return KNOWN[network];
}

export function knownToken(network: NetworkId, mint: string): TokenInfo | undefined {
  if (mint === NATIVE_SOL) return SOL_INFO;
  return KNOWN[network].find((t) => t.mint === mint);
}

export function shortAddress(address: string, chars = 4): string {
  return address.length <= chars * 2 + 1 ? address : `${address.slice(0, chars)}…${address.slice(-chars)}`;
}

const METAPLEX_PROGRAM = new PublicKey('metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s');

function readBorshString(data: Uint8Array, offset: number): [string, number] {
  const len = new DataView(data.buffer, data.byteOffset + offset, 4).getUint32(0, true);
  if (len > 1000) throw new Error('bad string');
  const bytes = data.slice(offset + 4, offset + 4 + len);
  return [new TextDecoder().decode(bytes).replace(/\0/g, '').trim(), offset + 4 + len];
}

/** Parses name + symbol out of a Metaplex Token Metadata account. Exported for tests. */
export function parseMetaplexMetadata(data: Uint8Array): { name: string; symbol: string; uri: string } | null {
  try {
    // key (1) + update authority (32) + mint (32)
    const [name, o1] = readBorshString(data, 1 + 32 + 32);
    const [symbol, o2] = readBorshString(data, o1);
    const [uri] = readBorshString(data, o2);
    return { name, symbol, uri };
  } catch {
    return null;
  }
}

export function metaplexMetadataAddress(mint: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync(
    [new TextEncoder().encode('metadata'), METAPLEX_PROGRAM.toBytes(), mint.toBytes()],
    METAPLEX_PROGRAM,
  )[0];
}

const cache = new Map<string, Partial<TokenInfo>>();

/**
 * Best-effort name/symbol lookup: known list, then on-chain metadata (Metaplex or Token-2022),
 * then Jupiter's public token search for an icon on mainnet. Never throws.
 */
export async function lookupTokenMeta(
  connection: Connection,
  network: NetworkId,
  mint: string,
  tokenProgram?: string,
): Promise<Partial<TokenInfo>> {
  const key = `${network}:${mint}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const known = knownToken(network, mint);
  let result: Partial<TokenInfo> = known ? { ...known } : {};
  const mintKey = new PublicKey(mint);
  if (!known) {
    try {
      const acc = await connection.getAccountInfo(metaplexMetadataAddress(mintKey));
      if (acc) {
        const meta = parseMetaplexMetadata(acc.data);
        if (meta && (meta.name || meta.symbol)) result = { ...result, name: meta.name, symbol: meta.symbol };
      }
    } catch {}
    if (!result.symbol && tokenProgram === TOKEN_2022_PROGRAM_ID.toBase58()) {
      try {
        const meta = await getTokenMetadata(connection, mintKey);
        if (meta) result = { ...result, name: meta.name, symbol: meta.symbol };
      } catch {}
    }
  }
  if (network === 'mainnet-beta') {
    try {
      const res = await fetchWithTimeout(`https://lite-api.jup.ag/tokens/v2/search?query=${mint}`, 6000);
      if (res.ok) {
        const list = (await res.json()) as Array<{ id: string; name?: string; symbol?: string; icon?: string }>;
        const t = Array.isArray(list) ? list.find((x) => x.id === mint) : undefined;
        if (t) result = { ...result, name: result.name || t.name, symbol: result.symbol || t.symbol, icon: t.icon };
      }
    } catch {}
  }
  const featured = featuredTokens(network).find((t) => t.mint === mint);
  if (featured) result = { ...result, symbol: result.symbol || featured.symbol, name: result.name || featured.name };
  cache.set(key, result);
  return result;
}

export async function fetchWithTimeout(url: string, ms: number, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}
