import { useEffect, useState } from 'react';
import { CalendarCheck, CalendarClock, CalendarX, Check, Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { acaoDaProposta, avisoDaSerie, linhasDaProposta, textosDaProposta, validadeDaProposta, type PropostaDoAssistente } from '@/lib/clinica/assistente';
import { confirmarProposta, descartarProposta } from '@/lib/clinica/assistenteApi';

type Fase = 'pendente' | 'confirmando' | 'descartando' | 'marcada' | 'descartada' | 'recusada';

interface Props {
  proposta: PropostaDoAssistente;
  /** Chamada depois que o banco executou a proposta (marcou, remarcou ou cancelou), para a agenda e os horários livres se atualizarem. */
  onExecutada: () => void;
}

/** O que o assistente preparou (marcar, remarcar ou cancelar). Os dados vêm do banco; só o clique de quem está na tela muda a agenda. */
export default function CartaoDaProposta({ proposta, onExecutada }: Props) {
  const [fase, setFase] = useState<Fase>('pendente');
  const [aviso, setAviso] = useState('');
  const [agora, setAgora] = useState(() => new Date());

  useEffect(() => {
    if (fase !== 'pendente') return;
    const t = setInterval(() => setAgora(new Date()), 30_000);
    return () => clearInterval(t);
  }, [fase]);

  const acao = acaoDaProposta(proposta.resumo);
  const textos = textosDaProposta(acao);
  const Icone = acao === 'remarcar' ? CalendarClock : acao === 'cancelar' ? CalendarX : CalendarCheck;
  const validade = validadeDaProposta(proposta.expira_em, agora);
  const serie = avisoDaSerie(proposta.resumo);
  const ocupado = fase === 'confirmando' || fase === 'descartando';
  const encerrada = fase === 'marcada' || fase === 'descartada' || fase === 'recusada';

  const confirmar = async () => {
    setFase('confirmando');
    setAviso('');
    const r = await confirmarProposta(proposta.id);
    if (r.resultado === 'ok') {
      setFase('marcada');
      onExecutada();
      return;
    }
    setAviso(r.aviso);
    setFase(r.resultado === 'recusada' ? 'recusada' : 'pendente');
  };

  const descartar = async () => {
    setFase('descartando');
    setAviso('');
    const r = await descartarProposta(proposta.id);
    if (r.resultado === 'ok') {
      setFase('descartada');
      return;
    }
    setAviso(r.aviso);
    setFase(r.resultado === 'recusada' ? 'recusada' : 'pendente');
  };

  return (
    <section
      aria-label={textos.regiao}
      className={cn('rounded-xl border bg-card p-3 space-y-2 text-sm', fase === 'marcada' && 'border-emerald-500/50', encerrada && fase !== 'marcada' && 'opacity-70')}
    >
      <p className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground">
        <Icone className="h-3.5 w-3.5" aria-hidden />
        {fase === 'marcada' ? textos.feita : fase === 'descartada' ? 'Descartado' : textos.pendente}
      </p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
        {linhasDaProposta(proposta.resumo).map((l) => (
          <div key={l.rotulo} className="contents">
            <dt className="text-muted-foreground">{l.rotulo}</dt>
            <dd className="font-medium">{l.valor}</dd>
          </div>
        ))}
      </dl>
      {serie && <p className="text-xs text-muted-foreground">{serie}</p>}
      {fase === 'pendente' || ocupado ? (
        <>
          {validade.texto && <p className={cn('text-xs', validade.vencida ? 'text-destructive' : 'text-muted-foreground')}>{validade.texto}</p>}
          <div className="flex gap-2 pt-1">
            <Button size="sm" variant={acao === 'cancelar' ? 'destructive' : 'default'} onClick={confirmar} disabled={ocupado || validade.vencida} className="gap-1.5">
              {fase === 'confirmando' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Check className="h-3.5 w-3.5" aria-hidden />}
              {textos.botao}
            </Button>
            <Button size="sm" variant="outline" onClick={descartar} disabled={ocupado} className="gap-1.5">
              {fase === 'descartando' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <X className="h-3.5 w-3.5" aria-hidden />}
              Descartar
            </Button>
          </div>
        </>
      ) : null}
      {fase === 'marcada' && <p className="text-xs text-emerald-700 dark:text-emerald-400">{textos.sucesso}</p>}
      {aviso && <p role="alert" className="text-xs text-destructive">{aviso}</p>}
    </section>
  );
}
