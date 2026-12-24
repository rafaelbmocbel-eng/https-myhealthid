import { useMemo, useState } from 'react';
import RegistrarIndicacao from '@/components/cartao/RegistrarIndicacao';
import { Selo, TEXTO_SUAVE } from '@/components/cartao/Selos';
import { Button } from '@/components/ui/button';
import { useConviteNaGaveta } from '@/hooks/useConvitesDaEquipe';
import { detalheDeIndicadoPor, textoDeIndicadoPor, textoDoConvidou, type ClienteDaBusca } from '@/lib/convitesDaEquipe';
import { cn } from '@/lib/utils';

/** Na gaveta do cartão: por quem o cliente foi indicado, quantas pessoas ele já convidou e, antes da 1ª sessão, o botão de registrar a indicação. */
export default function ConviteNaGaveta({ pacienteId, nome }: { pacienteId: string; nome: string }) {
  const { data } = useConviteNaGaveta(pacienteId);
  const [registrando, setRegistrando] = useState(false);
  const convidado = useMemo<ClienteDaBusca>(() => ({ id: pacienteId, nome, profissional_nome: null }), [pacienteId, nome]);
  if (!data || !data.ativo) return null;

  const indicacao = data.indicado_por ?? null;
  const convidou = data.convidou && data.convidou.total > 0 ? data.convidou : null;
  if (!indicacao && !convidou && !data.pode_registrar) return null;

  return (
    <section aria-label="Convites do cliente" className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
      <h3 className="text-[13px] font-bold">Convites</h3>

      {indicacao && (
        <div className="flex flex-col gap-1 rounded-xl bg-muted/60 px-3.5 py-3">
          <span className="flex flex-wrap items-center gap-2 text-sm">
            <Selo tom="info" className="bg-[#EFE6F8] text-[#5B2E91] dark:bg-purple-900/30 dark:text-purple-200">Convite</Selo>
            <span className="font-bold">Indicado por {indicacao.convidador_nome}</span>
            <span className={TEXTO_SUAVE}>{textoDeIndicadoPor(indicacao)}</span>
          </span>
          <span className={cn('text-xs', TEXTO_SUAVE)}>{detalheDeIndicadoPor(indicacao, null)}</span>
          {indicacao.origem === 'equipe' && indicacao.registrado_por_nome && (
            <span className={cn('text-xs', TEXTO_SUAVE)}>Registrado por {indicacao.registrado_por_nome}{indicacao.motivo ? ` · motivo: ${indicacao.motivo}` : ''}</span>
          )}
        </div>
      )}

      {convidou && (
        <p className="m-0 text-[13px]">
          <strong>Convidou outras pessoas:</strong> <span className={TEXTO_SUAVE}>{textoDoConvidou(convidou)}.</span>
        </p>
      )}

      {data.pode_registrar && (
        <div className="flex flex-col items-start gap-1.5">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 rounded-xl border-[1.5px] border-[#203760] text-sm font-semibold text-[#203760] dark:border-white/40 dark:text-white"
            onClick={() => setRegistrando(true)}
          >
            Registrar quem indicou
          </Button>
          <span className={cn('text-xs', TEXTO_SUAVE)}>Só aparece antes da 1ª sessão, para quem não usou o link.</span>
        </div>
      )}

      <p className={cn('m-0 text-xs leading-normal', TEXTO_SUAVE)}>Só a equipe do cliente e o administrador veem isto, a mesma regra do cartão.</p>
      <RegistrarIndicacao aberto={registrando} aoFechar={() => setRegistrando(false)} convidado={convidado} />
    </section>
  );
}
