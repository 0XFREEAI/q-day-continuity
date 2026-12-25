import type {
  Connection,
  PublicKey,
  Keypair,
  Transaction,
  TransactionInstruction,
} from "@qdayguy/q-day-continuity/web3";
export const DEVNET_PROGRAM_ID: PublicKey;
export const DEVNET_GENESIS_HASH: string;
export const TOKEN_PROGRAM_ID: PublicKey;
export const TOKEN_2022_PROGRAM_ID: PublicKey;
export type WalletAdapter = {
  publicKey: PublicKey;
  signTransaction(tx: Transaction): Promise<Transaction>;
};
export function deriveVaultAddresses(input: {
  owner: PublicKey | string;
  token: PublicKey | string;
  relay: PublicKey | string;
  programId?: PublicKey | string;
}): Readonly<{ frame: PublicKey; policy: PublicKey; upload: PublicKey }>;
export function decodeVaultFrame(
  account: { owner: PublicKey | string; data: Buffer | Uint8Array },
  programId?: PublicKey | string,
): Readonly<{
  owner: PublicKey;
  cutoff: bigint;
  keyHash: Buffer;
  domain: Buffer;
  state: Buffer;
  destination: Buffer;
  recovered: bigint;
  floors: readonly bigint[];
  migrated: boolean;
}>;
export function buildBeginUpload(input: {
  frame: PublicKey | string;
  relay: PublicKey | string;
  programId?: PublicKey | string;
}): { upload: PublicKey; instruction: TransactionInstruction };
export function buildAppend(input: {
  frame: PublicKey | string;
  relay: PublicKey | string;
  offset: number;
  chunk: Uint8Array;
  programId?: PublicKey | string;
}): TransactionInstruction;
export function buildPrepare(input: {
  frame: PublicKey | string;
  relay: PublicKey | string;
  cache: PublicKey | string;
  programId?: PublicKey | string;
}): TransactionInstruction;
export function buildLock(input: {
  frame: PublicKey | string;
  owner: PublicKey | string;
  token: PublicKey | string;
  tokenProgram: PublicKey | string;
  relay: PublicKey | string;
  cache: PublicKey | string;
  programId?: PublicKey | string;
}): TransactionInstruction;
export function buildRecover(input: {
  frame: PublicKey | string;
  token: PublicKey | string;
  tokenProgram: PublicKey | string;
  destination: PublicKey | string;
  relay: PublicKey | string;
  cache: PublicKey | string;
  programId?: PublicKey | string;
}): TransactionInstruction;
export function buildRegister(input: {
  owner: PublicKey | string;
  token: PublicKey | string;
  mint: PublicKey | string;
  payer: PublicKey | string;
  cutoff: bigint;
  keyHash: Uint8Array;
  domain: Uint8Array;
  deposit?: bigint;
  programId?: PublicKey | string;
}): { frame: PublicKey; instruction: TransactionInstruction };
export function buildBindGuardians(input: {
  frame: PublicKey | string;
  token: PublicKey | string;
  owner: PublicKey | string;
  payer: PublicKey | string;
  guardians: readonly Uint8Array[];
  delay: bigint;
  programId?: PublicKey | string;
}): { policy: PublicKey; instruction: TransactionInstruction };
type Address = PublicKey | string;
export interface VaultRef {
  connection: Connection;
  token: Address;
  relay: Address;
  frame: Address;
  tokenProgram?: Address;
}
export interface ProofInput extends VaultRef {
  recoveryPublicKey: Uint8Array;
  recoverySignature?: Uint8Array;
  signProof?: (message: Uint8Array) => Uint8Array | Promise<Uint8Array>;
  cacheSigner?: Keypair;
}
type LockInput = ProofInput & { retainCache?: boolean };
export interface Plan {
  frame: PublicKey;
  relay: PublicKey;
  transactions: Transaction[];
  signers: Keypair[];
}
export interface ProofPlan extends Plan {
  upload: PublicKey;
  cache: PublicKey;
  retainedCache?: PublicKey;
  proof: {
    message: Uint8Array;
    chunks: { offset: number; bytes: Uint8Array }[];
  };
}
export interface Execution {
  wallet: WalletAdapter;
  signers?: (Keypair | WalletAdapter)[];
  signal?: AbortSignal;
  commitment?: "confirmed" | "finalized";
  onProgress?: (event: {
    index: number;
    signature: string;
    blockhash: string;
    lastValidBlockHeight: number;
    status: "signed" | "confirmed" | "finalized";
  }) => void | Promise<void>;
}
export type Enrollment = Omit<VaultRef, "frame"> & {
  owner: Address;
  mint: Address;
  cutoff: bigint;
  keyHash: Uint8Array;
  deposit?: bigint;
  guardians?: readonly Uint8Array[];
  delay?: bigint;
  position?: Address;
};
type Claim = ProofInput & { destination: Address; preparedCache?: Address };
type Policy = ProofInput &
  (
    | {
        action: "rotate" | "accept" | "guardian" | "exit-vote";
        candidate: Uint8Array;
      }
    | { action: "veto" }
    | { action: "exit"; destination: Address }
  );
type Result = Promise<{
  frame: string;
  retainedCache?: string;
  signature: string;
  signatures: readonly string[];
}>;
export function readVault(input: VaultRef): Promise<{
  frame: PublicKey;
  token: PublicKey;
  policy: PublicKey;
  relay: PublicKey;
  upload: PublicKey;
  slot: bigint;
  prefix: Uint8Array | null;
  tokenAccount:
    | import("@qdayguy/q-day-continuity/web3").AccountInfo<Buffer>
    | null;
  record: ReturnType<typeof decodeVaultFrame>;
  config: ReturnType<typeof import("./index.js").decodePolicy> | null;
}>;
export function buildCancel(input: {
  frame: Address;
  relay: Address;
}): TransactionInstruction;
export function buildRelease(input: {
  cache: Address;
  relay: Address;
}): TransactionInstruction;
export function createEnrollmentPlan(input: Enrollment): Promise<Plan>;
export function createLockPlan(input: LockInput): Promise<ProofPlan>;
export function createRecoveryPlan(input: Claim): Promise<ProofPlan>;
export function createVaultPlan(
  input:
    | Policy
    | (LockInput & { action: "lock" })
    | (Claim & { action: "recover" }),
): Promise<ProofPlan>;
export function sendPlan(
  input: Execution & { connection: Connection; plan: Plan },
): Promise<readonly string[]>;
export function enrollVault(input: Enrollment & Execution): Result;
export function lockVault(input: LockInput & Execution): Result;
export function recoverVault(input: Claim & Execution): Result;
export function applyPolicy(input: Policy & Execution): Result;
