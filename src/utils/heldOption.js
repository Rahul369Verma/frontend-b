/**
 * What a single-leg trade HOLDS, from its stored row or a live position. `type` is the signal's view (CE = up, PE = down);
 * the option held and whether it was SOLD have their own fields (option_type / option_side / direction -1 on a stored trade, optType / side -1 on a position), because
 * a sold option is the other one. A future or a perpetual is long or short instead.
 */
const up = (v) => String(v ?? '').toUpperCase();
export function heldOption(t) {
    const symbol = String(t?.tradingsymbol || t?.symbol || '');
    const delta = /^DELTA:([CP])-/.exec(symbol);
    const opt = (/(CE|PE)$/.exec(symbol) || [])[1] || (delta ? (delta[1] === 'C' ? 'CE' : 'PE') : null)
        || (/FUT\w*$/.test(symbol) || symbol.startsWith('DELTA:') ? null : t?.option_type || t?.optType || null);
    const short = up(t?.option_side) === 'SELL' || Number(t?.side) === -1 || Number(t?.direction) === -1;
    if (opt) return { opt, sold: short, text: short ? `SOLD ${opt}` : opt, bullish: (opt === 'CE') !== short };
    const known = short || Number(t?.side) === 1 || Number(t?.direction) === 1;
    if (known) return { opt: null, sold: short, text: short ? 'SHORT' : 'LONG', bullish: !short };
    return { opt: null, sold: false, text: String(t?.type || t?.side || '—'), bullish: ['CE', 'CALL', 'LONG', 'BUY'].includes(up(t?.type || t?.side)) };
}
