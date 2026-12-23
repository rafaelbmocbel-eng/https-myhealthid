import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ShieldAlert, AlertTriangle, Pill, FileWarning } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { COLUNAS_DO_CADASTRO, linhasDoAvisoDeSeguranca, temLinhaDoCliente } from '@/lib/historico/resumoDoCadastro';
import type { LeitorDoCadastro, LinhaDoAviso } from '@/lib/historico/resumoDoCadastro';

interface Props {
  pacienteId: string;
}

export const ETIQUETA_DO_CLIENTE = 'do cliente · não confirmado';
export const AVISO_DO_CLIENTE_NAO_CONFIRMADO =
  'O que vem do cliente ainda não foi confirmado em consulta. Pergunte antes de prescrever.';

function EtiquetaDoCliente() {
  return (
    <span className="inline-flex self-start items-center rounded-full border border-sky-200 bg-sky-50 px-2 py-px text-xs font-semibold leading-snug text-sky-800 dark:border-sky-900 dark:bg-sky-950/40 dark:text-sky-300">
      {ETIQUETA_DO_CLIENTE}
    </span>
  );
}

function CampoDoAviso({ icone, rotulo, linhas }: { icone: ReactNode; rotulo: string; linhas: LinhaDoAviso[] }) {
  if (linhas.length === 0) return null;
  const [unica] = linhas;
  return (
    <div className="flex items-start gap-2 text-xs text-rose-800 dark:text-rose-300">
      {icone}
      <div className="flex min-w-0 flex-col gap-1">
        {linhas.length === 1 ? (
          <>
            <span><strong>{rotulo}:</strong> {unica.texto}</span>
            {unica.origem === 'cliente' && <EtiquetaDoCliente />}
          </>
        ) : (
          <>
            <strong>{rotulo}:</strong>
            {linhas.map((linha) => (
              linha.origem === 'cliente' ? (
                <div key={`${linha.origem}-${linha.texto}`} className="flex flex-col gap-1">
                  <EtiquetaDoCliente />
                  <span>{linha.texto}</span>
                </div>
              ) : (
                <span key={`${linha.origem}-${linha.texto}`}>
                  <span className="text-rose-700 dark:text-rose-400">No cadastro:</span> {linha.texto}
                </span>
              )
            ))}
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Painel "safety-first": reúne, num único lugar visível no topo do atendimento,
 * tudo que o profissional precisa checar ANTES de prescrever — alergias,
 * condições pré-existentes, medicamentos em uso e red flag do MyID. Hoje essas
 * informações ficam espalhadas em abas separadas do perfil do paciente.
 * O que veio do formulário do cliente leva uma etiqueta e não se mistura com o
 * texto do cadastro.
 */
export default function SafetyBanner({ pacienteId }: Props) {
  const { data: paciente, isLoading: loadingPac } = useQuery({
    queryKey: ['paciente-safety', pacienteId],
    queryFn: async () => {
      const { data } = await (supabase as unknown as LeitorDoCadastro)
        .from('pacientes')
        .select(COLUNAS_DO_CADASTRO)
        .eq('id', pacienteId)
        .maybeSingle();
      return data;
    },
    enabled: !!pacienteId,
  });

  const { data: ultimaAval, isLoading: loadingMyID } = useQuery({
    queryKey: ['avaliacao-presencial-myid-safety', pacienteId],
    queryFn: async () => {
      const { data } = await supabase
        .from('avaliacoes_identidade')
        .select('*')
        .eq('paciente_id', pacienteId)
        .not('myid_score', 'is', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      return data;
    },
    enabled: !!pacienteId,
  });

  if (loadingPac || loadingMyID) return null;

  const redFlags = !!((ultimaAval as any)?.dados_avaliacao?.red_flags_detected);
  const linhas = linhasDoAvisoDeSeguranca(
    {
      alergias: paciente?.alergias,
      condicoes_preexistentes: paciente?.condicoes_preexistentes,
      medicamentos_uso: paciente?.medicamentos_uso,
    },
    paciente?.historico_clinico,
  );

  const temAlerta = redFlags || linhas.alergias.length > 0 || linhas.condicoes.length > 0 || linhas.medicamentos.length > 0;
  if (!temAlerta) return null;

  return (
    <div className="rounded-xl border border-rose-200 bg-rose-50/70 dark:bg-rose-950/20 dark:border-rose-900 p-3 space-y-2">
      <div className="flex items-center gap-2">
        <ShieldAlert className="h-4 w-4 text-rose-600 shrink-0" />
        <span className="text-xs font-bold uppercase tracking-wide text-rose-700 dark:text-rose-400">
          Checar antes de iniciar
        </span>
      </div>
      <div className="space-y-1.5">
        {redFlags && (
          <div className="flex items-start gap-2 text-xs text-rose-800 dark:text-rose-300">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
            <span><strong>Red flag detectada</strong> na última avaliação MyID — revisar antes de prescrever exercícios.</span>
          </div>
        )}
        <CampoDoAviso icone={<Pill className="h-3.5 w-3.5 shrink-0 mt-0.5" />} rotulo="Alergias" linhas={linhas.alergias} />
        <CampoDoAviso icone={<FileWarning className="h-3.5 w-3.5 shrink-0 mt-0.5" />} rotulo="Condições pré-existentes" linhas={linhas.condicoes} />
        <CampoDoAviso icone={<Pill className="h-3.5 w-3.5 shrink-0 mt-0.5" />} rotulo="Medicamentos em uso" linhas={linhas.medicamentos} />
      </div>
      {temLinhaDoCliente(linhas) && (
        <p className="border-t border-rose-200 pt-2 text-xs text-rose-800 dark:border-rose-900 dark:text-rose-300">
          {AVISO_DO_CLIENTE_NAO_CONFIRMADO}
        </p>
      )}
    </div>
  );
}
