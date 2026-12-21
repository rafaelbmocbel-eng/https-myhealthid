-- O app tem 9 instrumentos (parq, psfs, sbst, isi, phq4, ipaq, pss10, nmq, whoqol), mas a
-- checagem da tabela só aceitava os 5 primeiros (mais odi e ndi, reservados). Salvar IPAQ, PSS-10,
-- Nórdico ou WHOQOL falhava com violação de CHECK. Amplia a lista; nenhuma linha é alterada.
ALTER TABLE public.questionarios_clinicos
  DROP CONSTRAINT IF EXISTS questionarios_clinicos_instrumento_check;

ALTER TABLE public.questionarios_clinicos
  ADD CONSTRAINT questionarios_clinicos_instrumento_check
  CHECK (instrumento IN ('parq', 'psfs', 'sbst', 'odi', 'ndi', 'isi', 'phq4', 'ipaq', 'pss10', 'nmq', 'whoqol'));
