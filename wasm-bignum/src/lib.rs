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

//! Backing implementation for a few of the calculator's functions/operators
//! that can get expensive on huge operands: `!` (factorial), `#`
//! (primorial), `gcd()`, `lcm()` and `sqrt()`. Numbers cross the JS/WASM
//! boundary as decimal strings (`BigInt.prototype.toString()` on the way
//! in, `BigInt(...)` on the way out), so the only hard ceiling left is
//! available memory, not the host JS engine's internal BigInt bit-length
//! cap.
//!
//! Both `n!` and the primorial are computed by binary splitting: the
//! range of factors is recursively halved and the two halves are
//! multiplied together, so operands stay roughly balanced in size. That
//! avoids the worst case of the naive left-to-right accumulation, where
//! every multiplication touches the full-size accumulator for the sake
//! of a tiny factor.
//!
//! `gcd()` deliberately mirrors numbercruncher.js's plain-JS Euclidean
//! loop (sign-of-dividend remainder, zero short-circuit) bit for bit
//! instead of using num-integer's "canonical" non-negative gcd, so the
//! WASM and JS-fallback paths can never disagree on a negative operand.
//!
//! `isProbablePrime()` is a fixed-witness Miller-Rabin test (the first
//! 12 primes as bases), not a true/false certainty: that's also why it
//! isn't called `isPrime()`. Those witnesses are a well-known
//! deterministic set below 3.3*10^24; above that they're "merely" an
//! astronomically unlikely false positive, same as every other bignum
//! library's probable-prime test.

use num_bigint::{BigInt, BigUint, Sign};
use num_traits::{One, Zero};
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

fn parse_bigint(s: &str, fn_name: &str) -> Result<BigInt, JsValue> {
    s.parse::<BigInt>()
        .map_err(|_| JsValue::from_str(&format!("invalid operand for {}", fn_name)))
}

fn gcd_raw(mut a: BigInt, mut b: BigInt) -> BigInt {
    if a.is_zero() || b.is_zero() {
        return BigInt::zero();
    }
    while !b.is_zero() {
        let r = &a % &b;
        a = b;
        b = r;
    }
    a
}

#[wasm_bindgen]
pub fn gcd(a: &str, b: &str) -> Result<String, JsValue> {
    let a = parse_bigint(a, "gcd")?;
    let b = parse_bigint(b, "gcd")?;
    Ok(gcd_raw(a, b).to_string())
}

#[wasm_bindgen]
pub fn lcm(a: &str, b: &str) -> Result<String, JsValue> {
    let a = parse_bigint(a, "lcm")?;
    let b = parse_bigint(b, "lcm")?;
    if a.is_zero() || b.is_zero() {
        return Ok("0".to_string());
    }
    let g = gcd_raw(a.clone(), b.clone());
    Ok((&a * &b / &g).to_string())
}

#[wasm_bindgen]
pub fn sqrt(n: &str) -> Result<String, JsValue> {
    let n = n
        .parse::<BigUint>()
        .map_err(|_| JsValue::from_str("cannot calculate square root of negative numbers"))?;
    Ok(n.sqrt().to_string())
}

fn nonneg_residue(a: &BigInt, m: &BigUint) -> BigUint {
    let m_signed = BigInt::from(m.clone());
    let r = ((a % &m_signed) + &m_signed) % &m_signed;
    r.to_biguint()
        .expect("residue is non-negative by construction")
}

#[wasm_bindgen]
pub fn modpow(a: &str, b: &str, m: &str) -> Result<String, JsValue> {
    let a = parse_bigint(a, "modpow")?;
    let b = parse_bigint(b, "modpow")?;
    let m = parse_bigint(m, "modpow")?;
    if m.is_zero() {
        return Err(JsValue::from_str("modpow: modulus must not be zero"));
    }
    if b.sign() == Sign::Minus {
        return Err(JsValue::from_str("modpow: negative exponent is not supported"));
    }
    let modulus = m.magnitude().clone();
    let base = nonneg_residue(&a, &modulus);
    let exponent = b.to_biguint().expect("exponent is non-negative by construction");
    Ok(base.modpow(&exponent, &modulus).to_string())
}

// First 12 primes: a fixed, well-known Miller-Rabin witness set that is
// deterministic for every n < 3.3*10^24, and gives a vanishingly small
// false-positive chance above that.
const MR_WITNESSES: &[u64] = &[2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37];

fn is_composite_witness(n: &BigUint, n_minus_one: &BigUint, d: &BigUint, r: u32, a: &BigUint) -> bool {
    let mut x = a.modpow(d, n);
    if x.is_one() || &x == n_minus_one {
        return false;
    }
    for _ in 1..r {
        x = (&x * &x) % n;
        if &x == n_minus_one {
            return false;
        }
    }
    true
}

#[wasm_bindgen(js_name = isProbablePrime)]
pub fn is_probable_prime(n: &str) -> Result<bool, JsValue> {
    let n: BigUint = n
        .parse()
        .map_err(|_| JsValue::from_str("isProbablePrime: operand must be a non-negative integer"))?;
    if n < BigUint::from(2u32) {
        return Ok(false);
    }
    for &p in MR_WITNESSES {
        let p = BigUint::from(p);
        if n == p {
            return Ok(true);
        }
        if (&n % &p).is_zero() {
            return Ok(false);
        }
    }
    let n_minus_one = &n - BigUint::one();
    let mut d = n_minus_one.clone();
    let mut r: u32 = 0;
    let two = BigUint::from(2u32);
    while (&d % &two).is_zero() {
        d /= &two;
        r += 1;
    }
    for &a in MR_WITNESSES {
        if is_composite_witness(&n, &n_minus_one, &d, r, &BigUint::from(a)) {
            return Ok(false);
        }
    }
    Ok(true)
}
