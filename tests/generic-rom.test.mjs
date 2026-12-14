import test from 'node:test';
import assert from 'node:assert/strict';
import { compileCToGenericRom, extractCodeSection } from '../src/generic-rom.mjs';

const sum = 'int main(void) { int a=5,b=7; return a+b; }';
for (const architecture of ['riscv','mips','arm']) {
  test(`ROM genérica ${architecture}: C enlazado a bytes VHDL`, async () => {
    const result = await compileCToGenericRom({code:sum,architecture});
    assert.equal(result.ok,true);
    assert.ok(result.byteCount>0);
    assert.equal(result.hardwareVerified,false);
    assert.equal(result.filename,`MemoriaPrograma_${architecture}.vhd`);
    assert.match(result.vhdl,/entity MemoriaPrograma is/);
    assert.match(result.vhdl,/STD_LOGIC_VECTOR\(7 downto 0\)/);
    assert.match(result.vhdl,/when x"00000000"/);
  });
}
test('La ROM genérica no se confunde con una imagen ELF arbitraria', () => {
  assert.throws(()=>extractCodeSection(Buffer.from('no ELF'),'riscv'),e=>e.code==='INVALID_ELF');
});
