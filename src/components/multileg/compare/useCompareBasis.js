import { useCallback } from 'react';
import useLocalStorage from '../../../hooks/useLocalStorage.js';

/**
 * What a comparison's ₹ stand on, as this browser last chose it: per lot (the default) or as traded,
 * and every day or only the days all of them traded. One choice for both compare screens (the Compare
 * tab, and the panel under Results → Strategies), so the same two deployments never read differently
 * on the two of them.
 */
export default function useCompareBasis() {
    const [basis, setBasis] = useLocalStorage('ml.compare.basis', 'lot', { validate: (v) => v === 'lot' || v === 'traded' });
    const [sharedOnly, setSharedOnly] = useLocalStorage('ml.compare.sharedDays', false, { validate: (v) => typeof v === 'boolean' });
    const change = useCallback((next) => {
        if (next.basis !== undefined) setBasis(next.basis);
        if (next.sharedOnly !== undefined) setSharedOnly(next.sharedOnly);
    }, [setBasis, setSharedOnly]);
    return { basis, sharedOnly, change };
}
