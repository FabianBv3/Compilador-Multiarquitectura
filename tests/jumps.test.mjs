import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectWords, generateRom } from '../src/rom.mjs';
import { compileCToRom } from '../src/elf-rom.mjs';

const words = ['008000EF', '00008067']; // jal x1,8 ; jalr x0,0(x1)
test('perfil original sigue rechazando JAL y JALR', () => {
  const out = generateRom({words});
  assert.equal(out.ok,false);
  assert.equal(out.problems.length,2);
});
test('perfil experimental permite codificaciones JAL y JALR', () => {
  const out = generateRom({words,profile:'multiciclo-jumps-experimental'});
  assert.equal(out.ok,true);
  assert.equal(out.instructionCount,2);
  assert.equal(out.hardwareVerified,false);
  assert.match(out.vhdl,/008000EF/);
});
test('perfil experimental rechaza JALR con funct3 no cero', () => {
  const out = generateRom({ words:['00009067'],profile:'multiciclo-jumps-experimental'});
  assert.equal(out.ok,false);
});
test('se rechaza un perfil no conocido', () => {
  assert.throws(()=>inspectWords(['00000063'],'inexistente'), e=>e.code==='INVALID_HARDWARE_PROFILE');
});
test('C ordinario puede generar una ROM experimental, pero no verificada en hardware', async()=>{
  const out = await compileCToRom({code:'int main(void){return 5+7;}',architecture:'riscv',profile:'multiciclo-jumps-experimental'});
  // El compilador puede generar más instrucciones o usar pila: no afirmamos ejecución.
  assert.equal(out.linked,true);
  if (out.ok) assert.equal(out.hardwareVerified,false);
  else assert.equal(out.code,'UNSUPPORTED_INSTRUCTIONS');
});
