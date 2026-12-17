// Copyright (c) 2024-2026 Oliver Lau <ola@ct.de>, Heise Medien GmbH & Co. KG
//
// This program is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or (at
// your option) any later version.
//
// This program is distributed in the hope that it will be useful, but
// WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU
// General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with this program. If not, see http://www.gnu.org/licenses/.

//! Backing implementation for the calculator's `!` (factorial) and `#`
//! (primorial) operators. Numbers cross the JS/WASM boundary as decimal
//! strings (`BigInt.prototype.toString()` on the way in, `BigInt(...)` on
//! the way out), so the only hard ceiling left is available memory, not
//! the host JS engine's internal BigInt bit-length cap.
//!
//! Both `n!` and the primorial are computed by binary splitting: the
//! range of factors is recursively halved and the two halves are
//! multiplied together, so operands stay roughly balanced in size. That
//! avoids the worst case of the naive left-to-right accumulation, where
//! every multiplication touches the full-size accumulator for the sake
//! of a tiny factor.

use num_bigint::BigUint;
use num_traits::One;
use wasm_bindgen::prelude::*;

fn product_range(lo: u64, hi: u64) -> BigUint {
    // Product of the integers in [lo, hi).
    if lo >= hi {
        return BigUint::one();
    }
    if hi - lo == 1 {
        return BigUint::from(lo);
    }
    let mid = lo + (hi - lo) / 2;
    product_range(lo, mid) * product_range(mid, hi)
}

fn product_of_slice(values: &[u64]) -> BigUint {
    if values.is_empty() {
        return BigUint::one();
    }
    if values.len() == 1 {
        return BigUint::from(values[0]);
    }
    let mid = values.len() / 2;
    product_of_slice(&values[..mid]) * product_of_slice(&values[mid..])
}

fn sieve_primes(n: u64) -> Vec<u64> {
    if n < 2 {
        return Vec::new();
    }
    let size = (n + 1) as usize;
    let mut is_composite = vec![false; size];
    let mut primes = Vec::new();
    for i in 2..=n {
        if !is_composite[i as usize] {
            primes.push(i);
            let mut j = i * i;
            while j <= n {
                is_composite[j as usize] = true;
                j += i;
            }
        }
    }
    primes
}

fn parse_operand(n: &str, operator_name: &str) -> Result<u64, JsValue> {
    n.parse::<u64>().map_err(|_| {
        JsValue::from_str(&format!(
            "operand for {} is too large or not a non-negative integer",
            operator_name
        ))
    })
}

#[wasm_bindgen]
pub fn factorial(n: &str) -> Result<String, JsValue> {
    let n = parse_operand(n, "factorial")?;
    if n == 0 {
        return Ok("1".to_string());
    }
    Ok(product_range(1, n + 1).to_string())
}

#[wasm_bindgen]
pub fn primorial(n: &str) -> Result<String, JsValue> {
    let n = parse_operand(n, "primorial")?;
    Ok(product_of_slice(&sieve_primes(n)).to_string())
}
