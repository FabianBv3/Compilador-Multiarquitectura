import test from 'node:test';
import assert from 'node:assert/strict';
import { compileCToRom, extractRv32Instructions } from '../src/elf-rom.mjs';

const sum = 'int main(void) { return 5 + 7; }';
// Caso controlado: codificaciones RV32I exactas. Un salto expresado como
// mnemónico puede expandirse durante ensamblado/enlazado (por ejemplo, a JAL).
const nakedDemo = '__attribute__((naked)) void main(void) { __asm__ volatile(".4byte 0x00C00513\\n\\t.4byte 0x00000063"); }';

test('C ordinario: se enlaza, extrae y rechaza JALR en lugar de exportar ROM engañosa', async () => {
  const result = await compileCToRom({ code: sum, architecture: 'riscv' });
  assert.equal(result.ok, false);
  assert.equal(result.linked, true);
  assert.equal(result.code, 'UNSUPPORTED_INSTRUCTIONS');
  assert.ok(result.problems.some(p => p.reason.includes('JALR')));
  assert.equal(result.vhdl, undefined);
});

test('Ejemplo especial con ensamblador incrustado: ELF enlazado se convierte en ROM', async () => {
  const result = await compileCToRom({ code: nakedDemo, architecture: 'riscv' });
  assert.equal(result.ok, true);
  assert.equal(result.linked, true);
  assert.equal(result.instructionCount, 2);
  assert.match(result.vhdl, /x"00C00513" when x"00000000"/);
  assert.match(result.vhdl, /x"00000063" when x"00000004"/);
  assert.equal(result.hardwareVerified, false);
});

test('Programa con sección de datos se rechaza sin cargar RAM implícitamente', async () => {
  await assert.rejects(
    compileCToRom({ code: 'volatile int n=4; int main(void){return n;}' }),
    e => e.code === 'DATA_MEMORY_UNSUPPORTED'
  );
});

test('No admite ROM para ARM', async () => {
  await assert.rejects(compileCToRom({code:sum, architecture:'arm'}), e => e.code === 'ROM_RISCV_ONLY');
});

test('Rechaza ELF no válido', () => {
  assert.throws(() => extractRv32Instructions(Buffer.from('no es un ELF')), e => e.code === 'INVALID_ELF');
});

test('Rechaza un ELF del tipo u objetivo incorrecto', () => {
  const b = Buffer.alloc(52); b.writeUInt32BE(0x7f454c46,0); b[4]=1;b[5]=1;b[6]=1;b.writeUInt16LE(2,16);b.writeUInt16LE(40,18);
  assert.throws(() => extractRv32Instructions(b), e => e.code === 'INVALID_ELF');
});
