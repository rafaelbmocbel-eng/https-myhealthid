import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Loader2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { bancoDaClinica } from '@/lib/clinica/banco';
import { mensagemDeErro, type ProfissionalDaClinica } from '@/lib/clinica/agendaClinica';
import {
  agruparPorDiaEProfissional, erroDoPeriodo, LIMITE_HORARIOS, periodoPadrao, type HorarioLivre,
} from '@/lib/clinica/horariosLivres';
import { nomesDosLocais, type LocalClinica } from '@/lib/clinica/locais';

const TODOS = 'todos';

interface Props {
  profissionais: ProfissionalDaClinica[];
  /** Setores da clínica. O filtro por setor só aparece quando há mais de um ativo. */
  locais?: LocalClinica[];
  /** Recebe o horário e o setor que estava filtrado na hora do clique ('' quando eram todos). */
  onEscolher: (horario: HorarioLivre, setorFiltrado: string) => void;
}

function rotuloDoDia(dia: string): string {
  return format(new Date(`${dia}T00:00`), "EEEE, d 'de' MMMM", { locale: ptBR });
}

/** Horários que os profissionais ainda têm livres, vindos do servidor com as mesmas regras da marcação. */
export default function HorariosLivres({ profissionais, locais = [], onEscolher }: Props) {
  const padrao = periodoPadrao();
  const [profissional, setProfissional] = useState(TODOS);
  const [setorEscolhido, setSetorEscolhido] = useState(TODOS);
  const [de, setDe] = useState(padrao.de);
  const [ate, setAte] = useState(padrao.ate);
  const erroPeriodo = erroDoPeriodo(de, ate);

  const setores = locais.filter((l) => l.ativo);
  const mostraSetor = setores.length > 1;
  const setor = mostraSetor && setores.some((l) => l.id === setorEscolhido) ? setorEscolhido : TODOS;

  const { data: horarios = [], isLoading, error } = useQuery({
    queryKey: ['clinica-horarios-livres', profissional, setor, de, ate],
    enabled: erroPeriodo === null,
    staleTime: 15_000,
    queryFn: async () => {
      const { data, error: e } = await bancoDaClinica().rpc('clinica_horarios_livres', {
        p_profissional: profissional === TODOS ? null : profissional,
        ...(setor === TODOS ? {} : { p_local: setor }),
        p_de: de,
        p_ate: ate,
        p_limite: LIMITE_HORARIOS,
      });
      if (e) throw new Error(e.message);
      return (data as HorarioLivre[] | null) ?? [];
    },
  });

  const grupos = agruparPorDiaEProfissional(horarios);

  return (
    <section aria-label="Horários livres" className="space-y-3">
      <div className={cn('grid grid-cols-2 gap-2', mostraSetor ? 'sm:grid-cols-4' : 'sm:grid-cols-3')}>
        <div className="col-span-2 space-y-1 sm:col-span-1">
          <Label>Profissional</Label>
          <Select value={profissional} onValueChange={setProfissional}>
            <SelectTrigger aria-label="Profissional dos horários livres"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={TODOS}>Todos os profissionais</SelectItem>
              {profissionais.map((p) => <SelectItem key={p.user_id} value={p.user_id}>{p.nome}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        {mostraSetor && (
          <div className="col-span-2 space-y-1 sm:col-span-1">
            <Label>Setor</Label>
            <Select value={setor} onValueChange={setSetorEscolhido}>
              <SelectTrigger aria-label="Setor dos horários livres"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={TODOS}>Todos os setores</SelectItem>
                {setores.map((l) => <SelectItem key={l.id} value={l.id}>{l.nome}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="space-y-1">
          <Label>De</Label>
          <Input type="date" value={de} onChange={(e) => setDe(e.target.value)} aria-label="Primeiro dia" />
        </div>
        <div className="space-y-1">
          <Label>Até</Label>
          <Input type="date" value={ate} onChange={(e) => setAte(e.target.value)} aria-label="Último dia" />
        </div>
      </div>

      {erroPeriodo && <p role="alert" className="text-sm text-destructive">{erroPeriodo}</p>}
      {!erroPeriodo && error && <p role="alert" className="text-sm text-destructive">{mensagemDeErro(error)}</p>}

      {!erroPeriodo && isLoading && (
        <div className="flex items-center justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
      )}

      {!erroPeriodo && !isLoading && !error && grupos.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Nenhum horário livre nesse período. Confira se o profissional tem o expediente configurado na agenda dele, ou aumente o período.
        </p>
      )}

      {horarios.length >= LIMITE_HORARIOS && (
        <p className="text-xs rounded-lg bg-amber-500/10 text-amber-800 dark:text-amber-200 px-2 py-1.5">
          Mostrando os primeiros {LIMITE_HORARIOS} horários. Escolha um profissional ou encurte o período para ver os demais.
        </p>
      )}

      {!erroPeriodo && grupos.map((g) => (
        <div key={g.dia} className="rounded-2xl border bg-card p-3 space-y-2">
          <h3 className="text-sm font-bold capitalize">{rotuloDoDia(g.dia)}</h3>
          {g.profissionais.map((p) => {
            const nomesDosSetores = nomesDosLocais(setores, p.horarios.flatMap((h) => h.locais ?? []));
            return (
            <div key={p.id} className="space-y-1">
              <p className="text-xs font-semibold text-muted-foreground">
                {p.nome}
                {nomesDosSetores.length > 0 && <span className="font-normal"> · {nomesDosSetores.join(', ')}</span>}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {p.horarios.map((h) => {
                  const hora = format(new Date(h.inicio), 'HH:mm');
                  const vagas = h.vagas_restantes > 1 ? `${h.vagas_restantes} vagas` : '';
                  return (
                    <button
                      key={h.inicio}
                      type="button"
                      onClick={() => onEscolher(h, setor === TODOS ? '' : setor)}
                      aria-label={`Marcar ${p.nome} dia ${format(new Date(h.inicio), 'dd/MM')} às ${hora}${vagas ? `, ${vagas}` : ''}`}
                      className="rounded-lg border bg-background px-2.5 py-1 text-xs font-semibold hover:bg-primary hover:text-primary-foreground"
                    >
                      {hora}
                      {vagas && <span className="ml-1 font-normal opacity-70">· {vagas}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
            );
          })}
        </div>
      ))}
    </section>
  );
}
