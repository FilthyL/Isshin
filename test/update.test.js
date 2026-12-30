import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { VERSION } from '../js/version.js';
import { downloadUrl, findUpdate, isNewer, markSeen, readRelease } from '../js/update.js';

const release = (tag, body = '- One\n- Two\n\n**To install:** …') => ({ tag_name: tag, body, assets: [{ name: 'isshin.apk' }] });

test('newer means newer', () => {
  for (const [a, b, want] of [['1.1.0', '1.0.0', true], ['v1.10.0', '1.9.9', true], ['2.0.0', '1.9.9', true], ['1.0.0', '1.0.0', false], ['1.0.9', '1.1.0', false], ['android', '1.0.0', false], [undefined, '1.0.0', false]]) assert.equal(isNewer(a, b), want, `${a} > ${b}`);
});

test('only a numbered release with the app in it is offered', () => {
  assert.deepEqual(readRelease(release('v1.2.0')), { version: '1.2.0', notes: ['One', 'Two'] });
  for (const bad of [null, {}, release('android'), release('v1.2.0/../../x'), { ...release('v1.2.0'), assets: [] }]) assert.equal(readRelease(bad), null);
  assert.equal(downloadUrl('1.2.0'), 'https://github.com/FilthyL/Isshin/releases/download/v1.2.0/isshin.apk');
});

test('asks once a day, mentions a version once, and shrugs when offline', async () => {
  const store = {};
  let asked = 0, latest = release('v1.2.0'), online = true;
  globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { asked++; if (!online) throw new Error('offline'); return { ok: true, json: async () => latest }; };
  assert.equal(await findUpdate('d1'), null, 'the website never asks');
  assert.equal(asked, 0);
  globalThis.Capacitor = { isNativePlatform: () => true };
  const mine = '1.1.0';
  try {
    online = false;
    assert.equal(await findUpdate('d1', mine), null);
    online = true;
    assert.equal((await findUpdate('d1', mine)).first, true);
    markSeen('1.2.0');
    assert.equal((await findUpdate('d1', mine)).first, false);
    assert.equal(asked, 2);
    latest = release('v1.3.0');
    assert.deepEqual(await findUpdate('d2', mine), { version: '1.3.0', notes: ['One', 'Two'], first: true });
    assert.equal(await findUpdate('d2', '1.3.0'), null, 'nothing to say once it is installed');
  } finally { delete globalThis.Capacitor; delete globalThis.localStorage; globalThis.fetch = realFetch; }
});

test('the version being built has something written about it', () => {
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const { version } = JSON.parse(read('package.json'));
  const [, top, body] = /^## (\S+)\n([\s\S]*?)(?=^## |$(?![\s\S]))/m.exec(read('CHANGELOG.md'));
  assert.equal(top, version);
  assert.equal(VERSION, version);
  assert.match(body, /^- \S/m);
});
