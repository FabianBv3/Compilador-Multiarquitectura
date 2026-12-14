# V5 — Estado del proyecto

- Motor C→ASM: tres arquitecturas verificadas previamente.
- C→ELF RISC-V: enlazado y extracción de instrucciones probados.
- ROM conservadora original: sigue rechazando `jal` y `jalr`.
- Perfil experimental: acepta `JAL` y `JALR` (funct3=0) SOLO para revisión estática.
- Archivos experimentales VHDL: amplían el controlador, el inmediato y el datapath de retorno/PC.
- **No se ha simulado en Active-HDL**, ni se ha certificado la ejecución de C ordinario.
- Pila, arranque, RAM y LUI/AUIPC siguen siendo trabajo pendiente.

Se recomienda conservar `backend4_1` y los VHDL originales, e instalar V5 en carpeta aparte.
