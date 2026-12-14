import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CompileError, validateRequest, TARGETS } from './compiler.mjs';

const MAX_TEXT_BYTES = 16384;
const MAX_ELF_BYTES = 2 * 1024 * 1024;
const MAX_STDERR_BYTES = 100000;
const TIMEOUT_MS = 10000;
const MACHINES = { riscv: 243, mips: 8, arm: 40 };

function fail(message, code = 'GENERIC_ROM_ERROR') {
  return new CompileError(message, 422, code);
}

// Extract only the linked executable .text section of an ELF32 little-endian executable.
// This is a code ROM export, not a complete boot image or a hardware compatibility test.
export function extractCodeSection(buffer, architecture) {
  const b = Buffer.from(buffer);
  if (b.length < 52 || b.subarray(0,4).toString('hex') !== '7f454c46' ||
      b[4] !== 1 || b[5] !== 1 || b[6] !== 1) {
    throw fail('Se necesita un ELF32 little-endian válido.', 'INVALID_ELF');
  }
  const u16 = n => b.readUInt16LE(n);
  const u32 = n => b.readUInt32LE(n);
  if (u16(16) !== 2 || u16(18) !== MACHINES[architecture]) {
    throw fail(`El ELF no corresponde a un ejecutable ${architecture}.`, 'INVALID_ELF_TARGET');
  }
  const entry = u32(24);
  const off = u32(32), stride = u16(46), count = u16(48), names = u16(50);
  if (stride < 40 || count < 2 || count > 1024 || names >= count ||
      off > b.length || count * stride > b.length - off) {
    throw fail('Tabla de secciones ELF inválida.', 'INVALID_ELF');
  }
  const section = i => {
    const p = off + i * stride;
    return { name: u32(p), type: u32(p+4), flags: u32(p+8), addr: u32(p+12), offset: u32(p+16), size: u32(p+20) };
  };
  const list = Array.from({length:count},(_,i)=>section(i));
  const namesSection = list[names];
  if (namesSection.offset > b.length || namesSection.size > b.length - namesSection.offset) throw fail('Nombres de secciones inválidos.', 'INVALID_ELF');
  const sectionName = s => {
    if (s.name >= namesSection.size) return '';
    const begin = namesSection.offset+s.name;
    const finish = b.indexOf(0, begin);
    if (finish < 0 || finish >= namesSection.offset+namesSection.size) return '';
    return b.toString('utf8', begin, finish);
  };
  const codeSections = list.filter(s => s.type === 1 && (s.flags & 4) && s.size);
  if (codeSections.length !== 1 || sectionName(codeSections[0]) !== '.text') {
    throw fail('La exportación admite una única sección ejecutable .text.', 'UNSUPPORTED_EXECUTABLE_LAYOUT');
  }
  const s = codeSections[0];
  if (s.addr !== 0 || entry !== 0) throw fail('La imagen necesita .text y entrada principal en dirección 0.', 'UNSUPPORTED_ENTRY');
  if (s.size > MAX_TEXT_BYTES || s.offset > b.length || s.size > b.length-s.offset) {
    throw fail('La sección .text es demasiado grande o inválida (máximo 16 KiB).', 'ROM_SIZE');
  }
  // All relocations must be resolved by the linker, not left to an external loader.
  if (list.some(s => (s.type === 4 || s.type === 9) && s.size)) {
    throw fail('El ELF conserva relocaciones pendientes.', 'UNRESOLVED_RELOCATIONS');
  }
  return { bytes: b.subarray(s.offset,s.offset+s.size), entry, textBytes:s.size, architecture };
}

function runClang(executable,args) {
  return new Promise((resolve,reject)=>{
    const child = spawn(executable,args,{stdio:['ignore','ignore','pipe'],windowsHide:true});
    let stderr='', finished=false, timedOut=false, overflow=false;
    const timer = setTimeout(()=>{timedOut=true;child.kill('SIGKILL');},TIMEOUT_MS);
    child.stderr.on('data',chunk=>{
      stderr+=chunk.toString('utf8');
      if (stderr.length > MAX_STDERR_BYTES) {overflow=true;child.kill('SIGKILL');}
    });
    child.once('error',err=>{if(finished)return;finished=true;clearTimeout(timer);reject(err);});
    child.once('close',code=>{if(finished)return;finished=true;clearTimeout(timer);resolve({code,stderr:stderr.slice(0,12000),timedOut,overflow});});
  });
}

export function generateGenericRom({bytes,architecture}) {
  if (!Object.hasOwn(TARGETS,architecture) || !Buffer.isBuffer(bytes) || !bytes.length || bytes.length > MAX_TEXT_BYTES) {
    throw fail('Datos de ROM inválidos.', 'INVALID_ROM_DATA');
  }
  const cases = Array.from(bytes,(value,index)=>
    `        x"${value.toString(16).padStart(2,'0').toUpperCase()}" when x"${index.toString(16).padStart(8,'0').toUpperCase()}",`);
  const vhdl = `library IEEE;\nuse IEEE.STD_LOGIC_1164.ALL;\n\n-- Memoria ROM genérica de bytes: sección .text enlazada (${TARGETS[architecture].label}).\n-- La dirección es por BYTE desde 0; salida de 8 bits.\n-- No incluye .data/.rodata/.bss, pila ni entorno de ejecución.\n-- No garantiza compatibilidad con ningún procesador físico.\nentity MemoriaPrograma is\n  port (\n    direccion : in  STD_LOGIC_VECTOR(31 downto 0);\n    dato      : out STD_LOGIC_VECTOR(7 downto 0)\n  );\nend MemoriaPrograma;\n\narchitecture Behavioral of MemoriaPrograma is\nbegin\n  with direccion select dato <=\n${cases.join('\n')}\n        x"00" when others;\nend Behavioral;\n`;
  return { ok:true, architecture, target:TARGETS[architecture].label, vhdl, filename:`MemoriaPrograma_${architecture}.vhd`, byteCount:bytes.length, hardwareVerified:false, stage:'generic-code-rom', notice:'ROM de bytes con solo .text enlazada: no incluye datos, pila ni arranque; no garantiza ejecución en hardware.' };
}

export async function compileCToGenericRom(request,options={}) {
  const {code,architecture} = validateRequest(request);
  const dir = await mkdtemp(join(tmpdir(),'rom-general-'));
  try {
    const source=join(dir,'program.c'),elf=join(dir,'program.elf');
    await writeFile(source,code,{mode:0o600});
    const target=TARGETS[architecture];
    const args=[...target.flags,'-fuse-ld=lld','-nostdlib','-static','-ffreestanding',
      '-fno-pic','-fno-pie','-fno-builtin','-std=c11','-O0',
      '-Wl,-Ttext=0','-Wl,-e,main','-Wl,--no-relax',source,'-o',elf];
    const clang=options.clang||process.env.CLANG_PATH||'clang';
    let result;
    try {result=await runClang(clang,args);} catch(err) {
      throw new CompileError(err.code==='ENOENT'?'Clang no encontrado.':'No se pudo iniciar Clang: '+err.message,503,'CLANG_UNAVAILABLE');
    }
    if(result.timedOut)throw fail('Se agotó el tiempo de enlazado.','TIMEOUT');
    if(result.overflow)throw fail('El compilador generó demasiados mensajes.','OUTPUT_LIMIT');
    if(result.code!==0)throw fail('No se pudo enlazar el programa: '+result.stderr.replaceAll(source,'program.c'),'LINK_ERROR');
    const b=await readFile(elf);
    if(b.length>MAX_ELF_BYTES)throw fail('ELF demasiado grande.','ELF_TOO_LARGE');
    const {bytes,entry}=extractCodeSection(b,architecture);
    return {...generateGenericRom({bytes,architecture}),entry,linked:true};
  } finally {await rm(dir,{recursive:true,force:true});}
}
