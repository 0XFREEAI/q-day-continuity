export type Scheme = "ed25519" | "falcon-512" | "ml-dsa-44" | "xmss";

export interface ContinuityIdentity {
  version: 1;
  qid: string;
  namespace: string;
  scheme: Scheme;
  identity: string;
  metadata: Record<string, unknown>;
}

export interface FreezeFrame {
  version: 1;
  qid: string;
  cutOffSlot: number;
  stateCommitment: string;
  readonly recoveryKeyIds: readonly string[];
  status: "frozen";
}

export interface RecoveryRequest {
  qid: string;
  recoveryKeyId: string;
  nextScheme: Scheme;
  nextIdentity: string;
  preservedStateCommitment: string;
  proof?: unknown;
}

export const SUPPORTED_SCHEMES: readonly Scheme[];
export function canonicalize(value: unknown): string;
export function sha256Hex(value: string): string;
export function stateCommitment(snapshot: unknown): string;
export function qidFor(namespace: string, identity: string): string;
export function createIdentity(input: { namespace?: string; identity: string; scheme?: Scheme; metadata?: Record<string, unknown> }): ContinuityIdentity;
export function createFreezeFrame(input: { qid: string; cutOffSlot: number; snapshot: Record<string, unknown>; recoveryKeyIds?: string[] }): FreezeFrame;
export function verifyRecovery(input: { freezeFrame: FreezeFrame; recovery: RecoveryRequest; currentSlot: number; verifier: (recovery: RecoveryRequest, frame: FreezeFrame) => boolean }): { ok: true; qid: string; previousStateCommitment: string; nextScheme: Scheme; nextIdentity: string; recoveredAtSlot: number; invariant: string; stateCommitment: string } | { ok: false; reason: string };
export const PROTOCOL_VERSION: 1;
export function readDevnetPositions(rpc: {getGenesisHash(): Promise<string>; getMultipleAccountsInfo: Function; getMultipleAccountsInfoAndContext: Function}, PublicKey: Function, addresses: string[]): Promise<{
  slot: number; root: Uint8Array;
  positions: Array<{protocol: "Orca" | "Raydium"; address: string; mint: string; pool: string; lower: number; upper: number; liquidity: bigint}>;
}>;
export function decodePolicy(bytes: Uint8Array): {
  guardians: Uint8Array[]; delay: bigint; votes: Uint8Array[]; proposed: Uint8Array;
  ready: bigint; counters: bigint[]; exitVotes: boolean[]; exit: boolean;
};
export function policyMessage(action: "rotate" | "guardian" | "veto" | "accept" | "exit-vote" | "exit", fields: Parameters<typeof pqRecoveryMessage>[0], counter?: bigint): Uint8Array;
export function vaultMessage(action: "lock" | "recover", fields: Parameters<typeof pqRecoveryMessage>[0]): Uint8Array;
export function positionRoot(positions: readonly {address: Uint8Array; program: Uint8Array; account: {owner: Uint8Array; data: Uint8Array; executable: boolean}}[]): Uint8Array;
export function pqChunks(publicKey: Uint8Array, signature: Uint8Array): { offset: number; bytes: Uint8Array }[];
export function pqRecoveryMessage(fields: { program: Uint8Array; frame: Uint8Array; domain: Uint8Array; owner: Uint8Array; cutoff: bigint; keyHash: Uint8Array; state: Uint8Array; destination: Uint8Array }): Uint8Array;
export function mlDsaMessage(domain: string, frame: FreezeFrame, recovery: RecoveryRequest): Uint8Array;
export function mlDsaVerifier(domain: string, frame: FreezeFrame, resolveTrustedKey: (id: string) => unknown): (request: RecoveryRequest) => boolean;
export const ENVELOPE_KIND: "q-day-continuity/recovery";
export function validateFreezeFrame(frame: FreezeFrame): FreezeFrame;
export function validateRecoveryRequest(recovery: RecoveryRequest): RecoveryRequest;
export function encodeRecoveryEnvelope(input: { freezeFrame: FreezeFrame; recovery: RecoveryRequest }): string;
export function decodeRecoveryEnvelope(encoded: string): { kind: typeof ENVELOPE_KIND; version: 1; freezeFrame: FreezeFrame; recovery: RecoveryRequest };
export interface SolanaInstructionPlan {
  protocolVersion: 1;
  programId: string;
  instruction: "freeze_frame" | "recover_identity";
  accounts: Record<string, { pubkey: string; isSigner: boolean; isWritable: boolean }>;
  data: Record<string, unknown>;
}
export function buildFreezeFramePlan(input: { programId: string; qid: string; cutOffSlot: number; stateCommitment: string; recoveryKeyIds?: string[] }): SolanaInstructionPlan;
export function buildRecoveryPlan(input: { programId: string; freezeFrame: FreezeFrame; recovery: RecoveryRequest }): SolanaInstructionPlan;
export function prepareVaultProof(action: "lock" | "recover", fields: Parameters<typeof vaultMessage>[1], publicKey: Uint8Array, signature: Uint8Array): {message: Uint8Array; chunks: ReturnType<typeof pqChunks>};
export * from "./client.js";
