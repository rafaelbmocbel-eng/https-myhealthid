import { useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Camera, Loader2, Plus, Stethoscope } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { tabela } from '@/lib/dosagem/db';
import { invalidarFontesClinicas } from '@/hooks/useFontesClinicas';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { hojeISO } from '@/lib/angular/compararLayout';
import { gruposDoExame, resumoExame, tipoExame } from '@/lib/examesPresenciais';

function lerBase64(file: File): Promise<{ file_base64: string; mime: string }> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve({ file_base64: String(r.result).split(',')[1] || '', mime: file.type || 'image/jpeg' });
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}

interface FormProps {
  pacienteId: string;
  exames: string[];
  aoSalvar: () => void;
}

function Formulario({ pacienteId, exames, aoSalvar }: FormProps) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [tipoSel, setTipoSel] = useState<string>(exames.length === 1 ? exames[0] : '');
  const [dados, setDados] = useState<Record<string, string>>({});
  const [dataExame, setDataExame] = useState<string>(() => hojeISO());
  const [importando, setImportando] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const tipoAtual = tipoSel ? tipoExame(tipoSel) : undefined;

  // A IA lê o laudo da foto ou print e preenche os campos; o profissional confere antes de registrar.
  const importarFotos = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setImportando(true);
    try {
      const imagens = await Promise.all(Array.from(files).slice(0, 6).map(lerBase64));
      const { data, error } = await supabase.functions.invoke('importar-bioimpedancia', { body: { paciente_id: pacienteId, imagens } });
      if (error) throw error;
      const extra = (data?.dados || {}) as Record<string, string>;
      const n = Object.keys(extra).length;
      if (n === 0) { toast.error('Não consegui ler os números do laudo. Tente uma foto mais nítida.'); return; }
      setTipoSel('bioimpedancia');
      setDados((d) => ({ ...d, ...extra }));
      if (data?.data_hint) setDataExame(data.data_hint);
      toast.success(`Bioimpedância lida — ${n} campos preenchidos. Confira e registre.`);
    } catch (e) {
      toast.error((e as { message?: string })?.message || 'Falha ao importar');
    } finally {
      setImportando(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const registrar = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error('Sem sessão. Entre de novo para registrar.');
      if (!tipoAtual) throw new Error('Escolha o tipo de exame');
      // Números viram número; seleção e texto ficam como foram escritos.
      const limpos: Record<string, unknown> = {};
      for (const c of tipoAtual.campos) {
        const bruto = (dados[c.key] ?? '').trim();
        if (bruto === '') continue;
        limpos[c.key] = c.tipo === 'number' ? Number(bruto.replace(',', '.')) : bruto;
      }
      if (Object.keys(limpos).length === 0) throw new Error('Preencha ao menos um campo');
      // Um exame novo nasce sem liberar ao cliente: só aparece para ele depois da revisão do profissional.
      const { error } = await tabela('exames_presenciais').insert({
        paciente_id: pacienteId,
        terapeuta_id: user.id,
        tipo: tipoAtual.id,
        data_exame: dataExame,
        dados: limpos,
        resumo: resumoExame(tipoAtual.id, limpos),
        visivel_paciente: false,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success('Exame registrado. Ele aguarda a sua revisão.');
      void qc.invalidateQueries({ queryKey: ['exames-presenciais', pacienteId] });
      void invalidarFontesClinicas(qc, pacienteId);
      aoSalvar();
    },
    onError: (e) => toast.error(e instanceof Error && e.message ? e.message : 'Erro ao registrar'),
  });

  return (
    <div className="space-y-3">
      {(tipoSel === '' || tipoSel === 'bioimpedancia') && exames.includes('bioimpedancia') && (
        <>
          <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => importarFotos(e.target.files)} />
          <Button variant="outline" className="min-h-11 w-full gap-1.5 border-dashed" disabled={importando} onClick={() => fileRef.current?.click()}>
            {importando ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="icon-sm" />}
            {importando ? 'Lendo o laudo…' : 'Importar bioimpedância de foto/print'}
          </Button>
          <p className="-mt-1 text-center text-[11px] text-muted-foreground">Suba os prints do laudo do aparelho: a IA lê os números e preenche abaixo para você conferir.</p>
        </>
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {exames.length > 1 && (
          <div className="space-y-1">
            <Label className="text-xs">Tipo de exame</Label>
            <Select value={tipoSel} onValueChange={(v) => { setTipoSel(v); setDados({}); }}>
              <SelectTrigger><SelectValue placeholder="Escolha o exame" /></SelectTrigger>
              <SelectContent>
                {exames.map((id) => <SelectItem key={id} value={id}>{tipoExame(id)?.nome ?? id}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="space-y-1">
          <Label className="text-xs">Data</Label>
          <Input type="date" value={dataExame} onChange={(e) => setDataExame(e.target.value)} />
        </div>
      </div>

      {tipoAtual && (
        <>
          <p className="-mt-1 text-[12px] text-muted-foreground">{tipoAtual.descricao}</p>
          {tipoAtual.nota && (
            <div className="flex items-start gap-1.5 rounded-md border border-amber-300/60 bg-amber-50 px-2.5 py-1.5 dark:bg-amber-950/20">
              <Stethoscope className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
              <p className="text-[11px] text-amber-800 dark:text-amber-300">{tipoAtual.nota}</p>
            </div>
          )}
          {gruposDoExame(tipoAtual).map(({ grupo, campos }) => (
            <div key={grupo || 'sem-grupo'} className="space-y-1.5">
              {grupo && <p className="pt-1 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">{grupo}</p>}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {campos.map((c) => (
                  <div key={c.key} className={cn('space-y-1', c.tipo === 'textarea' && 'sm:col-span-2')}>
                    <Label className="text-xs">{c.label}{c.unidade ? ` (${c.unidade})` : ''}</Label>
                    {c.tipo === 'select' ? (
                      <Select value={dados[c.key] || ''} onValueChange={(v) => setDados((d) => ({ ...d, [c.key]: v }))}>
                        <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                        <SelectContent>
                          {(c.opcoes || []).map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    ) : c.tipo === 'textarea' ? (
                      <Textarea rows={5} placeholder={c.placeholder} value={dados[c.key] || ''} onChange={(e) => setDados((d) => ({ ...d, [c.key]: e.target.value }))} />
                    ) : (
                      <Input inputMode={c.tipo === 'number' ? 'decimal' : 'text'} placeholder={c.placeholder} value={dados[c.key] || ''} onChange={(e) => setDados((d) => ({ ...d, [c.key]: e.target.value }))} />
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
          <Button className="min-h-11 w-full gap-1" disabled={registrar.isPending} onClick={() => registrar.mutate()}>
            {registrar.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Plus className="icon-sm" /> Registrar exame</>}
          </Button>
        </>
      )}
    </div>
  );
}

interface Props {
  aberto: boolean;
  /** Os tipos que a folha oferece. */
  exames: string[];
  titulo: string;
  pacienteId: string;
  aoFechar: () => void;
}

/** O formulário simples de registro (bioimpedância, pisada, baropodometria, e texto colado de dinamometria ou eletromiografia). */
export default function RegistrarExameFolha({ aberto, exames, titulo, pacienteId, aoFechar }: Props) {
  return (
    <Sheet open={aberto} onOpenChange={(a) => { if (!a) aoFechar(); }}>
      <SheetContent side="bottom" className="mx-auto flex max-h-[92dvh] max-w-xl flex-col gap-4 overflow-y-auto rounded-t-[22px] p-5 pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
        <div data-fechar-reserva="" className="space-y-1">
          <SheetTitle className="text-left text-xl font-bold">{titulo}</SheetTitle>
          <SheetDescription className="text-left text-[13px]">Ao registrar, o resultado entra na lista como “Aguardando sua revisão”. O cliente só vê o que você confirmar.</SheetDescription>
        </div>
        <Formulario key={exames.join(',')} pacienteId={pacienteId} exames={exames} aoSalvar={aoFechar} />
      </SheetContent>
    </Sheet>
  );
}
