//! Legacy fixed-width Solana wire format for the four calls used by the pinned SDK.
use codec::{
    config::legacy,
    error::{DecodeError, EncodeError},
};
use serde::{de::DeserializeOwned, Serialize};

pub fn serialize<T: Serialize + ?Sized>(value: &T) -> Result<Vec<u8>, EncodeError> {
    codec::serde::encode_to_vec(value, legacy())
}
pub fn serialize_into(dst: &mut [u8], value: &impl Serialize) -> Result<(), EncodeError> {
    codec::serde::encode_into_slice(value, dst, legacy()).map(|_| ())
}
pub fn serialized_size(value: &impl Serialize) -> Result<u64, EncodeError> {
    let mut counter = codec::enc::write::SizeWriter::default();
    codec::serde::encode_into_writer(value, &mut counter, legacy())?;
    Ok(counter.bytes_written as u64)
}
pub fn deserialize<T: DeserializeOwned>(input: &[u8]) -> Result<T, DecodeError> {
    // Loader accounts may have trailing ELF bytes after the header.
    codec::serde::decode_from_slice(input, legacy().with_limit::<10485760>()).map(|(v, _)| v)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn legacy_wire() {
        let value = (2u32, 1_000_000u64);
        let bytes = [2, 0, 0, 0, 64, 66, 15, 0, 0, 0, 0, 0];
        assert_eq!(serialize(&value).unwrap(), bytes);
        assert_eq!(serialized_size(&value).unwrap(), 12);
        let mut dst = [255; 13];
        serialize_into(&mut dst, &value).unwrap();
        assert_eq!(&dst[..12], &bytes);
        assert_eq!(dst[12], 255);
        assert_eq!(deserialize::<(u32, u64)>(&dst).unwrap(), value);
        assert!(deserialize::<(u32, u64)>(&dst[..11]).is_err());
        assert!(serialize_into(&mut dst[..11], &value).is_err());
        assert_eq!(
            serialize(&vec![1u8, 2]).unwrap(),
            [2, 0, 0, 0, 0, 0, 0, 0, 1, 2]
        );
    }
}
