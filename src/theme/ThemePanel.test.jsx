/** The appearance panel with its real provider: every theme and every setting reachable, applied to the page and remembered. */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, fireEvent, cleanup } from '@testing-library/react';
import { ThemeProvider, useTheme } from './ThemeContext.jsx';
import ThemePanel from './ThemePanel.jsx';
import { THEMES, PRESETS, DEFAULT_THEME_ID, getTheme } from './themes.js';
import { PREF_SCHEMA, STORAGE_KEY, coercePrefs, defaultPrefs } from './prefs.js';

const root = document.documentElement;
const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEY));
beforeEach(() => { localStorage.clear(); root.removeAttribute('style'); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); document.getElementById('theme-color-meta')?.remove(); });
const open = (props = {}) => render(<ThemeProvider><ThemePanel open onClose={() => {}} {...props} /></ThemeProvider>);
const theme = (id) => screen.getByRole('button', { name: `Use the ${getTheme(id).name} theme` });
const slider = (key) => screen.getByLabelText(PREF_SCHEMA.find((a) => a.key === key).label);

describe('ThemePanel', () => {
    it('lists every theme, every setup and every setting', () => {
        open();
        for (const t of THEMES) expect(theme(t.id)).toBeTruthy();
        for (const p of PRESETS) expect(screen.getByRole('button', { name: new RegExp(`^${p.name}\\.`) })).toBeTruthy();
        for (const a of PREF_SCHEMA) expect(screen.getAllByText(a.label).length).toBeGreaterThan(0);
    });
    it('a theme is applied to the page and remembered', () => {
        open();
        const other = THEMES.find((t) => t.mode === 'light');
        fireEvent.click(theme(other.id));
        expect(theme(other.id).getAttribute('aria-pressed')).toBe('true'); expect(root.getAttribute('data-theme')).toBe(other.id);
        expect(JSON.stringify(stored())).toContain(other.id);
        cleanup(); open(); expect(theme(other.id).getAttribute('aria-pressed')).toBe('true');
    });
    it('sliders, choices and switches each apply', () => {
        open();
        fireEvent.change(slider('fontScale'), { target: { value: '1.25' } });
        expect(screen.getByText('1.25x')).toBeTruthy(); expect(root.style.fontSize).toBe('125%');
        fireEvent.change(slider('blueLight'), { target: { value: '30' } });
        expect(screen.getByText('30%')).toBeTruthy(); expect(document.querySelector('[data-algobot-warm-overlay]')).toBeTruthy();
        const density = screen.getByRole('group', { name: 'Density' });
        fireEvent.click(within(density).getByText('Compact')); expect(within(density).getByText('Compact').getAttribute('aria-pressed')).toBe('true'); expect(screen.getByText('More rows on screen')).toBeTruthy();
        const reading = screen.getByRole('switch', { name: 'Reading mode' });
        fireEvent.click(reading); expect(reading.getAttribute('aria-checked')).toBe('true'); expect(root.getAttribute('data-reading')).toBe('true');
    });
    it('reset puts the settings back, keeps the theme, and is off when nothing moved', () => {
        open();
        const reset = screen.getByRole('button', { name: 'Reset to defaults' });
        expect(reset.disabled).toBe(true); expect(screen.getByText('Everything is already at its default.')).toBeTruthy();
        fireEvent.click(theme('sepia')); fireEvent.change(slider('fontScale'), { target: { value: '1.5' } });
        expect(reset.disabled).toBe(false); fireEvent.click(reset);
        expect(root.style.fontSize).toBe(''); expect(theme('sepia').getAttribute('aria-pressed')).toBe('true');
    });
    it('a setup changes only what it has an opinion about', () => {
        open();
        fireEvent.change(slider('textBoost'), { target: { value: '1.2' } });
        fireEvent.click(screen.getByRole('button', { name: /^Night Owl\./ }));
        const p = PRESETS.find((x) => x.id === 'night-owl');
        expect(theme(p.theme).getAttribute('aria-pressed')).toBe('true');
        expect(slider('blueLight').value).toBe(String(p.prefs.blueLight)); expect(slider('textBoost').value).toBe('1.2');
    });
    it('offers what the theme was designed with, until it is set', () => {
        open();
        fireEvent.click(theme('hc-dark'));
        expect(screen.getByText('Recommended with High Contrast Dark', { exact: false })).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Apply recommended' }));
        expect(screen.queryByRole('button', { name: 'Apply recommended' })).toBeNull();
        expect(root.getAttribute('data-contrast')).toBe(getTheme('hc-dark').recommends.contrast);
    });
    it('Escape, the backdrop and the button close it; the focus goes in and comes back', () => {
        const close = vi.fn(); const opener = document.createElement('button'); document.body.appendChild(opener); opener.focus();
        const view = open({ onClose: close });
        expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close appearance panel' }));
        fireEvent.keyDown(document, { key: 'a' }); expect(close).not.toHaveBeenCalled();
        fireEvent.keyDown(document, { key: 'Escape' }); fireEvent.click(document.querySelector('.fixed.inset-0')); fireEvent.click(screen.getByRole('button', { name: 'Close appearance panel' }));
        expect(close).toHaveBeenCalledTimes(3);
        view.rerender(<ThemeProvider><ThemePanel open={false} onClose={close} /></ThemeProvider>);
        expect(screen.queryByRole('dialog')).toBeNull(); expect(document.activeElement).toBe(opener); opener.remove();
    });
});

describe('ThemeProvider', () => {
    const Show = () => { const t = useTheme(); return <button onClick={() => { t.setTheme('no-such-theme'); t.setPref('fontScale', 99); t.applyPreset('no-such-setup'); }}>{t.themeId} {t.prefs.fontScale}</button>; };
    it('an unknown theme becomes the default and a value out of range is pulled in', () => {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ v: 1, theme: 'sepia', prefs: {} }));
        render(<ThemeProvider><Show /></ThemeProvider>);
        fireEvent.click(screen.getByRole('button'));
        expect(screen.getByRole('button').textContent).toBe(`${DEFAULT_THEME_ID} ${coercePrefs({ fontScale: 99 }).fontScale}`);
    });
    it('storage that cannot be read or written leaves a working default', () => {
        localStorage.setItem(STORAGE_KEY, '{broken');
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
        render(<ThemeProvider><Show /></ThemeProvider>);
        expect(screen.getByRole('button').textContent).toContain(String(defaultPrefs().fontScale));
    });
    it('outside its provider it shows the default and changes nothing', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        render(<Show />); fireEvent.click(screen.getByRole('button'));
        expect(screen.getByRole('button').textContent).toBe(`${DEFAULT_THEME_ID} 1`); expect(warn.mock.calls[0][0]).toContain('outside <ThemeProvider>');
    });
    it('the phone\'s browser bar takes the page colour', () => {
        const m = document.createElement('meta'); m.id = 'theme-color-meta'; document.head.appendChild(m);
        vi.spyOn(window, 'getComputedStyle').mockReturnValue({ getPropertyValue: () => ' #123456 ' });
        render(<ThemeProvider><i /></ThemeProvider>); expect(m.getAttribute('content')).toBe('#123456');
    });
});
