import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const TARGETS = Object.freeze({
  riscv: { label: 'RISC-V RV32I', triple: 'riscv32', flags: ['--target=riscv32', '-march=rv32i', '-mabi=ilp32'] },
  mips: { label: 'MIPS32 little-endian', triple: 'mipsel-linux-gnu', flags: ['--target=mipsel-linux-gnu', '-march=mips32', '-mabi=32'] },
  arm: { label: 'ARMv7', triple: 'armv7-none-eabi', flags: ['--target=armv7-none-eabi', '-march=armv7-a'] }
});

const MAX_CODE_BYTES = 64 * 1024;
const MAX_OUTPUT_BYTES = 1024 * 1024;
const TIMEOUT_MS = 10_000;

export class CompileError extends Error {
  constructor(message, status = 400, code = 'INVALID_REQUEST') {
    super(message);
    this.name = 'CompileError';
    this.status = status;
    this.code = code;
  }
}

export function validateRequest(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new CompileError('Se esperaba un objeto JSON con code y architecture.');
  }
  const { code, architecture } = value;
  if (typeof code !== 'string' || !code.trim()) {
    throw new CompileError('Escribe un programa C antes de compilar.', 400, 'EMPTY_SOURCE');
  }
  if (Buffer.byteLength(code, 'utf8') > MAX_CODE_BYTES) {
    throw new CompileError('El programa supera el límite de 64 KiB.', 413, 'SOURCE_TOO_LARGE');
  }
  if (typeof architecture !== 'string' || !Object.hasOwn(TARGETS, architecture)) {
    throw new CompileError('Arquitectura no válida. Elige riscv, mips o arm.', 400, 'INVALID_ARCHITECTURE');
  }
  return { code, architecture };
}

function runProcess(executable, args, { timeoutMs = TIMEOUT_MS } = {}) {
  return new Promise((resolve, reject) => {
    let output = '';
    let errorOutput = '';
    let killedForOutput = false;
    let timedOut = false;
    let settled = false;
    let child;
    try {
      child = spawn(executable, args, { stdio: ['ignore', 'pipe', 'pipe'], env: process.env, windowsHide: true });
    } catch (error) {
      reject(error);
      return;
    }
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, timeoutMs);
    const collect = (stream, kind) => {
      stream.on('data', (chunk) => {
        const value = chunk.toString('utf8');
        if (kind === 'stdout') output += value;
        else errorOutput += value;
        if (Buffer.byteLength(output) + Buffer.byteLength(errorOutput) > MAX_OUTPUT_BYTES && !killedForOutput) {
          killedForOutput = true;
          child.kill('SIGKILL');
        }
      });
    };
    collect(child.stdout, 'stdout');
    collect(child.stderr, 'stderr');
    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, signal, stdout: output, stderr: errorOutput, timedOut, outputExceeded: killedForOutput });
    });
  });
}

function formatDiagnostic(stderr, dir) {
  return stderr.replaceAll(join(dir, 'program.c'), 'program.c')
    .replaceAll(join(dir, 'program.s'), 'program.s')
    .trim()
    .slice(0, 12_000);
}

export async function compileC(request, options = {}) {
  const { code, architecture } = validateRequest(request);
  const { clang = process.env.CLANG_PATH || 'clang', verifyAssembly = true } = options;
  const target = TARGETS[architecture];
  const dir = await mkdtemp(join(tmpdir(), 'compilador-'));
  try {
    const source = join(dir, 'program.c');
    const assembly = join(dir, 'program.s');
    const object = join(dir, 'program.o');
    await writeFile(source, code, { mode: 0o600 });
    const compileArgs = [...target.flags, '-x', 'c', '-std=c11', '-O0', '-S', '-fno-color-diagnostics', source, '-o', assembly];
    let result;
    try { result = await runProcess(clang, compileArgs); }
    catch (err) {
      if (err.code === 'ENOENT') {
        throw new CompileError('Clang no está instalado o no se encuentra en PATH. Configura CLANG_PATH.', 503, 'CLANG_NOT_FOUND');
      }
      throw new CompileError('No se pudo iniciar Clang: ' + err.message, 503, 'CLANG_START_FAILED');
    }
    if (result.timedOut) throw new CompileError('Se agotó el tiempo de compilación.', 422, 'TIMEOUT');
    if (result.outputExceeded) throw new CompileError('La salida de Clang superó el límite permitido.', 422, 'OUTPUT_LIMIT');
    if (result.code !== 0) {
      throw new CompileError(formatDiagnostic(result.stderr, dir) || 'Clang rechazó el programa.', 422, 'COMPILATION_ERROR');
    }
    if (verifyAssembly) {
      const check = await runProcess(clang, [...target.flags, '-x', 'assembler', '-c', assembly, '-o', object]);
      if (check.timedOut || check.outputExceeded || check.code !== 0) {
        throw new CompileError('No se pudo validar el ensamblador generado: ' + formatDiagnostic(check.stderr, dir), 422, 'ASSEMBLY_ERROR');
      }
      if ((await stat(object)).size === 0) throw new CompileError('La validación produjo un objeto vacío.', 422, 'ASSEMBLY_ERROR');
    }
    const asm = await readFile(assembly, 'utf8');
    if (Buffer.byteLength(asm) > MAX_OUTPUT_BYTES) throw new CompileError('Ensamblador demasiado grande.', 422, 'OUTPUT_LIMIT');
    return { ok: true, architecture, target: target.label, assembly: asm, filename: `program_${architecture}.s`, verified: verifyAssembly, compiler: 'Clang/LLVM', warnings: formatDiagnostic(result.stderr, dir) };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
