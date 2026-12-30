/** How real a replayed day is, in words. The letters are the server's (GET /days). */
export const GRADES = Object.freeze({
    T: { name: 'Every tick', short: 'Ticks', tone: 'success', dot: 'bg-success', text: 'Recorded live, tick by tick: real bid, ask and sizes at every moment.' },
    Q: { name: '5 seconds + real quotes', short: '5 s + quotes', tone: 'info', dot: 'bg-info', text: 'Every 5 seconds of trading, with the real bid and ask recorded about once a minute.' },
    B: { name: '5 seconds', short: '5 s', tone: 'warning', dot: 'bg-warning', text: 'Every 5 seconds of trading. Nobody recorded the bid and ask then: they are estimated from the spreads measured on recorded days.' },
    M: { name: 'Once a minute', short: '1 min', tone: 'neutral', dot: 'bg-fg-5', text: 'Only the option chain recorded once a minute: prices stand still in between.' },
});
export const ORDER = Object.freeze(['T', 'Q', 'B', 'M']);
