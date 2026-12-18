// Copyright (c) 2019-2024 Oliver Lau <ola@ct.de>, Heise Medien GmbH & Co. KG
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

'use strict';

self.importScripts('./numbercruncher.js')

// Loading the WASM backend for '!', '#', gcd(), lcm(), sqrt(), modpow()
// and isProbablePrime() is inherently asynchronous (fetching + compiling
// the module), so it's kicked off once here and awaited at the top of
// onmessage. If it fails to load (offline, old browser, blocked by
// CSP, ...), those functions in numbercruncher.js silently fall back to
// their pure-JS implementation.
const wasmBignumReady = (async () => {
    try {
        const wasmBignum = await import('../../wasm-bignum/pkg/bignum_wasm.js');
        await wasmBignum.default();
        setWasmBignum({
            factorial: wasmBignum.factorial,
            primorial: wasmBignum.primorial,
            gcd: wasmBignum.gcd,
            lcm: wasmBignum.lcm,
            sqrt: wasmBignum.sqrt,
            modpow: wasmBignum.modpow,
            isProbablePrime: wasmBignum.isProbablePrime,
            add: wasmBignum.add,
            sub: wasmBignum.sub,
            mul: wasmBignum.mul,
            div: wasmBignum.div,
            rem: wasmBignum.rem,
            pow: wasmBignum.pow,
            compare: wasmBignum.compare,
            toRadixString: wasmBignum.toRadixString,
        });
    }
    catch (e) {
        console.warn('WASM bignum backend unavailable, falling back to pure JS implementation of !/#:', e);
    }
})();

self.onmessage = async function(event) {
    await wasmBignumReady;
    let dtCalc = 0;
    let dtRender = 0;
    const expressions = event.data.expressions;
    const base = event.data.base;
    let errorFound = false;
    let results = [];
    const calculator = new Calculator();
    for (const expression of expressions) {
        const calcT0 = Date.now();
        const expr = expression.replace(/\s+/g, '');
        const { result, error } = await calculator.calculate(expr);
        dtCalc += Date.now() - calcT0;
        if (error) {
            errorFound = true;
            postMessage({ error: error.message || error });
            break;
        }
        if (typeof result === 'bigint' || typeof result === 'string' || result instanceof Array || result instanceof BigNum) {
            const renderT0 = Date.now();
            results.push({
                expression: expr,
                result: result instanceof BigNum ? await toRadixStringValue(result, base) : result.toString(base),
            });
            dtRender += Date.now() - renderT0;
        }
    }
    if (!errorFound) {
        postMessage({
            results: results,
            variables: calculator.variables,
            dtCalc: dtCalc,
            dtRender: dtRender,
        });
    }
};
