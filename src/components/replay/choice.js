/**
 * Which contracts the screen shows: { expiry, ce, pe, main }, kept with the session (`extra.chosen`). `main`: the big
 * chart's symbol, null for what the options of that expiry hang on (the index, or a commodity's own future).
 */
const NONE = Object.freeze({ expiry: null, ce: null, pe: null, main: null });
export const chosenOf = (session) => ({ ...NONE, ...(session.extra.chosen || {}) });
export const choose = (session, set) => session.setExtra({ chosen: { ...chosenOf(session), ...set } });

/** The big chart's symbol now. */
export function mainOf(session) {
    const c = chosenOf(session), { market: m } = session;
    return c.main && m.sym(c.main) ? c.main : m.undOf(c.expiry);
}

/** The strike nearest the money that has traded by slot `i`, for a call or a put; one that has not, when none has. */
export function atMoney(m, expiry, side, i) {
    const list = m.strikes(expiry).filter((r) => r[side]), S = m.spot(i, m.undOf(expiry));
    if (!list.length) return null;
    const near = [...list].sort((a, b) => Math.abs(a.k - S) - Math.abs(b.k - S));
    const row = near.slice(0, 4).find((r) => m.ltp(r[side], i) != null) || near[0];
    return row[side];
}

/** Show an expiry: its options load, and the contracts stand at the money unless they were chosen before. */
export async function openExpiry(session, expiry) {
    if (!expiry) return;
    const same = chosenOf(session).expiry === expiry;
    if (!same) choose(session, { expiry, ce: null, pe: null });
    if (!await session.loadExpiry(expiry) || chosenOf(session).expiry !== expiry) return;
    const { market: m, i } = session, c = chosenOf(session);
    const keep = (sym) => (sym && m.sym(sym) ? sym : null);
    choose(session, { ce: keep(c.ce) || atMoney(m, expiry, 'CE', i), pe: keep(c.pe) || atMoney(m, expiry, 'PE', i) });
}

/** After a day was opened: the expiry chosen before, while it still trades; else the nearest one. */
export function openFirst(session) {
    const es = session.market.rules.expiries, had = chosenOf(session).expiry;
    const e = es.find((x) => x.expiry === had) || es[0];
    return openExpiry(session, e ? e.expiry : null);
}

/** One strike up or down from the contract on a chart. */
export function neighbour(m, sym, dir) {
    const q = m.info(sym);
    if (!q || q.kind !== 'option') return null;
    const list = m.strikes(q.expiry).filter((r) => r[q.type]), at = list.findIndex((r) => r[q.type] === sym);
    return at >= 0 && list[at + dir] ? list[at + dir][q.type] : null;
}
