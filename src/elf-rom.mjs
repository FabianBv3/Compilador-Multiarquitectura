import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CompileError } from './compiler.mjs';
import { generateRom } from './rom.mjs';
import { compileCToGenericRom } from './generic-rom.mjs';

const MAX_SOURCE = 64 * 1024;
const MAX_ELF = 1024 * 1024;

function invalid(message, code = 'INVALID_ELF') {
  return new CompileError(message, 422, code);
}

// Lector conservador: ELF32 little-endian RISC-V, enlazado, con .text desde PC=0.
// No interpreta arbitrariamente datos o secciones como instrucciones.
export function extractRv32Instructions(bytes) {
  const b = Buffer.from(bytes);
  if (b.length < 52 || b.toString('hex', 0, 4) !== '7f454c46' || b[4] !== 1 || b[5] !== 1 || b[6] !== 1) {
    throw invalid('Se necesita un ELF32 little-endian válido.');
  }
  const u16 = (offset) => b.readUInt16LE(offset);
  const u32 = (offset) => b.readUInt32LE(offset);
  if (u16(16) !== 2 || u16(18) !== 243) throw invalid('Se necesita un ELF ejecutable RISC-V (ET_EXEC, EM_RISCV).');
  const entry = u32(24);
  const sectionOffset = u32(32);
  const sectionSize = u16(46);
  const sectionCount = u16(48);
  const shstrIndex = u16(50);
  if (sectionSize < 40 || sectionCount < 2 || sectionCount > 1024 || shstrIndex >= sectionCount ||
      sectionOffset + sectionCount * sectionSize > b.length) {
    throw invalid('Tabla de secciones ELF incorrecta o incompleta.');
  }
  const sections = Array.from({ length: sectionCount }, (_, i) => {
    const off = sectionOffset + i * sectionSize;
    return { nameOffset: u32(off), type: u32(off + 4), flags: u32(off + 8), addr: u32(off + 12), offset: u32(off + 16), size: u32(off + 20) };
  });
  const shstr = sections[shstrIndex];
  if (shstr.offset + shstr.size > b.length) throw invalid('Tabla de nombres de secciones ELF dañada.');
  const nameOf = (s) => {
    if (s.nameOffset >= shstr.size) return '';
    const start = shstr.offset + s.nameOffset;
    let end = start;
    while (end < shstr.offset + shstr.size && b[end] !== 0) end++;
    return b.toString('utf8', start, end);
  };
  const executable = sections.filter(s => s.type === 1 && (s.flags & 4) && s.size);
  if (executable.length !== 1 || nameOf(executable[0]) !== '.text') {
    throw invalid('Se requiere una sola sección ejecutable .text; no se permiten secciones ejecutables adicionales.');
  }
  const text = executable[0];
  if (text.addr !== 0 || entry !== 0) throw invalid('La ROM requiere .text y punto de entrada en dirección 0.');
  if (!text.size || text.size % 4 || text.size > 1024 || text.offset + text.size > b.length) {
    throw invalid('La sección .text debe contener entre 1 y 256 instrucciones completas de 32 bits.');
  }
  // Rechazar programas con .data/.bss u otra memoria reservada: no tenemos cargador ni inicialización de RAM.
  const allocOutsideText = sections.filter(s => s !== text && (s.flags & 2) && s.size);
  if (allocOutsideText.length) {
    throw invalid('El programa utiliza memoria/secciones adicionales no inicializadas por el hardware: ' + allocOutsideText.map(nameOf).join(', '), 'DATA_MEMORY_UNSUPPORTED');
  }
  const relocations = sections.filter(s => (s.type === 4 || s.type === 9) && s.size);
  if (relocations.length) throw invalid('El ejecutable conserva relocaciones pendientes.', 'UNRESOLVED_RELOCATIONS');
  const words = [];
  for (let i = 0; i < text.size; i += 4) words.push(b.readUInt32LE(text.offset + i).toString(16).padStart(8, '0'));
  return { words, entry, textBytes: text.size };
}

function runClang(binary, args, timeout = 10000) {
  return new Promise((resolve, reject) => {
    const p = spawn(binary, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let err = '', timedOut = false, exceeded = false, settled = false;
    const timer = setTimeout(() => { timedOut = true; p.kill('SIGKILL'); }, timeout);
    p.stderr.on('data', chunk => {
      err += chunk.toString('utf8');
      if (err.length > 100000) { exceeded = true; p.kill('SIGKILL'); }
    });
    p.stdout.on('data', () => {});
    p.once('error', e => { if (settled) return; settled = true; clearTimeout(timer); reject(e); });
    p.once('close', code => { if (settled) return; settled = true; clearTimeout(timer); resolve({ code, err: err.slice(0, 12000), timedOut, exceeded }); });
  });
}

export async function compileCToRom(request, options = {}) {
  if (request?.mode === 'general') return compileCToGenericRom(request, options);
  if (!request || typeof request !== 'object' || Array.isArray(request) || typeof request.code !== 'string' || !request.code.trim()) {
    throw new CompileError('Proporciona código C no vacío.', 400, 'EMPTY_SOURCE');
  }
  if (Buffer.byteLength(request.code, 'utf8') > MAX_SOURCE) throw new CompileError('Código demasiado grande.', 413, 'SOURCE_TOO_LARGE');
  if (request.architecture !== undefined && request.architecture !== 'riscv') throw new CompileError('La ROM solo admite RISC-V RV32I.', 400, 'ROM_RISCV_ONLY');
  const dir = await mkdtemp(join(tmpdir(), 'rv32-rom-'));
  try {
    const src = join(dir, 'program.c');
    const elf = join(dir, 'program.elf');
    await writeFile(src, request.code, { mode: 0o600 });
    const compiler = options.clang || process.env.CLANG_PATH || 'clang';
    const args = ['--target=riscv32', '-march=rv32i', '-mabi=ilp32', '-fuse-ld=lld',
      '-nostdlib', '-ffreestanding', '-fno-pic', '-fno-pie', '-fno-builtin',
      '-std=c11', '-O0', '-Wl,-Ttext=0', '-Wl,-e,main', '-Wl,--no-relax', src, '-o', elf];
    let result;
    try { result = await runClang(compiler, args); }
    catch (e) {
      throw new CompileError(e.code === 'ENOENT' ? 'Clang no encontrado.' : `No se pudo iniciar Clang: ${e.message}`, 503, 'CLANG_UNAVAILABLE');
    }
    if (result.timedOut) throw invalid('Se agotó el tiempo de enlazado.', 'TIMEOUT');
    if (result.exceeded) throw invalid('La salida del enlazador fue demasiado grande.', 'OUTPUT_LIMIT');
    if (result.code !== 0) {
      throw invalid('No se pudo compilar/enlazar el programa sin biblioteca estándar: ' + result.err.replaceAll(src, 'program.c'), 'LINK_ERROR');
    }
    const data = await readFile(elf);
    if (data.length > MAX_ELF) throw invalid('ELF demasiado grande.', 'ELF_TOO_LARGE');
    const extracted = extractRv32Instructions(data);
    const rom = generateRom({ words: extracted.words, profile: request.profile });
    if (!rom.ok) {
      return { ...rom, stage: 'hardware-compatibility', linked: true,
        message: 'Clang generó y enlazó código RISC-V, pero hay instrucciones incompatibles con el multiciclo. No se exportó VHDL.',
        caution: 'La compatibilidad del conjunto de instrucciones no prueba la ejecución ni la inicialización de pila y RAM.' };
    }
    return { ...rom, stage: 'rom-generated', linked: true, entry: extracted.entry, textBytes: extracted.textBytes,
      caution: 'ROM generada, pero NO validada por simulación. La pila, la RAM y el retorno de main requieren una estrategia de arranque.' };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
