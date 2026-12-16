import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Loader2, MessageCircle, Users } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ScrollArea } from '@/components/ui/scroll-area';
import { TERMO_LGPD_PADRAO, TERMO_LGPD_VERSAO } from '@/lib/lgpd/termo';
import { getBaseUrl } from '@/utils/linkUrls';
import { shareViaWhatsApp } from '@/utils/whatsapp';

export interface ClienteDaEquipe {
  id: string;
  nome: string;
  telefone?: string | null;
  user_id?: string | null;
  clinica_id?: string | null;
  lgpd_versao?: string | null;
}

export function mensagemPedidoDeAceite(nome: string, link: string): string {
  const primeiro = nome.trim().split(/\s+/)[0] || '';
  return `Olá${primeiro ? `, ${primeiro}` : ''}! Atualizamos o termo de privacidade do seu atendimento. Agora o seu cuidado pode ser interdisciplinar, com profissionais de outras áreas da equipe que cuida de você. Para seguir, leia e dê o seu aceite no seu perfil: ${link}`;
}

/**
 * Todo cliente de quem atende na clínica já pertence à clínica (clinica_id), mas outro profissional só lê o prontuário
 * depois de o cliente aceitar o termo atual. Aqui o profissional pede o aceite pelo WhatsApp ou registra o aceite feito com ele.
 */
export default function AtendimentoEmEquipeCard({ cliente, aoAtualizar }: { cliente: ClienteDaEquipe; aoAtualizar?: () => void }) {
  const qc = useQueryClient();
  const [registrando, setRegistrando] = useState(false);
  const [leuEAceitou, setLeuEAceitou] = useState(false);
  const [salvando, setSalvando] = useState(false);

  if (cliente.lgpd_versao === TERMO_LGPD_VERSAO) {
    return (
      <div className="flex items-start gap-2 rounded-xl border border-emerald-300/60 bg-emerald-50 p-3 text-xs text-emerald-900 dark:border-emerald-800/50 dark:bg-emerald-950/30 dark:text-emerald-200" data-testid="atendimento-em-equipe">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
        <p><strong>Atendimento em equipe.</strong> O cliente aceitou o termo atual, e os profissionais da clínica que cuidam dele veem o prontuário.</p>
      </div>
    );
  }

  const temPortal = !!cliente.user_id;

  const pedirPeloWhatsApp = async () => {
    if (!cliente.telefone) {
      toast.error('Este cliente não tem telefone cadastrado.');
      return;
    }
    const r = await shareViaWhatsApp(cliente.telefone, mensagemPedidoDeAceite(cliente.nome, `${getBaseUrl()}/paciente/perfil`));
    if (!r.success) toast.error('Não consegui abrir o WhatsApp.');
  };

  const registrarAceite = async () => {
    setSalvando(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      const { error } = await (supabase as unknown as { from: (t: string) => { insert: (v: unknown) => Promise<{ error: Error | null }> } })
        .from('termos_consentimento').insert({
          paciente_id: cliente.id,
          terapeuta_id: auth.user?.id,
          tipo: 'lgpd',
          versao: TERMO_LGPD_VERSAO,
          texto_termo: TERMO_LGPD_PADRAO,
          aceito: true,
          data_aceite: new Date().toISOString(),
        });
      if (error) throw error;
      toast.success('Aceite registrado. O cliente agora é atendido em equipe.');
      setRegistrando(false);
      qc.invalidateQueries({ queryKey: ['paciente-termos-lgpd', cliente.id] });
      aoAtualizar?.();
    } catch {
      toast.error('Não consegui registrar o aceite. Tente de novo.');
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/40" data-testid="atendimento-em-equipe">
      <div className="flex items-start gap-2">
        <Users className="mt-0.5 h-4 w-4 shrink-0 text-amber-800 dark:text-amber-300" />
        <div className="space-y-1 text-xs text-amber-900 dark:text-amber-100">
          <p><strong>Só você vê o prontuário deste cliente.</strong></p>
          <p>Para outro profissional da clínica atendê-lo, ele precisa aceitar o termo atualizado (versão {TERMO_LGPD_VERSAO}, atendimento interdisciplinar). Depois do aceite, o prontuário dele fica aberto para a equipe.</p>
          {!temPortal && <p>Ele ainda não tem acesso ao portal: registre o aceite com ele no próximo atendimento.</p>}
        </div>
      </div>

      {registrando ? (
        <div className="space-y-2">
          <ScrollArea className="h-48 rounded-md border bg-background p-3">
            <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-foreground/80">{TERMO_LGPD_PADRAO}</pre>
          </ScrollArea>
          <label className="flex min-h-11 items-start gap-2 text-xs">
            <Checkbox checked={leuEAceitou} onCheckedChange={(c) => setLeuEAceitou(!!c)} className="mt-0.5" />
            <span>O cliente leu o termo atualizado e deu o aceite comigo.</span>
          </label>
          <div className="flex gap-2">
            <Button type="button" className="min-h-11 flex-1" disabled={!leuEAceitou || salvando} onClick={registrarAceite}>
              {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Registrar aceite'}
            </Button>
            <Button type="button" variant="outline" className="min-h-11 flex-1" onClick={() => { setRegistrando(false); setLeuEAceitou(false); }}>Cancelar</Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {temPortal && (
            <Button type="button" variant="outline" className="min-h-11 flex-1 gap-1.5" onClick={pedirPeloWhatsApp}>
              <MessageCircle className="h-4 w-4" /> Pedir aceite pelo WhatsApp
            </Button>
          )}
          <Button type="button" variant="outline" className="min-h-11 flex-1" onClick={() => setRegistrando(true)}>Aceitou comigo agora</Button>
        </div>
      )}
    </div>
  );
}
