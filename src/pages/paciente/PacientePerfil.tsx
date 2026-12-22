import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { format, parseISO } from '@/lib/dateSafe';
import PacienteLayout from '@/components/paciente/PacienteLayout';
import ProtectedPatientRoute from '@/components/paciente/ProtectedPatientRoute';
import PortalSkeleton from '@/components/paciente/PortalSkeleton';
import PortalErrorState from '@/components/paciente/PortalErrorState';
import PacienteConsentimentoLGPD from '@/components/paciente/PacienteConsentimentoLGPD';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { User, Mail, Phone, Calendar, Pencil, LogOut } from 'lucide-react';
import PacienteAvatarUpload from '@/components/paciente/PacienteAvatarUpload';
import PacienteSenhaCard from '@/components/paciente/PacienteSenhaCard';
import BaixarMeuHistorico from '@/components/paciente/BaixarMeuHistorico';
import ExcluirContaCliente from '@/components/paciente/ExcluirContaCliente';
import SairDaConta from '@/components/paciente/SairDaConta';
import { usePacientePortal } from '@/hooks/usePacientePortal';

export default function PacientePerfil() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [sairAberto, setSairAberto] = useState(false);
  const { paciente, isLoading: loading, isError, refetch, updateCache } = usePacientePortal();

  const infoItems = paciente
    ? [
        { icon: User, label: 'Nome', value: `${paciente.nome} ${paciente.sobrenome}` },
        { icon: Mail, label: 'E-mail', value: paciente.email || '—' },
        { icon: Phone, label: 'Telefone', value: paciente.telefone || '—' },
        { icon: Calendar, label: 'Nascimento', value: paciente.data_nascimento ? format(parseISO(paciente.data_nascimento), 'dd/MM/yyyy') : '—' },
      ]
    : [];

  if (loading) {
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
        <div className="p-4 md:p-6 max-w-2xl mx-auto space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h1 className="h-page">Meu Perfil</h1>
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate('/paciente/completar-cadastro?edit=1')}
            >
              <Pencil className="h-3.5 w-3.5 mr-1.5" />
              Editar cadastro
            </Button>
          </div>

          <Card>
            <CardContent className="p-4 space-y-4">
              {paciente && user && (
                <div className="flex justify-center pb-2 border-b border-border/40">
                  <PacienteAvatarUpload
                    folderId={user.id}
                    pacienteId={paciente.id}
                    avatarUrl={paciente.avatar_url}
                    nome={paciente.nome}
                    sobrenome={paciente.sobrenome}
                    size="xl"
                    onUpdated={(url) => updateCache({ avatar_url: url })}
                  />
                </div>
              )}
              {infoItems.map((item) => (
                <div key={item.label} className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-primary/8 flex items-center justify-center">
                    <item.icon className="h-4 w-4 text-primary" />
                  </div>
                  <div>
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wide">{item.label}</p>
                    <p className="text-sm font-medium text-foreground">{item.value}</p>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>

          <PacienteSenhaCard />

          {paciente?.id && <BaixarMeuHistorico />}

          {paciente?.id && paciente?.terapeuta_id && (
            <PacienteConsentimentoLGPD
              pacienteId={paciente.id}
              terapeutaId={paciente.terapeuta_id}
            />
          )}

          <Button
            type="button"
            variant="outline"
            className="w-full min-h-12 gap-2 text-destructive hover:text-destructive"
            onClick={() => setSairAberto(true)}
          >
            <LogOut className="h-4 w-4" />
            Sair da conta
          </Button>
          <SairDaConta open={sairAberto} onOpenChange={setSairAberto} />

          <ExcluirContaCliente />
        </div>
      </PacienteLayout>
    </ProtectedPatientRoute>
  );
}
