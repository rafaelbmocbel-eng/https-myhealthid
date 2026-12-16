import { useCallback, useEffect, useLayoutEffect, useRef, useState, type TouchEvent } from 'react';
import { Download, ImageDown, Loader2, MessageCircle, ZoomIn, ZoomOut } from 'lucide-react';
import { entregarPdf } from '@/lib/pdf/entrega';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ZOOM_MAX, ZOOM_MIN, limitarZoom, proximoZoom, rolagemAposZoom } from '@/lib/dinamometria/zoomPrevia';

const distancia = (a: { clientX: number; clientY: number }, b: { clientX: number; clientY: number }) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);

// Mostra o PDF como imagens (uma por página) dentro do app: no Android o
// navegador não exibe PDF embutido, e assim dá para ver, tirar print ou salvar
// cada página como imagem sem baixar o arquivo. Com zoom de 100% a 400%: botões + e −, dois dedos (pinça) ou Ctrl + roda do mouse;
// ampliado, a prévia rola para os lados e para baixo.
export default function PreviaPdfDialog({ arquivo, titulo, onClose }: {
  arquivo: { blob: Blob; nome: string } | null;
  titulo: string;
  onClose: () => void;
}) {
  const [paginas, setPaginas] = useState<string[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [rolador, setRolador] = useState<HTMLDivElement | null>(null);
  const zoomAtual = useRef(1);
  // Ponto que deve ficar parado quando o zoom muda: aplicado depois que a página já foi redimensionada.
  const ancora = useRef<{ de: number; x: number; y: number; esq: number; topo: number } | null>(null);
  const pinca = useRef<{ dist: number; zoom: number; x: number; y: number; esq: number; topo: number } | null>(null);

  useEffect(() => { zoomAtual.current = zoom; }, [zoom]);
  useLayoutEffect(() => {
    const a = ancora.current;
    if (!a || !rolador) return;
    rolador.scrollLeft = rolagemAposZoom(a.esq, a.x, a.de, zoom);
    rolador.scrollTop = rolagemAposZoom(a.topo, a.y, a.de, zoom);
    ancora.current = null;
  }, [zoom, rolador]);

  // Muda o zoom mantendo parado o ponto (x, y) da área visível; sem ponto, o centro.
  const mudarZoom = useCallback((novo: number, x?: number, y?: number) => {
    const z = limitarZoom(novo);
    if (z === zoomAtual.current) return;
    ancora.current = { de: zoomAtual.current, x: x ?? (rolador ? rolador.clientWidth / 2 : 0), y: y ?? (rolador ? rolador.clientHeight / 2 : 0), esq: rolador?.scrollLeft ?? 0, topo: rolador?.scrollTop ?? 0 };
    zoomAtual.current = z;
    setZoom(z);
  }, [rolador]);

  // Ctrl + roda do mouse dá zoom na prévia (e não na página inteira); precisa de ouvinte não passivo para cancelar o zoom do navegador.
  useEffect(() => {
    if (!rolador) return;
    const roda = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const r = rolador.getBoundingClientRect();
      mudarZoom(zoomAtual.current * (e.deltaY < 0 ? 1.1 : 1 / 1.1), e.clientX - r.left, e.clientY - r.top);
    };
    rolador.addEventListener('wheel', roda, { passive: false });
    return () => rolador.removeEventListener('wheel', roda);
  }, [rolador, mudarZoom]);

  const aoTocar = (e: TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 2 || !rolador) { pinca.current = null; return; }
    const [a, b] = [e.touches[0], e.touches[1]], r = rolador.getBoundingClientRect();
    pinca.current = { dist: distancia(a, b), zoom: zoomAtual.current, x: (a.clientX + b.clientX) / 2 - r.left, y: (a.clientY + b.clientY) / 2 - r.top, esq: rolador.scrollLeft, topo: rolador.scrollTop };
  };
  const aoMoverDedos = (e: TouchEvent<HTMLDivElement>) => {
    const p = pinca.current;
    if (!p || e.touches.length !== 2 || p.dist <= 0) return;
    const z = limitarZoom(p.zoom * (distancia(e.touches[0], e.touches[1]) / p.dist));
    ancora.current = { de: p.zoom, x: p.x, y: p.y, esq: p.esq, topo: p.topo };
    zoomAtual.current = z;
    setZoom(z);
  };

  useEffect(() => {
    setZoom(1); zoomAtual.current = 1; ancora.current = null; pinca.current = null;
    if (!arquivo) { setPaginas([]); setErro(null); return; }
    let cancelado = false;
    (async () => {
      try {
        const pdfjs = await import('pdfjs-dist');
        const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
        pdfjs.GlobalWorkerOptions.workerSrc = worker;
        const doc = await pdfjs.getDocument({ data: await arquivo.blob.arrayBuffer() }).promise;
        const out: string[] = [];
        for (let i = 1; i <= doc.numPages; i++) {
          const pg = await doc.getPage(i);
          const vp = pg.getViewport({ scale: 3 });
          const cv = document.createElement('canvas');
          cv.width = vp.width; cv.height = vp.height;
          const ctx = cv.getContext('2d');
          if (!ctx) continue;
          await pg.render({ canvasContext: ctx, viewport: vp }).promise;
          out.push(cv.toDataURL('image/png'));
          if (cancelado) return;
          setPaginas([...out]);
        }
      } catch (e: any) {
        if (!cancelado) setErro(e?.message || 'Não consegui montar a prévia.');
      }
    })();
    return () => { cancelado = true; };
  }, [arquivo]);

  const baixarPdf = () => {
    if (!arquivo) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(arquivo.blob);
    a.download = arquivo.nome;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const salvarPagina = (src: string, i: number) => {
    const a = document.createElement('a');
    a.href = src;
    a.download = `${(arquivo?.nome || 'relatorio').replace(/\.pdf$/, '')}_pagina_${i + 1}.png`;
    a.click();
  };

  return (
    <Dialog open={!!arquivo} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-w-3xl h-[92dvh] flex flex-col p-0 gap-0">
        <DialogHeader className="p-4 pb-3 border-b border-border/50 shrink-0">
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>Exatamente como sai no PDF. Use + e − (ou dois dedos) para dar zoom. Toque e segure numa página para salvar a imagem, ou use os botões.</DialogDescription>
        </DialogHeader>
        <div className="shrink-0 flex items-center justify-center gap-2 border-b border-border/50 px-3 py-1.5" role="group" aria-label="Zoom da prévia">
          <Button type="button" variant="outline" size="icon" className="h-8 w-8" aria-label="Diminuir zoom" disabled={zoom <= ZOOM_MIN} onClick={() => mudarZoom(proximoZoom(zoom, -1))}><ZoomOut className="h-4 w-4" /></Button>
          <span className="w-12 text-center text-sm font-medium tabular-nums" aria-live="polite" aria-label="Zoom atual">{Math.round(zoom * 100)}%</span>
          <Button type="button" variant="outline" size="icon" className="h-8 w-8" aria-label="Aumentar zoom" disabled={zoom >= ZOOM_MAX} onClick={() => mudarZoom(proximoZoom(zoom, 1))}><ZoomIn className="h-4 w-4" /></Button>
          <Button type="button" variant="ghost" size="sm" className="h-8 text-xs" disabled={zoom === ZOOM_MIN} onClick={() => mudarZoom(ZOOM_MIN)}>Ajustar à tela</Button>
        </div>
        <div ref={setRolador} data-testid="rolador-da-previa" className="flex-1 overflow-auto bg-muted/50 p-3" style={{ touchAction: 'pan-x pan-y' }} onTouchStart={aoTocar} onTouchMove={aoMoverDedos}>
          <div className="space-y-3" style={{ width: `${zoom * 100}%` }} data-testid="paginas-da-previa">
          {erro ? (
            <p className="text-sm text-red-600 p-4">{erro}</p>
          ) : !paginas.length ? (
            <div className="flex flex-col items-center justify-center py-20 gap-2 text-sm text-muted-foreground"><Loader2 className="h-6 w-6 animate-spin" /> Montando a prévia…</div>
          ) : (
            paginas.map((src, i) => (
              <div key={i} className="space-y-1">
                <img src={src} alt={`Página ${i + 1}`} className="w-full rounded-md shadow-md bg-white" />
                <div className="flex items-center justify-between text-xs text-muted-foreground px-1">
                  <span>Página {i + 1}</span>
                  <button className="flex items-center gap-1 underline" onClick={() => salvarPagina(src, i)}><ImageDown className="h-3.5 w-3.5" /> Salvar como imagem</button>
                </div>
              </div>
            ))
          )}
          </div>
        </div>
        <div className="p-3 border-t border-border/50 shrink-0 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Fechar</Button>
          <Button variant="outline" className="gap-1.5" onClick={baixarPdf} disabled={!arquivo}><Download className="h-4 w-4" /> Baixar</Button>
          <Button className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white" disabled={!arquivo} onClick={() => { if (arquivo) { entregarPdf({ blob: arquivo.blob, nome: arquivo.nome, titulo }); onClose(); } }}>
            <MessageCircle className="h-4 w-4" /> Enviar ao cliente
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
