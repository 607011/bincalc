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


// Set or get the last element in an array.
Object.defineProperty(Array.prototype, 'last', {
    get: function () { return this[this.length - 1]; },
    set: function (v) { this[this.length - 1] = v; },
});

class Stack {
    constructor() {
        this._stack = new Array();
        this._nextIndex = 0;
    }
    push(value) { this._stack.push(value); }
    pop() { return this._stack.pop(); }
    notEmpty() { return this._stack.length > 0; }
    values() { return this._stack; }
    get top() { return this._stack.last; }
    set top(v) { this._stack.last = v; }
    get length() { return this._stack.length; }
}

class Queue {
    constructor() {
        this._queue = new Array();
        this._nextIndex = 0;
    }
    push(value) { this._queue.push(value); }
    pop() { return this._queue.pop(); }
    notEmpty() { return this._queue.length > 0; }
    values() { return this._queue; }
    [Symbol.iterator]() {
        return {
            next: () => {
                if (this._nextIndex < this.length) {
                    return {
                        value: this._queue[this._nextIndex++],
                        done: false,
                    };
                }
                this._nextIndex = 0;
                return {
                    done: true,
                };
            }
        }
    }
    get length() { return this._queue.length; }
    get top() { return this._queue.last; }
}

function dumpArray(arr) {
    return arr.map(token => token.value).join(' ');
}

function dumpQueue(queue) {
    return dumpArray(queue.values());
}

function dumpStack(stack) {
    return dumpArray(stack.values());
}

// Token represents an operator, variable or constant value.
class Token {
    constructor(type, value) {
        this._type = type;
        this._value = value;
    }
    get type() { return this._type; }
    get value() { return this._value; }
    set type(t) { this._type = t; }
    set value(v) { this._value = v; }
    get precedence() { return Token.OperatorPrecAssoc[this.value].prec; }
    get associativity() { return Token.OperatorPrecAssoc[this.value].assoc; }
    equals(other) {
        return this._type === other.type
            && this._value === other.value;
    }
}

// Token.Type is an object containing the name of a token (key)
// with an associated value.
Token.Type = Object.freeze({
    Literal: Symbol('Literal'),
    Operator: Symbol('Operator'),
    Variable: Symbol('Variable'),
    LeftParenthesis: Symbol('LeftParenthesis'),
    RightParenthesis: Symbol('RightParenthesis'),
});

Token.BasePrefix = Object.freeze({ 2: '0b', 8: '0o', 10: '', 16: '0x' });

// Token.Operators contains the list of valid operators.
Token.Operators = Object.freeze([
    '~', '&=', '^=', '|=',
    '/=', '%=', '*=',
    '+=', '-=',
    '<<=', '>>=',
    '^', '&', '|',
    '+', '-',
    '**', '*', '/', '%',
    '<<', '>>',
    '==', '!=', '<=', '>=',
    '>', '<', '=', ',',
    '!', '#']);

// There are special operators which are not recognized by the
// tokenizer but later on represent a symbol with a new meaning.
// Currently, only the unary minus belongs to these operators.
Token.Symbols = Object.freeze({ UnaryMinus: '\u{2212}' });

// Postfix operators complete the operand they follow (like a literal,
// variable or right parenthesis would), so unlike other operators they
// must not make a following '-' be read as unary minus.
Token.PostfixOperators = Object.freeze(['!', '#']);

// Assignment (plain or compound) is an expression whose value is whatever
// was assigned - that's what makes a chained assignment like `a=b=1` work,
// since the inner `b=1` has to produce a value for the outer `=` to
// assign to `a`. But a *top-level* assignment (the whole line is just
// `a=1`, or the outermost operator of `a=b=1`) still shows no result in
// the output, same as before chaining was supported: see the
// isAssignment check in Calculator.calculate().
Token.AssignmentOperators = Object.freeze(['=', '+=', '-=', '*=', '/=', '%=', '<<=', '>>=', '&=', '|=', '^=']);

const ASSOC = Object.freeze({
    LEFT: -1,
    RIGHT: +1,
});

// Token.Operator defines the precedence and associativity of
// all operators recognized by the calculator.
Token.OperatorPrecAssoc = {
    '!': { prec: -1, assoc: ASSOC.LEFT },
    '#': { prec: -1, assoc: ASSOC.LEFT },
    [Token.Symbols.UnaryMinus]: { prec: -3, assoc: ASSOC.RIGHT },
    '~': { prec: -3, assoc: ASSOC.RIGHT },
    '**': { prec: -4, assoc: ASSOC.RIGHT },
    '*': { prec: -5, assoc: ASSOC.LEFT },
    '/': { prec: -5, assoc: ASSOC.LEFT },
    '%': { prec: -5, assoc: ASSOC.LEFT },
    '+': { prec: -6, assoc: ASSOC.LEFT },
    '-': { prec: -6, assoc: ASSOC.LEFT },
    '<<': { prec: -7, assoc: ASSOC.LEFT },
    '>>': { prec: -7, assoc: ASSOC.LEFT },
    '<': { prec: -9, assoc: ASSOC.LEFT },
    '>': { prec: -9, assoc: ASSOC.LEFT },
    '==': { prec: -9, assoc: ASSOC.LEFT },
    '!=': { prec: -9, assoc: ASSOC.LEFT },
    '<=': { prec: -9, assoc: ASSOC.LEFT },
    '>=': { prec: -9, assoc: ASSOC.LEFT },
    '&': { prec: -11, assoc: ASSOC.LEFT },
    '^': { prec: -12, assoc: ASSOC.LEFT },
    '|': { prec: -13, assoc: ASSOC.LEFT },
    '=': { prec: -16, assoc: ASSOC.RIGHT },
    '&=': { prec: -16, assoc: ASSOC.RIGHT },
    '^=': { prec: -16, assoc: ASSOC.RIGHT },
    '|=': { prec: -16, assoc: ASSOC.RIGHT },
    '+=': { prec: -16, assoc: ASSOC.RIGHT },
    '-=': { prec: -16, assoc: ASSOC.RIGHT },
    '*=': { prec: -16, assoc: ASSOC.RIGHT },
    '/=': { prec: -16, assoc: ASSOC.RIGHT },
    '%=': { prec: -16, assoc: ASSOC.RIGHT },
    ',': { prec: -17, assoc: ASSOC.LEFT },
};

const AvailableFunctions = {
    max: {
        f: async (...[a, b]) => (await compareValues(a, b)) > 0 ? a : b,
        n: 2,
    },
    min: {
        f: async (...[a, b]) => (await compareValues(a, b)) < 0 ? a : b,
        n: 2,
    },
    popcnt: {
        f: (...[a]) => {
            requireBigInt('popcnt()', a);
            let popcnt = 0n;
            while (a > 0n) {
                if ((a & 1n) === 1n) {
                    ++popcnt;
                }
                a >>= 1n;
            }
            return popcnt;
        },
        n: 1,
    },
    gcd: {
        f: async (...[a, b]) => {
            if (wasmBignum) {
                try {
                    return numFromHex(await wasmBignum.gcd(toHex(a), toHex(b)));
                }
                catch (e) {
                    throw new RuntimeError(`gcd: ${e}`);
                }
            }
            requireBigInt('gcd()', a, b);
            return gcdJs(a, b);
        },
        n: 2,
    },
    lcm: {
        f: async (...[a, b]) => {
            if (isZeroValue(a) || isZeroValue(b)) {
                return 0n;
            }
            if (wasmBignum) {
                try {
                    return numFromHex(await wasmBignum.lcm(toHex(a), toHex(b)));
                }
                catch (e) {
                    throw new RuntimeError(`lcm: ${e}`);
                }
            }
            requireBigInt('lcm()', a, b);
            return a * b / gcdJs(a, b);
        },
        n: 2,
    },
    sign: {
        f: (...[a]) => isNeg(a) ? -1n : 1n,
        n: 1,
    },
    sqrt: {
        f: async (...[a]) => {
            if (isNeg(a)) {
                throw new RuntimeError('cannot calculate square root of negative numbers');
            }
            if (wasmBignum) {
                try {
                    return numFromHex(await wasmBignum.sqrt(toHex(a)));
                }
                catch (e) {
                    throw new RuntimeError(`sqrt: ${e}`);
                }
            }
            requireBigInt('sqrt()', a);
            return sqrtJs(a);
        },
        n: 1,
    },
    modpow: {
        f: async (...[a, b, m]) => {
            if (isZeroValue(m)) {
                throw new RuntimeError('modpow: modulus must not be zero');
            }
            if (isNeg(b)) {
                throw new RuntimeError('modpow: negative exponent is not supported');
            }
            if (wasmBignum) {
                try {
                    return numFromHex(await wasmBignum.modpow(toHex(a), toHex(b), toHex(m)));
                }
                catch (e) {
                    throw new RuntimeError(`modpow: ${e}`);
                }
            }
            requireBigInt('modpow()', a, b, m);
            return modpowJs(a, b, m);
        },
        n: 3,
    },
    isProbablePrime: {
        f: async (...[a]) => {
            if (wasmBignum) {
                try {
                    return (await wasmBignum.isProbablePrime(toHex(a))) ? Calculator.TRUE : Calculator.FALSE;
                }
                catch (e) {
                    throw new RuntimeError(`isProbablePrime: ${e}`);
                }
            }
            requireBigInt('isProbablePrime()', a);
            return isProbablePrimeJs(a) ? Calculator.TRUE : Calculator.FALSE;
        },
        n: 1,
    },
    toBin: {
        f: async (...[a]) => await toRadixStringValue(a, 2),
        n: 1,
    },
    toOct: {
        f: async (...[a]) => await toRadixStringValue(a, 8),
        n: 1,
    },
    toDec: {
        f: async (...[a]) => await toRadixStringValue(a, 10),
        n: 1,
    },
    toHex: {
        f: async (...[a]) => await toRadixStringValue(a, 16),
        n: 1,
    },
    toTime: {
        f: (...[a]) => {
            requireBigInt('toTime()', a);
            const negative = a < 0n;
            const totalSeconds = negative ? -a : a;
            const hours = totalSeconds / 3600n;
            const minutes = (totalSeconds % 3600n) / 60n;
            const seconds = totalSeconds % 60n;
            const pad = v => v.toString().padStart(2, '0');
            return `${negative ? '-' : ''}${hours}:${pad(minutes)}:${pad(seconds)}`;
        },
        n: 1,
    },
};

// All functions defined in AvailableFunctions have the highest precedence
// of -1 and are right-associative.
Object.keys(AvailableFunctions).forEach(f => {
    Token.OperatorPrecAssoc[f] = { prec: -1, assoc: ASSOC.RIGHT };
});
Object.freeze(Token.OperatorPrecAssoc);


// To discover the type of each token found in the expression
// regex's are used.
Token.Types = Object.freeze([
    { regex: new RegExp(`^(${Object.keys(AvailableFunctions).join('|')})`), type: Token.Type.Function, name: 'function' },
    { regex: new RegExp(`^(${Token.Operators.map(o => o.replace(/[\|\-\/\*\+\^\$]/g, '\\$&')).join('|')})`), type: Token.Type.Operator, name: 'operator' },
    { regex: /^b([01]+)/, type: Token.Type.Literal, base: 2, name: 'binary' },
    { regex: /^o([0-7]+)/, type: Token.Type.Literal, base: 8, name: 'octal' },
    { regex: /^(\d{1,3}):([0-5]?\d)(?::([0-5]?\d))?/, type: Token.Type.Literal, base: 'time', name: 'time' },
    { regex: /^([0-9]+)/, type: Token.Type.Literal, base: 10, name: 'decimal' },
    { regex: /^x([0-9a-fA-F]+)/, type: Token.Type.Literal, base: 16, name: 'hexadecimal' },
    { regex: /^([a-zA-Z_][a-zA-Z0-9_]*)/, type: Token.Type.Variable, name: 'variable' },
    { regex: /^(\()/, type: Token.Type.LeftParenthesis, name: 'left parenthesis' },
    { regex: /^(\))/, type: Token.Type.RightParenthesis, name: 'right parenthesis' },
]);


class ShuntingYard {
    // tokenize() parses the expression into tokens of type Token.
    static tokenize(expr) {
        let tokens = [];
        while (expr.length > 0) {
            let found = false;
            for (let i = 0; i < Token.Types.length && !found; ++i) {
                const t = Token.Types[i];
                const m = expr.match(t.regex);
                if (m && m.length > 0) {
                    const len = m[0].length;
                    let symbol = m[1];
                    let value;
                    switch (t.type) {
                        case Token.Type.Literal:
                            try {
                                if (t.base === 'time') {
                                    const hours = BigInt(m[1]);
                                    const minutes = BigInt(m[2]);
                                    const seconds = m[3] === undefined ? 0n : BigInt(m[3]);
                                    value = hours * 3600n + minutes * 60n + seconds;
                                }
                                else {
                                    value = BigInt(Token.BasePrefix[t.base] + symbol);
                                }
                            }
                            catch (error) {
                                return { error };
                            }
                            break;
                        default:
                            if (symbol === '-'
                                &&
                                (
                                    tokens.length === 0 ||
                                    tokens.last.type === Token.Type.LeftParenthesis ||
                                    (
                                        Token.Operators.indexOf(tokens.last.value) >= 0
                                        &&
                                        Token.PostfixOperators.indexOf(tokens.last.value) < 0
                                    )
                                )
                            ) {
                                symbol = Token.Symbols.UnaryMinus;
                            }
                            value = symbol;
                            break;
                    }
                    tokens.push(new Token(t.type, value));
                    expr = expr.substring(len);
                    found = true;
                }
            }
            if (!found) {
                return { error: new RuntimeError(`invalid expression: '${expr}'`) };
            }
        }
        return { tokens };
    }

    // The Shunting-Yard algorithm takes a list of tokens and rearranges them
    // into an array with the tokens in Reverse Polish Notation.
    static shunt(tokens) {
        const ops = new Stack();
        const queue = new Queue();
        for (const token of tokens) {
            switch (token.type) {
                case Token.Type.Literal:
                // fall-through
                case Token.Type.Variable:
                    queue.push(token);
                    break;
                case Token.Type.LeftParenthesis:
                    ops.push(token);
                    break;
                case Token.Type.RightParenthesis:
                    while (ops.notEmpty() && ops.top.type !== Token.Type.LeftParenthesis) {
                        queue.push(ops.pop());
                    }
                    if (ops.notEmpty() && ops.top.type === Token.Type.LeftParenthesis) {
                        ops.pop();
                    }
                    break;
                case Token.Type.Function:
                    // fall-through
                case Token.Type.Operator:
                    while (ops.notEmpty() &&
                        (ops.top.type !== Token.Type.LeftParenthesis)
                        &&
                        (
                            (ops.top.precedence > token.precedence)
                            ||
                            (ops.top.precedence === token.precedence && ops.top.associativity === ASSOC.LEFT)
                        )
                    ) {
                        queue.push(ops.pop());
                    }
                    if (token.value !== ',') {
                        ops.push(token);
                    }
                    break;
                default:
                    break;
            }
        }
        while (ops.length > 0) {
            queue.push(ops.pop());
        }
        return queue;
    }
};

class RuntimeError extends Error {
    constructor(message) {
        super(message);
    }
    toJSON() {
        return this.message;
    }
    toString() {
        return this.message;
    }
}

// `!`, `#`, gcd(), lcm(), sqrt(), modpow(), isProbablePrime(), and (once
// a value grows past this engine's native BigInt cap - see the BigNum
// class below) the basic arithmetic/comparison operators too, are, in
// the worst case, handled by a WASM module (see wasm-bignum/) that
// computes them with its own linear memory instead of native BigInt.
// setWasmBignum() is called by worker-message-handler.js once that
// module has finished loading; until then, and if it never loads, the
// functions fall back to the pure-JS implementations below, and a value
// too large for native BigInt can't be computed on at all (see
// requireBigInt()).
let wasmBignum = null;
function setWasmBignum(impl) {
    wasmBignum = impl;
}

// Numbers cross the JS/WASM boundary as hex strings, not decimal:
// BigInt.prototype.toString(16)/BigInt(hexString) only has to shuffle
// bits, while decimal is a genuine base conversion that can turn into a
// multi-second, memory-hungry operation for a multi-million-digit result
// (observed as "RangeError: BigInt is too large to allocate" in Firefox
// for 839393!, though not in Chrome). BigInt() itself refuses a '-' sign
// on a non-decimal literal, so the sign has to be peeled off by hand.
// A number is either a plain BigInt - the fast path, used for every
// normal-sized calculation in every browser, completely unaffected by
// anything below - or, once it would no longer fit into *this* engine's
// native BigInt (Firefox/JavaScriptCore currently cap it at about 2^20
// bits, Chrome at about 2^30 bits), a BigNum: a thin wrapper around the
// hex string the WASM module produced. A BigNum is never computed on in
// JS; every arithmetic/comparison operator that might see one delegates
// to the WASM module instead (see arithmetic()/compareValues() below),
// using the same hex-string marshaling as !/#/gcd()/etc. If an operation
// on a BigNum shrinks it back under the engine's cap, numFromHex() hands
// back a plain BigInt again, so the fast path resumes automatically.
class BigNum {
    constructor(hex) {
        this.hex = hex;
    }
}

function toHex(v) {
    return typeof v === 'bigint' ? v.toString(16) : v.hex;
}

function isNeg(v) {
    return toHex(v).startsWith('-');
}

function isZeroValue(v) {
    return typeof v === 'bigint' ? v === 0n : v.hex === '0';
}

function negateValue(v) {
    if (typeof v === 'bigint') {
        return -v;
    }
    const hex = v.hex;
    if (hex === '0') {
        return v;
    }
    return new BigNum(hex.startsWith('-') ? hex.slice(1) : `-${hex}`);
}

// Tries to turn a hex string (as returned by the WASM module) back into
// a plain, native BigInt. If that overflows this engine's BigInt cap,
// the value stays a BigNum rather than throwing - see the class comment
// above.
function numFromHex(hex) {
    const negative = hex.startsWith('-');
    const digits = negative ? hex.slice(1) : hex;
    try {
        const magnitude = BigInt(`0x${digits}`);
        return negative ? -magnitude : magnitude;
    }
    catch (e) {
        return new BigNum(hex);
    }
}

function requireBigInt(context, ...values) {
    for (const v of values) {
        if (v instanceof BigNum) {
            throw new RuntimeError(`${context} does not support numbers this large`);
        }
    }
}

// Runs a binary arithmetic operator: tries native BigInt first, so every
// normal-sized calculation is unaffected, and only falls back to the
// WASM module - which computes on the hex-string representation instead
// of a native BigInt - if the native attempt overflows this engine's
// BigInt cap (not for an unrelated RangeError, like division by zero or
// a negative '**' exponent, which should surface as-is), or if an
// operand is already a BigNum for that same reason.
async function arithmetic(wasmFnName, nativeOp, a, b) {
    if (typeof a === 'bigint' && typeof b === 'bigint') {
        try {
            return nativeOp(a, b);
        }
        catch (e) {
            if (!(e instanceof RangeError) || !/too large|exceeded/i.test(e.message)) {
                throw e;
            }
        }
    }
    if (!wasmBignum) {
        throw new RuntimeError("this result is too large for this browser's native BigInt, and the WASM backend needed to represent numbers this large failed to load");
    }
    try {
        return numFromHex(await wasmBignum[wasmFnName](toHex(a), toHex(b)));
    }
    catch (e) {
        throw new RuntimeError(`${wasmFnName}: ${e}`);
    }
}

async function compareValues(a, b) {
    if (typeof a === 'bigint' && typeof b === 'bigint') {
        return a < b ? -1 : (a > b ? 1 : 0);
    }
    if (!wasmBignum) {
        throw new RuntimeError('comparing numbers this large needs the WASM backend, which failed to load in this browser');
    }
    return await wasmBignum.compare(toHex(a), toHex(b));
}

async function toRadixStringValue(v, radix) {
    if (typeof v === 'bigint') {
        return v.toString(radix);
    }
    if (!wasmBignum) {
        throw new RuntimeError('formatting a number this large needs the WASM backend, which failed to load in this browser');
    }
    return await wasmBignum.toRadixString(v.hex, radix);
}

// Binary splitting: recursively halve the range of factors and multiply
// the two halves together, so operands stay roughly balanced in size,
// rather than repeatedly multiplying a huge accumulator by one small
// factor at a time.
function productRange(lo, hi) {
    if (lo >= hi) {
        return 1n;
    }
    if (hi - lo === 1n) {
        return lo;
    }
    const mid = lo + (hi - lo) / 2n;
    return productRange(lo, mid) * productRange(mid, hi);
}

function productOfArray(values, lo, hi) {
    if (hi - lo === 0) {
        return 1n;
    }
    if (hi - lo === 1) {
        return values[lo];
    }
    const mid = lo + Math.floor((hi - lo) / 2);
    return productOfArray(values, lo, mid) * productOfArray(values, mid, hi);
}

function sievePrimes(n) {
    const nNum = Number(n);
    const isComposite = new Uint8Array(nNum + 1);
    const primes = [];
    for (let i = 2; i <= nNum; ++i) {
        if (!isComposite[i]) {
            primes.push(BigInt(i));
            for (let j = i * i; j <= nNum; j += i) {
                isComposite[j] = 1;
            }
        }
    }
    return primes;
}

function factorialJs(a) {
    return a === 0n ? 1n : productRange(1n, a + 1n);
}

function primorialJs(a) {
    const primes = sievePrimes(a);
    return productOfArray(primes, 0, primes.length);
}

function gcdJs(a, b) {
    if (a === 0n || b === 0n) {
        return 0n;
    }
    while (b !== 0n) {
        [a, b] = [b, a % b];
    }
    return a;
}

function sqrtJs(a) {
    if (a < 2n) {
        return a;
    }
    let shift = 2n;
    let nShifted = a >> shift;
    while (nShifted !== 0n && nShifted !== a) {
        shift += 2n;
        nShifted = a >> shift;
    }
    shift -= 2n;
    let result = 0n;
    while (shift >= 0n) {
        result <<= 1n;
        const candidateResult = result + 1n;
        if ((candidateResult * candidateResult) <= (a >> shift)) {
            result = candidateResult;
        }
        shift -= 2n;
    }
    return result;
}

function modpowBigInt(base, exponent, modulus) {
    base = ((base % modulus) + modulus) % modulus;
    let result = 1n;
    while (exponent > 0n) {
        if (exponent & 1n) {
            result = (result * base) % modulus;
        }
        exponent >>= 1n;
        base = (base * base) % modulus;
    }
    return result;
}

function modpowJs(a, b, m) {
    return modpowBigInt(a, b, m < 0n ? -m : m);
}

// Mirrors wasm-bignum's fixed-witness Miller-Rabin test exactly (same
// witnesses, same algorithm), so the WASM and JS-fallback paths can't
// disagree on a borderline composite.
const MR_WITNESSES = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n];

function isCompositeWitness(n, nMinusOne, d, r, a) {
    let x = modpowBigInt(a, d, n);
    if (x === 1n || x === nMinusOne) {
        return false;
    }
    for (let i = 1n; i < r; ++i) {
        x = (x * x) % n;
        if (x === nMinusOne) {
            return false;
        }
    }
    return true;
}

function isProbablePrimeJs(n) {
    if (n < 2n) {
        return false;
    }
    for (const p of MR_WITNESSES) {
        if (n === p) {
            return true;
        }
        if (n % p === 0n) {
            return false;
        }
    }
    const nMinusOne = n - 1n;
    let d = nMinusOne;
    let r = 0n;
    while (d % 2n === 0n) {
        d /= 2n;
        ++r;
    }
    for (const a of MR_WITNESSES) {
        if (isCompositeWitness(n, nMinusOne, d, r, a)) {
            return false;
        }
    }
    return true;
}

async function factorial(a) {
    if (isNeg(a)) {
        throw new RuntimeError('factorial of a negative number is not defined');
    }
    if (wasmBignum) {
        try {
            return numFromHex(await wasmBignum.factorial(toHex(a)));
        }
        catch (e) {
            throw new RuntimeError(`factorial: ${e}`);
        }
    }
    requireBigInt('!', a);
    return factorialJs(a);
}

async function primorial(a) {
    if (isNeg(a)) {
        throw new RuntimeError('primorial of a negative number is not defined');
    }
    if (wasmBignum) {
        try {
            return numFromHex(await wasmBignum.primorial(toHex(a)));
        }
        catch (e) {
            throw new RuntimeError(`primorial: ${e}`);
        }
    }
    requireBigInt('#', a);
    return primorialJs(a);
}

class Calculator {
    constructor() {
        this.variables = {};
    }

    static TRUE = 1n;
    static FALSE = 0n;

    async calculate(expr) {
        const { tokens, error } = ShuntingYard.tokenize(expr);
        if (error) {
            return { error: error };
        }
        if (tokens.length === 0) {
            return { result: undefined };
        }
        const rpnTokens = ShuntingYard.shunt(tokens);
        const s = new Queue();
        for (const t of rpnTokens) {
            if (t.type === Token.Type.Literal || t.type === Token.Type.Variable) {
                s.push(t);
            }
            else if (t.type === Token.Type.Function) {
                const n = AvailableFunctions[t.value].n;
                const f = AvailableFunctions[t.value].f;
                if (s.length < n) {
                    return { result: undefined };
                }
                const args = (function (s, n) {
                    let args = [];
                    for (let i = 0; i < n; ++i) {
                        const token = s.pop();
                        if (token instanceof Token) {
                            const value = (token.type === Token.Type.Literal)
                                ? token.value
                                : this.variables[token.value];
                            if (typeof value === 'bigint' || value instanceof BigNum) {
                                args.unshift(value);
                            }
                            else {
                                return { error: new RuntimeError(`undefined variable '${token.value}' in '${expr}'`) };
                            }
                        }
                        else {
                            return { error: new RuntimeError(`illegal token '${token}' in '${expr}'`) };
                        }
                    }
                    return args;
                }.bind(this))(s, n);
                if (args instanceof Array) {
                    try {
                        const r = await f(...args);
                        s.push(new Token(Token.Type.Literal, r));
                    }
                    catch (e) {
                        return { error: e };
                    }
                }
                else {
                    return { error: args.error };
                }
            }
            else if (t.type === Token.Type.Operator
                &&
                (t.value === Token.Symbols.UnaryMinus || t.value === '~' || t.value === '!' || t.value === '#')
            ) {
                if (s.notEmpty()) {
                    const a = (s.top.type === Token.Type.Literal)
                        ? s.top.value
                        : this.variables[s.top.value];
                    try {
                        switch (t.value) {
                            case Token.Symbols.UnaryMinus: s.top.value = negateValue(a); break;
                            case '~': requireBigInt('~', a); s.top.value = ~a; break;
                            case '!': s.top.value = await factorial(a); break;
                            case '#': s.top.value = await primorial(a); break;
                            default: break;
                        }
                    }
                    catch (e) {
                        return { error: e };
                    }
                    s.top.type = Token.Type.Literal;
                }
            }
            else {
                const bToken = s.pop();
                const aToken = s.pop();
                if (aToken instanceof Token && bToken instanceof Token) {
                    if (bToken.type === Token.Type.Variable && !this.variables.hasOwnProperty(bToken.value)) {
                        return { error: new RuntimeError(`undefined variable '${bToken.value}'`) };
                    }
                    const a = (aToken.type === Token.Type.Literal)
                        ? aToken.value
                        : this.variables[aToken.value];
                    const b = (bToken.type === Token.Type.Literal)
                        ? bToken.value
                        : this.variables[bToken.value];
                    let r;
                    try {
                        switch (t.value) {
                            // Assignment is an expression too (its value is
                            // whatever was assigned), so it pushes `r` back
                            // onto the stack just like every other operator -
                            // that's what lets a chained assignment like
                            // `a=b=1` feed the inner `b=1` into the outer `=`.
                            // A bare, top-level assignment still shows no
                            // result, via the isAssignment check below.
                            case '=': r = b; this.variables[aToken.value] = r; break;
                            case '+=': r = await arithmetic('add', (x, y) => x + y, a, b); this.variables[aToken.value] = r; break;
                            case '-=': r = await arithmetic('sub', (x, y) => x - y, a, b); this.variables[aToken.value] = r; break;
                            case '/=': r = await arithmetic('div', (x, y) => x / y, a, b); this.variables[aToken.value] = r; break;
                            case '%=': r = await arithmetic('rem', (x, y) => x % y, a, b); this.variables[aToken.value] = r; break;
                            case '*=': r = await arithmetic('mul', (x, y) => x * y, a, b); this.variables[aToken.value] = r; break;
                            case '<<=': requireBigInt('<<=', a, b); r = a << b; this.variables[aToken.value] = r; break;
                            case '>>=': requireBigInt('>>=', a, b); r = a >> b; this.variables[aToken.value] = r; break;
                            case '&=': requireBigInt('&=', a, b); r = a & b; this.variables[aToken.value] = r; break;
                            case '|=': requireBigInt('|=', a, b); r = a | b; this.variables[aToken.value] = r; break;
                            case '^=': requireBigInt('^=', a, b); r = a ^ b; this.variables[aToken.value] = r; break;
                            case '+': r = await arithmetic('add', (x, y) => x + y, a, b); break;
                            case '-': r = await arithmetic('sub', (x, y) => x - y, a, b); break;
                            case '*': r = await arithmetic('mul', (x, y) => x * y, a, b); break;
                            case '**': r = await arithmetic('pow', (x, y) => x ** y, a, b); break;
                            case '/': r = await arithmetic('div', (x, y) => x / y, a, b); break;
                            case '%': r = await arithmetic('rem', (x, y) => x % y, a, b); break;
                            case '^': requireBigInt('^', a, b); r = a ^ b; break;
                            case '|': requireBigInt('|', a, b); r = a | b; break;
                            case '&': requireBigInt('&', a, b); r = a & b; break;
                            case '<<': requireBigInt('<<', a, b); r = a << b; break;
                            case '>>': requireBigInt('>>', a, b); r = a >> b; break;
                            case '<': r = (await compareValues(a, b)) < 0 ? Calculator.TRUE : Calculator.FALSE; break;
                            case '>': r = (await compareValues(a, b)) > 0 ? Calculator.TRUE : Calculator.FALSE; break;
                            case '<=': r = (await compareValues(a, b)) <= 0 ? Calculator.TRUE : Calculator.FALSE; break;
                            case '>=': r = (await compareValues(a, b)) >= 0 ? Calculator.TRUE : Calculator.FALSE; break;
                            case '==': r = (await compareValues(a, b)) === 0 ? Calculator.TRUE : Calculator.FALSE; break;
                            case '!=': r = (await compareValues(a, b)) !== 0 ? Calculator.TRUE : Calculator.FALSE; break;
                            case ',': break;
                            default: return { error: `unknown operator: ${t.value}` };
                        }
                    }
                    catch (e) {
                        return { error: `${e.name}: ${e.message || ''}` };
                    }
                    if (typeof r === 'bigint' || r instanceof BigNum) {
                        s.push(new Token(Token.Type.Literal, r));
                    }
                }
            }
        }
        const lastToken = rpnTokens.top;
        const isAssignment = lastToken && lastToken.type === Token.Type.Operator && Token.AssignmentOperators.indexOf(lastToken.value) >= 0;
        if (isAssignment) {
            return { result: undefined };
        }
        if (s.length === 1) {
            if (s.top.type === Token.Type.Variable) {
                if (this.variables.hasOwnProperty(s.top.value)) {
                    return { result: this.variables[s.top.value] };
                }
                else {
                    return { error: `undefined variable '${s.top.value}'` }
                }
            }
            return { result: s.top.value };
        }
        else {
            return { result: undefined };
        }
    }
}
