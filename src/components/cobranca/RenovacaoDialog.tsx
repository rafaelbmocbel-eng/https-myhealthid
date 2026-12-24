import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { formatBRL } from '@/lib/formatBRL';
import {
  lerValor, linkDoWhatsapp, mensagemDeRenovacao, textoDoValor, type PrecoPadrao,
} from '@/lib/cobranca';

export interface AlvoDaRenovacao {
  pacienteId: string;
  cliente: string;
  telefone: string | null;
  restantes: number;
  total: number | null;
  vencido?: boolean;
  ultimoPacote?: string | null;
  preco?: PrecoPadrao | null;
}

interface Props {
  alvo: AlvoDaRenovacao | null;
  onFechar: () => void;
}

/** Mensagem pronta para oferecer a renovação. Nada é enviado sem o profissional tocar em "Enviar pelo WhatsApp". */
export default function RenovacaoDialog({ alvo, onFechar }: Props) {
  const navigate = useNavigate();
  const [sessoes, setSessoes] = useState('10');
  const [valor, setValor] = useState('');
  const [texto, setTexto] = useState('');
  const [editou, setEditou] = useState(false);

  useEffect(() => {
    if (!alvo) return;
    setSessoes(String(alvo.preco?.pacote_sessoes ?? alvo.total ?? 10));
    setValor(textoDoValor(alvo.preco?.valor_pacote));
    setEditou(false);
  }, [alvo]);

  const sugestao = useMemo(() => {
    if (!alvo) return '';
    const base = mensagemDeRenovacao({ cliente: alvo.cliente, restantes: alvo.restantes, vencido: alvo.vencido });
    const n = Number(sessoes);
    const v = lerValor(valor);
    if (alvo.vencido || !Number.isInteger(n) || n < 1 || v === null || v <= 0) return base;
    return `${base} A renovação de ${n} ${n === 1 ? 'sessão' : 'sessões'} fica em ${formatBRL(v)}.`;
  }, [alvo, sessoes, valor]);

  useEffect(() => {
    if (!editou) setTexto(sugestao);
  }, [sugestao, editou]);

  if (!alvo) return null;
  const link = linkDoWhatsapp(alvo.telefone, texto);
  const titulo = alvo.vencido ? `Falar com ${alvo.cliente}` : `Oferecer renovação a ${alvo.cliente}`;

  const enviar = () => {
    if (!link) return;
    window.open(link, '_blank', 'noopener,noreferrer');
    onFechar();
  };

  const venderAgora = () => {
    onFechar();
    navigate(`/pacientes/${alvo.pacienteId}?abrir=financeiro`);
  };

  return (
    <Dialog open onOpenChange={(aberto) => { if (!aberto) onFechar(); }}>
      <DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>
            {alvo.ultimoPacote ? `Último pacote: ${alvo.ultimoPacote}.` : 'Confira a mensagem e envie quando quiser.'}
          </DialogDescription>
        </DialogHeader>

        {!alvo.vencido && (
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="renov-sessoes">Sessões</Label>
              <Input id="renov-sessoes" inputMode="numeric" className="min-h-11" value={sessoes} onChange={e => setSessoes(e.target.value.replace(/\D/g, '').slice(0, 3))} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="renov-valor">Valor (R$)</Label>
              <Input id="renov-valor" inputMode="decimal" className="min-h-11" placeholder="0,00" value={valor} onChange={e => setValor(e.target.value)} />
            </div>
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="renov-texto">Mensagem pronta (você pode mudar)</Label>
          <Textarea
            id="renov-texto"
            rows={5}
            value={texto}
            onChange={e => { setTexto(e.target.value); setEditou(true); }}
          />
          <p className="text-xs text-muted-foreground">Nada é enviado sem você tocar no botão.</p>
        </div>

        {!link && (
          <p role="alert" className="text-sm text-destructive">
            Este cliente não tem um telefone válido cadastrado. Corrija o telefone no cadastro para enviar pelo WhatsApp.
          </p>
        )}

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Button type="button" className="min-h-11 sm:flex-1" disabled={!link || !texto.trim()} onClick={enviar}>
            Enviar pelo WhatsApp
          </Button>
          {!alvo.vencido && (
            <Button type="button" variant="outline" className="min-h-11 sm:flex-1" onClick={venderAgora}>
              Vender o pacote agora
            </Button>
          )}
          <Button type="button" variant="ghost" className="min-h-11" onClick={onFechar}>
            Agora não
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
