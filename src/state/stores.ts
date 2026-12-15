import type { WalletSecret } from '../lib/keys';

/**
 * In-memory hand-off between screens. Seed phrases never go into route params
 * (those can end up in navigation state and logs); they sit here until saved, then get cleared.
 */
export const onboardingDraft: { secret: WalletSecret | null; backedUp: boolean } = { secret: null, backedUp: false };

export function clearDraft() {
  onboardingDraft.secret = null;
  onboardingDraft.backedUp = false;
}

/** The last QR code the scanner read, picked up by the Send screen when it regains focus. */
export const scanResult: { value: { address: string; amount?: string; splToken?: string } | null } = { value: null };

/** The address picked in the address book, picked up by the Send screen when it regains focus. */
export const contactPick: { value: string | null } = { value: null };
