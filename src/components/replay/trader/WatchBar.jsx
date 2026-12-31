/**
 * The strip over a day of the AI trader: what it thinks at this moment of the replay, and why. A result is told only once the
 * clock has reached it. Any order of the user's, or "Take over", ends the watching: the day goes on as a session of theirs.
 */
import React, { useEffect, useState } from 'react';
import { Bot, ChevronDown, ChevronUp, Hand, SkipForward } from 'lucide-react';
import useStableCallback from '../../../hooks/useStableCallback';
import { useChannel } from '../hooks';
import { istDayLabel, istTime, upDown } from '../fmt';
import { money, thoughtWords, trades } from './words';

const b = 'px-2 py-1 rounded border border-line-2 text-2xs text-fg-2 hover:bg-card-2 inline-flex items-center gap-1 disabled:opacity-40';
/** An order of its own (a closing one belongs to the trade it closes). */
const entry = (x) => x.act && !x.hold;
const Why = ({ t }) => (t.why.length ? <span className="text-fg-5"> {t.act ? 'Because' : 'It looks at'}: {t.why.map((w) => `${w.text} (${w.bp > 0 ? '+' : ''}${w.bp} bp)`).join('; ')}.</span> : null);

export default function WatchBar({ session, onShow, onAgain = null }) {
    const { watch, status } = useChannel(session, 'ui'), { i } = useChannel(session, 'clock');
    const [open, setOpen] = useState(false);
    const list = watch ? watch.thoughts : [], past = list.filter((t) => t.i <= i), t = past[past.length - 1] || null, next = list.find((x) => x.i > i && entry(x));
    const done = past.filter((x) => entry(x) && session.now >= x.until), made = done.reduce((s, x) => s + x.net, 0), last = [...past].reverse().find(entry) || null, on = !!watch && watch.on;
    // the charts go to what it trades
    const show = useStableCallback((at) => { for (const e of session.log) if (e.k === 'order' && e.by === 'ai' && e.i === at) onShow(e.o.sym); });
    const at = on && last ? last.i : null;
    useEffect(() => { if (at != null) show(at); }, [at, show]);
    if (!watch) return null;
    const ended = status === 'ended';
    if (!on) {
        return (
            <div className="flex items-center gap-2 flex-wrap px-3 py-1.5 rounded border border-line-0 bg-surface text-xs text-fg-3 flex-shrink-0" data-testid="watch-bar">
                <Bot className="w-4 h-4 text-primary-ink" aria-hidden="true" /><span>You took over from the AI trader.{ended ? <> By itself it made <b className={upDown(watch.net)}>{money(watch.net)}</b> on this day with {trades(watch.trades)}.</> : ' When the day is over, this says what it made without you.'}</span>
            </div>
        );
    }
    return (
        <div className="px-3 py-1.5 rounded border border-primary/40 bg-primary/10 text-xs text-fg-2 flex-shrink-0" data-testid="watch-bar">
            <div className="flex items-start gap-2 flex-wrap">
                <Bot className="w-4 h-4 mt-0.5 text-primary-ink flex-shrink-0" aria-hidden="true" />
                <div className="flex-1 min-w-60">
                    <p><b className="text-fg">Watching the AI trader</b> <span className="text-fg-5">{watch.before ? `the brain that knew only the ${watch.learnedFrom} days before ${istDayLabel(watch.before)}` : watch.brain ? `brain ${watch.brain}, learned from ${watch.learnedFrom} days` : 'before its first brain'}, {watch.exam ? 'an exam day: it never learned from it' : 'a practice day, before it learned from it'}</span></p>
                    <p data-testid="watch-now">{t ? <><span className="tabular-nums text-fg-4">{istTime(t.ms, { seconds: false })}</span> {thoughtWords(t)}<Why t={t} /></> : 'It has not looked yet. Press play.'}</p>
                    {done.length > 0 && <p className="text-fg-4">{trades(done.length)} closed: <b className={upDown(made)}>{money(made)}</b> after charges.{ended ? ' That was its day.' : ''}</p>}
                </div>
                <span className="inline-flex gap-1 flex-wrap">
                    {!ended && <button type="button" className={b} disabled={!next} title={next ? undefined : 'It does not trade again on this day'} onClick={() => { session.pause(); session.forwardTo(next.ms); }}><SkipForward className="w-3.5 h-3.5" aria-hidden="true" />{next ? 'To its next trade' : 'No more trades'}</button>}
                    {ended && onAgain && <button type="button" className={b} onClick={onAgain}>Watch again</button>}
                    {!ended && <button type="button" className={b} onClick={() => session.takeOver()}><Hand className="w-3.5 h-3.5" aria-hidden="true" />Take over</button>}
                    <button type="button" className={b} aria-expanded={open} disabled={!past.length} onClick={() => setOpen(!open)}>{open ? <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" /> : <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />}Thoughts so far</button>
                </span>
            </div>
            {open && (
                <ol className="mt-1.5 max-h-40 overflow-auto space-y-1 border-t border-line-0 pt-1.5">{[...past].reverse().map((x) => (
                    <li key={x.i}><span className="tabular-nums text-fg-4">{istTime(x.ms, { seconds: false })}</span> <span className={x.act ? 'text-fg font-medium' : ''}>{thoughtWords(x)}</span><Why t={x} />{entry(x) && session.now >= x.until ? <b className={upDown(x.net)}> Made {money(x.net)}.</b> : null}</li>
                ))}</ol>
            )}
        </div>
    );
}
