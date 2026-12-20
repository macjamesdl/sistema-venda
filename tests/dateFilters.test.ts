import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDateRange,
  formatDateToISOLocal,
  isWithinDateRange,
  parseDateSafely,
} from '../src/lib/dateFilters';

describe('dateFilters', () => {
  it('parses YYYY-MM-DD, ISO timestamps, and DD/MM/YYYY safely', () => {
    const d1 = parseDateSafely('2026-08-15');
    assert.ok(d1);
    assert.equal(formatDateToISOLocal(d1), '2026-08-15');

    const d2 = parseDateSafely('15/08/2026');
    assert.ok(d2);
    assert.equal(formatDateToISOLocal(d2), '2026-08-15');

    const d3 = parseDateSafely('2026-08-15T18:30:00.000Z');
    assert.ok(d3);
    assert.equal(formatDateToISOLocal(d3), '2026-08-15');

    assert.equal(parseDateSafely(''), null);
    assert.equal(parseDateSafely(null), null);
  });

  it('computes accurate date ranges relative to baseDate', () => {
    const base = new Date(2026, 9, 20, 14, 30, 0); // 20/10/2026

    const todayRange = computeDateRange('today', undefined, undefined, base);
    assert.equal(formatDateToISOLocal(todayRange.startDate), '2026-10-20');
    assert.equal(formatDateToISOLocal(todayRange.endDate), '2026-10-20');

    const prevMonth = computeDateRange('previous_month', undefined, undefined, base);
    assert.equal(formatDateToISOLocal(prevMonth.startDate), '2026-09-01');
    assert.equal(formatDateToISOLocal(prevMonth.endDate), '2026-09-30');

    const custom = computeDateRange('custom', '2026-01-05', '2026-01-25', base);
    assert.equal(isWithinDateRange('2026-01-10', custom.startDate, custom.endDate), true);
    assert.equal(isWithinDateRange('2026-02-01', custom.startDate, custom.endDate), false);
  });
});
