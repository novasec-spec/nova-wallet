export type NetworkId = 'devnet' | 'testnet' | 'mainnet-beta';

export interface NetworkInfo {
  id: NetworkId;
  label: string;
  defaultRpc: string;
  isMainnet: boolean;
  canAirdrop: boolean;
  canSwap: boolean;
}

export const NETWORKS: Record<NetworkId, NetworkInfo> = {
  devnet: {
    id: 'devnet',
    label: 'Devnet (test coins)',
    defaultRpc: 'https://api.devnet.solana.com',
    isMainnet: false,
    canAirdrop: true,
    canSwap: false,
  },
  testnet: {
    id: 'testnet',
    label: 'Testnet (test coins)',
    defaultRpc: 'https://api.testnet.solana.com',
    isMainnet: false,
    canAirdrop: true,
    canSwap: false,
  },
  'mainnet-beta': {
    id: 'mainnet-beta',
    label: 'Mainnet (real money)',
    defaultRpc: 'https://api.mainnet-beta.solana.com',
    isMainnet: true,
    canAirdrop: false,
    canSwap: true,
  },
};

export function explorerTxUrl(signature: string, network: NetworkId): string {
  const cluster = network === 'mainnet-beta' ? '' : `?cluster=${network}`;
  return `https://explorer.solana.com/tx/${signature}${cluster}`;
}

export function explorerAddressUrl(address: string, network: NetworkId): string {
  const cluster = network === 'mainnet-beta' ? '' : `?cluster=${network}`;
  return `https://explorer.solana.com/address/${address}${cluster}`;
}

/** Custom RPC must be https so keys-adjacent traffic (signed txs, your address) is never sent in clear text. */
export function isValidRpcUrl(url: string): boolean {
  return /^https:\/\/[^\s/$.?#].[^\s]*$/i.test(url.trim());
}
