library IEEE;
use IEEE.STD_LOGIC_1164.ALL;

-- ROM del programa de prueba usado en CPUMulticiclo.vhd.
-- Direcciones expresadas en bytes (instrucciones de 32 bits).
entity ROMInstrucciones is
    port (
        direccion   : in  STD_LOGIC_VECTOR(31 downto 0);
        instruccion : out STD_LOGIC_VECTOR(31 downto 0)
    );
end ROMInstrucciones;

architecture Behavioral of ROMInstrucciones is
begin
    with direccion select instruccion <=
        x"002081B3" when x"00000000", -- add  x3, x1, x2
        x"00418213" when x"00000004", -- addi x4, x3, 4
        x"00402023" when x"00000008", -- sw   x4, 0(x0)
        x"00002283" when x"0000000C", -- lw   x5, 0(x0)
        x"00520463" when x"00000010", -- beq  x4, x5, 8
        x"06300313" when x"00000014", -- addi x6, x0, 99 (se omite)
        x"005203B3" when x"00000018", -- add  x7, x4, x5
        x"00000063" when x"0000001C", -- beq  x0, x0, 0 (bucle)
        x"FFFFFFFF" when others;
end Behavioral;
