import { useState } from 'react';
import { FileDown, FileJson, Loader2 } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { baixarBlob, entregarPdf } from '@/lib/pdf/entrega';
import { buscarMeuHistorico, nomeDoArquivoDoHistorico } from '@/lib/historico/meuHistorico';

type Formato = 'pdf' | 'json';

export default function BaixarMeuHistorico() {
  const { toast } = useToast();
  const [gerando, setGerando] = useState<Formato | null>(null);

  const baixar = async (formato: Formato) => {
    setGerando(formato);
    try {
      const historico = await buscarMeuHistorico();
      const nome = nomeDoArquivoDoHistorico(historico, formato);
      if (formato === 'pdf') {
        const { gerarPdfDoHistorico } = await import('@/lib/historico/gerarPdfHistorico');
        entregarPdf({ blob: gerarPdfDoHistorico(historico), nome, titulo: 'Meu histórico clínico' });
      } else {
        baixarBlob(new Blob([JSON.stringify(historico, null, 2)], { type: 'application/json' }), nome);
      }
      toast({ title: 'Histórico pronto', description: 'A cópia do seu histórico foi gerada.' });
    } catch {
      toast({ title: 'Não consegui gerar o histórico', description: 'Tente de novo em alguns instantes.', variant: 'destructive' });
    } finally {
      setGerando(null);
    }
  };

  return (
    <Card data-testid="baixar-meu-historico">
      <CardContent className="space-y-3 p-4">
        <div>
          <p className="text-sm font-semibold text-foreground">Levar meu histórico</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Baixe uma cópia do seu histórico clínico para levar a qualquer profissional ou serviço de saúde, mesmo que não usem o My Health ID.
            Cada registro mostra a data e quem o fez. O original continua guardado onde você foi atendido.
            Fotos e arquivos de exames não vão na cópia: peça-os a quem o atendeu.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" className="min-h-11 flex-1 gap-1.5" disabled={gerando !== null} onClick={() => baixar('pdf')}>
            {gerando === 'pdf' ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}
            Baixar em PDF
          </Button>
          <Button type="button" variant="outline" className="min-h-11 flex-1 gap-1.5" disabled={gerando !== null} onClick={() => baixar('json')}>
            {gerando === 'json' ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileJson className="h-4 w-4" />}
            Arquivo para computador
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
