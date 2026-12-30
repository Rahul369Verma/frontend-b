/** The colours and type of a replay chart, from the active theme. Canvas sees neither CSS variables nor rem: both are resolved here. */
/** '#rrggbb' or 'rgb(…)' at an opacity. */
export function fade(c, a) {
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(c || '');
    if (m) return `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${a})`;
    const r = /rgba?\(([\d.]+)[, ]+([\d.]+)[, ]+([\d.]+)/.exec(c || '');
    return r ? `rgba(${r[1]},${r[2]},${r[3]},${a})` : c;
}

/** Candle colours: the green and red of every broker's chart, or the theme's own pair (told apart by colour-blind eyes). */
export const PALETTES = Object.freeze({ classic: { up: '#26a69a', down: '#ef5350' }, theme: null });

/** @param {object} ct  useChartTheme()  ·  `family`: the page's font  ·  `compact`: a small chart */
export function lookOf(ct, { palette = 'classic', compact = false, family = 'sans-serif' } = {}) {
    const pair = PALETTES[palette] || { up: ct.diverging.positive, down: ct.diverging.negative };
    const size = (ct.type && (compact ? ct.type['3xs'] : ct.type['2xs'])) || (compact ? 10 : 11), big = (ct.type && ct.type.sm) || 14;
    return {
        ...pair, text: ct.text.primary, muted: ct.text.secondary, surface: ct.surface, grid: ct.gridSoft, axis: ct.axis, label: ct.tooltip.background, line: ct.categorical[0], color: ct.categorical[0],
        // the trader's own colours, the same on every theme: buy blue, sell red, stop orange, alert violet
        buy: '#2f7de1', sell: '#e5484d', stop: '#e8850c', alert: '#8e5bd6', onFill: '#ffffff',
        family, size, sizeBig: big, font: `${size}px ${family}`, fontBig: `600 ${big}px ${family}`,
    };
}
