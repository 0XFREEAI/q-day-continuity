use anchor_lang::prelude::Pubkey;
use anchor_lang::{AccountDeserialize, ProgramData};

#[test]
fn loader_header_with_trailing_program_bytes() {
    let authority = Pubkey::new_unique();
    let mut account = Vec::from(3u32.to_le_bytes());
    account.extend_from_slice(&536331144u64.to_le_bytes());
    account.push(1);
    account.extend_from_slice(authority.as_ref());
    account.extend_from_slice(b"\x7fELF");
    let decoded = ProgramData::try_deserialize(&mut account.as_slice()).unwrap();
    assert_eq!(decoded.slot, 536331144);
    assert_eq!(decoded.upgrade_authority_address, Some(authority));
    assert!(ProgramData::try_deserialize(&mut &account[..44]).is_err());
    account[12] = 2;
    assert!(ProgramData::try_deserialize(&mut account.as_slice()).is_err());
}

#[test]
fn sdk_system_transfer_layout() {
    let ix = anchor_lang::solana_program::system_instruction::transfer(
        &Pubkey::new_unique(),
        &Pubkey::new_unique(),
        1_000_000,
    );
    assert_eq!(ix.data, [2, 0, 0, 0, 64, 66, 15, 0, 0, 0, 0, 0]);
}
