/** The clock of the replay: play, speed, steps, the day's timeline, and a jump to any time of the day. */
import React, { useState } from 'react';
import { ChevronsRight, Pause, Play, Rewind, RotateCcw, SkipForward, StepForward } from 'lucide-react';
import { useChannel } from '../hooks';
import { SPEEDS } from '../engine/session';
import { istDayLabel, istTime } from '../fmt';
import Pop, { IconButton, PopItem } from '../Pop';

function Clock({ session }) {
    const { ms } = useChannel(session, 'sec');
    return <span className="font-mono tabular-nums text-sm text-fg px-2 whitespace-nowrap" aria-label="Replay clock">{ms ? istTime(ms) : '--:--:--'}</span>;
}

/** The day from bell to bell. Dragging shows the time; letting go goes there. */
function Timeline({ session, onGo }) {
    const { i } = useChannel(session, 'clock'), { fills } = useChannel(session, 'book');
    const [at, setAt] = useState(null);
    const { market: m } = session, end = m.n - 1, x = (k) => `${(100 * k) / Math.max(1, end)}%`;
    const go = () => { if (at != null && at !== i) onGo(m.timeOf(at)); setAt(null); };
    return (
        <div className="relative flex-1 min-w-24 h-7 flex items-center">
            <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-1 rounded bg-card-2 pointer-events-none">
                <div className="absolute inset-y-0 rounded bg-primary/60" style={{ left: x(session.startI), right: `calc(100% - ${x(i)})` }} />
            </div>
            {fills.filter((f) => f.t > m.t0 && f.t <= m.endMs).map((f, k) => <span key={k} aria-hidden="true" className="absolute top-0.5 w-0.5 h-1.5 pointer-events-none" style={{ left: x((f.t - m.t0) / m.stepMs - 1), background: f.side === 'BUY' ? '#2f7de1' : '#e5484d' }} />)}
            <input type="range" min={0} max={end} step={1} value={at ?? i} aria-label="Time of the day" aria-valuetext={istTime(m.timeOf(at ?? i))}
                onChange={(e) => setAt(Number(e.target.value))} onPointerUp={go} onKeyUp={go} onBlur={go} className="relative w-full h-7 !p-0 !border-0 !bg-transparent appearance-none cursor-pointer replay-range" />
            {at != null && <span className="absolute -top-5 -translate-x-1/2 px-1.5 rounded bg-card border border-line-2 text-2xs tabular-nums text-fg pointer-events-none" style={{ left: x(at) }}>{istTime(m.timeOf(at))}</span>}
        </div>
    );
}

export default function PlaybackBar({ session, onGo, onNextDay, onReset, busyNext, candleSec }) {
    const { playing, speed, status, busy } = useChannel(session, 'ui');
    const [jump, setJump] = useState('');
    const { market: m, values } = session, ended = status === 'ended', next = m.rules.nextDay, off = ended || busy;
    const slots = (sec) => Math.max(1, Math.round((sec * 1000) / m.stepMs));
    const toCandle = () => { const len = slots(candleSec); return len - ((session.i + 1) % len); };
    const go = (e) => { e.preventDefault(); if (/^\d{1,2}:\d{2}$/.test(jump)) { onGo(Date.parse(`${m.day}T${jump.padStart(5, '0')}:00+05:30`)); setJump(''); } };
    const step = m.stepMs / 1000;
    return (
        <div role="toolbar" aria-label="Playback" className="flex items-center gap-1 flex-wrap px-1.5 py-1 bg-surface border border-line-0 rounded flex-shrink-0">
            <IconButton icon={RotateCcw} label="Reset everything" onClick={onReset} />
            <IconButton icon={Rewind} label="Back one minute (Shift+←)" disabled={busy} onClick={() => onGo(session.now - 60e3)} />
            <button type="button" onClick={() => session.toggle()} disabled={ended} aria-label={playing ? 'Pause (Space)' : 'Play (Space)'} title={playing ? 'Pause (Space)' : 'Play (Space)'} className="w-9 h-7 rounded btn-primary inline-flex items-center justify-center disabled:opacity-40 !p-0">
                {playing ? <Pause className="w-4 h-4" aria-hidden="true" /> : <Play className="w-4 h-4" aria-hidden="true" />}
            </button>
            <IconButton icon={StepForward} label={`Forward ${step} second${step === 1 ? '' : 's'} (→)`} disabled={off} onClick={() => { session.pause(); session.step_(1); }} />
            <button type="button" disabled={off} onClick={() => { session.pause(); session.step_(slots(60)); }} className="px-1.5 py-1 rounded text-2xs text-fg-4 hover:bg-card-2 hover:text-fg disabled:opacity-35" title="Forward one minute (Shift+→)">+1m</button>
            <button type="button" disabled={off} onClick={() => { session.pause(); session.step_(toCandle()); }} className="px-1.5 py-1 rounded text-2xs text-fg-4 hover:bg-card-2 hover:text-fg disabled:opacity-35 inline-flex items-center gap-0.5" title="To the end of this candle (C)"><ChevronsRight className="w-3.5 h-3.5" aria-hidden="true" />candle</button>
            <Pop label={`${speed}×`} title="Speed" className="font-semibold">
                {(close) => SPEEDS.map((x) => <PopItem key={x} on={x === speed} hint={x === 1 ? 'as it was' : x === 60 ? '1 min a second' : x === 300 ? '5 min a second' : null} onClick={() => { session.setSpeed(x); close(); }}>{x}×</PopItem>)}
            </Pop>
            <Clock session={session} />
            <Timeline session={session} onGo={onGo} />
            <form onSubmit={go} className="inline-flex items-center gap-1">
                <input type="time" value={jump} onChange={(e) => setJump(e.target.value)} aria-label="Go to a time" title="Go to a time: forward plays every order on the way, back undoes what came later" className="bg-card-2 border border-line-2 rounded px-1.5 py-0.5 text-2xs text-fg" />
                <button type="submit" disabled={!jump || busy} className="px-2 py-1 rounded text-2xs bg-card-2 border border-line-2 text-fg-3 hover:text-fg disabled:opacity-40">Go</button>
            </form>
            <button type="button" onClick={onNextDay} disabled={!next || busyNext} title={next ? (values.hideDate ? 'Go on with the next trading day; Overnight positions come along' : `Go on with ${istDayLabel(next)}; Overnight positions come along`) : 'No later day is stored'} className="inline-flex items-center gap-1 px-2 py-1 rounded text-2xs text-fg-3 hover:bg-card-2 hover:text-fg disabled:opacity-40">
                <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />{busyNext ? 'Loading…' : 'Next day'}
            </button>
        </div>
    );
}
