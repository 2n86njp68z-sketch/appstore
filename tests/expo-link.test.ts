import assert from 'node:assert/strict';
import { test } from 'node:test';

import { expoGoChannelLink } from '../src/lib/expo-link';

test('Expo Go kanal bağlantısı: yayına değil kanala gider, sayfa yolu /--/ sonrasında', () => {
  assert.equal(
    expoGoChannelLink('859d49b4-b3a2-479a-b0a6-61c24228a7df', '1.0.0', '/scriptable-sync'),
    'exp://u.expo.dev/859d49b4-b3a2-479a-b0a6-61c24228a7df/--/scriptable-sync?runtime-version=1.0.0&channel-name=main',
  );
  assert.ok(expoGoChannelLink('p', '1.0.0', '/').endsWith('/--/?runtime-version=1.0.0&channel-name=main'));
});
