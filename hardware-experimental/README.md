# Extensión experimental JAL/JALR — NO sustituir el diseño original sin simular

Archivos propuestos: `ControlMulticiclo.vhd`, `GeneradorInmediatos.vhd`, `CPUMulticiclo.vhd`, `ROMInstrucciones.vhd`.

**Cambios**: estado `S_JUMP` (1010), escritura `rd ← PC+4`, PC destino JAL=`PC+immJ`, JALR=`(rs1+immI)&~1`; inmediatos J e I; ROM externa conectada por `U_ROM`.

**Limitaciones**: no hay simulación VHDL de esta extensión. No se incluyen LUI/AUIPC; tampoco inicialización de `sp`, RAM, ni función de arranque. `main` ordinario de C puede compilar y aun así NO ejecutarse correctamente. Hay registros preinicializados artificialmente por la práctica original. Para probar llamadas de funciones hay que preparar testbench con PC, escrituras de registros y seguimiento de retorno.

**Cómo probar**: crear copia de tu proyecto Active-HDL, reemplazar SOLO en esa copia estos cuatro archivos, compilar VHDL, verificar señales `dbg_pc`, `dbg_estado`, `dbg_rf_we`, `dbg_rf_rd`, `dbg_rf_dato` y comprobar los flancos de los estados. El perfil `multiciclo-jumps-experimental` solo comprueba codificaciones y NUNCA afirma que la CPU fue simulada.

**Falta**: verificar los saltos negativos, un JAL que escribe x1 y un JALR que usa x1 como dirección de retorno; asegurar que el nuevo estado no cambia la práctica base.
