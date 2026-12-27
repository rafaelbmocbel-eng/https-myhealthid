import { ClipboardList } from 'lucide-react';
import PacienteLayout from '@/components/paciente/PacienteLayout';
import ProtectedPatientRoute from '@/components/paciente/ProtectedPatientRoute';
import PortalSkeleton from '@/components/paciente/PortalSkeleton';
import PortalErrorState from '@/components/paciente/PortalErrorState';
import ExamesPresenciaisCard from '@/components/presencial/ExamesPresenciaisCard';
import ExamesPosturaisCard from '@/components/presencial/ExamesPosturaisCard';
import { ExamesConfirmadosDoCliente } from '@/components/paciente/ExamesConfirmados';
import { usePacientePortal } from '@/hooks/usePacientePortal';

// Portal do cliente — aba "Exames" (só leitura): os resultados que o profissional confirmou para o laudo (dinamometria, bioimpedância,
// pisada, vídeo...), o laudo postural liberado e os exames que ele já tinha liberado inteiros antes da revisão por linha.
export default function PacienteExames() {
  const { paciente, isLoading, isError, refetch } = usePacientePortal();

  if (isLoading) {
    return (
      <ProtectedPatientRoute>
        <PacienteLayout>
          <PortalSkeleton />
        </PacienteLayout>
      </ProtectedPatientRoute>
    );
  }

  if (isError) {
    return (
      <ProtectedPatientRoute>
        <PacienteLayout>
          <PortalErrorState onRetry={() => refetch()} />
        </PacienteLayout>
      </ProtectedPatientRoute>
    );
  }

  return (
    <ProtectedPatientRoute>
      <PacienteLayout>
        <div className="max-w-2xl mx-auto p-4 md:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <ClipboardList className="h-5 w-5 text-primary" />
            <div>
              <h1 className="h-page text-foreground">Exames</h1>
              <p className="text-[11px] text-muted-foreground">Resultados dos exames feitos com o seu profissional.</p>
            </div>
          </div>
          {paciente && <ExamesConfirmadosDoCliente pacienteId={paciente.id} />}
          {paciente && <ExamesPosturaisCard pacienteId={paciente.id} doCliente />}
          {paciente && <ExamesPresenciaisCard pacienteId={paciente.id} defaultAberto />}
          <p className="px-2 text-center text-[13px] text-muted-foreground">Os exames aparecem aqui depois que o seu profissional confirmar o resultado.</p>
        </div>
      </PacienteLayout>
    </ProtectedPatientRoute>
  );
}
