#!/bin/bash
#
# Builds the WebAssembly backend for the `!` (factorial) and `#` (primorial)
# operators. Requires the Rust toolchain with the wasm32-unknown-unknown
# target, and wasm-bindgen-cli matching the `wasm-bindgen` crate version
# pinned in wasm-bignum/Cargo.toml:
#
#   rustup target add wasm32-unknown-unknown
#   cargo install wasm-bindgen-cli --version <version>
#
# Run this once before deploy.sh (or whenever wasm-bignum/src changes);
# the generated files in wasm-bignum/pkg are not checked into git.

set -e

cd "$(dirname "$0")"

cargo build --manifest-path wasm-bignum/Cargo.toml --target wasm32-unknown-unknown --release

wasm-bindgen \
    wasm-bignum/target/wasm32-unknown-unknown/release/bignum_wasm.wasm \
    --target web \
    --out-dir wasm-bignum/pkg \
    --out-name bignum_wasm

echo "Built wasm-bignum/pkg/bignum_wasm.js + bignum_wasm_bg.wasm"
