export const DEVNET_PROGRAM: "8TBPZA3Fn7vyUtJHVKmPDBf4fh1vY8cXQwzNyeB4tGmn";
export const DEVNET_GENESIS: "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
export type Web3Adapter = Pick<typeof import("@qdayguy/q-day-continuity/web3"), "PublicKey" | "Transaction">;
export type SignaturePair = Readonly<{lock: string; claim: string}>;
export type DevnetReceipt = Readonly<SignaturePair & {
  network: "devnet"; program: typeof DEVNET_PROGRAM; lockSlot: number; claimSlot: number;
  frame: string; original: string; destination: string; tokenAccount: string;
  tokenProgram: string; mint: string; rawAmount: string; lamports: number;
}>;
export function fetchDevnetPair(ids: SignaturePair, options?: {signal?: AbortSignal}): Promise<{
  genesis: string; lock: unknown; claim: unknown;
}>;
export function verifyDevnetPair(web3: Web3Adapter, ids: SignaturePair, pair: unknown): DevnetReceipt;
export function verifyDevnetRecovery(web3: Web3Adapter, ids: SignaturePair, options?: {signal?: AbortSignal}): Promise<DevnetReceipt>;
export function vaultPayload(action: "lock" | "recover", fields: Parameters<typeof import("./index.js").vaultMessage>[1]): Uint8Array;
export function base58(bytes: Uint8Array): string;
