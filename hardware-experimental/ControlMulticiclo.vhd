library IEEE;
use IEEE.STD_LOGIC_1164.ALL;

entity ControlMulticiclo is
    port (
        clk        : in  STD_LOGIC;
        rst        : in  STD_LOGIC;
        opcode     : in  STD_LOGIC_VECTOR(6 downto 0);
        ir_we      : out STD_LOGIC;
        pc_we      : out STD_LOGIC;
        rf_we      : out STD_LOGIC;
        dmem_we    : out STD_LOGIC;
        alu_src    : out STD_LOGIC;
        aluout_we  : out STD_LOGIC;
        wb_sel     : out STD_LOGIC;
        br_en      : out STD_LOGIC;
        estado_out : out STD_LOGIC_VECTOR(3 downto 0)
    );
end ControlMulticiclo;

architecture Behavioral of ControlMulticiclo is
    type estado_t is (
        S_FETCH, S_DECODE, S_EXEC_ALU, S_EXEC_ADDR,
        S_MEM_READ, S_MEM_WRITE, S_WB_ALU, S_WB_MEM,
        S_BRANCH, S_JUMP, S_SKIP
    );
    signal estado, siguiente : estado_t := S_FETCH;
begin
    process(clk, rst)
    begin
        if rst = '1' then
            estado <= S_FETCH;
        elsif rising_edge(clk) then
            estado <= siguiente;
        end if;
    end process;

    process(estado, opcode)
    begin
        siguiente <= S_FETCH;
        case estado is
            when S_FETCH =>
                siguiente <= S_DECODE;
            when S_DECODE =>
                case opcode is
                    when "0110011" | "0010011" =>
                        siguiente <= S_EXEC_ALU;
                    when "0000011" | "0100011" =>
                        siguiente <= S_EXEC_ADDR;
                    when "1100011" =>
                        siguiente <= S_BRANCH;
                    when "1101111" | "1100111" =>
                        siguiente <= S_JUMP;
                    when others =>
                        siguiente <= S_SKIP;
                end case;
            when S_EXEC_ALU =>
                siguiente <= S_WB_ALU;
            when S_EXEC_ADDR =>
                if opcode = "0000011" then
                    siguiente <= S_MEM_READ;
                else
                    siguiente <= S_MEM_WRITE;
                end if;
            when S_MEM_READ =>
                siguiente <= S_WB_MEM;
            when S_MEM_WRITE | S_WB_ALU | S_WB_MEM | S_BRANCH | S_JUMP | S_SKIP =>
                siguiente <= S_FETCH;
        end case;
    end process;

    process(estado, opcode)
    begin
        ir_we      <= '0';
        pc_we      <= '0';
        rf_we      <= '0';
        dmem_we    <= '0';
        alu_src    <= '0';
        aluout_we  <= '0';
        wb_sel     <= '0';
        br_en      <= '0';
        estado_out <= "0000";

        case estado is
            when S_FETCH =>
                ir_we      <= '1';
                estado_out <= "0000";
            when S_DECODE =>
                estado_out <= "0001";
            when S_EXEC_ALU =>
                if opcode = "0010011" then
                    alu_src <= '1';
                end if;
                aluout_we  <= '1';
                estado_out <= "0010";
            when S_EXEC_ADDR =>
                alu_src    <= '1';
                aluout_we  <= '1';
                estado_out <= "0011";
            when S_MEM_READ =>
                estado_out <= "0100";
            when S_MEM_WRITE =>
                dmem_we    <= '1';
                pc_we      <= '1';
                estado_out <= "0101";
            when S_WB_ALU =>
                rf_we      <= '1';
                wb_sel     <= '1';
                pc_we      <= '1';
                estado_out <= "0110";
            when S_WB_MEM =>
                rf_we      <= '1';
                wb_sel     <= '0';
                pc_we      <= '1';
                estado_out <= "0111";
            when S_BRANCH =>
                br_en      <= '1';
                pc_we      <= '1';
                estado_out <= "1000";
            when S_JUMP =>
                -- JAL/JALR escriben PC+4 en rd y actualizan PC simultaneamente.
                rf_we      <= '1';
                pc_we      <= '1';
                estado_out <= "1010";
            when S_SKIP =>
                pc_we      <= '1';
                estado_out <= "1001";
        end case;
    end process;
end Behavioral;
