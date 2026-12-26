// Adapted from Remote Duo Host (https://github.com/iRunTech/remote-duo),
// Copyright iRunTech, Apache License 2.0. Modified for bedside.

//! macOS privacy permission: Accessibility (to move the mouse and type).
//! Other systems don't gate this, so they always report granted.

#[cfg(target_os = "macos")]
pub const ACCESSIBILITY_SETTINGS: &str =
    "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility";

#[cfg(target_os = "macos")]
mod ffi {
    use core_foundation::dictionary::CFDictionaryRef;
    use core_foundation::string::CFStringRef;

    #[link(name = "ApplicationServices", kind = "framework")]
    unsafe extern "C" {
        pub fn AXIsProcessTrusted() -> bool;
        pub fn AXIsProcessTrustedWithOptions(options: CFDictionaryRef) -> bool;
        pub static kAXTrustedCheckOptionPrompt: CFStringRef;
    }
}

#[cfg(target_os = "macos")]
pub fn accessibility() -> bool {
    unsafe { ffi::AXIsProcessTrusted() }
}

#[cfg(not(target_os = "macos"))]
pub fn accessibility() -> bool {
    true
}

/// Shows macOS's own prompt (which adds the app to the list) and opens the
/// matching page of System Settings.
#[cfg(target_os = "macos")]
pub fn request_accessibility() {
    use core_foundation::base::TCFType;
    use core_foundation::boolean::CFBoolean;
    use core_foundation::dictionary::CFDictionary;
    use core_foundation::string::CFString;
    unsafe {
        let key = CFString::wrap_under_get_rule(ffi::kAXTrustedCheckOptionPrompt);
        let options = CFDictionary::from_CFType_pairs(&[(key, CFBoolean::true_value())]);
        ffi::AXIsProcessTrustedWithOptions(options.as_concrete_TypeRef());
    }
    let _ = open::that(ACCESSIBILITY_SETTINGS);
}

#[cfg(not(target_os = "macos"))]
pub fn request_accessibility() {}
