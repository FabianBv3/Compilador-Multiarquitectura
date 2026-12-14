# Auditoría del procesador RISC-V multiciclo: antes de generar VHDL

## Evidencia inspeccionada

Los archivos VHDL del proyecto académico usados como referencia son `CPUMulticiclo.vhd`, `ControlMulticiclo.vhd`, `GeneradorInmediatos.vhd` y `ROMInstrucciones.vhd`. Esta auditoría **no** sustituye una simulación en Active-HDL.

## Situación verificada en el código

- `ControlMulticiclo` reconoce opcodes R (`0110011`), I aritmético (`0010011`), cargas (`0000011`), almacenes (`0100011`) y ramas (`1100011`). Cualquier otro opcode termina en `S_SKIP`: no se ejecuta la operación.
- El generador de inmediatos implementa I, S y B, pero no U ni J.
- La ROM de instrucciones está codificada directamente dentro de `CPUMulticiclo.vhd` mediante `with pc_actual select`, por lo que generar un archivo `MemoriaPrograma.vhd` no implica conectarlo a esa CPU.
- `ROMInstrucciones.vhd` existe como módulo separado, pero `CPUMulticiclo.vhd` actualmente no lo instancia.
- El hardware tiene memoria de datos limitada y usa direcciones de byte para indexar palabras; los programas C suelen usar una pila a través del registro `sp` que exige inicialización, área válida y convención de llamadas.
- El código generado por Clang puede contener `lui`, `auipc`, `jal`, `jalr` o accesos de memoria que el controlador no ejecuta. Incluso un retorno de función típico necesita `jalr`.
- `-march=rv32i` evita extensiones como `M`, pero **no** garantiza compatibilidad con este subconjunto educativo incompleto de RV32I.

## Criterio de aceptación de exportación VHDL

1. Construir código máquina RV32I (ELF) para un programa con punto de entrada y estrategia de enlazado adecuados.
2. Identificar **cada** instrucción y rechazar instrucciones u operaciones no implementadas por el controlador; no confundir generación con ejecución verificada.
3. Definir/resetear PC, pila `sp`, mapa de datos, direcciones, memoria y fin de programa.
4. Conectar la ROM exportada a la CPU o generar explícitamente una variante consistente y sintetizable, con los nombres y puertos correctos.
5. Simular en Active-HDL con testbench y comprobar resultado y ruta de control antes de afirmar compatibilidad.

## Estado

**No implementado todavía.** Este Backend V2 genera ensamblador válido para tres arquitecturas y lo ensambla en objetos ELF. No genera VHDL y no promete que el ensamblador RISC-V obtenido pueda ejecutarse en el multiciclo actual. La exportación VHDL debe devolver un error claro hasta que cumpla los criterios anteriores.

## Backend V3: primer generador de ROM (palabras hexadecimales, NO compilación C->ROM)

Se añadió `POST /api/rom` que recibe `{ "words": ["002081B3", "00418213", ...] }` y entrega el contenido de `ROMInstrucciones.vhd`.

- Decodifica instrucciones RV32I de 32 bits; valida opcode + `funct3` + `funct7` de R, I, LW, SW y ramas implementadas. Rechaza instrucciones no reconocidas y extensiones M (MUL/DIV).
- Los offsets de ROM son `0,4,8,...` bytes, coincidentes con la ROM del multiciclo.
- La salida **no** está conectada automáticamente a `CPUMulticiclo.vhd`, que actualmente tiene ROM interna. Debe sustituirse esa lógica por una instancia de `ROMInstrucciones` y verificarse en Active-HDL.
- **NO** transforma todavía el ensamblador Clang ni los objetos ELF en palabras de ROM. El método espera palabras de 32 bits proporcionadas por el usuario (p.ej. de ROM de pruebas existente).
- **NO** valida rangos de memoria, pila, inicialización de registros, relocaciones, datos, flujo de control ni fin de programa. Un resultado `ok: true` indica únicamente que la codificación de cada instrucción está dentro del subconjunto decodificado.
- Puede haber limitaciones adicionales del hardware que requieran simulación o ajustes incluso para instrucciones permitidas.

Prueba de ejemplo: `node --test tests/rom.test.mjs` comprueba la ROM de 8 instrucciones que existía en `CPUMulticiclo.vhd` y el rechazo explícito de `JAL`, `JALR`, `LUI`, `AUIPC`, `MUL`, `DIV`, `LH` y `SB`.

### API

```bash
curl -sS -X POST http://127.0.0.1:3001/api/rom \
  -H 'Content-Type: application/json' \
  -d '{"words":["002081B3","00418213","00402023","00002283","00520463","06300313","005203B3","00000063"]}' \
  | python3 -m json.tool
```

Estado pendiente para el siguiente módulo: **pipeline C -> ELF enlazado -> validación de .text/relocaciones -> ROM -> integración VHDL -> simulación**.
