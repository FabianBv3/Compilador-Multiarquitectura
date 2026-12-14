# Integración web — versión inicial

Esta entrega suma un frontend estático al backend V5. Las rutas API anteriores conservan sus contratos, y el servidor sirve `/` y `/assets/*` desde la carpeta `public`.

Flujo de compilación:

1. El navegador envía POST /api/compile {code,architecture} y muestra `assembly`.
2. Si `architecture = riscv`, solicita POST /api/rom/from-c {code,architecture:'riscv',profile:'multiciclo-original'}.
3. Si hay ROM verificada por decodificación, muestra VHDL. Si hay incompatibilidad, muestra diagnóstico, sin bloquear el ensamblador.
4. Se mantiene el alcance experimental de JAL/JALR exclusivamente en backend sin simularse en Active-HDL.

La página utiliza menús oscuros implementados en JS para evitar menús nativos claros. No se reducen fuentes para encajar arbitrariamente toda la interfaz en una pantalla baja; se preservan editores legibles y desplazamiento vertical normal.
