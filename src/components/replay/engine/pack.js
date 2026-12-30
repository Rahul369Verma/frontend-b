/**
 * Reads a replay pack in the browser: the same bytes as backend/src/domain/replay/packCodec.js writes (its header
 * comment is the format). Both readers are tested on one sample (engine/__tests__/packSample.json), so they cannot
 * drift apart. A column is decoded only when something asks for it: a tick day holds 900 contracts, a screen shows 60.
 */
const VERSION = 1;
const NO_BOOK = 1073741823;

/** Read `count` zigzag varints from buf[at …]: calls f(i, value). */
function eachVar(buf, at, count, f) {
    let p = at;
    for (let i = 0; i < count; i++) {
        let x = 0, mul = 1, b;
        do {
            b = buf[p++];
            if (b === undefined) throw new Error('The day\'s data ends early. Open the day again.');
            x += (b & 127) * mul; mul *= 128;
        } while (b & 128);
        f(i, x % 2 === 0 ? x / 2 : -(x + 1) / 2);
    }
}

/** One symbol's columns, each decoded once, on first use. Prices are paise. */
class PackSymbol {
    constructor(buf, body, s, n, m) {
        const { cols, min, ...meta } = s;
        this.meta = meta;
        this.n = n;
        this._ = { buf, body, cols, min: min || null, m, memo: new Map() };
    }

    _col(name, make) { const { memo } = this._; if (!memo.has(name)) memo.set(name, make()); return memo.get(name); }

    _read(name, f, A = Int32Array) {
        const { buf, body, cols } = this._;
        const out = new A(this.n);
        eachVar(buf, body + cols[name][0], this.n, (i, d) => { out[i] = f(i, d); });
        return out;
    }

    get c() { return this._col('c', () => { let p = 0; return this._read('c', (i, d) => { p += d; return p; }); }); }

    get o() { return this._col('o', () => { const { c } = this; return this._read('o', (i, d) => d + (i ? c[i - 1] : 0)); }); }

    get h() { return this._col('h', () => { const { c, o } = this; return this._read('h', (i, d) => d + Math.max(o[i], c[i])); }); }

    get l() { return this._col('l', () => { const { c, o } = this; return this._read('l', (i, d) => Math.min(o[i], c[i]) - d); }); }

    get v() { return this._col('v', () => this._read('v', (i, d) => d)); }

    /** Best bid / ask at each slot's end: −1 = not recorded in that slot; null = never recorded that day. */
    get bid() { return this._.cols.bid ? this._col('bid', () => { const { c } = this; return this._read('bid', (i, d) => (d === NO_BOOK ? -1 : c[i] - d)); }) : null; }

    get ask() { return this._.cols.ask ? this._col('ask', () => { const { c } = this; return this._read('ask', (i, d) => (d === NO_BOOK ? -1 : c[i] + d)); }) : null; }

    get bq() { return this._.cols.bq ? this._col('bq', () => { let p = 0; return this._read('bq', (i, d) => { p += d; return p; }); }) : null; }

    get aq() { return this._.cols.aq ? this._col('aq', () => { let p = 0; return this._read('aq', (i, d) => { p += d; return p; }); }) : null; }

    /** A minute column (iv, delta, gamma, theta, vega, hs, os, oi) or null. Its value at minute m was known when m began. */
    min(name) {
        const { buf, body, min, m } = this._;
        if (!min || !min[name]) return null;
        return this._col(`min.${name}`, () => { const out = new Float64Array(m); let p = 0; eachVar(buf, body + min[name][0], m, (i, d) => { p += d; out[i] = p; }); return out; });
    }
}

/** @param {Uint8Array} buf  the unzipped pack → { header, syms: string[], has(sym), get(sym) → PackSymbol } */
export function openPack(buf) {
    if (!buf || buf.length < 8 || String.fromCharCode(buf[0], buf[1], buf[2], buf[3]) !== 'RTP1') throw new Error('The server did not send a day\'s data.');
    const H = new DataView(buf.buffer, buf.byteOffset, buf.byteLength).getUint32(4, true);
    const { syms, ...header } = JSON.parse(new TextDecoder().decode(buf.subarray(8, 8 + H)));
    if (header.v !== VERSION) throw new Error('The page is older than the server\'s data. Reload the page.');
    const by = new Map(syms.map((s) => [s.sym, s]));
    const open = new Map();
    return {
        header,
        syms: [...by.keys()],
        metas: syms,
        has: (sym) => by.has(sym),
        get(sym) {
            if (!by.has(sym)) return null;
            if (!open.has(sym)) open.set(sym, new PackSymbol(buf, 8 + H, by.get(sym), header.n, header.minutes));
            return open.get(sym);
        },
    };
}
