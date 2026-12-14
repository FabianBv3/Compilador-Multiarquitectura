library IEEE;
use IEEE.STD_LOGIC_1164.ALL;
use IEEE.NUMERIC_STD.ALL;

-- Procesador multiciclo RV32I educativo.
-- Programa de prueba integrado: R, I, SW, LW y BEQ.
-- Memoria de datos: 256 palabras de 32 bits, direccionadas por bytes.
-- RAM de lectura combinacional hacia MDR y escritura en flanco ascendente.
entity CPUMulticiclo is
    port (
        clk           : in  STD_LOGIC;
        rst           : in  STD_LOGIC;
        dbg_pc        : out STD_LOGIC_VECTOR(31 downto 0);
        dbg_ir        : out STD_LOGIC_VECTOR(31 downto 0);
        dbg_estado    : out STD_LOGIC_VECTOR(3 downto 0);
        dbg_rf_we     : out STD_LOGIC;
        dbg_rf_rd     : out STD_LOGIC_VECTOR(4 downto 0);
        dbg_rf_dato   : out STD_LOGIC_VECTOR(31 downto 0);
        dbg_mem_we    : out STD_LOGIC;
        dbg_mem_dir   : out STD_LOGIC_VECTOR(31 downto 0);
        dbg_mem_dato  : out STD_LOGIC_VECTOR(31 downto 0)
    );
end CPUMulticiclo;

architecture Structural of CPUMulticiclo is
    signal pc_actual, pc_siguiente, pc_mas4, pc_salto : STD_LOGIC_VECTOR(31 downto 0);
    signal instr_rom, instr_ir, inmediato : STD_LOGIC_VECTOR(31 downto 0);
    signal do1, do2, alu_b, alu_res, aluout_reg : STD_LOGIC_VECTOR(31 downto 0);
    signal mdr, dato_escritura : STD_LOGIC_VECTOR(31 downto 0) := (others => '0');
    signal ir_we, pc_we, rf_we, dmem_we, alu_src, aluout_we, wb_sel, br_en : STD_LOGIC;
    signal estado : STD_LOGIC_VECTOR(3 downto 0);
    signal alu_ctrl : STD_LOGIC_VECTOR(3 downto 0);
    signal alu_zero, salto_tomado : STD_LOGIC;

    type ram_t is array (0 to 255) of STD_LOGIC_VECTOR(31 downto 0);
    signal memoria_datos : ram_t := (others => (others => '0'));
    signal indice_memoria : integer range 0 to 255;
begin
    -- ROM externa: permite reemplazar instrucciones sin modificar esta CPU.
    U_ROM : entity work.ROMInstrucciones(Behavioral)
        port map (direccion => pc_actual, instruccion => instr_rom);

    U_PC : entity work.PCRegisterMulticiclo(Behavioral)
        port map (
            clk_i => clk, rst_i => rst, pc_we_i => pc_we,
            pc_in_i => pc_siguiente, pc_out_o => pc_actual
        );

    U_IR : entity work.RegistroInstruccion(Behavioral)
        port map (
            clk => clk, rst => rst, ir_we => ir_we,
            instruction_in => instr_rom, instruction_out => instr_ir
        );

    U_Control : entity work.ControlMulticiclo(Behavioral)
        port map (
            clk => clk, rst => rst, opcode => instr_ir(6 downto 0),
            ir_we => ir_we, pc_we => pc_we, rf_we => rf_we,
            dmem_we => dmem_we, alu_src => alu_src,
            aluout_we => aluout_we, wb_sel => wb_sel,
            br_en => br_en, estado_out => estado
        );

    U_Registros : entity work.BancoDeRegistros(Behavioral)
        port map (
            clk => clk, we => rf_we,
            ad => instr_ir(11 downto 7), di => dato_escritura,
            a1 => instr_ir(19 downto 15), a2 => instr_ir(24 downto 20),
            do1 => do1, do2 => do2
        );

    U_Imm : entity work.GeneradorInmediatos(Behavioral)
        port map (instruccion => instr_ir, inmediato => inmediato);

    alu_b <= inmediato when alu_src = '1' else do2;

    -- Seleccion de la operacion segun opcode, funct3 y funct7.
    process(instr_ir)
    begin
        alu_ctrl <= "0000";  -- por defecto suma: direccion para LW y SW
        if instr_ir(6 downto 0) = "0110011" or
           instr_ir(6 downto 0) = "0010011" then
            case instr_ir(14 downto 12) is
                when "000" =>
                    if instr_ir(6 downto 0) = "0110011" and instr_ir(30) = '1' then
                        alu_ctrl <= "0001"; -- sub
                    else
                        alu_ctrl <= "0000"; -- add, addi
                    end if;
                when "001" => alu_ctrl <= "0010"; -- sll, slli
                when "010" => alu_ctrl <= "0011"; -- slt, slti
                when "011" => alu_ctrl <= "0100"; -- sltu, sltiu
                when "100" => alu_ctrl <= "1000"; -- xor, xori
                when "101" =>
                    if instr_ir(30) = '1' then
                        alu_ctrl <= "1011"; -- sra, srai
                    else
                        alu_ctrl <= "1010"; -- srl, srli
                    end if;
                when "110" => alu_ctrl <= "1100"; -- or, ori
                when "111" => alu_ctrl <= "1110"; -- and, andi
                when others => alu_ctrl <= "0000";
            end case;
        end if;
    end process;

    U_ALU : entity work.ALU(Behavioral)
        port map (
            a => do1, b => alu_b, alu_ctrl => alu_ctrl,
            resultado => alu_res, zero => alu_zero
        );

    U_ALUOut : entity work.RegistroALUOut(Behavioral)
        port map (
            clk => clk, rst => rst, aluout_we => aluout_we,
            resultado_alu => alu_res, resultado_guardado => aluout_reg
        );

    -- SW escribe memoria al terminar MEM_WRITE.
    -- LW captura el dato en MDR al terminar MEM_READ.
    indice_memoria <= to_integer(unsigned(aluout_reg(9 downto 2)));
    process(clk)
    begin
        if rising_edge(clk) then
            if dmem_we = '1' then
                memoria_datos(indice_memoria) <= do2;
            end if;
        end if;
    end process;

    process(clk, rst)
    begin
        if rst = '1' then
            mdr <= (others => '0');
        elsif rising_edge(clk) then
            if estado = "0100" then -- S_MEM_READ
                mdr <= memoria_datos(indice_memoria);
            end if;
        end if;
    end process;

    -- Convencion de nuestra practica: wb_sel=1 -> ALU; 0 -> memoria.
    -- En JAL/JALR, rd recibe la direccion de retorno PC+4.
    dato_escritura <= pc_mas4 when estado = "1010" else
                      aluout_reg when wb_sel = '1' else mdr;

    -- Comparador de saltos B independiente de la ALU.
    process(instr_ir, do1, do2)
    begin
        salto_tomado <= '0';
        case instr_ir(14 downto 12) is
            when "000" => -- beq
                if do1 = do2 then salto_tomado <= '1'; end if;
            when "001" => -- bne
                if do1 /= do2 then salto_tomado <= '1'; end if;
            when "100" => -- blt
                if signed(do1) < signed(do2) then salto_tomado <= '1'; end if;
            when "101" => -- bge
                if signed(do1) >= signed(do2) then salto_tomado <= '1'; end if;
            when "110" => -- bltu
                if unsigned(do1) < unsigned(do2) then salto_tomado <= '1'; end if;
            when "111" => -- bgeu
                if unsigned(do1) >= unsigned(do2) then salto_tomado <= '1'; end if;
            when others => salto_tomado <= '0';
        end case;
    end process;

    pc_mas4 <= STD_LOGIC_VECTOR(unsigned(pc_actual) + 4);
    pc_salto <= STD_LOGIC_VECTOR(unsigned(pc_actual) + unsigned(inmediato));
    -- Salto JAL: PC + inmediato J.
    -- Salto JALR: (rs1 + inmediato I) con el bit bajo forzado a cero.
    -- Las escrituras en rd y PC ocurren en el mismo flanco del estado S_JUMP.
    pc_siguiente <= pc_salto when instr_ir(6 downto 0) = "1101111" and estado = "1010" else
                    (STD_LOGIC_VECTOR(unsigned(do1) + unsigned(inmediato)) and x"FFFFFFFE")
                        when instr_ir(6 downto 0) = "1100111" and estado = "1010" else
                    pc_salto when (br_en = '1' and salto_tomado = '1') else pc_mas4;

    -- Senales de observacion para Active-HDL.
    dbg_pc       <= pc_actual;
    dbg_ir       <= instr_ir;
    dbg_estado   <= estado;
    dbg_rf_we    <= rf_we;
    dbg_rf_rd    <= instr_ir(11 downto 7);
    dbg_rf_dato  <= dato_escritura;
    dbg_mem_we   <= dmem_we;
    dbg_mem_dir  <= aluout_reg;
    dbg_mem_dato <= do2;
end Structural;
