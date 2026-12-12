/**
 * Node tests for the ferrite core memory engine.
 * Run with: node --test tests/
 */

const test = require('node:test');
const assert = require('node:assert');
const FerriteCoreMemory = require('../src/core-memory.js');

test('write/peek/read round-trip', () => {
  const mem = new FerriteCoreMemory(8, 8);
  mem.write(3, 4, 1);
  assert.strictEqual(mem.peek(3, 4), 1);
  // Read is destructive: returns the original state and clears the core.
  assert.strictEqual(mem.read(3, 4), 1);
  assert.strictEqual(mem.peek(3, 4), 0);
  mem.write(3, 4, 0);
  assert.strictEqual(mem.peek(3, 4), 0);
});

test('resize clamps to 2..16 and preserves in-bounds state', () => {
  const mem = new FerriteCoreMemory(8, 8);
  mem.write(1, 1, 1);
  mem.write(7, 7, 1);
  mem.resize(4, 4);
  assert.strictEqual(mem.width, 4);
  assert.strictEqual(mem.height, 4);
  assert.strictEqual(mem.peek(1, 1), 1); // in bounds, preserved
  assert.strictEqual(mem.peek(3, 3), 0); // was out of bounds on old grid
  mem.resize(100, 100);
  assert.strictEqual(mem.width, 16);
  mem.resize(0, 0);
  assert.strictEqual(mem.width, 2);
  assert.strictEqual(mem.height, 2);
});

test('toDecimal is exact above 2^53 (16x16 grid, 256 bits)', () => {
  const mem = new FerriteCoreMemory(16, 16);
  // All cores set -> 2^256 - 1, far beyond Number.MAX_SAFE_INTEGER.
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) mem.write(x, y, 1);
  }
  const expected = ((1n << 256n) - 1n).toString(10);
  assert.strictEqual(mem.toDecimal(), expected);
  // The old parseInt path rounded this to ~1.1579...e77.
  assert.notStrictEqual(String(parseInt(mem.toBinaryString(), 2)), expected);
});

test('export/import round-trip preserves BigInt-exact state', () => {
  const mem = new FerriteCoreMemory(16, 16);
  mem.write(0, 0, 1);
  mem.write(15, 15, 1);
  mem.write(8, 8, 1);
  const exported = mem.exportState();
  // decimal must be JSON-safe (string) and exact.
  const json = JSON.stringify(exported);
  const round = JSON.parse(json);
  assert.strictEqual(round.decimal, mem.toDecimal());

  const mem2 = new FerriteCoreMemory(2, 2);
  mem2.importState(round);
  assert.strictEqual(mem2.width, 16);
  assert.strictEqual(mem2.height, 16);
  assert.strictEqual(mem2.toBinaryString(), mem.toBinaryString());
  assert.strictEqual(mem2.toDecimal(), mem.toDecimal());
  assert.strictEqual(mem2.peek(0, 0), 1);
  assert.strictEqual(mem2.peek(15, 15), 1);
  assert.strictEqual(mem2.peek(8, 8), 1);
});

test('fromDecimal/toDecimal round-trip with BigInt values', () => {
  const mem = new FerriteCoreMemory(16, 16);
  const value = (1n << 200n) + 3n; // beyond 2^53
  mem.fromDecimal(value.toString(10));
  assert.strictEqual(mem.toDecimal(), value.toString(10));
  // 256-bit window: the 201-bit value sits at the end; bit 200 lands at
  // padded index 55 -> (x=7, y=3); bit 0 lands at index 255 -> (15, 15).
  assert.strictEqual(mem.peek(0, 0), 0);
  assert.strictEqual(mem.peek(7, 3), 1);
  assert.strictEqual(mem.peek(15, 15), 1);
});

test('fromBinaryString pads and truncates consistently', () => {
  const mem = new FerriteCoreMemory(4, 4);
  mem.fromBinaryString('101');
  assert.strictEqual(mem.toBinaryString(), '0000000000000101');
  mem.fromBinaryString('11110000111100001111'); // 20 bits into a 16-bit grid
  assert.strictEqual(mem.toBinaryString(), '0000111100001111');
});