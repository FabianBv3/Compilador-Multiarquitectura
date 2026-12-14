import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
test('Frontend incluye los controles de compilación, archivo y descarga', async () => {
  const html = await readFile(resolve(root,'public/index.html'),'utf8');
  for (const id of ['source','compile','example-dropdown','arch-dropdown','tab-asm','tab-vhdl','download-asm','download-vhdl','open-file','status','modal-backdrop']) assert.match(html,new RegExp(`id="${id}"`));
});
test('Ejemplos de la interfaz son programas C reales del proyecto', async()=>{
  const examples=JSON.parse(await readFile(resolve(root,'public/examples.json'),'utf8'));
  assert.ok(examples.length >= 7);
  for (const e of examples) {assert.match(e.code, /\bint\s+main\s*\(/);assert.ok(e.label);}
});
