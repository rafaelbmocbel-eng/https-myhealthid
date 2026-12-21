-- Fase 2: o PHQ-9 (nove perguntas sobre humor, versão oficial em português do Brasil) passa a poder ser gravado.
-- Só amplia a lista aceita pela checagem da tabela; nenhuma linha é alterada. No app o PHQ-9 continua desligado para
-- os clientes até o Rafael dar o OK final (trava AGUARDANDO_LIBERACAO em src/lib/instrumentosClinicos.ts).
ALTER TABLE public.questionarios_clinicos
  DROP CONSTRAINT IF EXISTS questionarios_clinicos_instrumento_check;

ALTER TABLE public.questionarios_clinicos
  ADD CONSTRAINT questionarios_clinicos_instrumento_check
  CHECK (instrumento IN ('parq', 'psfs', 'sbst', 'odi', 'ndi', 'isi', 'phq4', 'phq9', 'ipaq', 'pss10', 'nmq', 'whoqol'));
