#![no_std]

// Fixed synthetic compute workload. No account access, CPI or data writes.
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    loop {}
}

#[no_mangle]
pub extern "C" fn entrypoint(_: *mut u8) -> u64 {
    let mut value = 1u64;
    for _ in 0..100_000 {
        value = core::hint::black_box(value.wrapping_mul(3).wrapping_add(1));
    }
    core::hint::black_box(value);
    0
}
