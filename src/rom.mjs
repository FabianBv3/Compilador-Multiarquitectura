import { CompileError } from './compiler.mjs';

// Conjunto conservador observado en ControlMulticiclo.vhd y la ALU educativa.
const R_FUNCT = new Map([
  [0, new Set([0, 0x20])], [1, new Set([0])], [2, new Set([0])],
  [3, new Set([0])], [4, new Set([0])], [5, new Set([0, 0x20])],
  [6, new Set([0])], [7, new Set([0])]
]);
const B_FUNCT = new Set([0, 1, 4, 5, 6, 7]);

export const ROM_PROFILES = Object.freeze({
  'multiciclo-original': 'R/I/LW/SW/B según controlador original',
  'multiciclo-jumps-experimental': 'Controlador experimental con JAL/JALR (sin simulación)' 
});

function describe(word, profile = 'multiciclo-original') {
  const opcode = word & 0x7f;
  const funct3 = (word >>> 12) & 7;
  const funct7 = (word >>> 25) & 0x7f;
  if (opcode === 0x33) {
    return R_FUNCT.get(funct3)?.has(funct7)
      ? { ok: true, type: 'R' }
      : { ok: false, reason: 'Operación R no implementada (funct3/funct7).' };
  }
  if (opcode === 0x13) {
    if ((funct3 === 1 || funct3 === 5) &&
        !((funct3 === 1 && funct7 === 0) || (funct3 === 5 && (funct7 === 0 || funct7 === 0x20)))) {
      return { ok: false, reason: 'Desplazamiento inmediato no implementado.' };
    }
    return { ok: true, type: 'I' };
  }
  if (opcode === 0x03) return funct3 === 2 ? { ok: true, type: 'LW' } : { ok: false, reason: 'Solo se implementó LW, no cargas de byte/medio.' };
  if (opcode === 0x23) return funct3 === 2 ? { ok: true, type: 'SW' } : { ok: false, reason: 'Solo se implementó SW, no almacenes de byte/medio.' };
  if (opcode === 0x63) return B_FUNCT.has(funct3) ? { ok: true, type: 'B' } : { ok: false, reason: 'Condición de salto no implementada.' };
  if (profile === 'multiciclo-jumps-experimental' && opcode === 0x6f) {
    return { ok: true, type: 'JAL' };
  }
  if (profile === 'multiciclo-jumps-experimental' && opcode === 0x67) {
    return funct3 === 0 ? { ok: true, type: 'JALR' } :
      { ok: false, reason: 'JALR requiere funct3 = 000.' };
  }
  const names = { 0x37: 'LUI', 0x17: 'AUIPC', 0x6f: 'JAL', 0x67: 'JALR', 0x73: 'SYSTEM', 0x0f: 'FENCE' };
  return { ok: false, reason: `${names[opcode] || 'Opcode desconocido'} (0x${opcode.toString(16).padStart(2, '0')}) no implementado en ControlMulticiclo.` };
}

export function inspectWords(words, profile = 'multiciclo-original') {
  if (!Object.hasOwn(ROM_PROFILES, profile)) throw new CompileError('Perfil de hardware desconocido.', 400, 'INVALID_HARDWARE_PROFILE');
  if (!Array.isArray(words) || words.length === 0 || words.length > 256) {
    throw new CompileError('Envía entre 1 y 256 instrucciones de 32 bits.', 400, 'INVALID_ROM_SIZE');
  }
  return words.map((value, index) => {
    if (typeof value !== 'string' || !/^(?:0x)?[0-9a-fA-F]{8}$/.test(value)) {
      throw new CompileError(`Palabra #${index + 1} inválida: usa exactamente 8 dígitos hexadecimales.`, 400, 'INVALID_ROM_WORD');
    }
    const word = Number.parseInt(value.replace(/^0x/i, ''), 16) >>> 0;
    return { address: index * 4, hex: word.toString(16).padStart(8, '0').toUpperCase(), ...describe(word, profile) };
  });
}

export function generateRom(request) {
  if (!request || typeof request !== 'object' || Array.isArray(request)) {
    throw new CompileError('Se espera un JSON con words (arreglo hexadecimal).');
  }
  const profile = request.profile || 'multiciclo-original';
  const instructions = inspectWords(request.words, profile);
  const problems = instructions.filter((item) => !item.ok).map((item) => ({ address: item.address, hex: item.hex, reason: item.reason }));
  if (problems.length) {
    return { ok: false, code: 'UNSUPPORTED_INSTRUCTIONS', message: 'La ROM contiene instrucciones que el controlador multiciclo no soporta.', problems };
  }
  const cases = instructions.map((item) => `        x"${item.hex}" when x"${item.address.toString(16).padStart(8, '0').toUpperCase()}", -- ${item.type}`);
  const vhdl = `library IEEE;\nuse IEEE.STD_LOGIC_1164.ALL;\n\n-- ROM generada a partir de palabras RV32I verificadas por decodificación.\n-- No garantiza que el programa sea ejecutable: validar PC, pila, RAM, enlaces y simulación.\nentity ROMInstrucciones is\n    port (\n        direccion   : in  STD_LOGIC_VECTOR(31 downto 0);\n        instruccion : out STD_LOGIC_VECTOR(31 downto 0)\n    );\nend ROMInstrucciones;\n\narchitecture Behavioral of ROMInstrucciones is\nbegin\n    with direccion select instruccion <=\n${cases.join('\n')}\n        x"FFFFFFFF" when others;\nend Behavioral;\n`;
  return {
    ok: true,
    vhdl,
    filename: 'ROMInstrucciones.vhd',
    instructionCount: instructions.length,
    diagnostics: instructions.map(({ address, hex, type }) => ({ address, hex, type })),
    profile,
    hardwareVerified: false,
    notice: 'Se verificaron codificaciones, NO se simuló la CPU. El perfil experimental requiere compilar y simular el hardware modificado en Active-HDL.'
  };
}
