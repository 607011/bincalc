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
//! (primorial), `gcd()`, `lcm()`, `sqrt()`, `modpow()`,
//! `isProbablePrime()`, and the basic arithmetic/comparison operators
//! (`add`/`sub`/`mul`/`div`/`rem`/`pow`/`compare`/`toRadixString`).
//! Numbers cross the JS/WASM boundary as *hexadecimal* strings
//! (`BigInt.prototype.toString(16)` on the way in, parsed back with a
//! small helper on the way out), not decimal: converting between a
//! power-of-two base and a host engine's native binary BigInt
//! representation is linear-time, while decimal is a true base conversion
//! that some engines implement with an algorithm that is quadratic (or at
//! least a lot more memory-hungry) in the digit count.
//!
//! That only helps up to a point, though: JS engines also disagree, by
//! orders of magnitude, on the largest BigInt they'll allocate at all -
//! Firefox/JavaScriptCore currently cap it at about 2^20 bits, Chrome at
//! about 2^30 bits (see e.g. https://bugzilla.mozilla.org/show_bug.cgi?id=1838887).
//! A result that doesn't fit (e.g. `839393!`, at roughly 15 million bits)
//! can never exist as a native BigInt in a browser with a lower cap, no
//! matter how it was computed or marshaled - so numbercruncher.js doesn't
//! try to force it into one. Past that cap, a value stays a `BigNum`
//! (a thin JS wrapper around the hex string), and every operator that
//! might see one - `add`/`sub`/`mul`/`div`/`rem`/`pow`/`compare` here,
//! plus `toRadixString` for the final display formatting - runs here
//! instead of as native BigInt arithmetic, so the result is only ever
//! translated back into a native BigInt (numFromHex() in
//! numbercruncher.js) if and when it becomes small enough to fit again.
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
use num_traits::{Num, One, ToPrimitive, Zero};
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
    u64::from_str_radix(n, 16).map_err(|_| {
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
    Ok(product_range(1, n + 1).to_str_radix(16))
}

#[wasm_bindgen]
pub fn primorial(n: &str) -> Result<String, JsValue> {
    let n = parse_operand(n, "primorial")?;
    Ok(product_of_slice(&sieve_primes(n)).to_str_radix(16))
}

// Operands cross the boundary as hex, with a plain '-' sign prefix for
// negative values (exactly what `BigInt.prototype.toString(16)` produces
// on the JS side), parsed by hand instead of via BigInt's own `FromStr`/
// `from_str_radix`, since neither is documented to accept a sign for a
// non-decimal radix.
fn parse_hex_bigint(s: &str, fn_name: &str) -> Result<BigInt, JsValue> {
    let (negative, digits) = match s.strip_prefix('-') {
        Some(rest) => (true, rest),
        None => (false, s),
    };
    let magnitude = BigUint::from_str_radix(digits, 16)
        .map_err(|_| JsValue::from_str(&format!("invalid operand for {}", fn_name)))?;
    let sign = if negative && !magnitude.is_zero() {
        Sign::Minus
    } else {
        Sign::Plus
    };
    Ok(BigInt::from_biguint(sign, magnitude))
}

fn to_radix_bigint(n: &BigInt, radix: u32) -> String {
    let digits = n.magnitude().to_str_radix(radix);
    if n.sign() == Sign::Minus {
        format!("-{}", digits)
    } else {
        digits
    }
}

fn to_hex_bigint(n: &BigInt) -> String {
    to_radix_bigint(n, 16)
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
    let a = parse_hex_bigint(a, "gcd")?;
    let b = parse_hex_bigint(b, "gcd")?;
    Ok(to_hex_bigint(&gcd_raw(a, b)))
}

#[wasm_bindgen]
pub fn lcm(a: &str, b: &str) -> Result<String, JsValue> {
    let a = parse_hex_bigint(a, "lcm")?;
    let b = parse_hex_bigint(b, "lcm")?;
    if a.is_zero() || b.is_zero() {
        return Ok("0".to_string());
    }
    let g = gcd_raw(a.clone(), b.clone());
    Ok(to_hex_bigint(&(&a * &b / &g)))
}

#[wasm_bindgen]
pub fn sqrt(n: &str) -> Result<String, JsValue> {
    let n = BigUint::from_str_radix(n, 16)
        .map_err(|_| JsValue::from_str("cannot calculate square root of negative numbers"))?;
    Ok(n.sqrt().to_str_radix(16))
}

// The basic arithmetic/comparison operators, for use once a value no
// longer fits into the host engine's native BigInt (see the module
// doc comment). Division and remainder are truncating (round toward
// zero, remainder takes the sign of the dividend), matching both Rust's
// and JS BigInt's semantics, so results agree with what the calculator's
// native-BigInt fast path would have produced had the value been small
// enough to take it.

#[wasm_bindgen]
pub fn add(a: &str, b: &str) -> Result<String, JsValue> {
    let a = parse_hex_bigint(a, "add")?;
    let b = parse_hex_bigint(b, "add")?;
    Ok(to_hex_bigint(&(a + b)))
}

#[wasm_bindgen]
pub fn sub(a: &str, b: &str) -> Result<String, JsValue> {
    let a = parse_hex_bigint(a, "sub")?;
    let b = parse_hex_bigint(b, "sub")?;
    Ok(to_hex_bigint(&(a - b)))
}

#[wasm_bindgen]
pub fn mul(a: &str, b: &str) -> Result<String, JsValue> {
    let a = parse_hex_bigint(a, "mul")?;
    let b = parse_hex_bigint(b, "mul")?;
    Ok(to_hex_bigint(&(a * b)))
}

#[wasm_bindgen]
pub fn div(a: &str, b: &str) -> Result<String, JsValue> {
    let a = parse_hex_bigint(a, "div")?;
    let b = parse_hex_bigint(b, "div")?;
    if b.is_zero() {
        return Err(JsValue::from_str("Division by zero"));
    }
    Ok(to_hex_bigint(&(a / b)))
}

#[wasm_bindgen]
pub fn rem(a: &str, b: &str) -> Result<String, JsValue> {
    let a = parse_hex_bigint(a, "rem")?;
    let b = parse_hex_bigint(b, "rem")?;
    if b.is_zero() {
        return Err(JsValue::from_str("Division by zero"));
    }
    Ok(to_hex_bigint(&(a % b)))
}

#[wasm_bindgen]
pub fn pow(a: &str, b: &str) -> Result<String, JsValue> {
    let a = parse_hex_bigint(a, "pow")?;
    let b = parse_hex_bigint(b, "pow")?;
    if b.sign() == Sign::Minus {
        return Err(JsValue::from_str("Exponent must be positive"));
    }
    let exponent = b
        .to_u32()
        .ok_or_else(|| JsValue::from_str("exponent is too large to compute"))?;
    let magnitude = a.magnitude().pow(exponent);
    let sign = if magnitude.is_zero() {
        Sign::NoSign
    } else if a.sign() == Sign::Minus && exponent % 2 == 1 {
        Sign::Minus
    } else {
        Sign::Plus
    };
    Ok(to_hex_bigint(&BigInt::from_biguint(sign, magnitude)))
}

#[wasm_bindgen]
pub fn compare(a: &str, b: &str) -> Result<i32, JsValue> {
    let a = parse_hex_bigint(a, "compare")?;
    let b = parse_hex_bigint(b, "compare")?;
    Ok(match a.cmp(&b) {
        std::cmp::Ordering::Less => -1,
        std::cmp::Ordering::Equal => 0,
        std::cmp::Ordering::Greater => 1,
    })
}

#[wasm_bindgen(js_name = toRadixString)]
pub fn to_radix_string(n: &str, radix: u32) -> Result<String, JsValue> {
    let n = parse_hex_bigint(n, "toRadixString")?;
    Ok(to_radix_bigint(&n, radix))
}

fn nonneg_residue(a: &BigInt, m: &BigUint) -> BigUint {
    let m_signed = BigInt::from(m.clone());
    let r = ((a % &m_signed) + &m_signed) % &m_signed;
    r.to_biguint()
        .expect("residue is non-negative by construction")
}

#[wasm_bindgen]
pub fn modpow(a: &str, b: &str, m: &str) -> Result<String, JsValue> {
    let a = parse_hex_bigint(a, "modpow")?;
    let b = parse_hex_bigint(b, "modpow")?;
    let m = parse_hex_bigint(m, "modpow")?;
    if m.is_zero() {
        return Err(JsValue::from_str("modpow: modulus must not be zero"));
    }
    if b.sign() == Sign::Minus {
        return Err(JsValue::from_str("modpow: negative exponent is not supported"));
    }
    let modulus = m.magnitude().clone();
    let base = nonneg_residue(&a, &modulus);
    let exponent = b.to_biguint().expect("exponent is non-negative by construction");
    Ok(base.modpow(&exponent, &modulus).to_str_radix(16))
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
    let n = BigUint::from_str_radix(n, 16)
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
