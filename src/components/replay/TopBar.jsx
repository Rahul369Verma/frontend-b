/** The line over the terminal: what is replayed and how real it is, the expiry, the option chain, and the screen's own switches. */
import React from 'react';
import { ArrowLeft, Columns3, Keyboard, LayoutGrid, Palette, Settings2 } from 'lucide-react';
import { Chip } from '../viz/primitives';
import DocLink from '../DocLink';
import { LAYOUTS, useChannel } from './hooks';
import Pop, { IconButton, PopItem } from './Pop';
import { GRADES } from './grades';
import { chg, istDayLabel, pctOf, px, upDown } from './fmt';
import { shortDate } from './engine/market';

export const KEYS = Object.freeze([
    ['Space', 'play or pause'], ['→', 'one step forward'], ['←', 'one step back'], ['Shift + → / ←', 'one minute forward or back'], ['C', 'to the end of the candle'], ['O', 'option chain'],
    ['B / S', 'buy or sell the chart you clicked last'], ['Alt + T H V R F M', 'trend line, horizontal, vertical, rectangle, Fibonacci, measure'], ['Delete', 'delete the chosen drawing'], ['Ctrl + Z / Y', 'undo or redo a drawing'], ['Esc', 'put the tool down, close a window'],
]);
const TONE = { good: 'text-success', warn: 'text-warning', info: 'text-fg-3' };

function Price({ session, sym, name, strong = false }) {
    const { i } = useChannel(session, 'clock'), d = sym ? session.market.day_(sym, i) : null;
    return (
        <span className="whitespace-nowrap tabular-nums text-xs"><span className={strong ? 'text-sm font-semibold text-fg' : 'text-fg-5'}>{name}</span>{' '}
            {d ? <><span className={strong ? 'text-sm font-semibold text-fg' : 'text-fg-2'} data-testid={strong ? 'replay-price' : undefined}>{px(d.ltp)}</span> <span className={`text-2xs ${upDown(d.change)}`}>{chg(d.change)} ({pctOf(d.changePct)})</span></> : <span className="text-fg-5">—</span>}
        </span>
    );
}

/** The day's grade; its notes say what was recorded, rebuilt or missing. */
function Quality({ session, hide }) {
    const { market: m } = session, G = GRADES[m.rules.grade];
    useChannel(session, 'ui');
    const notes = [...new Map(m.packs.flatMap((p) => p.header.notes || []).map((n) => [n.text, n])).values()];
    return (
        <Pop title="How real these prices are" label={<Chip tone={G.tone}>{G.short}</Chip>} panel="max-w-sm !min-w-72">
            <div className="p-2 space-y-2 text-xs whitespace-normal">
                <p className="text-fg-2"><b>{G.name}.</b> {G.text}</p>
                {!hide && notes.map((n) => <p key={n.text} className={`text-2xs ${TONE[n.level] || 'text-fg-4'}`}>{n.text}</p>)}
                {hide && notes.length > 0 && <p className="text-2xs text-fg-5">The notes of this day name its date, so they are hidden with it.</p>}
            </div>
        </Pop>
    );
}

export default function TopBar({ session, chosen, onExpiry, onChain, chainOpen, view, onView, onSettings, onLeave, onKeys }) {
    const { market: m, values } = session, vix = m.parts.get('base').metas.find((x) => x.kind === 'vix'), main = m.undOf(chosen.expiry), e = m.expiries.get(chosen.expiry);
    useChannel(session, 'ui');
    const when = (x) => (x.calendarDays === 0 ? 'today' : `${x.calendarDays} day${x.calendarDays === 1 ? '' : 's'}`);
    return (
        <header className="flex items-center gap-x-2 gap-y-1 flex-wrap px-1.5 py-1 bg-surface border border-line-0 rounded flex-shrink-0">
            <IconButton icon={ArrowLeft} label={session.watching ? 'Leave: back to the AI trader' : 'Leave: choose another day (this session stays saved)'} onClick={onLeave} />
            <Price session={session} sym={main} name={(m.info(main) || m).name} strong />
            <span className="text-2xs text-fg-4 whitespace-nowrap">{values.hideDate ? 'Date hidden' : istDayLabel(m.day)}</span>
            <Quality session={session} hide={values.hideDate} />
            {vix && <span className="max-lg:hidden"><Price session={session} sym={vix.sym} name="VIX" /></span>}
            <span className="flex-1" />
            {m.rules.expiries.length > 0 && (
                <Pop title="Expiry" label={e ? <>Expiry <b className="text-fg">{values.hideDate ? when(e) : shortDate(e.expiry)}</b></> : 'Expiry'} align="right">
                    {(close) => m.rules.expiries.map((x) => <PopItem key={x.expiry} on={x.expiry === chosen.expiry} hint={`${x.monthly ? 'monthly, ' : ''}${when(x)}`} onClick={() => { onExpiry(x.expiry); close(); }}>{values.hideDate ? `In ${when(x)}` : istDayLabel(x.expiry)}</PopItem>)}
                </Pop>
            )}
            <button type="button" onClick={onChain} aria-pressed={chainOpen} title="The whole option chain at this moment (O)" className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold bg-primary/15 text-primary-ink border border-primary/40 hover:bg-primary/25"><Columns3 className="w-3.5 h-3.5" aria-hidden="true" />Option Chain</button>
            <Pop icon={LayoutGrid} title="Layout" align="right">{(close) => LAYOUTS.map((l) => <PopItem key={l.v} on={view.layout === l.v} onClick={() => { onView({ layout: l.v }); close(); }}>{l.label}</PopItem>)}</Pop>
            <Pop icon={Palette} title="Candle colours" align="right">{(close) => [['classic', 'Green and red'], ['theme', 'The theme\'s own pair']].map(([v, l]) => <PopItem key={v} on={view.palette === v} onClick={() => { onView({ palette: v }); close(); }}>{l}</PopItem>)}</Pop>
            <IconButton icon={Keyboard} label="Keyboard shortcuts" onClick={onKeys} className="max-md:hidden" />
            <IconButton icon={Settings2} label="Settings" onClick={onSettings} />
            <DocLink to="replay#screen" />
        </header>
    );
}
