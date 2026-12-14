import test from 'node:test';
import assert from 'node:assert/strict';
import { generateRom, inspectWords } from '../src/rom.mjs';

const example = ['002081B3','00418213','00402023','00002283','00520463','06300313','005203B3','00000063'];
test('ROM del programa de prueba del multiciclo: 8 palabras y direcciones de byte', () => {
  const result = generateRom({ words: example });
  assert.equal(result.ok, true);
  assert.equal(result.instructionCount, 8);
  assert.equal(result.hardwareVerified, false);
  assert.match(result.vhdl, /x"002081B3" when x"00000000"/);
  assert.match(result.vhdl, /x"00000063" when x"0000001C"/);
  assert.match(result.vhdl, /entity ROMInstrucciones is/);
});
test('Rechaza JAL, JALR, LUI y AUIPC', () => {
  const r = generateRom({ words: ['0000006F','00008067','00000037','00000017'] });
  assert.equal(r.ok, false);
  assert.equal(r.problems.length, 4);
  assert.match(r.problems[0].reason, /JAL/);
});
test('Rechaza MUL y DIV aunque tengan opcode R', () => {
  const r = generateRom({ words: ['020000B3', '020040B3'] });
  assert.equal(r.ok, false);
  assert.equal(r.problems.length, 2);
});
test('Rechaza LH, SB y funct3 de rama no soportado', () => {
  const r = generateRom({ words: ['00001083', '00100023', '00002063'] });
  assert.equal(r.ok, false);
  assert.equal(r.problems.length, 3);
});
test('Rechaza entradas inválidas de ROM', () => {
  assert.throws(() => inspectWords([]), /entre 1 y 256/);
  assert.throws(() => inspectWords(['123']), /8 dígitos/);
  assert.throws(() => inspectWords([3]), /8 dígitos/);
  assert.throws(() => inspectWords(new Array(257).fill('00000013')), /entre 1 y 256/);
});
test('Acepta mayúsculas, minúsculas y prefijo hexadecimal', () => {
  const r = generateRom({ words: ['0x002081b3', '00000063'] });
  assert.equal(r.ok, true);
  assert.match(r.vhdl, /x"002081B3"/);
});
