import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { compileC, CompileError } from '../src/compiler.mjs';

// No omitimos arquitecturas: si el entorno no puede compilar una, la prueba falla.
const targets = ['riscv', 'mips', 'arm'];
const examples = ['condicional', 'ciclos', 'arreglos', 'funciones', 'collatz'];
for (const name of examples) {
  const code = await readFile(new URL(`../examples/${name}.c`, import.meta.url), 'utf8');
  for (const architecture of targets) {
    test(`Código C real: ${name} -> ${architecture}, ASM ensamblable`, async () => {
      const result = await compileC({ architecture, code });
      assert.equal(result.ok, true);
      assert.equal(result.verified, true);
      assert.equal(result.architecture, architecture);
      assert.ok(result.assembly.includes('main:'));
      assert.ok(result.assembly.length > 100);
      assert.match(result.filename, /^program_(riscv|mips|arm)\.s$/);
    });
  }
}
const invalidCode = await readFile(new URL('../examples/sintaxis_invalida.c', import.meta.url), 'utf8');
for (const architecture of targets) {
  test(`Error sintáctico en ${architecture}: diagnóstico útil`, async () => {
    await assert.rejects(
      compileC({ architecture, code: invalidCode }),
      err => err instanceof CompileError && err.code === 'COMPILATION_ERROR' && /error:/i.test(err.message) && /program\.c/.test(err.message)
    );
  });
}
