library IEEE;
use IEEE.STD_LOGIC_1164.ALL;
use IEEE.NUMERIC_STD.ALL;

entity GeneradorInmediatos is
    port (
        instruccion : in  STD_LOGIC_VECTOR(31 downto 0);
        inmediato   : out STD_LOGIC_VECTOR(31 downto 0)
    );
end GeneradorInmediatos;

architecture Behavioral of GeneradorInmediatos is
begin
    process(instruccion)
        variable imm12 : STD_LOGIC_VECTOR(11 downto 0);
        variable imm13 : STD_LOGIC_VECTOR(12 downto 0);
        variable imm21 : STD_LOGIC_VECTOR(20 downto 0);
    begin
        imm12 := (others => '0');
        imm13 := (others => '0');
        imm21 := (others => '0');

        case instruccion(6 downto 0) is
            -- Tipo I: operaciones con inmediato y carga LW
            when "0010011" | "0000011" | "1100111" =>
                imm12 := instruccion(31 downto 20);
                inmediato <= STD_LOGIC_VECTOR(resize(signed(imm12), 32));

            -- Tipo S: almacenamiento SW
            when "0100011" =>
                imm12 := instruccion(31 downto 25) & instruccion(11 downto 7);
                inmediato <= STD_LOGIC_VECTOR(resize(signed(imm12), 32));

            -- Tipo B: desplazamiento relativo al PC, con bit 0 igual a cero
            when "1100011" =>
                imm13 := instruccion(31) & instruccion(7) &
                         instruccion(30 downto 25) &
                         instruccion(11 downto 8) & '0';
                inmediato <= STD_LOGIC_VECTOR(resize(signed(imm13), 32));

            -- Tipo J (JAL), salto relativo al PC, con bit 0 = 0.
            when "1101111" =>
                imm21 := instruccion(31) & instruccion(19 downto 12) &
                         instruccion(20) & instruccion(30 downto 21) & '0';
                inmediato <= STD_LOGIC_VECTOR(resize(signed(imm21), 32));

            when others =>
                inmediato <= (others => '0');
        end case;
    end process;
end Behavioral;
