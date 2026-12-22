import { describe, it, expect } from 'vitest';
import { REAL_PRICE_SOURCES, isRealPriceSource, priceSourceName, realPriceHeading, pricingText, PRICE_SOURCE_DEFAULT } from './priceSource.js';

describe('where a run\'s option prices came from, in words', () => {
    it('the same three real sources as the backend; anything else is the model', () => {
        expect([...REAL_PRICE_SOURCES]).toEqual(['delta-marks', 'mcx-real', 'index-real']);
        expect(isRealPriceSource('index-real')).toBe(true);
        expect(isRealPriceSource('mcx-real')).toBe(true);
        expect(isRealPriceSource('model')).toBe(false);
        expect(isRealPriceSource(undefined)).toBe(false);
        expect(PRICE_SOURCE_DEFAULT).toBe('real');
    });
    it('an MCX run on real prices is no longer called the model (it was, before 22-Dec)', () => {
        expect(pricingText('MCX:CRUDEOIL', { source: 'mcx-real', contracts: 1200 })).toBe('CRUDEOIL — real MCX traded prices (1,200 contracts)');
        expect(realPriceHeading('mcx-real')).toMatch(/Real MCX option prices/);
    });
    it('index runs name the store and its span; a model run says why', () => {
        expect(pricingText('NSE:NIFTY50-INDEX', { source: 'index-real', contracts: 7974, firstSettle: '2024-01-04', lastSettle: '2026-12-15' }))
            .toBe('NIFTY50 — real index option traded prices (7,974 contracts, settling 2024-01-04 → 2026-12-15)');
        expect(pricingText('NSE:NIFTY50-INDEX', { source: 'model', reason: 'model prices asked for (price_source: model)' }))
            .toBe('NIFTY50 — MODEL (model prices asked for (price_source: model))');
        expect(pricingText('DELTA:BTCUSD', { source: 'delta-marks', contracts: 10 })).toBe('BTCUSD — Delta\'s real marks (10 contracts)');
        expect(pricingText('NSE:NIFTYBANK-INDEX', { source: 'index-real', contracts: 3384, withOi: 3300 }))
            .toBe('NIFTYBANK — real index option traded prices (3,384 contracts, open interest on 3,300)');
        expect(priceSourceName('index-real')).toBe('real index option traded prices');
        expect(realPriceHeading('synthetic')).toBe(null);
    });
});
