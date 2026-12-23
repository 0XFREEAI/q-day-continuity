use anchor_lang::prelude::*;
use solana_curve25519::edwards::{validate_edwards, PodEdwardsPoint};
use solana_sha256_hasher::hashv;

#[cfg(feature = "vault-devnet")]
declare_id!("8TBPZA3Fn7vyUtJHVKmPDBf4fh1vY8cXQwzNyeB4tGmn");
#[cfg(not(feature = "vault-devnet"))]
declare_id!("HjkcAsEPtQstNzxMgojYvzVoy9tgy3X1e7wz4ojGSQrj");
const MAX_KEYS: usize = 16;

#[program]
pub mod qday {
    use super::*;

    pub fn bind_guardians(
        ctx: Context<BindGuardians>,
        guardians: [[u8; 32]; 3],
        delay: u64,
    ) -> Result<()> {
        let f = &mut ctx.accounts.frame;
        require!(
            f.floors[2] == 0 && f.recovered == 0 && Clock::get()?.slot < f.cutoff,
            Fault::InvalidCutoff
        );
        require!((32..=10_000_000).contains(&delay), Fault::InvalidCutoff);
        for (i, k) in guardians.iter().enumerate() {
            require!(
                *k != [0; 32] && *k != f.key_hash && !guardians[..i].contains(k),
                Fault::InvalidKeySet
            );
        }
        f.domain = hashv(&[
            b"qday/policy/v5",
            &f.domain,
            &guardians[0],
            &guardians[1],
            &guardians[2],
            &delay.to_le_bytes(),
        ])
        .to_bytes();
        ctx.accounts.policy.set_inner(Policy {
            guardians,
            delay,
            ..Policy::default()
        });
        Ok(())
    }

    // Actions 0..4: rotation, guardian vote, veto, acceptance, early exit vote.
    pub fn key_action(ctx: Context<KeyAction>, action: u8, candidate: [u8; 32]) -> Result<()> {
        let a = ctx.accounts;
        let f = &mut a.frame;
        let p = &mut a.policy;
        require!(f.recovered == 0 && f.floors[2] == 1, Fault::VaultNotLocked);
        let slot = Clock::get()?.slot;
        let signer = hashv(&[a.upload.bytes.get(..1312).ok_or(Fault::InvalidChunk)?]).to_bytes();
        if action != 2 {
            require!(
                candidate != [0; 32]
                    && candidate != f.key_hash
                    && !p.guardians.contains(&candidate),
                Fault::InvalidKeySet
            );
        }
        let mut vote = None;
        let label: &[u8] = match action {
            0 => {
                require!(signer == f.key_hash, Fault::UnknownRecoveryKey);
                b"qday/rotate/v5"
            }
            1 | 4 => {
                let i = p
                    .guardians
                    .iter()
                    .position(|g| *g == signer)
                    .ok_or(Fault::UnknownRecoveryKey)?;
                require!(
                    p.votes[i] != candidate || p.exit_votes[i] != (action == 4),
                    Fault::DuplicateVote
                );
                vote = Some(i);
                if action == 1 {
                    b"qday/guardian/v5"
                } else {
                    b"qday/exit-vote/v5"
                }
            }
            2 => {
                require!(
                    signer == f.key_hash && candidate == [0; 32],
                    Fault::UnknownRecoveryKey
                );
                b"qday/veto/v5"
            }
            3 => {
                require!(
                    !p.exit && signer == candidate && p.proposed == candidate,
                    Fault::NoProposal
                );
                require!(slot >= p.ready, Fault::DelayActive);
                b"qday/accept/v5"
            }
            _ => return err!(Fault::InvalidAction),
        };
        let payload = if let Some(i) = vote {
            hashv(&[&candidate, &p.counters[i].to_le_bytes()]).to_bytes()
        } else {
            candidate
        };
        verify_as(f, &a.upload, &a.cache, label, &payload, signer)?;
        if let Some(i) = vote {
            p.votes[i] = candidate;
            p.counters[i] = p.counters[i].checked_add(1).ok_or(Fault::InvalidAction)?;
            p.exit_votes[i] = action == 4;
            let quorum = |target, exit| {
                (0..3)
                    .filter(|&j| p.votes[j] == target && p.exit_votes[j] == exit)
                    .count()
                    >= 2
            };
            let approved = quorum(candidate, action == 4);
            if p.ready != 0 && !quorum(p.proposed, p.exit) {
                p.ready = 0;
                p.proposed = [0; 32];
                p.exit = false;
            }
            if p.ready == 0 && approved {
                p.proposed = candidate;
                p.exit = action == 4;
                p.ready = slot.checked_add(p.delay).ok_or(Fault::InvalidCutoff)?;
            }
        } else {
            // Advance the signing domain on every primary action, including veto.
            f.domain = hashv(&[b"qday/epoch/v5", &f.domain, &[action], &candidate]).to_bytes();
            p.votes = [[0; 32]; 3];
            p.exit_votes = [false; 3];
            p.exit = false;
            p.counters = [0; 3];
            p.proposed = [0; 32];
            p.ready = 0;
            if action == 0 {
                p.proposed = candidate;
            }
            if action == 3 {
                f.key_hash = candidate;
            }
        }
        emit!(KeyActionRecorded {
            frame: f.key(),
            action,
            signer,
            candidate,
            ready: p.ready,
            domain: f.domain
        });
        Ok(())
    }

    pub fn register_vault(
        ctx: Context<RegisterVault>,
        cutoff: u64,
        key_hash: [u8; 32],
        domain: [u8; 32],
        deposit: u64,
    ) -> Result<()> {
        require!(cutoff > Clock::get()?.slot, Fault::InvalidCutoff);
        require!(
            key_hash != [0; 32] && domain != [0; 32],
            Fault::InvalidKeySet
        );
        let a = ctx.accounts;
        let owner = a.owner.key();
        let mint = a.mint.try_borrow_data()?;
        require!(
            a.mint.owner == a.token.owner
                && supported_layout(a.mint.owner, &mint, true)
                && mint[45] == 1
                && (mint[46..50] == [0; 4]
                    || raydium_position(
                        a.mint.owner,
                        a.mint.key(),
                        &mint,
                        ctx.remaining_accounts
                    )?),
            Fault::InvalidAsset
        );
        let amount = vault_asset(&a.token, owner, a.mint.key())?;
        require!(amount > 0, Fault::InvalidAsset);
        let state = hashv(&[
            b"qday/vault/assets/v4",
            a.token.key().as_ref(),
            a.token.owner.as_ref(),
            a.mint.key().as_ref(),
            &amount.to_le_bytes(),
            &deposit.to_le_bytes(),
        ])
        .to_bytes();
        a.frame.set_inner(PqFrame {
            owner,
            cutoff,
            key_hash,
            domain,
            state,
            destination: [0; 32],
            recovered: 0,
            floors: [deposit, amount, 0],
            migrated: false,
        });
        Ok(())
    }

    pub fn lock_vault(ctx: Context<LockVault>) -> Result<()> {
        let a = ctx.accounts;
        let f = &mut a.frame;
        require!(
            f.floors[2] == 0 && f.recovered == 0,
            Fault::AlreadyRecovered
        );
        require!(Clock::get()?.slot < f.cutoff, Fault::InvalidCutoff);
        check_vault(f, &a.token, f.owner)?;
        verify_vault(f, &a.upload, &a.cache, b"qday/vault/lock/v4", &[0; 32])?;
        if f.floors[0] > 0 {
            anchor_lang::system_program::transfer(
                CpiContext::new(
                    a.system_program.to_account_info(),
                    anchor_lang::system_program::Transfer {
                        from: a.owner.to_account_info(),
                        to: f.to_account_info(),
                    },
                ),
                f.floors[0],
            )?;
        }
        change_owner(
            &a.token,
            a.owner.to_account_info(),
            &a.token_program,
            f.key(),
            &[],
        )?;
        f.floors[2] = 1;
        Ok(())
    }

    pub fn recover_vault(ctx: Context<RecoverVault>) -> Result<()> {
        let a = ctx.accounts;
        let f = &mut a.frame;
        let slot = Clock::get()?.slot;
        require!(f.recovered == 0, Fault::AlreadyRecovered);
        require!(f.floors[2] == 1, Fault::VaultNotLocked);
        let dest = a.destination.key();
        require!(
            dest != f.owner && dest != f.key() && a.destination.data_is_empty(),
            Fault::InvalidIdentity
        );
        check_vault(f, &a.token, f.key())?;
        let action: &[u8] = if slot <= f.cutoff {
            let account = ctx
                .remaining_accounts
                .first()
                .ok_or(Fault::CutoffNotReached)?;
            let expected = Pubkey::find_program_address(&[b"policy", f.key().as_ref()], &ID).0;
            require!(
                account.key() == expected && *account.owner == ID,
                Fault::NoProposal
            );
            let p = Policy::try_deserialize(&mut &account.try_borrow_data()?[..])?;
            require!(
                p.exit && p.ready > 0 && p.proposed == dest.to_bytes(),
                Fault::NoProposal
            );
            require!(slot >= p.ready, Fault::DelayActive);
            b"qday/exit/v5"
        } else {
            b"qday/vault/recover/v4"
        };
        verify_vault(f, &a.upload, &a.cache, action, &dest.to_bytes())?;
        let token_key = a.token.key();
        let seeds: &[&[u8]] = &[
            b"vault4",
            f.owner.as_ref(),
            token_key.as_ref(),
            &[ctx.bumps.frame],
        ];
        change_owner(
            &a.token,
            f.to_account_info(),
            &a.token_program,
            dest,
            &[seeds],
        )?;
        let reserve = Rent::get()?.minimum_balance(f.to_account_info().data_len());
        let payout = f
            .get_lamports()
            .checked_sub(reserve)
            .ok_or(Fault::InvalidAsset)?;
        require!(payout >= f.floors[0], Fault::StateCommitmentMismatch);
        f.sub_lamports(payout)?;
        a.destination.add_lamports(payout)?;
        f.destination = hashv(&[dest.as_ref()]).to_bytes();
        f.recovered = slot;
        f.migrated = true;
        emit!(PqRecovered {
            frame: f.key(),
            state: f.state,
            destination: f.destination,
            slot
        });
        Ok(())
    }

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
        let floors = balances(&ctx.accounts.owner, &ctx.accounts.token)?;
        let state = snapshot(
            &ctx.accounts.owner,
            &ctx.accounts.token,
            floors,
            ctx.remaining_accounts,
        )?;
        ctx.accounts.frame.set_inner(PqFrame {
            owner,
            cutoff,
            key_hash,
            domain,
            state,
            destination: [0; 32],
            recovered: 0,
            floors,
            migrated: false,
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

    pub fn prepare(ctx: Context<Prepare>) -> Result<()> {
        use solana_ml_dsa::ml_dsa_44::{PreparedVerifyingKey, VerifyingKey};
        let pk = ctx
            .accounts
            .upload
            .bytes
            .get(..1312)
            .ok_or(Fault::InvalidChunk)?;
        let key = hashv(&[pk]).to_bytes();
        // A guardian or candidate may prepare a key. Every consumer checks
        // its own authorized fingerprint against both cache and upload.
        let mut buf = ctx.accounts.cache.try_borrow_mut_data()?;
        require!(
            buf.len() == CACHE_SIZE && buf[..8] == [0; 8],
            Fault::InvalidChunk
        );
        let prepared = PreparedVerifyingKey::<false>::mut_from_bytes(&mut buf[72..])
            .map_err(|_| error!(Fault::InvalidChunk))?;
        VerifyingKey::<false>::ref_from_bytes(pk)
            .map_err(|_| error!(Fault::InvalidRecoveryProof))?
            .prepare_into(prepared);
        buf[..8].copy_from_slice(b"QDAYKEY3");
        buf[8..40].copy_from_slice(&key);
        buf[40..72].copy_from_slice(ctx.accounts.relay.key.as_ref());
        Ok(())
    }

    pub fn release_cache(ctx: Context<ReleaseCache>) -> Result<()> {
        let cache = &ctx.accounts.cache;
        {
            let buf = cache.try_borrow_data()?;
            require!(
                buf.len() == CACHE_SIZE
                    && &buf[..8] == b"QDAYKEY3"
                    && &buf[40..72] == ctx.accounts.relay.key.as_ref(),
                Fault::InvalidChunk
            );
        }
        ctx.accounts.relay.add_lamports(cache.lamports())?;
        cache.sub_lamports(cache.lamports())?;
        cache.resize(0)?;
        cache.assign(&anchor_lang::system_program::ID);
        Ok(())
    }

    pub fn finalize(ctx: Context<Finalize>, destination: [u8; 32]) -> Result<()> {
        let frame = &mut ctx.accounts.frame;
        let slot = Clock::get()?.slot;
        require!(frame.recovered == 0, Fault::AlreadyRecovered);
        require!(slot > frame.cutoff, Fault::CutoffNotReached);
        require!(destination != [0; 32], Fault::InvalidIdentity);
        require!(
            snapshot(
                &ctx.accounts.owner,
                &ctx.accounts.token,
                frame.floors,
                ctx.remaining_accounts
            )? == frame.state,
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
            b"qday/pq/v3",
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
        let buf = ctx.accounts.cache.try_borrow_data()?;
        require!(
            buf.len() == CACHE_SIZE && &buf[..8] == b"QDAYKEY3" && buf[8..40] == frame.key_hash,
            Fault::UnknownRecoveryKey
        );
        use solana_ml_dsa::ml_dsa_44::{PreparedVerifyingKey, Signature};
        PreparedVerifyingKey::<false>::ref_from_bytes(&buf[72..])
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

    pub fn migrate(ctx: Context<Migrate>) -> Result<()> {
        let f = &mut ctx.accounts.frame;
        let dest = ctx.accounts.destination.key();
        require!(
            f.recovered > 0
                && !f.migrated
                && dest != f.owner
                && hashv(&[dest.as_ref()]).to_bytes() == f.destination,
            Fault::InvalidIdentity
        );
        require!(
            snapshot(
                &ctx.accounts.owner,
                &ctx.accounts.token,
                f.floors,
                ctx.remaining_accounts
            )? == f.state,
            Fault::StateCommitmentMismatch
        );
        use anchor_lang::solana_program::{
            instruction::{AccountMeta, Instruction},
            program::invoke,
        };
        // Token SetAuthority, AccountOwner, Some(new owner).
        let ix = Instruction {
            program_id: ctx.accounts.token_program.key(),
            accounts: vec![
                AccountMeta::new(ctx.accounts.token.key(), false),
                AccountMeta::new_readonly(f.owner, true),
            ],
            data: [&[6u8, 2, 1][..], dest.as_ref()].concat(),
        };
        invoke(
            &ix,
            &[
                ctx.accounts.token.to_account_info(),
                ctx.accounts.owner.to_account_info(),
                ctx.accounts.token_program.to_account_info(),
            ],
        )?;
        require!(
            &ctx.accounts.token.try_borrow_data()?[32..64] == dest.as_ref(),
            Fault::InvalidAsset
        );
        f.migrated = true;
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
    VaultNotLocked,
    DuplicateVote,
    NoProposal,
    DelayActive,
    InvalidAction,
}

fn balances(owner: &SystemAccount, token: &UncheckedAccount) -> Result<[u64; 3]> {
    let data = token.try_borrow_data()?;
    require!(
        supported_layout(token.owner, &data, false),
        Fault::InvalidAsset
    );
    Ok([
        owner.lamports(),
        token.lamports(),
        u64::from_le_bytes(data[64..72].try_into().unwrap()),
    ])
}

fn snapshot(
    owner: &SystemAccount,
    token: &UncheckedAccount,
    floors: [u64; 3],
    positions: &[AccountInfo],
) -> Result<[u8; 32]> {
    let now = balances(owner, token)?;
    require!(
        now.iter().zip(floors).all(|(n, min)| *n >= min),
        Fault::StateCommitmentMismatch
    );
    require!(positions.len() <= 4, Fault::InvalidAsset);
    let mut root = [0u8; 32];
    for (i, p) in positions.iter().enumerate() {
        require!(
            !p.is_writable
                && !p.executable
                && !p.data_is_empty()
                && p.data_len() <= 8192
                && !positions[..i].iter().any(|x| x.key == p.key),
            Fault::InvalidAsset
        );
        root = hashv(&[
            &root,
            p.key.as_ref(),
            p.owner.as_ref(),
            &p.try_borrow_data()?,
        ])
        .to_bytes();
    }
    let data = token.try_borrow_data()?;
    require!(
        owner.data_is_empty()
            && supported_layout(token.owner, &data, false)
            && data[108] == 1
            && data[72..76] == [0; 4]
            && data[109..113] == [0; 4]
            && data[129..133] == [0; 4]
            && &data[32..64] == owner.key().as_ref(),
        Fault::InvalidAsset
    );
    Ok(hashv(&[
        b"qday/assets/v3",
        owner.key().as_ref(),
        &floors[0].to_le_bytes(),
        token.key().as_ref(),
        token.owner.as_ref(),
        &floors[1].to_le_bytes(),
        &data[..64],
        &floors[2].to_le_bytes(),
        &data[72..],
        &root,
    ])
    .to_bytes())
}

const TOKEN: Pubkey = pubkey!("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");

// Only the devnet CLMM may retain its position NFT freeze authority.
fn raydium_position(
    program: &Pubkey,
    key: Pubkey,
    mint: &[u8],
    extra: &[AccountInfo],
) -> Result<bool> {
    const CLMM: Pubkey = pubkey!("DRayAUgENGQBKVaX8owNhgzkEDyoHTGVEGHVJT1E9pfH");
    if !cfg!(feature = "vault-devnet")
        || *program != TOKEN
        || extra.len() != 1
        || mint.len() != 82
        || mint[..4] != [0; 4]
        || mint[44] != 0
        || mint[36..44] != 1u64.to_le_bytes()
        || mint[46..50] != 1u32.to_le_bytes()
        || extra[0].owner != &CLMM
        || extra[0].executable
    {
        return Ok(false);
    }
    let (address, bump) = Pubkey::find_program_address(&[b"position", key.as_ref()], &CLMM);
    let d = extra[0].try_borrow_data()?;
    Ok(extra[0].key() == address
        && d.len() == 281
        && d[..8] == hashv(&[b"account:PersonalPositionState"]).to_bytes()[..8]
        && d[8] == bump
        && d[9..41] == key.to_bytes()
        && d[41..73] == mint[50..82]
        && d[81..97] != [0; 16])
}
const TOKEN22: Pubkey = pubkey!("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");
const CACHE_SIZE: usize = 72 + 20544;

// SetAuthority preserves the balance and does not invoke token transfers.
// Opt in only to reviewed TLV layouts. Fail closed on future extensions.
fn supported_layout(program: &Pubkey, data: &[u8], mint: bool) -> bool {
    let base = if mint { 82 } else { 165 };
    if data.len() == base {
        return *program == TOKEN || *program == TOKEN22;
    }
    if *program != TOKEN22
        || data.len() < 170
        || data[165] != if mint { 1 } else { 2 }
        || data[base..165].iter().any(|x| *x != 0)
    {
        return false;
    }
    let mut rest = &data[166..];
    let mut seen = 0u32;
    while !rest.is_empty() {
        if rest.len() < 4 {
            return false;
        }
        let tag = u16::from_le_bytes([rest[0], rest[1]]);
        let len = u16::from_le_bytes([rest[2], rest[3]]) as usize;
        if !matches!(
            (mint, tag, len),
            (true, 18, 64) | (true, 1, 108) | (false, 2, 8) | (false, 8, 1)
        ) || rest.len() < 4 + len
            || seen & (1 << tag) != 0
        {
            return false;
        }
        if tag == 8 && rest[4] > 1 {
            return false;
        }
        seen |= 1 << tag;
        rest = &rest[4 + len..];
    }
    true
}

fn vault_asset(token: &UncheckedAccount, owner: Pubkey, mint: Pubkey) -> Result<u64> {
    let d = token.try_borrow_data()?;
    require!(
        supported_layout(token.owner, &d, false)
            && d[108] == 1
            && d[..32] == mint.to_bytes()
            && d[32..64] == owner.to_bytes()
            && d[72..76] == [0; 4]
            && d[109..113] == [0; 4]
            && d[129..133] == [0; 4],
        Fault::InvalidAsset
    );
    Ok(u64::from_le_bytes(d[64..72].try_into().unwrap()))
}

fn check_vault(f: &PqFrame, token: &UncheckedAccount, owner: Pubkey) -> Result<()> {
    let mint = Pubkey::new_from_array(
        token
            .try_borrow_data()?
            .get(..32)
            .ok_or(Fault::InvalidAsset)?
            .try_into()
            .unwrap(),
    );
    require!(
        vault_asset(token, owner, mint)? >= f.floors[1],
        Fault::StateCommitmentMismatch
    );
    let state = hashv(&[
        b"qday/vault/assets/v4",
        token.key().as_ref(),
        token.owner.as_ref(),
        mint.as_ref(),
        &f.floors[1].to_le_bytes(),
        &f.floors[0].to_le_bytes(),
    ])
    .to_bytes();
    require!(state == f.state, Fault::StateCommitmentMismatch);
    Ok(())
}

fn verify_vault(
    f: &Account<PqFrame>,
    upload: &Upload,
    cache: &UncheckedAccount,
    action: &[u8],
    dest: &[u8; 32],
) -> Result<()> {
    verify_as(f, upload, cache, action, dest, f.key_hash)
}

fn verify_as(
    f: &Account<PqFrame>,
    upload: &Upload,
    cache: &UncheckedAccount,
    action: &[u8],
    dest: &[u8; 32],
    expected: [u8; 32],
) -> Result<()> {
    use solana_ml_dsa::ml_dsa_44::{PreparedVerifyingKey, Signature};
    require!(upload.bytes.len() == 3732, Fault::InvalidChunk);
    let (pk, sig) = upload.bytes.split_at(1312);
    let buf = cache.try_borrow_data()?;
    require!(
        buf.len() == CACHE_SIZE
            && &buf[..8] == b"QDAYKEY3"
            && buf[8..40] == expected
            && hashv(&[pk]).to_bytes() == expected,
        Fault::UnknownRecoveryKey
    );
    let msg = hashv(&[
        action,
        ID.as_ref(),
        f.key().as_ref(),
        &f.domain,
        f.owner.as_ref(),
        &f.cutoff.to_le_bytes(),
        &f.key_hash,
        &f.state,
        dest,
    ]);
    PreparedVerifyingKey::<false>::ref_from_bytes(&buf[72..])
        .and_then(|k| k.verify(msg.as_ref(), Signature::ref_from_bytes(sig)?))
        .map_err(|_| error!(Fault::InvalidRecoveryProof))
}

fn change_owner<'info>(
    token: &UncheckedAccount<'info>,
    authority: AccountInfo<'info>,
    program: &UncheckedAccount<'info>,
    dest: Pubkey,
    seeds: &[&[&[u8]]],
) -> Result<()> {
    use anchor_lang::solana_program::{
        instruction::{AccountMeta, Instruction},
        program::invoke_signed,
    };
    let ix = Instruction {
        program_id: program.key(),
        accounts: vec![
            AccountMeta::new(token.key(), false),
            AccountMeta::new_readonly(*authority.key, true),
        ],
        data: [&[6u8, 2, 1][..], dest.as_ref()].concat(),
    };
    invoke_signed(
        &ix,
        &[
            token.to_account_info(),
            authority,
            program.to_account_info(),
        ],
        seeds,
    )?;
    require!(
        token.try_borrow_data()?[32..64] == dest.to_bytes(),
        Fault::InvalidAsset
    );
    Ok(())
}

#[derive(Accounts)]
pub struct RegisterVault<'info> {
    #[account(init,payer=payer,space=8+PqFrame::INIT_SPACE,seeds=[b"vault4",owner.key().as_ref(),token.key().as_ref()],bump)]
    pub frame: Account<'info, PqFrame>,
    #[account(signer)]
    pub owner: SystemAccount<'info>,
    /// CHECK: verified by vault_asset.
    pub token: UncheckedAccount<'info>,
    /// CHECK: checked against the token mint and base mint layout.
    pub mint: UncheckedAccount<'info>,
    #[account(mut)]
    pub payer: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct LockVault<'info> {
    #[account(mut,has_one=owner,seeds=[b"vault4",owner.key().as_ref(),token.key().as_ref()],bump)]
    pub frame: Account<'info, PqFrame>,
    #[account(mut, signer)]
    pub owner: SystemAccount<'info>,
    /// CHECK: verified by check_vault.
    #[account(mut,owner=token_program.key())]
    pub token: UncheckedAccount<'info>,
    /// CHECK: vault_asset restricts this to SPL.
    #[account(executable)]
    pub token_program: UncheckedAccount<'info>,
    #[account(mut,close=relay,seeds=[b"proof",frame.key().as_ref(),relay.key().as_ref()],bump)]
    pub upload: Account<'info, Upload>,
    #[account(mut)]
    pub relay: Signer<'info>,
    /// CHECK: header and key hash checked in verify_vault.
    #[account(owner=crate::ID)]
    pub cache: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct RecoverVault<'info> {
    #[account(mut,seeds=[b"vault4",frame.owner.as_ref(),token.key().as_ref()],bump)]
    pub frame: Account<'info, PqFrame>,
    #[account(mut, signer)]
    pub destination: SystemAccount<'info>,
    /// CHECK: verified by check_vault.
    #[account(mut,owner=token_program.key())]
    pub token: UncheckedAccount<'info>,
    /// CHECK: vault_asset restricts this to SPL.
    #[account(executable)]
    pub token_program: UncheckedAccount<'info>,
    #[account(mut,close=relay,seeds=[b"proof",frame.key().as_ref(),relay.key().as_ref()],bump)]
    pub upload: Account<'info, Upload>,
    #[account(mut)]
    pub relay: Signer<'info>,
    /// CHECK: header and key hash checked in verify_vault.
    #[account(owner=crate::ID)]
    pub cache: UncheckedAccount<'info>,
}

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
    pub floors: [u64; 3],
    pub migrated: bool,
}

#[account]
#[derive(InitSpace, Default)]
pub struct Policy {
    pub guardians: [[u8; 32]; 3],
    pub delay: u64,
    pub votes: [[u8; 32]; 3],
    pub proposed: [u8; 32],
    pub ready: u64,
    pub counters: [u64; 3],
    pub exit_votes: [bool; 3],
    pub exit: bool,
}

#[event]
pub struct KeyActionRecorded {
    pub frame: Pubkey,
    pub action: u8,
    pub signer: [u8; 32],
    pub candidate: [u8; 32],
    pub ready: u64,
    pub domain: [u8; 32],
}

#[derive(Accounts)]
pub struct BindGuardians<'info> {
    #[account(mut,has_one=owner,seeds=[b"vault4",owner.key().as_ref(),token.key().as_ref()],bump)]
    pub frame: Account<'info, PqFrame>,
    /// CHECK: seed only, committed by register_vault.
    pub token: UncheckedAccount<'info>,
    pub owner: Signer<'info>,
    #[account(init,payer=payer,space=8+Policy::INIT_SPACE,seeds=[b"policy",frame.key().as_ref()],bump)]
    pub policy: Account<'info, Policy>,
    #[account(mut)]
    pub payer: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct KeyAction<'info> {
    // A policy can only be created against a canonical vault4 frame.
    #[account(mut)]
    pub frame: Account<'info, PqFrame>,
    #[account(mut,seeds=[b"policy",frame.key().as_ref()],bump)]
    pub policy: Account<'info, Policy>,
    #[account(mut,close=relay,seeds=[b"proof",frame.key().as_ref(),relay.key().as_ref()],bump)]
    pub upload: Account<'info, Upload>,
    #[account(mut)]
    pub relay: Signer<'info>,
    /// CHECK: verified by verify_as.
    #[account(owner=crate::ID)]
    pub cache: UncheckedAccount<'info>,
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
    pub token: UncheckedAccount<'info>,
    /// CHECK: exact key, marker and length verified before use.
    #[account(owner=crate::ID)]
    pub cache: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct Prepare<'info> {
    pub frame: Account<'info, PqFrame>,
    #[account(seeds=[b"proof",frame.key().as_ref(),relay.key().as_ref()],bump)]
    pub upload: Account<'info, Upload>,
    pub relay: Signer<'info>,
    /// CHECK: newly allocated program-owned storage with zero header.
    #[account(mut,signer,owner=crate::ID)]
    pub cache: UncheckedAccount<'info>,
}
#[derive(Accounts)]
pub struct ReleaseCache<'info> {
    /// CHECK: header identifies the refund signer.
    #[account(mut,owner=crate::ID)]
    pub cache: UncheckedAccount<'info>,
    #[account(mut)]
    pub relay: Signer<'info>,
}
#[derive(Accounts)]
pub struct Migrate<'info> {
    #[account(mut,has_one=owner,seeds=[b"pq",owner.key().as_ref()],bump)]
    pub frame: Account<'info, PqFrame>,
    #[account(signer)]
    pub owner: SystemAccount<'info>,
    pub destination: Signer<'info>,
    /// CHECK: the snapshot verifies data and token program.
    #[account(mut,owner=token_program.key())]
    pub token: UncheckedAccount<'info>,
    /// CHECK: balances permits only the two SPL program IDs.
    #[account(executable)]
    pub token_program: UncheckedAccount<'info>,
}

#[cfg(test)]
mod layout_tests {
    use super::*;

    #[test]
    fn clmm_enrollment_is_devnet_only_and_bound_to_position() {
        let clmm = pubkey!("DRayAUgENGQBKVaX8owNhgzkEDyoHTGVEGHVJT1E9pfH");
        let key = Pubkey::new_unique();
        let (position, bump) = Pubkey::find_program_address(&[b"position", key.as_ref()], &clmm);
        let mut mint = [0; 82];
        mint[36] = 1;
        mint[45] = 1;
        mint[46] = 1;
        mint[50..].copy_from_slice(Pubkey::new_unique().as_ref());
        let mut bytes = [0; 281];
        bytes[..8].copy_from_slice(&hashv(&[b"account:PersonalPositionState"]).to_bytes()[..8]);
        bytes[8] = bump;
        bytes[9..41].copy_from_slice(key.as_ref());
        bytes[41..73].copy_from_slice(&mint[50..]);
        bytes[81] = 1;
        let mut lamports = 1;
        let accounts = [AccountInfo::new(
            &position,
            false,
            false,
            &mut lamports,
            &mut bytes,
            &clmm,
            false,
            0,
        )];
        let check = |m: &[u8]| raydium_position(&TOKEN, key, m, &accounts).unwrap();
        assert_eq!(check(&mint), cfg!(feature = "vault-devnet"));
        assert!(!raydium_position(&TOKEN22, key, &mint, &accounts).unwrap());
        assert!(!raydium_position(&TOKEN, key, &mint, &[]).unwrap());
        for offset in [0, 36, 44, 46, 50] {
            let mut changed = mint;
            changed[offset] ^= 1;
            assert!(!check(&changed));
        }
        for offset in [0, 8, 9, 41, 81] {
            accounts[0].try_borrow_mut_data().unwrap()[offset] ^= 1;
            assert!(!check(&mint));
            accounts[0].try_borrow_mut_data().unwrap()[offset] ^= 1;
        }
    }

    #[test]
    fn extension_allowlist() {
        let mut mint = vec![0; 166];
        mint[165] = 1;
        mint.extend([18, 0, 64, 0]);
        mint.extend([0; 64]);
        mint.extend([1, 0, 108, 0]);
        mint.extend([0; 108]);
        assert!(supported_layout(&TOKEN22, &mint, true));
        assert!(!supported_layout(&TOKEN, &mint, true));
        assert!(!supported_layout(&TOKEN22, &mint, false));
        mint[90] = 1;
        assert!(!supported_layout(&TOKEN22, &mint, true));
        let mut account = vec![0; 166];
        account[165] = 2;
        account.extend([2, 0, 8, 0]);
        account.extend([0; 8]);
        account.extend([8, 0, 1, 0, 1]);
        assert!(supported_layout(&TOKEN22, &account, false));
        assert!(!supported_layout(&TOKEN22, &account[..182], false));
        for suffix in [&[7, 0, 0, 0][..], &[8, 0, 1, 0, 0], &[255, 255, 0, 0], &[1]] {
            let mut modified = account.clone();
            modified.extend(suffix);
            assert!(!supported_layout(&TOKEN22, &modified, false));
        }
        account[182] = 2;
        assert!(!supported_layout(&TOKEN22, &account, false));
    }
}
