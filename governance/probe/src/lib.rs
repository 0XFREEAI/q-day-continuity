#![no_std]

// A disposable loader fixture. A successful empty call marks revision two.
// Neither revision reads accounts, holds funds, or performs CPI.
#[no_mangle]
pub extern "C" fn entrypoint(_input: *mut u8) -> u64 {
    if cfg!(feature = "revision-two") {
        0
    } else {
        71
    }
}

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    loop {
        core::hint::spin_loop()
    }
}
