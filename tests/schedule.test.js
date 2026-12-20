const test = require('node:test');
const assert = require('node:assert/strict');
const { valid, asleep } = require('../desktop/src/schedule');
const at = t => Date.parse('2026-12-20T' + t + ':00+04:00');
test('Tbilisi opening and closing minutes', () => {
  const hours = { wake: '10:00', sleep: '22:00' };
  for (const [t, expected] of Object.entries({'09:59':true,'10:00':false,'21:59':false,'22:00':true,'00:00':true}))
    assert.equal(asleep(hours, at(t)), expected);
});
test('overnight playback', () => {
  const hours = { wake:'23:42', sleep:'07:15' };
  assert.ok(valid(hours));
  for (const [t, expected] of Object.entries({'23:41':true,'23:42':false,'00:00':false,'07:14':false,'07:15':true}))
    assert.equal(asleep(hours, at(t)), expected);
});
test('invalid or ambiguous windows', () => {
  for (const sleep of ['24:00','09:60','9:00','10:00',null]) assert.ok(!valid({ wake:'10:00', sleep }));
});
test('remote playback expires 15 minutes after request, including offline time', () => {
  const { activeRequest } = require('../desktop/src/schedule');
  const t = Date.now();
  assert.equal(activeRequest(t, t+899999),true);
  assert.equal(activeRequest(t, t+900000),false);
  assert.equal(activeRequest(t+60000, t),false);
  assert.equal(activeRequest(null,t),false);
});
test('13:45 closes on time even after manual play, stop lasts to next wake',()=>{
  const {shouldSleep} = require('../desktop/src/schedule');
  const hours = {wake:'10:00',sleep:'13:45'};
  assert.equal(shouldSleep(hours,at('13:44'),at('13:45')-1),false);
  assert.equal(shouldSleep(hours,at('13:44'),at('13:45')),true);
  assert.equal(shouldSleep(hours,at('13:46'),at('13:47')),false);
  assert.equal(shouldSleep(hours,-at('11:00'),at('11:15')),true);
  assert.equal(shouldSleep(hours,-at('11:00'),at('10:00')+86400000),false);
});
