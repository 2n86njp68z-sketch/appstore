import assert from 'node:assert/strict';
import { test } from 'node:test';

import { hasBayramDates, isClosedDay, trHoliday } from '../scripts/tr-holidays';

test('trHoliday: sabit tatiller, bayramlar ve yarım günler (Borsa İstanbul 2027 duyurusu)', () => {
  assert.equal(trHoliday('2027-01-01')?.name, 'Yılbaşı');
  assert.equal(trHoliday('2028-10-29')?.name, 'Cumhuriyet Bayramı');
  assert.deepEqual(trHoliday('2027-03-10'), { name: 'Ramazan Bayramı' });
  assert.deepEqual(trHoliday('2027-03-08'), { name: 'Ramazan Bayramı arefesi', half: true });
  assert.deepEqual(trHoliday('2027-10-28'), { name: 'Cumhuriyet Bayramı arefesi', half: true });
  // 19 Mayıs 2027 hem sabit tatil hem Kurban Bayramı
  assert.match(trHoliday('2027-05-19')!.name, /Gençlik.*Kurban Bayramı/);
  assert.equal(trHoliday('2027-01-04'), undefined);
  assert.ok(hasBayramDates(2027));
  assert.ok(!hasBayramDates(2028));
});

test('isClosedDay: hafta sonu ve tam gün tatil kapalı, yarım gün açık', () => {
  assert.ok(isClosedDay('2027-01-01')); // Cuma, Yılbaşı
  assert.ok(isClosedDay('2027-01-02')); // Cumartesi
  assert.ok(isClosedDay('2027-05-17')); // Pazartesi, Kurban Bayramı
  assert.ok(!isClosedDay('2027-03-08')); // arefe yarım gün
  assert.ok(!isClosedDay('2027-01-04')); // sıradan Pazartesi
});
