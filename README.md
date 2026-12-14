# Compilador Multiarquitectura — Backend V4

Backend para traducir C a ensamblador real RISC-V RV32I, MIPS32 y ARMv7 usando Clang/LLVM. Incluye generador de ROM VHDL a partir de palabras hexadecimal, y **prototipo conservador** de integración C → ELF RV32I → ROM (puede rechazar programas C correctos si el hardware no los soporta).

## Requisitos en Ubuntu

- Node.js 20 o superior, npm.
- Clang/LLVM con objetivos `riscv32`, `mipsel`, `arm`.
- `ld.lld` (paquete `lld`) para enlazar ELF RV32I.

## Pruebas

```bash
npm test
npm run check:tools
```

## Servidor local

```bash
npm start
```

Rutas disponibles:

- `GET /api/health`
- `POST /api/compile` con `{"architecture":"riscv"|"mips"|"arm", "code":"int main(void){return 12;}"}`
- `POST /api/rom` con `{"words":["00C00513","00000063"]}`
- `POST /api/rom/from-c` con `{"architecture":"riscv","code":"int main(void){return 12;}"}`

**Atención:** las dos rutas de ROM son diferentes. La primera ya aceptaba palabras explícitas en V3; la segunda enlaza el C y rechaza instrucciones que el multiciclo no ejecuta. Consulta `INTEGRACION_C_ROM.md`.

El backend está destinado a desarrollo local; **no** está aislado de forma segura para ofrecer un servicio de compilación público.
