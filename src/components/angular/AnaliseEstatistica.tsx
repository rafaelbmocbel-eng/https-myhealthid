import { useAvaliacoesPosturais } from '@/hooks/useAvaliacoesPosturais';
import ComparacaoDeAvaliacoes from '@/components/angular/ComparacaoDeAvaliacoes';
import EvolucaoDaMedidaSecao from '@/components/angular/EvolucaoDaMedida';
import ListaDeAvaliacoes from '@/components/angular/ListaDeAvaliacoes';

/**
 * Análise estatística · modo POSTURAL: o histórico das avaliações por foto do paciente escolhido, a comparação de duas avaliações e a
 * evolução de uma medida. Fica na Análise angular, ao lado da "Postura em foto" que gera as avaliações.
 */
export default function AnaliseEstatistica({ pacienteId, nomeDoPaciente, agoraInicial }: { pacienteId: string; nomeDoPaciente?: string; agoraInicial?: string }) {
  const { avaliacoes, arquivadas, sessoes, carregando, erro } = useAvaliacoesPosturais(pacienteId);

  if (!pacienteId) {
    return (
      <p className="rounded-2xl border border-dashed border-border/70 p-4 text-sm text-muted-foreground" data-testid="estatistica-sem-paciente">
        Escolha o paciente na barra acima para ver as avaliações guardadas, compará-las e acompanhar a evolução de cada medida.
      </p>
    );
  }
  return (
    <div className="space-y-4" data-testid="analise-estatistica">
      <ListaDeAvaliacoes avaliacoes={avaliacoes} arquivadas={arquivadas} pacienteId={pacienteId} nomeDoPaciente={nomeDoPaciente} carregando={carregando} erro={erro} />
      {!carregando && !erro && (
        <>
          <ComparacaoDeAvaliacoes sessoes={sessoes} agoraInicial={agoraInicial} />
          <EvolucaoDaMedidaSecao sessoes={sessoes} />
        </>
      )}
    </div>
  );
}
