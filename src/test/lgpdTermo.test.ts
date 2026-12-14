import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TERMO_LGPD_CURTO, TERMO_LGPD_PADRAO, TERMO_LGPD_VERSAO } from '@/lib/lgpd/termo';

const raiz = resolve(__dirname, '../..');
const ler = (caminho: string) => readFileSync(resolve(raiz, caminho), 'utf-8');

const DADOS_DA_CLINICA = /(para|pela|da|na|à|a)\s+cl[ií]nica|cl[ií]nica\s+(tem|ter[aá])\s+acesso/i;

describe('termo LGPD: cuidado interdisciplinar, nunca "dados da clínica"', () => {
  it('a versão é a 1.1', () => {
    expect(TERMO_LGPD_VERSAO).toBe('1.1');
  });

  it('o banco só leva o cliente para a equipe com a mesma versão do termo', () => {
    const sql = ler('supabase/migrations/20261214160000_equipe_so_com_termo_atual.sql');
    expect(sql).toContain(`select coalesce(p_versao, '') = '${TERMO_LGPD_VERSAO}'`);
  });

  describe('termo longo', () => {
    it('diz que o atendimento é interdisciplinar e que a equipe que cuida do cliente consulta o histórico', () => {
      expect(TERMO_LGPD_PADRAO).toContain('3. QUEM TEM ACESSO AOS SEUS DADOS');
      expect(TERMO_LGPD_PADRAO).toContain('Seu atendimento é interdisciplinar');
      expect(TERMO_LGPD_PADRAO).toContain('os profissionais da equipe que cuida de você consultam o seu histórico clínico, cada um dentro da sua área de atuação');
      expect(TERMO_LGPD_PADRAO).toContain('enxergue você como uma pessoa única, e não apenas a sua queixa');
    });

    it('diz que recepção e administração sozinhas não leem o histórico clínico', () => {
      expect(TERMO_LGPD_PADRAO).toContain('Quem atua apenas na recepção ou na administração não tem acesso ao seu histórico clínico.');
    });

    it('inclui o cuidado interdisciplinar entre as finalidades', () => {
      expect(TERMO_LGPD_PADRAO).toContain('• Cuidado interdisciplinar, para considerar a sua individualidade em todas as áreas que participam do seu atendimento');
    });

    it('não diz que os dados são para a clínica nem mantém a promessa antiga de não compartilhar com terceiros', () => {
      expect(TERMO_LGPD_PADRAO).not.toMatch(DADOS_DA_CLINICA);
      expect(TERMO_LGPD_PADRAO).not.toContain('NÃO serão compartilhados com terceiros');
      expect(TERMO_LGPD_PADRAO).toContain('NÃO serão compartilhados com ninguém fora do seu cuidado, exceto:');
    });

    it('mantém as seis seções e as exceções legais de antes', () => {
      for (const titulo of ['1. DADOS COLETADOS', '2. FINALIDADE DO TRATAMENTO', '4. ARMAZENAMENTO E SEGURANÇA', '5. DIREITOS DO TITULAR', '6. REVOGAÇÃO']) {
        expect(TERMO_LGPD_PADRAO).toContain(titulo);
      }
      expect(TERMO_LGPD_PADRAO).toContain('• Quando necessário para cumprimento de obrigação legal ou regulatória');
      expect(TERMO_LGPD_PADRAO).toContain('• Mediante nova autorização específica do titular');
      expect(TERMO_LGPD_PADRAO).toContain('• Para proteção da vida ou da incolumidade física do titular ou de terceiro');
    });
  });

  describe('termo curto', () => {
    it('autoriza o tratamento para o cuidado em saúde, inclusive por profissionais de outras áreas', () => {
      expect(TERMO_LGPD_CURTO).toBe(
        'Autorizo o tratamento dos meus dados pessoais e de saúde para o meu cuidado em saúde, inclusive por profissionais de outras áreas que participem do meu atendimento, conforme a LGPD.',
      );
      expect(TERMO_LGPD_CURTO).not.toMatch(DADOS_DA_CLINICA);
      expect(TERMO_LGPD_CURTO).not.toContain('fins clínicos e administrativos');
    });
  });

  describe('todos os pontos do app usam o texto único', () => {
    const pontosDoFront = [
      'src/components/prontuario/TermoConsentimentoLGPD.tsx',
      'src/components/paciente/PacienteConsentimentoLGPD.tsx',
      'src/pages/Aplicacoes.tsx',
      'src/pages/Pacientes.tsx',
      'src/pages/CadastroCliente.tsx',
      'src/pages/CompletarCadastro.tsx',
      'src/pages/paciente/CompletarCadastroPortal.tsx',
    ];

    it.each(pontosDoFront)('%s importa o texto único e não guarda cópia do antigo', (arquivo) => {
      const fonte = ler(arquivo);
      expect(fonte).toContain("from '@/lib/lgpd/termo'");
      expect(fonte).not.toContain('fins clínicos e administrativos');
      expect(fonte).not.toMatch(/lgpd_versao[:=\s]+['"]1\.0['"]/);
      expect(fonte).not.toMatch(/versao: '1\.0'/);
      expect(fonte).not.toContain('const TERMO_LGPD_PADRAO');
    });

    it('os termos gravados pelo profissional usam a constante, e os formulários do cliente mostram o texto curto', () => {
      expect(ler('src/pages/Pacientes.tsx').match(/texto_termo: TERMO_LGPD_CURTO/g)).toHaveLength(2);
      expect(ler('src/pages/Aplicacoes.tsx').match(/texto_termo: TERMO_LGPD_CURTO/g)).toHaveLength(1);
      for (const arquivo of ['src/pages/CadastroCliente.tsx', 'src/pages/CompletarCadastro.tsx', 'src/pages/paciente/CompletarCadastroPortal.tsx']) {
        expect(ler(arquivo)).toContain('{TERMO_LGPD_CURTO}');
      }
    });

    it('os avisos que o profissional marca falam do cuidado e não de "fins clínicos e administrativos"', () => {
      expect(ler('src/pages/Aplicacoes.tsx')).toContain('para o cuidado dele em saúde, inclusive por profissionais de outras áreas que participem do atendimento (LGPD)');
      expect(ler('src/pages/Pacientes.tsx')).toContain('para o cuidado dele em saúde, inclusive por profissionais de outras áreas que participem do atendimento, conforme a Lei Geral de Proteção de Dados');
    });
  });

  describe('o servidor grava o mesmo texto e a mesma versão', () => {
    it('edge function register-patient', () => {
      const fonte = ler('supabase/functions/register-patient/index.ts');
      expect(fonte).toContain(`texto_termo: "${TERMO_LGPD_CURTO}"`);
      expect(fonte).toContain(`versao: "${TERMO_LGPD_VERSAO}"`);
      expect(fonte).toContain(`lgpd_versao: "${TERMO_LGPD_VERSAO}"`);
      expect(fonte).not.toContain('"1.0"');
      expect(fonte).not.toContain('fins clínicos e administrativos');
    });

    it('função do banco salvar_cadastro_paciente_autenticado (migração mais nova)', () => {
      const fonte = ler('supabase/migrations/20261213240000_lgpd_termo_cuidado_interdisciplinar.sql');
      expect(fonte).toContain(`'${TERMO_LGPD_CURTO}'`);
      expect(fonte).toContain(`'lgpd', '${TERMO_LGPD_VERSAO}',`);
      expect(fonte).toContain(`coalesce(lgpd_versao, '${TERMO_LGPD_VERSAO}')`);
      expect(fonte).not.toContain("'1.0'");
      expect(fonte).not.toContain('fins clínicos e administrativos');
    });
  });
});
