# Backend V4 — integración segura (parcial) C → ELF RV32I → ROM VHDL

## Qué está implementado

- `POST /api/compile`: C → ensamblador con Clang para RISC-V, MIPS y ARM (sin cambios respecto a V3).
- `POST /api/rom`: palabras RV32I hexadecimales → VHDL, aplicando el validador de V3.
- **Nuevo** `POST /api/rom/from-c`: compila y **enlaza** C con Clang + LLD para RV32I, abre el ejecutable ELF32, extrae exclusivamente `.text`, valida estructura/direcciones y cada instrucción del multiciclo; solo genera VHDL si supera los filtros.

## Prueba de un programa C normal

```bash
curl -sS -X POST http://127.0.0.1:3001/api/rom/from-c \
  -H 'Content-Type: application/json' \
  -d '{"architecture":"riscv","code":"int main(void){return 5+7;}"}' | python3 -m json.tool
```

**Resultado esperado por ahora:** `ok: false`, `UNSUPPORTED_INSTRUCTIONS`, `JALR` en `problems`. Esto **es correcto**: Clang utiliza `ret` (`jalr`) para salir de `main`, pero `ControlMulticiclo.vhd` no soporta JALR.

## Prueba positiva del enlace ELF a ROM

```bash
curl -sS -X POST http://127.0.0.1:3001/api/rom/from-c \
  -H 'Content-Type: application/json' \
  -d '{"architecture":"riscv","code":"__attribute__((naked)) void main(void) { __asm__ volatile(\"addi a0, zero, 12\\n\\tbeq zero, zero, 0\"); }"}' | python3 -m json.tool
```

**Importante:** es un programa C *especial* que contiene ensamblador manual, únicamente para validar la tubería ELF → ROM. **No** constituye prueba de compatibilidad de C ordinario con el hardware.

## Requisitos y límites

- Clang con backend RISC-V y LLD accesible (`clang`, `ld.lld`).
- Utiliza `--target=riscv32`, `-march=rv32i`, `-mabi=ilp32`, `-nostdlib`, `-ffreestanding`, `-Ttext=0`, entrada `main`.
- Lee ELF32 little-endian `ET_EXEC`, máquina RISC-V, `.text` única desde dirección 0, PC de entrada 0, 1–256 instrucciones completas de 32 bits.
- Rechaza secciones de datos con memoria asignada, relocaciones pendientes y opcodes incompatibles.
- **No** hay inicialización de SP, de RAM, de registros ni soporte para retorno de `main`, llamadas de funciones, bibliotecas de C, instrucciones adicionales o garantía de ejecución correcta.
- **No** hay aislamiento robusto para exponer compilación de código de terceros a internet. No publicar el backend tal cual.
- `ROMInstrucciones.vhd` generada NO sustituye automáticamente a la ROM interna `with pc_actual select` de `CPUMulticiclo.vhd`; requiere adaptación y simulación en Active-HDL.

## Próximas decisiones de arquitectura

1. Diseñar arranque bare-metal: SP válido, memoria, entrada, terminación en bucle seguro.
2. O ampliar el multiciclo para `JAL`, `JALR`, `LUI`, `AUIPC`, y otras instrucciones que produzca Clang; después probar en VHDL con testbench.
3. Definir ABI/memoria, relocaciones, RAM, instrucciones de multiplicar/dividir u otras rutinas de biblioteca si se pretende soportar programas C generales.
4. Verificar la ejecución de C en simulador/RTL y contrastar resultados antes de habilitar «Descargar VHDL» para C común.
