import { spawnSync } from 'node:child_process';
import { TARGETS } from './compiler.mjs';
const executable = process.env.CLANG_PATH || 'clang';
const version = spawnSync(executable, ['--version'], { encoding: 'utf8' });
if (version.error || version.status !== 0) {
  console.error('ERROR: No se encuentra clang. Instálalo o configura CLANG_PATH.');
  process.exitCode = 1;
} else {
  console.log(version.stdout.split('\n')[0]);
  const targets = spawnSync(executable, ['-print-targets'], { encoding: 'utf8' });
  for (const [key, target] of Object.entries(TARGETS)) {
    const found = new RegExp(`^\\s*${key === 'riscv' ? 'riscv32' : key === 'mips' ? 'mipsel' : 'arm'}\\s+-`, 'm').test(targets.stdout);
    console.log(`${found ? 'OK' : 'FALTA'} ${target.label}`);
    if (!found) process.exitCode = 1;
  }
}

const linker = spawnSync('ld.lld', ['--version'], { encoding: 'utf8' });
if (linker.error || linker.status !== 0) {
  console.error('FALTA ld.lld: necesario para enlazar C a ELF/ROM RV32I. Instala el paquete lld.');
  process.exitCode = 1;
} else {
  console.log('OK ld.lld:', linker.stdout.trim());
}
