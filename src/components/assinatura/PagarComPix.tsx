import { linkFalarSobrePagamento } from '@/lib/assinatura/contato';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Copy, Check, Loader2, Paperclip } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { useAvisarPagamento, usePixDaAssinatura } from '@/hooks/useAssinaturaProfissional';
import { codigoPixDoPlano, parametrosDoPix } from '@/lib/assinatura/pix';
import {
  problemaDoComprovante,
  reaisCompleto,
  rotuloDoPeriodo,
  TEXTO_DOS_TERMOS,
  valorDoPeriodo,
  type Periodo,
  type PlanoDaAssinatura,
} from '@/lib/assinatura/planoProfissional';
import { gerarPixQrCodeDataUrl } from '@/utils/pixQrCode';

interface Props {
  plano: PlanoDaAssinatura;
  periodo: Periodo;
  onVoltar: () => void;
  onAvisado: () => void;
}

export default function PagarComPix({ plano, periodo, onVoltar, onAvisado }: Props) {
  const { toast } = useToast();
  const pix = usePixDaAssinatura(true);
  const avisar = useAvisarPagamento();
  const [aceitou, setAceitou] = useState(false);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  const entrada = useRef<HTMLInputElement>(null);

  const valor = valorDoPeriodo(plano.preco_mensal, periodo);
  const config = pix.data ?? null;
  const codigo = config ? codigoPixDoPlano(config, valor) : null;

  useEffect(() => {
    if (!config) {
      setQr(null);
      return;
    }
    let cancelado = false;
    gerarPixQrCodeDataUrl(parametrosDoPix(config, valor))
      .then((url) => { if (!cancelado) setQr(url); })
      .catch(() => { if (!cancelado) setQr(null); /* sem o desenho, o código copia e cola continua valendo */ });
    return () => { cancelado = true; };
  }, [config, valor]);

  const copiar = async () => {
    if (!codigo) return;
    try {
      await navigator.clipboard.writeText(codigo);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2500);
    } catch {
      toast({ title: 'Não consegui copiar', description: 'Toque no código, segure e copie.', variant: 'destructive' });
    }
  };

  const escolherArquivo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    if (!f) {
      setArquivo(null);
      return;
    }
    const problema = problemaDoComprovante(f);
    if (problema) {
      toast({ title: 'Esse arquivo não serve', description: problema, variant: 'destructive' });
      e.target.value = '';
      setArquivo(null);
      return;
    }
    setArquivo(f);
  };

  const jaPaguei = () => {
    avisar.mutate(
      { planoId: plano.id, periodo, aceitouTermos: aceitou, comprovante: arquivo },
      {
        onSuccess: () => {
          toast({ title: 'Aviso enviado', description: 'Confirmamos em até 1 dia útil.' });
          onAvisado();
        },
        onError: (erro) => toast({ title: 'Não foi possível avisar', description: erro.message, variant: 'destructive' }),
      },
    );
  };

  return (
    <div className="space-y-5">
      <Button type="button" variant="ghost" size="sm" className="-ml-2 gap-1.5" onClick={onVoltar}>
        <ArrowLeft className="icon-xs" /> Escolher outro plano
      </Button>

      <h2 className="h-section">Pagar com Pix</h2>

      <dl className="clinical-card space-y-2 text-sm">
        <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Plano</dt><dd className="font-medium">{plano.nome}</dd></div>
        <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Período</dt><dd className="font-medium">{rotuloDoPeriodo(periodo)}</dd></div>
        <div className="flex justify-between gap-3 border-t pt-2"><dt className="text-muted-foreground">Total</dt><dd className="text-base font-semibold">{reaisCompleto(valor)}</dd></div>
      </dl>

      {pix.isLoading && (
        <p className="flex items-center gap-2 text-caption"><Loader2 className="icon-xs animate-spin" /> Carregando o Pix…</p>
      )}

      {!pix.isLoading && !config && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm">
          <p className="font-medium">O pagamento por Pix ainda não está disponível.</p>
          <p className="mt-1 text-caption">
            {pix.isError ? 'Não consegui carregar agora. ' : ''}
            <a className="font-semibold underline" href={linkFalarSobrePagamento()}>Fale com a gente</a> e combinamos o pagamento.
          </p>
        </div>
      )}

      {config && codigo && (
        <section aria-label="Pix" className="space-y-3">
          <ol className="list-decimal space-y-1 pl-5 text-sm">
            <li>No app do seu banco, pague pelo QR ou pelo código.</li>
            <li>Volte aqui e toque em “Já paguei”.</li>
          </ol>
          {qr && (
            <img src={qr} alt="QR Code do Pix" className="mx-auto h-48 w-48 rounded-lg border bg-white p-2" />
          )}
          <div>
            <p className="mb-1 text-micro">Pix copia e cola</p>
            <p data-testid="codigo-pix" className="break-all rounded-lg border bg-muted/40 p-3 font-mono text-xs select-all">{codigo}</p>
          </div>
          <Button type="button" variant="outline" className="w-full gap-2" onClick={copiar}>
            {copiado ? <Check className="icon-sm" /> : <Copy className="icon-sm" />}
            {copiado ? 'Código copiado' : 'Copiar código Pix'}
          </Button>
          <p className="text-caption">Recebedor: <strong className="text-foreground">{config.recebedor}</strong></p>
        </section>
      )}

      <div className="flex items-start gap-2">
        <Checkbox id="aceite-termos-plano" checked={aceitou} onCheckedChange={(v) => setAceitou(v === true)} className="mt-0.5" />
        <Label htmlFor="aceite-termos-plano" className="text-sm font-normal leading-snug">
          Li e aceito os termos de contratação.
          <span className="mt-0.5 block text-caption">{TEXTO_DOS_TERMOS}</span>
        </Label>
      </div>

      <div className="space-y-2">
        <Button type="button" className="w-full" disabled={!config || !aceitou || avisar.isPending} onClick={jaPaguei}>
          {avisar.isPending ? <Loader2 className="icon-sm animate-spin" /> : null}
          Já paguei
        </Button>
        <input
          ref={entrada}
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          className="sr-only"
          aria-label="Anexar comprovante"
          onChange={escolherArquivo}
        />
        <button
          type="button"
          className="mx-auto flex items-center gap-1.5 text-sm text-muted-foreground underline underline-offset-2"
          onClick={() => entrada.current?.click()}
        >
          <Paperclip className="icon-xs" />
          {arquivo ? `Comprovante: ${arquivo.name}` : 'Anexar comprovante (opcional)'}
        </button>
      </div>
    </div>
  );
}
