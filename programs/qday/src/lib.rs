use anchor_lang::prelude::*;
use solana_curve25519::edwards::{validate_edwards, PodEdwardsPoint};
use solana_sha256_hasher::hashv;

declare_id!("HjkcAsEPtQstNzxMgojYvzVoy9tgy3X1e7wz4ojGSQrj");
const MAX_KEYS: usize = 16;

#[program]
pub mod qday {
    use super::*;

    pub fn initialize_freeze_frame(
        ctx: Context<Initialize>,
        qid_hash: [u8; 32],
        cutoff_slot: u64,
        state_commitment: [u8; 32],
        recovery_keys: Vec<Pubkey>,
    ) -> Result<()> {
        let owner = ctx.accounts.authority.key();
        let digest = hashv(&[b"solana-qid-v1:solana:", owner.to_string().as_bytes()]).to_bytes();
        require!(qid_hash == digest, Fault::InvalidQid);
        require!(cutoff_slot > Clock::get()?.slot, Fault::InvalidCutoff);
        require!(
            (1..=MAX_KEYS).contains(&recovery_keys.len())
                && recovery_keys.iter().enumerate().all(|(i, k)| *k != owner
                    && *k != Pubkey::default()
                    && validate_edwards(&PodEdwardsPoint(k.to_bytes()))
                    && !recovery_keys[..i].contains(k)),
            Fault::InvalidKeySet
        );
        ctx.accounts.freeze_frame.set_inner(FreezeFrame {
            version: 1,
            bump: ctx.bumps.freeze_frame,
            status: 0,
            qid_hash,
            cutoff_slot,
            state_commitment,
            recovery_keys,
            recovered_at_slot: None,
            next_scheme: None,
            next_identity_hash: None,
            authority: owner,
        });
        Ok(())
    }

    pub fn recover_identity(
        ctx: Context<Recover>,
        next_scheme: u8,
        next_identity_hash: [u8; 32],
        preserved_state_commitment: [u8; 32],
        proof: Vec<u8>,
    ) -> Result<()> {
        let frame = &mut ctx.accounts.freeze_frame;
        let signer = ctx.accounts.recovery_authority.key();
        let slot = Clock::get()?.slot;
        require!(frame.version == 1, Fault::InvalidVersion);
        require!(frame.status == 0, Fault::AlreadyRecovered);
        require!(slot > frame.cutoff_slot, Fault::CutoffNotReached);
        require!(
            frame.recovery_keys.contains(&signer),
            Fault::UnknownRecoveryKey
        );
        require!(
            preserved_state_commitment == frame.state_commitment,
            Fault::StateCommitmentMismatch
        );
        require!(next_identity_hash != [0; 32], Fault::InvalidIdentity);
        require!(next_scheme == 0, Fault::UnsupportedScheme);
        require!(proof.is_empty(), Fault::InvalidRecoveryProof);
        // Only a local build can authorize with a classical transaction signature alone.
        require!(
            cfg!(feature = "local-classical"),
            Fault::VerifierUnavailable
        );
        frame.status = 1;
        frame.recovered_at_slot = Some(slot);
        frame.next_scheme = Some(next_scheme);
        frame.next_identity_hash = Some(next_identity_hash);
        emit!(IdentityRecovered {
            qid_hash: frame.qid_hash,
            previous_state_commitment: frame.state_commitment,
            next_scheme,
            next_identity_hash,
            recovered_at_slot: slot,
            recovery_authority: signer
        });
        Ok(())
    }
}

#[derive(Accounts)]
#[instruction(qid_hash: [u8;32])]
pub struct Initialize<'info> {
    #[account(init, payer = authority, space = 8 + FreezeFrame::INIT_SPACE,
        seeds = [b"qday", qid_hash.as_ref()], bump)]
    pub freeze_frame: Account<'info, FreezeFrame>,
    #[account(mut)]
    pub authority: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Recover<'info> {
    #[account(mut, seeds = [b"qday", freeze_frame.qid_hash.as_ref()], bump = freeze_frame.bump)]
    pub freeze_frame: Account<'info, FreezeFrame>,
    pub recovery_authority: Signer<'info>,
}

#[account]
#[derive(InitSpace)]
pub struct FreezeFrame {
    pub version: u16,
    pub bump: u8,
    pub status: u8,
    pub qid_hash: [u8; 32],
    pub cutoff_slot: u64,
    pub state_commitment: [u8; 32],
    #[max_len(16)]
    pub recovery_keys: Vec<Pubkey>,
    pub recovered_at_slot: Option<u64>,
    pub next_scheme: Option<u8>,
    pub next_identity_hash: Option<[u8; 32]>,
    pub authority: Pubkey,
}

#[event]
pub struct IdentityRecovered {
    pub qid_hash: [u8; 32],
    pub previous_state_commitment: [u8; 32],
    pub next_scheme: u8,
    pub next_identity_hash: [u8; 32],
    pub recovered_at_slot: u64,
    pub recovery_authority: Pubkey,
}

#[error_code]
pub enum Fault {
    InvalidQid,
    InvalidCutoff,
    InvalidKeySet,
    InvalidVersion,
    AlreadyRecovered,
    CutoffNotReached,
    UnknownRecoveryKey,
    StateCommitmentMismatch,
    InvalidIdentity,
    UnsupportedScheme,
    InvalidRecoveryProof,
    VerifierUnavailable,
}
