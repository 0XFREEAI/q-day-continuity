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
  recoveryKeyIds: string[];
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
export function verifyRecovery(input: { freezeFrame: FreezeFrame; recovery: RecoveryRequest; currentSlot: number; verifier: (recovery: RecoveryRequest) => boolean }): { ok: true; qid: string; previousStateCommitment: string; nextScheme: Scheme; nextIdentity: string; recoveredAtSlot: number; invariant: string; stateCommitment: string } | { ok: false; reason: string };
