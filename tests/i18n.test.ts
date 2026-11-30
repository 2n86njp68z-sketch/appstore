import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { describeAlert } from '../src/lib/alerts';
import { formatMoney, formatPct, formatTrDate, parseDecimal, parseTrDate } from '../src/lib/format';
import { L, setLangGlobal, shortDateLabel } from '../src/lib/i18n';
import { formatPeriod } from '../src/lib/xirr';

afterEach(() => setLangGlobal('tr'));

test('L dile göre metin seçer', () => {
  assert.equal(L('Ayarlar', 'Settings'), 'Ayarlar');
  setLangGlobal('en');
  assert.equal(L('Ayarlar', 'Settings'), 'Settings');
});

test('İngilizcede sayı, yüzde ve tarih biçimi', () => {
  setLangGlobal('en');
  assert.equal(formatMoney(1234.5, 'USD'), '$1,234.50');
  assert.equal(formatPct(12.345), '+12.35%');
  assert.equal(parseDecimal('1,234.56'), 1234.56);
  assert.equal(formatTrDate('2026-11-30'), '11/30/2026');
  assert.equal(parseTrDate('11/30/2026'), '2026-11-30');
  assert.equal(shortDateLabel('2026-11-30'), 'Nov 30, 2026');
  assert.equal(formatPeriod(400), '1 yr 1 mo');
  assert.equal(describeAlert({ kind: 'us', symbol: 'AAPL', op: 'above', price: 250 }), 'AAPL rises above $250.00');
});

test('Türkçe biçim değişmez', () => {
  assert.equal(formatTrDate('2026-11-30'), '30.11.2026');
  assert.equal(shortDateLabel('2026-11-30'), '30 Kas 2026');
  assert.equal(formatPeriod(400), '1 yıl 1 ay');
});
