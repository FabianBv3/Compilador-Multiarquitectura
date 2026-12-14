# Compilador Multiarquitectura

**Compilador web de código C a ensamblador RISC-V, MIPS y ARM**, con exportación adicional de memoria ROM en VHDL. Utiliza **Clang/LLVM** para la compilación real, un servidor **Node.js** y una interfaz desarrollada en **HTML, CSS y JavaScript**.

[**Abrir compilador en línea**](https://compilador-multiarquitectura.onrender.com) · [**Repositorio de GitHub**](https://github.com/FabianBv3/Compilador-Multiarquitectura)

> Proyecto académico de Arquitectura de Computadoras. El sitio se aloja en Render Free, que puede suspender el servicio por inactividad y demorar la primera solicitud.

## Características

- Compilación y verificación de código **C a ensamblador real** usando Clang/LLVM.
- Arquitecturas **RISC-V RV32I**, **MIPS32 little-endian** y **ARMv7**.
- Editor web con resaltado de sintaxis, carga de archivos `.c`, ejemplos y selección de arquitectura.
- Visualización, copia y descarga de ensamblador `.s`.
- Exportación de **`MemoriaPrograma_<arquitectura>.vhd`** para las tres arquitecturas.
- ROM genérica con los **bytes de la sección `.text` enlazada**, independiente del procesador multiciclo de las prácticas.
- Verificación experimental de compatibilidad del multiciclo RISC-V conservada por separado.
- **54 pruebas automatizadas aprobadas** en Ubuntu y en Docker con recursos limitados.

## Cómo usar la página

1. Abre el [compilador en línea](https://compilador-multiarquitectura.onrender.com).
2. Elige un ejemplo integrado o escribe tu propio código C.
3. Selecciona **RISC-V**, **MIPS** o **ARM**.
4. Presiona **Compilar** y examina el ensamblador generado.
5. Selecciona la pestaña **MemoriaPrograma.vhd** para ver la ROM; descarga el archivo `.s` o `.vhd` según necesites.

Código C de ejemplo:

```c
int main(void) {
    int a = 5;
    int b = 7;
    return a + b;
}
```

El ensamblador resultante depende de la arquitectura y la versión de Clang. **El proyecto compila código C, pero no ejecuta los programas compilados.**

## Arquitecturas y archivos

| Arquitectura | Objetivo de Clang/LLVM | Archivos de salida |
| --- | --- | --- |
| RISC-V RV32I | `riscv32`, `-march=rv32i`, `-mabi=ilp32` | `.s` y `.vhd` |
| MIPS32 little-endian | `mipsel-linux-gnu`, `-march=mips32` | `.s` y `.vhd` |
| ARMv7 | `armv7-none-eabi`, `-march=armv7-a` | `.s` y `.vhd` |

### ¿Qué contiene `MemoriaPrograma.vhd`?

El exportador enlaza el código C para la arquitectura seleccionada, extrae la sección ejecutable `.text` de un archivo **ELF32 little-endian** y la representa como una memoria ROM VHDL con:

- Entrada `direccion` de **32 bits**.
- Salida `dato` de **8 bits (1 byte)**.
- Direcciones por byte desde cero, hasta un máximo de **16 KiB** de código.

**Limitaciones:** la ROM no incluye automáticamente `.data`, `.rodata`, `.bss`, pila, configuración de memoria ni entorno de arranque. La generación del VHDL **no garantiza** ejecución en cualquier procesador, ni equivale a simulación o síntesis del hardware. Algunos programas C que necesitan bibliotecas o inicialización adicional pueden no ser exportables.

La compatibilidad con el **procesador multiciclo propio** es una comprobación experimental separada. Consulta [COMPATIBILIDAD_MULTICICLO.md](COMPATIBILIDAD_MULTICICLO.md) y [hardware-experimental/README.md](hardware-experimental/README.md).

## Instalación local (Ubuntu)

**Requisitos:** Node.js 20 o superior, npm, Clang/LLVM con objetivos RISC-V, MIPS y ARM, y el enlazador LLD (`ld.lld`).

```bash
git clone https://github.com/FabianBv3/Compilador-Multiarquitectura.git
cd Compilador-Multiarquitectura
npm run check:tools
npm test
npm start
```

Abre **http://127.0.0.1:3001/**. El servidor local escucha por defecto en `127.0.0.1:3001`.

### Docker

El repositorio incluye un `Dockerfile` con Node.js 22, Clang y LLD.

```bash
docker build -t compilador-multiarquitectura .
docker run --rm -p 127.0.0.1:10000:10000 compilador-multiarquitectura
```

En Docker se utiliza `NODE_ENV=production`, por lo que la compilación está **desactivada por defecto**. La variable `COMPILATION_ENABLED=true` permite habilitarla para demostraciones controladas. **No habilites un servicio de compilación anónimo y permanente sin aislamiento adicional de Clang.**

## API

| Método | Endpoint | Descripción |
| --- | --- | --- |
| `GET` | `/api/health` | Estado del servidor y arquitecturas |
| `POST` | `/api/compile` | C → ensamblador para `riscv`, `mips` o `arm` |
| `POST` | `/api/rom/from-c` | C → ROM VHDL general (`mode: "general"`); conserva el modo experimental anterior sin ese parámetro |
| `POST` | `/api/rom` | Palabras hexadecimales RISC-V → ROM según perfil de hardware |

Ejemplo de compilación:

```bash
curl -X POST http://127.0.0.1:3001/api/compile \
  -H 'Content-Type: application/json' \
  -d '{"architecture":"riscv","code":"int main(void){return 12;}"}'
```

Para la ROM VHDL general, llama a `POST /api/rom/from-c` enviando `code`, `architecture` y `"mode":"general"`.

## Pruebas y estructura

```bash
npm run check:tools
npm test
```

Se han aprobado **54 pruebas** en Ubuntu y en Docker, que cubren compilación para tres arquitecturas, errores de C, extracción ELF, generación VHDL general, validaciones del multiciclo y elementos de la interfaz.

```text
public/                  Interfaz HTML, CSS, JavaScript y recursos
src/                     Servidor, compilación Clang y generadores ROM
tests/                   Pruebas automatizadas
examples/                Programas C de demostración
hardware-experimental/   Extensión VHDL experimental del multiciclo
Dockerfile               Configuración del contenedor
```

## Seguridad y alcance

El backend limita el tamaño del código y de las solicitudes, el tiempo de compilación, la cantidad de solicitudes por minuto y las compilaciones simultáneas. **No ejecuta los programas C enviados**, pero Clang procesa entradas suministradas por terceros.

Estos controles **no equivalen a aislamiento completo del compilador**. El despliegue público debe emplearse como demostración académica supervisada y no como servicio anónimo permanente sin medidas adicionales.

## Créditos

Proyecto académico desarrollado por **Fabián Santiago Jiménez** con apoyo de herramientas de inteligencia artificial durante el desarrollo y la documentación. Las pruebas de software no reemplazan la simulación y validación de hardware.

---

**Web:** https://compilador-multiarquitectura.onrender.com  
**Código:** https://github.com/FabianBv3/Compilador-Multiarquitectura
