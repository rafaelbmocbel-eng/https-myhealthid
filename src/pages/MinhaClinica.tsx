import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import AppLayout from '@/components/AppLayout';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PlanoGate } from '@/components/planos/PlanoGate';
import { EnderecoDaClinica } from '@/components/clinica/EnderecoDaClinica';
import { NomeDaClinica } from '@/components/clinica/NomeDaClinica';
import { AvisoAoProfissional } from '@/components/clinica/AvisoAoProfissional';
import { LocaisDaClinica } from '@/components/clinica/LocaisDaClinica';
import { PassarClientes } from '@/components/clinica/PassarClientes';
import { useMinhaClinica } from '@/hooks/useMinhaClinica';
import { TAMANHO_MAXIMO_DO_NOME } from '@/hooks/useNomeDaClinica';
import { useCargaDaEquipe } from '@/hooks/useCargaDaEquipe';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { getBaseUrl } from '@/utils/linkUrls';
import { Link } from 'react-router-dom';
import { Building2, UserPlus, Copy, Trash2, Loader2, LogOut, Crown, Link2, AlertTriangle } from 'lucide-react';
import { avisoSemVagas, linkPedirVagas, mensagemErroAtende, mensagemErroClinica, resumoDeVagas, textoDeComposicao, textoDeVagas, textoDoAtendimentoDoAdministrador } from '@/lib/clinica/vagas';
import { PageHeader } from '@/components/ui/page-header';
import { AtalhoAgendaClinica } from '@/components/agenda/AtalhoAgendaClinica';
import CobrancaDaClinica from '@/components/clinica/CobrancaDaClinica';
import { mensagemErroRemover, textoDaCarga } from '@/lib/clinica/passarClientes';

const PERFIL_LABEL: Record<string, string> = {
  fisioterapeuta: 'Fisioterapeuta', medico: 'Médico(a)', psicologo: 'Psicólogo(a)',
  nutricionista: 'Nutricionista', educador_fisico: 'Educador Físico', terapeuta_ocupacional: 'T. Ocupacional',
  dentista: 'Dentista',
};
const PAPEL_LABEL: Record<string, string> = { dono: 'Administrador', profissional: 'Profissional', recepcao: 'Recepção' };

const linkConvite = (token: string) => `${getBaseUrl()}/clinica/convite/${token}`;

type Rpc = { rpc: (nome: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: Error | null }> };
const banco = () => supabase as unknown as Rpc;

export default function MinhaClinica() {
  const { toast } = useToast();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [nomeNova, setNomeNova] = useState('');
  const [novaAtende, setNovaAtende] = useState(true);
  const [conviteEmail, setConviteEmail] = useState('');
  const [convitePapel, setConvitePapel] = useState('profissional');

  const { data: equipe, isLoading } = useMinhaClinica();
  const souDono = !!equipe?.clinica.sou_dono;
  const { data: carga } = useCargaDaEquipe(equipe?.clinica.id, souDono);
  const cargaDe = (userId: string) => carga?.find((c) => c.user_id === userId);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['minha-clinica'] });
    qc.invalidateQueries({ queryKey: ['clinica-carga'] });
  };

  const criar = useMutation({
    mutationFn: async () => {
      const { error } = await (supabase as any).rpc('criar_minha_clinica', { p_nome: nomeNova, p_atende: novaAtende });
      if (error) throw error;
    },
    onSuccess: () => { toast({ title: 'Clínica criada 🎉' }); setNomeNova(''); invalidate(); },
    onError: (e: any) => toast({ title: 'Não foi possível criar a clínica', description: mensagemErroClinica(e.message, 'administrador'), variant: 'destructive' }),
  });

  const convidar = useMutation({
    mutationFn: async () => {
      const { data, error } = await (supabase as any).rpc('convidar_clinica', { p_email: conviteEmail, p_papel: convitePapel });
      if (error) throw error;
      return data as string; // token
    },
    onSuccess: async (token) => {
      setConviteEmail('');
      try { await navigator.clipboard.writeText(linkConvite(token)); } catch { /* clipboard pode falhar em http */ }
      toast({ title: 'Convite criado — link copiado', description: 'Envie o link ao profissional para ele entrar na clínica.' });
      invalidate();
    },
    onError: (e: any) => toast({ title: 'Não foi possível convidar', description: mensagemErroClinica(e.message, 'administrador'), variant: 'destructive' }),
  });

  const definirAtende = useMutation({
    mutationFn: async (atende: boolean) => {
      const { error } = await banco().rpc('definir_administrador_atende', { p_atende: atende });
      if (error) throw error;
      return atende;
    },
    onSuccess: (atende) => {
      toast({ title: atende ? 'Agora você também atende' : 'Conta administrativa ativada', description: textoDoAtendimentoDoAdministrador(atende) });
      invalidate();
    },
    onError: (e: Error) => toast({ title: 'Não foi possível mudar', description: mensagemErroAtende(e.message), variant: 'destructive' }),
  });

  const remover = useMutation({
    mutationFn: async (membroId: string) => {
      const { error } = await (supabase as any).rpc('remover_membro_clinica', { p_membro_id: membroId });
      if (error) throw error;
    },
    onSuccess: () => { toast({ title: souDono ? 'Membro removido' : 'Você saiu da clínica' }); invalidate(); },
    onError: (e: Error) => toast({
      title: souDono ? 'Não foi possível remover' : 'Não foi possível sair da clínica',
      description: mensagemErroRemover(e.message, souDono ? 'administrador' : 'membro'),
      variant: 'destructive',
    }),
  });

  const cancelarConvite = useMutation({
    mutationFn: async (conviteId: string) => {
      const { error } = await (supabase as any).rpc('cancelar_convite_clinica', { p_convite_id: conviteId });
      if (error) throw error;
    },
    onSuccess: () => { toast({ title: 'Convite cancelado' }); invalidate(); },
    onError: (e: any) => toast({ title: 'Erro', description: e.message, variant: 'destructive' }),
  });

  const vagas = equipe ? resumoDeVagas(equipe.clinica, equipe.membros) : null;
  const semVagaParaProfissional = !!vagas?.cheias && convitePapel === 'profissional';
  const planoForaDoDia = equipe?.clinica.plano_ativo === false;

  const copiar = (txt: string) => {
    navigator.clipboard.writeText(txt).then(
      () => toast({ title: 'Link copiado 🔗' }),
      () => toast({ title: 'Copie manualmente', description: txt }),
    );
  };

  return (
    <AppLayout>
      <div className="max-w-3xl mx-auto p-4 space-y-4">
        <PageHeader icon={<Building2 className="h-5 w-5" />} title="Minha Clínica" back />
        <AtalhoAgendaClinica />

        <PlanoGate
          feature="multi_profissional"
          liberar={!!equipe}
          title="Plano Clínica"
          description="Trabalhe com vários profissionais e vários setores na mesma clínica — cada um com seu login e sua agenda, e um único administrador cuidando da equipe. Disponível no plano Clínica."
        >
          {isLoading ? (
            <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
          ) : !equipe ? (
            // ── Sem clínica: criar ──
            <Card className="p-5 space-y-3">
              <h2 className="font-semibold">Crie sua clínica</h2>
              <p className="text-sm text-muted-foreground">
                Dê um nome à clínica. Depois você cadastra o endereço e os setores e convida os outros profissionais (fisioterapeuta, educador físico, nutricionista, médico...) — cada um entra com o próprio login e tem a própria agenda. Só você, que criou a clínica, é o administrador.
              </p>
              <div className="flex items-start gap-3 rounded-lg border border-border/60 p-3" data-testid="escolha-atende">
                <Switch id="nova-atende" checked={novaAtende} onCheckedChange={setNovaAtende} aria-label="Eu também atendo clientes como profissional" />
                <label htmlFor="nova-atende" className="text-sm">
                  <span className="font-medium">Eu também atendo clientes como profissional</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">{textoDoAtendimentoDoAdministrador(novaAtende)}</span>
                </label>
              </div>
              <div className="flex gap-2">
                <Input placeholder="Nome da clínica" value={nomeNova} maxLength={TAMANHO_MAXIMO_DO_NOME} onChange={(e) => setNomeNova(e.target.value)} />
                <Button onClick={() => criar.mutate()} disabled={criar.isPending || !nomeNova.trim()}>
                  {criar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Criar clínica'}
                </Button>
              </div>
            </Card>
          ) : (
            <>
              {/* ── Cabeçalho da clínica ── */}
              <Card className="p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-semibold truncate">{equipe.clinica.nome}</div>
                  <div className="text-xs text-muted-foreground">
                    {vagas && textoDeVagas(vagas)} · {equipe.clinica.sou_dono ? 'Você é o administrador' : 'Você é membro'}
                  </div>
                  {equipe.clinica.sou_dono && vagas && textoDeComposicao(vagas) && (
                    <div className="text-[11px] text-muted-foreground" data-testid="composicao-das-vagas">{textoDeComposicao(vagas)}</div>
                  )}
                </div>
                {equipe.clinica.sou_dono && <Badge className="gap-1"><Crown className="h-3 w-3" /> Administrador</Badge>}
              </Card>

              {/* ── O que o administrador vê do trabalho de cada pessoa (texto aprovado pelo Rafael) ── */}
              {!equipe.clinica.sou_dono && <AvisoAoProfissional />}

              {/* ── Nome da clínica (só o administrador muda) ── */}
              <NomeDaClinica equipe={equipe} />

              {/* ── Atendimento do administrador (só o administrador) ── */}
              {equipe.clinica.sou_dono && (
                <Card className="p-4" data-testid="atendimento-do-administrador">
                  <div className="flex items-start gap-3">
                    <Switch
                      id="dono-atende"
                      checked={equipe.clinica.dono_atende !== false}
                      disabled={definirAtende.isPending}
                      onCheckedChange={(v) => definirAtende.mutate(v)}
                      aria-label="Eu também atendo clientes como profissional"
                    />
                    <label htmlFor="dono-atende" className="text-sm">
                      <span className="font-medium">Eu também atendo clientes como profissional</span>
                      <span className="mt-0.5 block text-xs text-muted-foreground" data-testid="texto-atendimento-administrador">
                        {textoDoAtendimentoDoAdministrador(equipe.clinica.dono_atende !== false)}
                      </span>
                    </label>
                  </div>
                </Card>
              )}

              {/* ── Cartões dos clientes (só o administrador vê a clínica toda) ── */}
              {equipe.clinica.sou_dono && (
                <Card className="p-4 flex flex-wrap items-center justify-between gap-3" data-testid="atalho-cartoes-dos-clientes">
                  <div className="min-w-0">
                    <div className="font-semibold">Cartões dos clientes</div>
                    <div className="text-xs text-muted-foreground">
                      Veja quem está em cada nível, quem pode perder a sequência e quais benefícios entregar, na clínica toda.
                    </div>
                  </div>
                  <Button asChild variant="outline" className="min-h-10 rounded-xl">
                    <Link to="/cartoes-dos-clientes">Abrir os cartões</Link>
                  </Button>
                </Card>
              )}

              {/* ── Acompanhar a equipe (só o administrador) ── */}
              {equipe.clinica.sou_dono && (
                <Card className="p-4 flex flex-wrap items-center justify-between gap-3" data-testid="atalho-equipe-da-clinica">
                  <div className="min-w-0">
                    <div className="font-semibold">Acompanhar a equipe</div>
                    <div className="text-xs text-muted-foreground">
                      Consultas, clientes novos, avaliações, recebido e combinado de pagamento de cada pessoa.
                    </div>
                  </div>
                  <Button asChild variant="outline" className="min-h-10 rounded-xl">
                    <Link to="/equipe-da-clinica">Abrir a equipe</Link>
                  </Button>
                </Card>
              )}

              {/* ── Equipe ── */}
              <Card className="p-4 space-y-2">
                <h2 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">Equipe</h2>
                {equipe.membros.map((m) => {
                  const ehOutroDono = m.papel === 'dono';
                  return (
                    <div key={m.id} className="flex items-center gap-2 py-1.5 border-b border-border/40 last:border-0">
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium truncate">{m.nome || m.email || 'Profissional'}</div>
                        <div className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                          {m.email && <span className="truncate">{m.email}</span>}
                        </div>
                        {equipe.clinica.sou_dono && carga && m.papel !== 'recepcao' && (
                          <div className="text-[11px] text-muted-foreground" data-testid={`carga-${m.user_id}`}>
                            {textoDaCarga(cargaDe(m.user_id)?.clientes ?? 0, cargaDe(m.user_id)?.consultas_futuras ?? 0)}
                          </div>
                        )}
                      </div>
                      {ehOutroDono && equipe.clinica.dono_atende === false
                        ? <Badge variant="outline" className="text-[10px]">Só administração</Badge>
                        : m.perfil && <Badge variant="outline" className="text-[10px]">{PERFIL_LABEL[m.perfil] || m.perfil}</Badge>}
                      <Badge variant={ehOutroDono ? 'default' : 'secondary'} className="text-[10px]">{PAPEL_LABEL[m.papel] || m.papel}</Badge>
                      {equipe.clinica.sou_dono && !ehOutroDono && (
                        <Button size="icon" variant="ghost" className="h-7 w-7" disabled={remover.isPending}
                          onClick={() => { if (confirm(`Remover ${m.nome || m.email || 'este membro'} da clínica?`)) remover.mutate(m.id); }}>
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </Button>
                      )}
                    </div>
                  );
                })}
              </Card>

              {equipe.clinica.sou_dono && <PassarClientes equipe={equipe} meuUserId={user?.id} />}
              {equipe.clinica.sou_dono && <CobrancaDaClinica />}

              <EnderecoDaClinica equipe={equipe} />
              <LocaisDaClinica equipe={equipe} meuUserId={user?.id} />

              {/* ── Convidar (só o administrador) ── */}
              {equipe.clinica.sou_dono && (
                <Card className="p-4 space-y-3">
                  <h2 className="text-sm font-bold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5">
                    <UserPlus className="h-4 w-4" /> Convidar profissional
                  </h2>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <Input type="email" placeholder="e-mail do profissional" value={conviteEmail}
                      onChange={(e) => setConviteEmail(e.target.value)} className="flex-1" />
                    <Select value={convitePapel} onValueChange={setConvitePapel}>
                      <SelectTrigger className="w-full sm:w-40"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="profissional">Profissional</SelectItem>
                        <SelectItem value="recepcao">Recepção</SelectItem>
                      </SelectContent>
                    </Select>
                    <Button onClick={() => convidar.mutate()} disabled={convidar.isPending || !conviteEmail.trim() || planoForaDoDia || semVagaParaProfissional}>
                      {convidar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Gerar convite'}
                    </Button>
                  </div>
                  {planoForaDoDia && (
                    <div role="alert" data-testid="aviso-plano-fora-do-dia" className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                      <p>
                        O plano Clínica não está em dia. A equipe e os dados continuam aqui, mas novos convites ficam bloqueados até a renovação.{' '}
                        <Link to="/precos" className="font-semibold underline">Ver planos</Link>
                      </p>
                    </div>
                  )}
                  {!planoForaDoDia && semVagaParaProfissional && vagas && (
                    <div role="status" data-testid="aviso-sem-vagas" className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                      <p>
                        {avisoSemVagas(vagas)}{' '}
                        <a href={linkPedirVagas(equipe.clinica.nome, vagas.contratadas)} className="font-semibold underline">Pedir mais vagas</a>
                      </p>
                    </div>
                  )}
                  <p className="text-[11px] text-muted-foreground">
                    O convite gera um link — envie ao profissional. Ele entra com o próprio login (ou cria uma conta) e passa a fazer parte da clínica. O perfil profissional dele define o que pode chancelar. Cada profissional ocupa uma vaga (você também, quando atende); a recepção não ocupa vaga.
                  </p>

                  {equipe.convites.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <div className="text-[11px] font-semibold text-muted-foreground">Convites pendentes</div>
                      {equipe.convites.map((c) => (
                        <div key={c.id} className="flex items-center gap-2 text-xs bg-muted/30 rounded-lg p-2">
                          <Link2 className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                          <span className="flex-1 min-w-0 truncate">{c.email} · {PAPEL_LABEL[c.papel] || c.papel}</span>
                          <Button size="icon" variant="ghost" className="h-6 w-6" title="Copiar link" onClick={() => copiar(linkConvite(c.token))}>
                            <Copy className="h-3.5 w-3.5" />
                          </Button>
                          <Button size="icon" variant="ghost" className="h-6 w-6" title="Cancelar convite" aria-label="Cancelar convite" onClick={() => { if (confirm('Cancelar este convite? O link deixará de funcionar.')) cancelarConvite.mutate(c.id); }}>
                            <Trash2 className="h-3.5 w-3.5 text-destructive" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              )}

              {/* ── Sair (membro não-dono) ── */}
              {!equipe.clinica.sou_dono && (() => {
                const meu = equipe.membros.find((m) => m.user_id === user?.id);
                if (!meu) return null;
                return (
                  <Button variant="outline" className="gap-2 text-destructive" disabled={remover.isPending}
                    onClick={() => { if (confirm('Sair desta clínica?')) remover.mutate(meu.id); }}>
                    <LogOut className="h-4 w-4" /> Sair da clínica
                  </Button>
                );
              })()}
            </>
          )}
        </PlanoGate>
      </div>
    </AppLayout>
  );
}
