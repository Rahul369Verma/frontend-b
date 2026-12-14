import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import IndexChips from './IndexChips';
import { COMMODITIES, COMMODITY_SYMBOLS, MAX_POOLED_SYMBOLS } from './crossIndex';

describe('IndexChips — commodity baskets (14-Dec-2026)', () => {
    it('lists the MCX commodities under their own label and says the cap', () => {
        render(<IndexChips items={COMMODITIES} label="Commodities (MCX futures)" noun="commodities" selected={['MCX:GOLDM']} onChange={() => {}} />);
        expect(screen.getByText('Commodities (MCX futures)')).toBeTruthy();
        expect(screen.getByText(`1 of ${COMMODITIES.length} selected (at most ${MAX_POOLED_SYMBOLS})`)).toBeTruthy();
        expect(screen.getByRole('button', { name: /NATGASMINI/ })).toBeTruthy();
    });
    it('a seventh commodity cannot be added — the chip says why instead of ignoring the click', () => {
        const six = COMMODITY_SYMBOLS.slice(0, 6);
        const onChange = vi.fn();
        render(<IndexChips items={COMMODITIES} label="Commodities" noun="commodities" selected={six} onChange={onChange} />);
        const seventh = screen.getByRole('button', { name: new RegExp(COMMODITIES[6].name) });
        expect(seventh.getAttribute('aria-disabled')).toBe('true');
        expect(seventh.getAttribute('title')).toMatch(/at most 6 per run/);
        fireEvent.click(seventh);
        expect(onChange).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${COMMODITIES[0].name}`) }));
        expect(onChange).toHaveBeenCalledWith(six.slice(1));
    });
});
