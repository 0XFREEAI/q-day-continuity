use anchor_lang::prelude::*;
use solana_curve25519::edwards::{validate_edwards, PodEdwardsPoint};
use solana_sha256_hasher::hashv;

declare_id!("HjkcAsEPtQstNzxMgojYvzVoy9tgy3X1e7wz4ojGSQrj");
const MAX_KEYS: usize = 16;

#[program]
pub mod qday {
    use super::*;

    pub fn enroll(
        ctx: Context<Enroll>,
        cutoff: u64,
        key_hash: [u8; 32],
        domain: [u8; 32],
    ) -> Result<()> {
        let owner = ctx.accounts.owner.key();
        require!(cutoff > Clock::get()?.slot, Fault::InvalidCutoff);
        require!(
            key_hash != [0; 32] && domain != [0; 32],
            Fault::InvalidKeySet
        );
        let state = snapshot(&ctx.accounts.owner, &ctx.accounts.token)?;
        ctx.accounts.frame.set_inner(PqFrame {
            owner,
            cutoff,
            key_hash,
            domain,
            state,
            destination: [0; 32],
            recovered: 0,
        });
        Ok(())
    }

    pub fn begin_upload(ctx: Context<BeginUpload>) -> Result<()> {
        require!(ctx.accounts.frame.recovered == 0, Fault::AlreadyRecovered);
        ctx.accounts.upload.bytes = Vec::new();
        Ok(())
    }

    pub fn append(ctx: Context<WriteUpload>, offset: u16, chunk: Vec<u8>) -> Result<()> {
        let data = &mut ctx.accounts.upload.bytes;
        require!(
            data.len() == offset as usize && !chunk.is_empty() && data.len() + chunk.len() <= 3732,
            Fault::InvalidChunk
        );
        data.extend_from_slice(&chunk);
        Ok(())
    }

    pub fn cancel_upload(_ctx: Context<CancelUpload>) -> Result<()> {
        Ok(())
    }

    pub fn finalize(ctx: Context<Finalize>, destination: [u8; 32]) -> Result<()> {
        let frame = &mut ctx.accounts.frame;
        let slot = Clock::get()?.slot;
        require!(frame.recovered == 0, Fault::AlreadyRecovered);
        require!(slot > frame.cutoff, Fault::CutoffNotReached);
        require!(destination != [0; 32], Fault::InvalidIdentity);
        require!(
            snapshot(&ctx.accounts.owner, &ctx.accounts.token)? == frame.state,
            Fault::StateCommitmentMismatch
        );
        let data = &ctx.accounts.upload.bytes;
        require!(data.len() == 3732, Fault::InvalidChunk);
        let (pk, sig) = data.split_at(1312);
        require!(
            hashv(&[pk]).to_bytes() == frame.key_hash,
            Fault::UnknownRecoveryKey
        );
        let msg = hashv(&[
            b"qday/pq/v2",
            ID.as_ref(),
            frame.key().as_ref(),
            &frame.domain,
            frame.owner.as_ref(),
            &frame.cutoff.to_le_bytes(),
            &frame.key_hash,
            &frame.state,
            &[2],
            &destination,
        ]);
        use solana_ml_dsa::ml_dsa_44::{Signature, VerifyingKey};
        VerifyingKey::<false>::ref_from_bytes(pk)
            .and_then(|k| k.verify(msg.as_ref(), Signature::ref_from_bytes(sig)?))
            .map_err(|_| error!(Fault::InvalidRecoveryProof))?;
        frame.destination = destination;
        frame.recovered = slot;
        emit!(PqRecovered {
            frame: frame.key(),
            state: frame.state,
            destination,
            slot
        });
        Ok(())
    }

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
    InvalidChunk,
    InvalidAsset,
}

fn snapshot(owner: &SystemAccount, token: &UncheckedAccount) -> Result<[u8; 32]> {
    let data = token.try_borrow_data()?;
    require!(
        owner.data_is_empty()
            && data.len() == 165
            && data[108] == 1
            && &data[32..64] == owner.key().as_ref(),
        Fault::InvalidAsset
    );
    Ok(hashv(&[
        b"qday/assets/v2",
        owner.key().as_ref(),
        &owner.lamports().to_le_bytes(),
        token.key().as_ref(),
        token.owner.as_ref(),
        &token.lamports().to_le_bytes(),
        &data,
    ])
    .to_bytes())
}

const TOKEN: Pubkey = pubkey!("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");

#[account]
#[derive(InitSpace)]
pub struct PqFrame {
    pub owner: Pubkey,
    pub cutoff: u64,
    pub key_hash: [u8; 32],
    pub domain: [u8; 32],
    pub state: [u8; 32],
    pub destination: [u8; 32],
    pub recovered: u64,
}

#[account]
pub struct Upload {
    pub bytes: Vec<u8>,
}

#[event]
pub struct PqRecovered {
    pub frame: Pubkey,
    pub state: [u8; 32],
    pub destination: [u8; 32],
    pub slot: u64,
}

#[derive(Accounts)]
pub struct Enroll<'info> {
    #[account(init,payer=payer,space=8+PqFrame::INIT_SPACE,seeds=[b"pq",owner.key().as_ref()],bump)]
    pub frame: Account<'info, PqFrame>,
    #[account(signer)]
    pub owner: SystemAccount<'info>,
    /// CHECK: legacy SPL ownership, layout and wallet checked in snapshot.
    #[account(owner=TOKEN)]
    pub token: UncheckedAccount<'info>,
    #[account(mut,constraint=payer.key()!=owner.key())]
    pub payer: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct BeginUpload<'info> {
    pub frame: Account<'info, PqFrame>,
    #[account(init,payer=relay,space=12+3732,seeds=[b"proof",frame.key().as_ref(),relay.key().as_ref()],bump)]
    pub upload: Account<'info, Upload>,
    #[account(mut)]
    pub relay: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct WriteUpload<'info> {
    pub frame: Account<'info, PqFrame>,
    #[account(mut,seeds=[b"proof",frame.key().as_ref(),relay.key().as_ref()],bump)]
    pub upload: Account<'info, Upload>,
    pub relay: Signer<'info>,
}

#[derive(Accounts)]
pub struct CancelUpload<'info> {
    pub frame: Account<'info, PqFrame>,
    #[account(mut,close=relay,seeds=[b"proof",frame.key().as_ref(),relay.key().as_ref()],bump)]
    pub upload: Account<'info, Upload>,
    #[account(mut)]
    pub relay: Signer<'info>,
}

#[derive(Accounts)]
pub struct Finalize<'info> {
    #[account(mut,seeds=[b"pq",owner.key().as_ref()],bump,has_one=owner)]
    pub frame: Account<'info, PqFrame>,
    #[account(mut,close=relay,seeds=[b"proof",frame.key().as_ref(),relay.key().as_ref()],bump)]
    pub upload: Account<'info, Upload>,
    #[account(mut)]
    pub relay: Signer<'info>,
    pub owner: SystemAccount<'info>,
    /// CHECK: legacy SPL ownership, layout and wallet checked in snapshot.
    #[account(owner=TOKEN)]
    pub token: UncheckedAccount<'info>,
}
