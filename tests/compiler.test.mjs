import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { compileC, validateRequest, CompileError } from '../src/compiler.mjs';

const clang = process.env.CLANG_PATH || 'clang';
const tool = spawnSync(clang, ['-print-targets'], { encoding: 'utf8' });
const available = tool.status === 0 ? tool.stdout : '';
const targets = { riscv: 'riscv32', mips: 'mipsel', arm: 'arm' };
const source = await readFile(new URL('../examples/suma.c', import.meta.url), 'utf8');
const factorial = await readFile(new URL('../examples/factorial.c', import.meta.url), 'utf8');

for (const [arch, target] of Object.entries(targets)) {
  const supported = new RegExp(`^\\s*${target}\\s+-`, 'm').test(available);
  test(`Compila y ensambla suma real (${arch})`, { skip: !supported && 'Clang no incluye este target' }, async () => {
    const result = await compileC({ code: source, architecture: arch });
    assert.equal(result.ok, true);
    assert.equal(result.verified, true);
    assert.match(result.assembly, /main:/);
    assert.ok(result.assembly.length > 100);
  });
  test(`Compila y ensambla factorial real (${arch})`, { skip: !supported && 'Clang no incluye este target' }, async () => {
    const result = await compileC({ code: factorial, architecture: arch });
    assert.equal(result.ok, true);
    assert.ok(result.assembly.includes('factorial'));
  });
  test(`Detecta error C (${arch})`, { skip: !supported && 'Clang no incluye este target' }, async () => {
    await assert.rejects(compileC({ code: 'int main(void) { return ; return x; }', architecture: arch }), (err) => err instanceof CompileError && err.code === 'COMPILATION_ERROR');
  });
}

test('Rechaza arquitectura desconocida', () => {
  assert.throws(() => validateRequest({ code: source, architecture: 'x86' }), /Arquitectura no válida/);
});
test('Rechaza fuente vacía', () => {
  assert.throws(() => validateRequest({ code: '   ', architecture: 'riscv' }), /Escribe un programa/);
});
test('Rechaza código demasiado grande', () => {
  assert.throws(() => validateRequest({ code: 'a'.repeat(70000), architecture: 'arm' }), /64 KiB/);
});
test('Reporta error claro cuando falta Clang', async () => {
  await assert.rejects(compileC({ code: source, architecture: 'riscv' }, { clang: '/ruta-inexistente/clang' }), (err) => err.code === 'CLANG_NOT_FOUND');
});
