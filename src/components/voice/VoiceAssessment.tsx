import { useState, useRef, useCallback, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { invalidarFontesClinicas } from '@/hooks/useFontesClinicas';
import { useNavigate } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { audioParaWav, blobParaBase64 } from '@/lib/audioParaWav';
import { iniciarCapturaPCM, type PcmCapture } from '@/lib/pcmRecorder';
import { PERFIL_CONSULTA, TranscritorAoVivo } from '@/lib/transcricaoAoVivo';
import { criarLimitador } from '@/lib/limitador';
import { lerFiltroRuido, restricoesDeAudio, salvarFiltroRuido } from '@/lib/microfone';
import { transcreverAudio } from '@/lib/transcreverAudio';
import { TextoAoVivo } from '@/components/voice/TextoAoVivo';
import { useAuth } from '@/contexts/AuthContext';
import { Mic, MicOff, Loader2, AlertTriangle, CheckCircle2, Brain, FileText, Stethoscope, Activity, Shield, Lightbulb, ChevronDown, ChevronUp, Copy, BookOpen, Save, Edit3, RotateCcw, Clock, Sparkles, Tag, Layers, Users, Wand2, Target, Trash2, Volume2 } from 'lucide-react';
import { encontrarSintomasEmTexto } from '@/utils/anatomia/mapeamentoSintomas';
import { cn } from '@/lib/utils';
import { clearDraft, readDraft, writeDraft } from '@/lib/draftStorage';
import { backupAppendChunk, backupSetMeta, backupRead, backupClear } from '@/lib/recordingBackup';
import { useNotasProntuario } from '@/hooks/useNotasProntuario';
import { usePodeChancelar } from '@/hooks/usePodeChancelar';
import { buildSoapFromVoice } from '@/components/prontuario/SoapNoteForm';
import DiretrizIAReviewDialog from './DiretrizIAReviewDialog';
import ProntuarioReviewDialog from './ProntuarioReviewDialog';
import EscolhaReavaliacao, { ComparacaoAnteriorCard, resumoDaAvaliacaoAnterior, useAvaliacaoAnteriorDaArea, type ModoReavaliacao } from './EscolhaReavaliacao';
import { useLenteAtiva } from '@/hooks/useLenteAtiva';
import { rotuloPerfil } from '@/lib/chancela';
import { createDiretrizSnapshotFromVoz } from '@/lib/protocoloSnapshot';
import { REGIONS as BODY_REGIONS, STRUCTURES as BODY_STRUCTURES } from '@/components/presencial/Body3DAvatar';
import { regioesAtivasNoAvatar } from '@/utils/voiceAssessment/reprocessarComplemento';
import { FILTRO_SO_PROFISSIONAL, origemEModoDaAvaliacao } from '@/utils/voiceAssessment/origemAvaliacao';

const DEFAULT_PAIN_CATALOG = {
  regions: BODY_REGIONS.map((r: any) => ({
    id: r.id,
    label: `${r.label} (${r.view === 'back' ? 'posterior' : 'anterior'})`,
  })),
  catalog: Object.fromEntries(
    Object.entries(BODY_STRUCTURES).map(([rid, cats]) => [rid, { categories: cats as Record<string, string[]> }])
  ),
};

type ServiceType = 'identidade' | 'cobzero' | 'studio';

interface VoiceAssessmentProps {
  serviceType: ServiceType;
  pacienteId?: string;
  patientName?: string;
  patientAge?: number;
  patientSex?: string;
  onAssessmentComplete?: (assessment: any) => void;
  /** When true, only captures audio/text and returns via onAppendCapture without saving a new record */
  appendMode?: boolean;
  onAppendCapture?: (capturedText: string, capturedAudioBase64?: string, capturedAudioMimeType?: string) => void;
  /** 'voice' (default) shows mic UI; 'written' hides mic and uses a single textarea */
  mode?: 'voice' | 'written';
  /** Optional clinical context (e.g. pain map from 3D avatar) prepended to the transcript */
  contextPrefix?: string;
  /** When provided, the transcript is also sent to the pain-extraction AI and findings are returned. */
  onPainExtracted?: (findings: Array<{ region_id: string; intensity: number; structures: string[] }>) => void | Promise<void>;
  /** Region catalog used by the pain extractor (id+label list). Required if onPainExtracted is set. */
  painRegionsCatalog?: { regions: Array<{ id: string; label: string }>; catalog?: Record<string, { categories: Record<string, string[]> }> };
  /** Current pain map from the body avatar — persisted with the assessment so it survives reloads */
  painMap?: Record<string, number>;
  /** Optional MyID context summary for prontuário note */
  myidContext?: { score?: number; delta?: number; criticas?: string[]; data?: string } | null;
  /** Lente profissional ativa — define prompt da IA e fica registrada no avaliacoes_voz. */
  perfilProfissional?: string;
  /** Pré-carrega uma avaliação salva (modo edição). Edits subsequentes atualizam o mesmo registro. */
  initialRecord?: { id: string; resultado: any; transcricao?: string | null };
}

const SERVICE_LABELS: Record<ServiceType, string> = {
  identidade: 'Método Identidade',
  cobzero: 'COB° ZERO',
  studio: 'Studio Personal ID',
};

const SEVERITY_COLORS: Record<string, string> = {
  'Favorável': 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300',
  'Favor√°vel': 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300',
  'Atenção': 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300',
  'Aten√ß√£o': 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300',
  'Moderado': 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300',
  'Severo': 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
  'Risco de Cronificação': 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300',
  'Risco de Cronifica√ß√£o': 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300',
};

type Step = 'record' | 'review' | 'result';

const VOICE_DRAFT_VERSION = 1;

interface EditableInlineProps {
  field: string;
  value: string;
  multiline?: boolean;
  editingField: string | null;
  editFieldValue: string;
  setEditFieldValue: (v: string) => void;
  onStart: (field: string, value: string) => void;
  onSave: (field: string) => void;
  onCancel: () => void;
}

const EditableInline = ({
  field, value, multiline,
  editingField, editFieldValue, setEditFieldValue,
  onStart, onSave, onCancel,
}: EditableInlineProps) => {
  if (editingField === field) {
    return (
      <div className="space-y-1">
        {multiline ? (
          <Textarea value={editFieldValue} onChange={e => setEditFieldValue(e.target.value)} className="text-sm min-h-[80px]" autoFocus />
        ) : (
          <input value={editFieldValue} onChange={e => setEditFieldValue(e.target.value)}
            className="w-full text-sm border rounded px-2 py-1 bg-background" autoFocus
            onKeyDown={e => { if (e.key === 'Enter' && !multiline) onSave(field); }}
          />
        )}
        <div className="flex gap-1">
          <Button size="sm" variant="ghost" className="h-6 text-xs" onClick={() => onSave(field)}>
            <CheckCircle2 className="h-3 w-3 mr-1" />OK
          </Button>
          <Button size="sm" variant="ghost" className="h-6 text-xs" onClick={onCancel}>Cancelar</Button>
        </div>
      </div>
    );
  }
  return (
    <span className="cursor-pointer hover:bg-muted/50 rounded px-1 -mx-1 transition-colors group inline-flex items-center gap-1"
      onClick={() => onStart(field, value)}>
      {value}
      <Edit3 className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
    </span>
  );
};

export default function VoiceAssessment({ serviceType, pacienteId, patientName, patientAge, patientSex, onAssessmentComplete, appendMode, onAppendCapture, mode = 'voice', contextPrefix, onPainExtracted, painRegionsCatalog, painMap, myidContext, perfilProfissional, initialRecord }: VoiceAssessmentProps) {
  const { toast } = useToast();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>('record');
  const [isEditingTranscript, setIsEditingTranscript] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [transcript, setTranscript] = useState('');
  const [editedTranscript, setEditedTranscript] = useState('');
  // Condutas/técnicas que o terapeuta já quer no plano — vão como eixo obrigatório da diretriz.
  const [condutas, setCondutas] = useState('');
  const [audioBase64, setAudioBase64] = useState<string | null>(null);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioMimeType, setAudioMimeType] = useState<string>('audio/webm');
  // "Usar só o texto": mesmo com áudio gravado, o profissional pode optar por
  // enviar apenas o texto digitado (ex.: quando a IA de voz está indisponível
  // ou ele prefere escrever). Não apaga o áudio — só não o envia.
  const [ignorarAudio, setIgnorarAudio] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [assessment, setAssessment] = useState<any>(null);
  const [extractedPainMap, setExtractedPainMap] = useState<Record<string, number> | null>(null);
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    soap: true, resumo: true, dor: true, funcionalidade: true, psicossocial: true,
    redflags: true, multi: true, hipoteses: true, cif: true, diretriz: true,
    plano: true, insights: true,
  });
  const [hiddenSections, setHiddenSections] = useState<Record<string, boolean>>({});
  const [editingField, setEditingField] = useState<string | null>(null);
  const [editFieldValue, setEditFieldValue] = useState('');
  const [savingSoapNote, setSavingSoapNote] = useState(false);
  const [soapNoteSaved, setSoapNoteSaved] = useState(false);
  const [creatingDiretriz, setCreatingDiretriz] = useState(false);
  const [diretrizCreatedId, setDiretrizCreatedId] = useState<string | null>(null);
  // A diretriz de tratamento é chancelada pelo próprio profissional, de
  // qualquer profissão (cada um envia a da sua avaliação).
  const chancelaFisio = usePodeChancelar('diretriz');
  const [showReviewDialog, setShowReviewDialog] = useState(false);
  const [showProntuarioReview, setShowProntuarioReview] = useState(false);
  const [showFullEditor, setShowFullEditor] = useState(false);
  const [fullEditorJson, setFullEditorJson] = useState('');
  const [fullEditorError, setFullEditorError] = useState<string | null>(null);
  const { adicionar: adicionarNotaProntuario } = useNotasProntuario(pacienteId || '');
  const [resumableJob, setResumableJob] = useState<{ id: string; resultado: any; transcricao: string } | null>(null);
  // Gravações que ficaram no servidor sem virar avaliação (ex.: falha antiga por
  // áudio longo). Permite reprocessar com 1 toque, sem regravar a consulta.
  const [recuperaveis, setRecuperaveis] = useState<Array<{ id: string; audio_path: string; audio_mime_type: string | null; created_at: string; transcricao?: string | null }>>([]);
  const [recuperandoId, setRecuperandoId] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recTimeRef = useRef(0);
  const recMimeRef = useRef('audio/webm');
  const preUploadRef = useRef<{ url: string; ts: number } | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const hasRestoredDraftRef = useRef(false);
  const savedAssessmentIdRef = useRef<string | null>(null);
  // Sem o perfil explícito, vale a profissão de quem está logado: é ela que separa a reavaliação do fisio da da nutri.
  const { data: lenteAtiva } = useLenteAtiva();
  const perfilEfetivo = perfilProfissional || lenteAtiva?.id || null;
  const [modoReavaliacao, setModoReavaliacao] = useState<ModoReavaliacao>('atualizar');
  const { data: avaliacaoAnterior } = useAvaliacaoAnteriorDaArea(appendMode ? undefined : pacienteId, perfilEfetivo, initialRecord?.id);
  // O que foi escolhido ao gerar esta avaliação (gravado no _meta ao salvar).
  const reavaliacaoRef = useRef<{ modo: ModoReavaliacao; anterior_id: string; anterior_em: string } | null>(null);
  const savedNoteIdRef = useRef<string | null>(null);
  const uploadedAudioPathRef = useRef<string | null>(null);
  const activeJobIdRef = useRef<string | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  // Captura PCM em paralelo ao MediaRecorder → WAV 16kHz (formato que o Gemini
  // aceita), evitando o decode de webm/opus que falha em áudios longos.
  const pcmCaptureRef = useRef<PcmCapture | null>(null);
  const pcmWavRef = useRef<Blob | null>(null);
  // Prévia da transcrição enquanto grava (só leitura: a transcrição que vale é a do áudio inteiro, feita ao processar).
  const aoVivoRef = useRef<TranscritorAoVivo | null>(null);
  const [aoVivoTexto, setAoVivoTexto] = useState('');
  const [aoVivoIndisponivel, setAoVivoIndisponivel] = useState(false);
  const [filtroRuido, setFiltroRuido] = useState(lerFiltroRuido);
  const [audioLevel, setAudioLevel] = useState(0);

  // Editar uma avaliação salva usa rascunho próprio: antes dividia a chave com a
  // avaliação nova em andamento e sobrescrevia/limpava o rascunho dela.
  const draftKey = initialRecord?.id
    ? `voice:edit:${initialRecord.id}:${user?.id ?? 'anon'}`
    : `voice:${serviceType}:${pacienteId ?? 'sem-paciente'}:${user?.id ?? 'anon'}`;
  // Último conteúdo gravado no banco — o autosave só grava quando algo mudou.
  const ultimoSalvoRef = useRef<string | null>(null);
  const recBackupKey = `${draftKey}::rec`;

  // Wake Lock helpers
  const requestWakeLock = useCallback(async () => {
    try {
      if ('wakeLock' in navigator) {
        wakeLockRef.current = await navigator.wakeLock.request('screen');
        wakeLockRef.current.addEventListener('release', () => {
          wakeLockRef.current = null;
        });
      }
    } catch (e) {
      console.warn('Wake Lock não disponível:', e);
    }
  }, []);

  const releaseWakeLock = useCallback(() => {
    wakeLockRef.current?.release();
    wakeLockRef.current = null;
  }, []);

  // Bootstrap mode edição: carrega avaliação existente direto em 'result'
  useEffect(() => {
    if (!initialRecord || hasRestoredDraftRef.current) return;
    hasRestoredDraftRef.current = true;
    savedAssessmentIdRef.current = initialRecord.id;
    ultimoSalvoRef.current = JSON.stringify([initialRecord.resultado || null, initialRecord.transcricao || '']);
    setAssessment(initialRecord.resultado || null);
    setEditedTranscript(initialRecord.transcricao || '');
    setIsSaved(true);
    setStep('result');
  }, [initialRecord]);

  useEffect(() => {
    if (!user || appendMode || hasRestoredDraftRef.current) return;

    hasRestoredDraftRef.current = true;

    void readDraft<{
      step: Step;
      transcript: string;
      editedTranscript: string;
      audioBase64: string | null;
      audioMimeType: string;
      recordingTime: number;
      assessment: any;
      expandedSections: Record<string, boolean>;
      isSaved: boolean;
      avaliacaoId?: string | null;
      condutas?: string;
    }>(draftKey, VOICE_DRAFT_VERSION).then((draft) => {
      if (!draft) return;
      if (draft.condutas) setCondutas(draft.condutas);
      // Sem o id, o autosave do rascunho restaurado INSERIA uma cópia da avaliação.
      if (draft.avaliacaoId) savedAssessmentIdRef.current = draft.avaliacaoId;

      setStep(draft.step ?? 'record');
      setTranscript(draft.transcript ?? '');
      setEditedTranscript(draft.editedTranscript ?? '');
      setAudioBase64(draft.audioBase64 ?? null);
      setAudioMimeType(draft.audioMimeType ?? 'audio/webm');
      // Reconstrói o Blob a partir do base64 salvo — áudio LONGO restaurado de
      // rascunho volta a ser processável (antes exigia gravar de novo).
      if (draft.audioBase64) {
        try {
          const bin = atob(draft.audioBase64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          setAudioBlob(new Blob([bytes], { type: draft.audioMimeType || 'audio/webm' }));
        } catch { /* base64 corrompido — segue sem blob */ }
      }
      setRecordingTime(draft.recordingTime ?? 0);
      setAssessment(draft.assessment ?? null);
      setExpandedSections(draft.expandedSections ?? {
        soap: true, resumo: true, dor: true, funcionalidade: true, psicossocial: true,
        redflags: true, multi: true, hipoteses: true, cif: true, diretriz: true,
        plano: true, insights: true,
      });
      setIsSaved(Boolean(draft.isSaved));

      toast({
        title: 'Rascunho restaurado',
        description: 'Recuperamos sua avaliação em andamento após o descanso do aparelho.',
      });
    }).then(async () => {
      // Gravação interrompida no meio (recarregou/fechou/travou)? Os chunks
      // ficaram no aparelho — reconstrói o áudio e devolve pronto pra processar.
      try {
        const rec = await backupRead(recBackupKey);
        if (!rec || rec.blob.size < 2000) return;
        setAudioBlob((atual) => {
          if (atual) return atual; // já há áudio (rascunho) — não sobrescreve
          const reader = new FileReader();
          reader.onloadend = () => {
            const b64 = (reader.result as string).split(',')[1];
            setAudioBase64((cur) => cur ?? b64);
          };
          reader.readAsDataURL(rec.blob);
          setAudioMimeType((rec.meta.mimeType || 'audio/webm').split(';')[0]);
          setRecordingTime((t) => t || rec.meta.seconds || 0);
          recTimeRef.current = rec.meta.seconds || 0;
          toast({
            title: '🎙️ Gravação recuperada!',
            description: `Recuperamos ${Math.max(1, Math.round((rec.meta.seconds || 0) / 60))} min de áudio interrompido — é só processar.`,
          });
          return rec.blob;
        });
      } catch { /* sem backup — segue normal */ }
    });
  }, [appendMode, draftKey, recBackupKey, toast, user]);

  useEffect(() => {
    if (!user || appendMode) return;

    const hasMeaningfulDraft = Boolean(
      transcript.trim() ||
      editedTranscript.trim() ||
      condutas.trim() ||
      audioBase64 ||
      assessment ||
      step !== 'record'
    );

    if (!hasMeaningfulDraft) {
      void clearDraft(draftKey);
      return;
    }

    void writeDraft(
      draftKey,
      {
        step,
        transcript,
        editedTranscript,
        audioBase64,
        audioMimeType,
        recordingTime,
        assessment,
        expandedSections,
        isSaved,
        avaliacaoId: savedAssessmentIdRef.current,
        condutas,
      },
      VOICE_DRAFT_VERSION,
    );
  }, [appendMode, assessment, audioBase64, audioMimeType, condutas, draftKey, editedTranscript, expandedSections, isSaved, recordingTime, step, transcript, user]);

  // Avaliação salva no banco → o backup da gravação pode ser descartado.
  useEffect(() => {
    if (isSaved) {
      void backupClear(recBackupKey);
      preUploadRef.current = null;
    }
  }, [isSaved, recBackupKey]);

  // Auto-save em edições — após o primeiro save, qualquer alteração é gravada (debounced)
  const [autoSaveStatus, setAutoSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  useEffect(() => {
    // Gate pelo registro existente (não por isSaved): toda edição faz
    // setIsSaved(false), então o autosave nunca rodava depois de editar.
    if (!savedAssessmentIdRef.current || !assessment || step !== 'result') return;
    if (JSON.stringify([assessment, editedTranscript]) === ultimoSalvoRef.current) return;
    setAutoSaveStatus('saving');
    const t = setTimeout(async () => {
      const r = await saveAssessment(assessment, editedTranscript, { silent: true });
      setAutoSaveStatus(r.saved ? 'saved' : 'idle');
      if (r.saved) setTimeout(() => setAutoSaveStatus('idle'), 1500);
    }, 1200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assessment, editedTranscript]);

  // On mount: check if a previous voice assessment job completed while the app was closed.
  // The edge function continues running server-side even when the browser tab closes and
  // saves its result to voice_assessment_jobs — we restore it here.
  useEffect(() => {
    if (!user?.id || !pacienteId || appendMode || initialRecord) return;
    const cutoff = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(); // 2 h
    supabase
      .from('voice_assessment_jobs' as any)
      .select('id, resultado, transcricao, status, created_at')
      .eq('terapeuta_id', user.id)
      .eq('paciente_id', pacienteId)
      .gte('created_at', cutoff)
      .eq('status', 'completed')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
      .then(({ data: job }: { data: any }) => {
        if (job?.resultado?.assessment) {
          setResumableJob({ id: job.id, resultado: job.resultado, transcricao: job.transcricao || '' });
        }
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, pacienteId]);

  // Gravações que subiram para o servidor mas NÃO viraram avaliação (job travado
  // em pending/processing/failed com áudio salvo) — ex.: falhas antigas por áudio
  // longo. Oferece reprocessar com 1 toque, sem regravar.
  useEffect(() => {
    if (!user?.id || !pacienteId || appendMode || initialRecord) return;
    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(); // 30 dias
    supabase
      .from('voice_assessment_jobs' as any)
      .select('id, audio_path, audio_mime_type, status, created_at, input_params, transcricao')
      .eq('terapeuta_id', user.id)
      .eq('paciente_id', pacienteId)
      .gte('created_at', cutoff)
      .in('status', ['pending', 'processing', 'failed'])
      .not('audio_path', 'is', null)
      .is('resultado', null)
      .order('created_at', { ascending: false })
      .then(({ data }: { data: any }) => {
        const rows = (data as any[] | null) || [];
        // Só um por caminho de áudio (evita repetir a mesma gravação em N tentativas).
        const vistos = new Set<string>();
        const unicos = rows.filter((r) => {
          if (!r.audio_path || vistos.has(r.audio_path)) return false;
          vistos.add(r.audio_path);
          return true;
        }).slice(0, 3);
        setRecuperaveis(unicos);
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, pacienteId]);

  // Reprocessa uma gravação salva no servidor: gera link assinado do áudio e
  // manda para a mesma função de avaliação (que agora aguenta áudio longo).
  const recuperarGravacao = async (job: { id: string; audio_path: string; audio_mime_type: string | null; input_params?: { condutasProfissional?: string } | null; transcricao?: string | null }) => {
    if (recuperandoId) return;
    setRecuperandoId(job.id);
    // Gravação já transcrita numa tentativa anterior: manda só o texto.
    const transcricaoSalva = (job.transcricao || '').trim();
    try {
      let origem: Record<string, string>;
      if (transcricaoSalva.length >= 20) {
        origem = { transcript: transcricaoSalva };
      } else {
        const { data: signed, error: signErr } = await supabase.storage
          .from('audio-temp')
          .createSignedUrl(job.audio_path, 3600);
        if (signErr || !signed?.signedUrl) {
          throw new Error('Não consegui acessar o áudio salvo. Ele pode ter expirado.');
        }
        origem = { signedUrl: signed.signedUrl, audioMimeType: job.audio_mime_type || 'audio/webm' };
      }
      toast({
        title: 'Recuperando gravação…',
        description: 'A IA está analisando a gravação salva. Isso pode levar alguns minutos.',
      });
      const body: any = {
        serviceType, patientName, patientAge, patientSex, perfilProfissional,
        ...origem,
        ...(job.input_params?.condutasProfissional ? { condutasProfissional: job.input_params.condutasProfissional } : {}),
      };
      const { data, error } = await supabase.functions.invoke('voice-assessment', { body });
      if (error) throw new Error((data as any)?.error || error.message);
      if ((data as any)?.error) throw new Error((data as any).error);
      const generated = (data as any).assessment;
      const generatedTranscript = (data as any).transcricao || '';
      if (!generated) throw new Error('A IA não retornou uma avaliação. Tente novamente.');
      setAssessment(generated);
      setEditedTranscript(generatedTranscript);
      setStep('result');
      setRecuperaveis((cur) => cur.filter((r) => r.id !== job.id));
      await saveAssessment(generated, generatedTranscript, { silent: true });
      // Marca o job como concluído para não reaparecer na lista de recuperação.
      void supabase.from('voice_assessment_jobs' as any)
        .update({ status: 'completed' }).eq('id', job.id).then(() => {});
      toast({ title: '✅ Gravação recuperada', description: 'Avaliação gerada e salva no histórico.' });
    } catch (e: any) {
      if (transcricaoSalva.length >= 20) {
        // A análise falhou, mas a transcrição existe: mostra para revisar e gerar de novo.
        setEditedTranscript(transcricaoSalva);
        setStep('review');
        toast({ title: 'Transcrição recuperada', description: `${e.message} A transcrição está abaixo; toque em "Gerar Avaliação" para tentar de novo.` });
      } else {
        toast({ title: 'Não foi possível recuperar', description: e.message, variant: 'destructive' });
      }
    } finally {
      setRecuperandoId(null);
    }
  };

  const startRecording = useCallback(async () => {
    try {
      // Mono (menor arquivo, melhor para fala); o filtro de eco e ruído do celular é escolha da pessoa (ver microfone.ts)
      const stream = await navigator.mediaDevices.getUserMedia({ audio: restricoesDeAudio(filtroRuido) });

      // Pick best supported format
      let mimeType = 'audio/webm;codecs=opus';
      if (!MediaRecorder.isTypeSupported(mimeType)) {
        mimeType = 'audio/webm';
      }
      if (!MediaRecorder.isTypeSupported(mimeType)) {
        mimeType = 'audio/mp4';
      }
      if (!MediaRecorder.isTypeSupported(mimeType)) {
        mimeType = ''; // let browser decide
      }

      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      chunksRef.current = [];
      recMimeRef.current = recorder.mimeType || mimeType || 'audio/webm';
      // Backup contínuo: zera a sessão anterior e grava cada chunk no aparelho
      // (IndexedDB) na hora — recarregou/fechou no meio? O áudio volta inteiro.
      void backupClear(recBackupKey);
      preUploadRef.current = null;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          chunksRef.current.push(e.data);
          void backupAppendChunk(recBackupKey, e.data);
        }
      };

      recorder.onerror = () => {
        // Falha do gravador no meio (dispositivo removido, erro do navegador):
        // não perde nada — os chunks já estão no backup; encerra com o que há.
        toast({
          title: 'O microfone parou no meio',
          description: 'Sem pânico: o áudio gravado até aqui foi preservado.',
          variant: 'destructive',
        });
        try { if (recorder.state !== 'inactive') recorder.stop(); } catch { /* já parado */ }
      };

      recorder.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType });
        setAudioBlob(blob);
        const reader = new FileReader();
        reader.onloadend = () => {
          const base64 = (reader.result as string).split(',')[1];
          setAudioBase64(base64);
          setAudioMimeType(recorder.mimeType.split(';')[0]);
        };
        reader.readAsDataURL(blob);
        // Áudio longo: já sobe pro storage em segundo plano AGORA — quando o
        // profissional clicar em processar, o upload já está pronto (mais rápido).
        if (recTimeRef.current > 90) {
          void uploadAudioToStorage(blob, recorder.mimeType.split(';')[0])
            .then((url) => { preUploadRef.current = { url, ts: Date.now() }; })
            .catch(() => { /* sem problema — sobe na hora do processamento */ });
        }
      };

      // Audio level meter via Web Audio API
      try {
        const audioCtx = new AudioContext();
        audioCtxRef.current = audioCtx;
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.5; // o suavizado padrão (0,8) é aplicado a cada leitura: com 10 leituras por segundo a barra ficaria meio segundo atrasada
        analyserRef.current = analyser;
        const source = audioCtx.createMediaStreamSource(stream);
        source.connect(analyser);
        // Captura PCM no mesmo source → WAV 16kHz mono na hora de processar,
        // sem passar pelo decodeAudioData (que quebra webm/opus longo).
        pcmWavRef.current = null;
        try {
          pcmCaptureRef.current = iniciarCapturaPCM(audioCtx, source);
        } catch (e) {
          pcmCaptureRef.current = null;
          console.warn('[VoiceAssessment] captura PCM indisponível, usará conversão pós-gravação:', e);
        }
        // Prévia ao vivo na mesma fonte de áudio. Se falhar, a gravação segue igual: ela não depende disto.
        setAoVivoTexto('');
        setAoVivoIndisponivel(false);
        const aoVivo = new TranscritorAoVivo({
          transcrever: transcreverAudio,
          perfil: PERFIL_CONSULTA,
          aoAtualizar: (estado) => { setAoVivoTexto(estado.texto); setAoVivoIndisponivel(estado.indisponivel); },
        });
        try {
          aoVivo.anexarContexto(audioCtx, source);
          aoVivoRef.current = aoVivo;
        } catch (e) {
          aoVivo.cancelar();
          aoVivoRef.current = null;
          setAoVivoIndisponivel(true);
          console.warn('[VoiceAssessment] prévia ao vivo indisponível:', e);
        }
        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        // Redesenhar esta tela inteira 60 vezes por segundo trava o celular e atrasa a captura do áudio: 10 vezes basta para o medidor.
        const devePintar = criarLimitador(100);
        const updateLevel = (agora: number) => {
          if (devePintar(agora)) {
            analyser.getByteFrequencyData(dataArray);
            const avg = dataArray.reduce((s, v) => s + v, 0) / dataArray.length;
            setAudioLevel(Math.round((avg / 255) * 100));
          }
          animFrameRef.current = requestAnimationFrame(updateLevel);
        };
        animFrameRef.current = requestAnimationFrame(updateLevel);
      } catch (e) {
        console.warn('[VoiceAssessment] Audio level meter unavailable:', e);
      }

      mediaRecorderRef.current = recorder;
      recorder.start(1000); // collect chunks every second
      setIsRecording(true);
      setRecordingTime(0);
      timerRef.current = setInterval(() => setRecordingTime(t => {
        const n = t + 1;
        recTimeRef.current = n;
        if (n % 5 === 0) void backupSetMeta(recBackupKey, { mimeType: recMimeRef.current, seconds: n });
        return n;
      }), 1000);
      await requestWakeLock();
    } catch (err) {
      console.error('Failed to start recording:', err);
      toast({ title: 'Erro ao acessar microfone', description: 'Permita o acesso ao microfone nas configurações do navegador.', variant: 'destructive' });
    }
  }, [toast, filtroRuido]);

  const stopRecording = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    mediaRecorderRef.current = null;
    // Clean up audio level meter
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    // Encerra a captura PCM e guarda o WAV ANTES de fechar o contexto.
    if (pcmCaptureRef.current) {
      try {
        const wav = pcmCaptureRef.current.samples > 0 ? pcmCaptureRef.current.stop() : null;
        pcmWavRef.current = wav;
      } catch (e) {
        pcmWavRef.current = null;
        console.warn('[VoiceAssessment] falha ao finalizar captura PCM:', e);
      }
      pcmCaptureRef.current = null;
    }
    // A prévia acaba com a gravação (a transcrição de verdade é a do áudio inteiro, feita ao processar). Depois do PCM e
    // isolada: nada dela pode impedir o WAV de ser guardado nem a gravação de parar.
    try {
      aoVivoRef.current?.cancelar();
    } catch (e) {
      console.warn('[VoiceAssessment] falha ao encerrar a prévia ao vivo:', e);
    }
    aoVivoRef.current = null;
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => { /* noop */ });
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    setAudioLevel(0);
    setIsRecording(false);
    releaseWakeLock();
  }, [releaseWakeLock]);

  // Mantém gravação ativa quando aba vai ao fundo — só avisa; para no pagehide (página real saindo)
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden' && isRecording) {
        toast({
          title: 'Gravação em andamento',
          description: 'A gravação continua ativa em segundo plano. Retorne ao app para monitorar.',
        });
        return;
      }

      if (document.visibilityState === 'visible' && isRecording) {
        requestWakeLock();
      }
    };

    const handlePageHide = () => {
      if (isRecording) stopRecording();
    };

    // Saída acidental durante a gravação: o navegador pergunta antes de fechar.
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isRecording) { e.preventDefault(); e.returnValue = ''; }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [isRecording, requestWakeLock, stopRecording, toast]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      stopRecording();
      releaseWakeLock();
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [releaseWakeLock, stopRecording]);

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const goToReview = async () => {
    if (!audioBase64 && transcript.trim().length < 20 && editedTranscript.trim().length < 20) {
      toast({ title: 'Conteúdo insuficiente', description: 'Grave áudio ou digite/cole a transcrição.', variant: 'destructive' });
      return;
    }

    // In append mode, just return the captured data without processing.
    // Converte o áudio para WAV (o iPhone grava mp4/AAC, rejeitado pelo modelo).
    if (appendMode && onAppendCapture) {
      const combinedText = [editedTranscript.trim(), transcript.trim()].filter(Boolean).join('\n\n');
      let apB64 = audioBase64 || undefined;
      let apMime = audioMimeType;
      // Preferir o WAV capturado direto do microfone; senão converter o blob.
      // Nunca repassar opus/webm (o Gemini recusa) — se não der WAV, vai sem áudio.
      if (pcmWavRef.current && pcmWavRef.current.size > 44) {
        apB64 = await blobParaBase64(pcmWavRef.current);
        apMime = 'audio/wav';
      } else if (audioBlob) {
        try {
          const wav = await audioParaWav(audioBlob);
          apB64 = await blobParaBase64(wav);
          apMime = 'audio/wav';
        } catch (e) {
          console.warn('[voice] conversão WAV (complemento) falhou — segue sem áudio', e);
          apB64 = undefined;
        }
      }
      onAppendCapture(combinedText, apB64, apMime);
      return;
    }

    // Append new typed text to existing edited transcript (don't duplicate)
    const newText = transcript.trim();
    if (newText && editedTranscript && newText !== editedTranscript.trim()) {
      setEditedTranscript(prev => prev + '\n\n' + newText);
    } else if (newText && !editedTranscript) {
      setEditedTranscript(newText);
    }
    setTranscript('');
    setStep('review');
  };

  const normalizeJson = (value: unknown) => JSON.parse(JSON.stringify(value ?? null));

  const saveAssessment = async (
    assessmentToSave = assessment,
    transcriptToSave = editedTranscript,
    options?: { silent?: boolean; painMapOverride?: Record<string, number> | null }
  ) => {
    if (!assessmentToSave || !user || isSaving) return { saved: false, noteWarning: null };

    setIsSaving(true);
    try {
      const origem = mode === 'written' ? 'escrita' : 'voice_assessment';
      const effectivePainMap = options?.painMapOverride ?? painMap ?? extractedPainMap ?? null;
      // Ao editar uma avaliação existente, não há painMap/myidContext na tela:
      // sem o merge, abrir "Editar" apagava o mapa de dor salvo.
      const prevMeta = ((assessmentToSave as any)?._meta || {}) as Record<string, any>;
      // Reprocessar com IA devolve um resultado sem _meta: a origem do registro aberto não pode se perder, senão
      // um relato que o paciente fez no portal viraria uma avaliação do profissional.
      const metaDoRegistro = ((initialRecord?.resultado as any)?._meta || {}) as Record<string, any>;
      const origemEModo = origemEModoDaAvaliacao(prevMeta, metaDoRegistro, origem, mode);
      const resultadoComOrigem = {
        ...normalizeJson(assessmentToSave),
        _meta: {
          // O restante do _meta do registro aberto (respostas e tipo do relato do portal, por exemplo) também fica.
          ...metaDoRegistro,
          ...prevMeta,
          origem: origemEModo.origem,
          mode: origemEModo.mode,
          savedAt: new Date().toISOString(),
          mapa_dor: effectivePainMap ?? prevMeta.mapa_dor ?? metaDoRegistro.mapa_dor ?? null,
          myid_contexto: myidContext || prevMeta.myid_contexto || metaDoRegistro.myid_contexto || null,
          ...(reavaliacaoRef.current ? { reavaliacao: reavaliacaoRef.current } : {}),
        },
        // O plano foi gerado já com as condutas — nasce sincronizado com elas.
        ...(condutas.trim() ? {
          _secoes: {
            ...((assessmentToSave as any)?._secoes || {}),
            condutas_profissional: condutas.trim(),
            condutas_em: (assessmentToSave as any)?._secoes?.condutas_em || new Date().toISOString(),
            plano_sincronizado_em: (assessmentToSave as any)?._secoes?.plano_sincronizado_em || new Date().toISOString(),
          },
        } : {}),
      };
      const payload: any = {
        terapeuta_id: user.id,
        paciente_id: pacienteId || null,
        paciente_nome: patientName || null,
        servico: serviceType,
        transcricao: transcriptToSave || 'Avaliação por áudio',
        resultado: resultadoComOrigem,
        classificacao_severidade: assessmentToSave.classificacao_severidade || null,
        queixa_principal: assessmentToSave.queixa_principal || null,
      };
      if (perfilEfetivo) payload.perfil_profissional = perfilEfetivo;

      let avaliacaoId = savedAssessmentIdRef.current;

      if (avaliacaoId) {
        const { error: updError } = await supabase
          .from('avaliacoes_voz')
          .update(payload)
          .eq('id', avaliacaoId);
        if (updError) throw updError;
      } else {
        const { data: inserted, error: saveError } = await supabase
          .from('avaliacoes_voz')
          .insert(payload)
          .select('id')
          .single();
        if (saveError) throw saveError;
        avaliacaoId = inserted?.id ?? null;
        savedAssessmentIdRef.current = avaliacaoId;
      }
      ultimoSalvoRef.current = JSON.stringify([assessmentToSave, transcriptToSave]);

      const noteWarning: string | null = null;

      // NOTA: o envio para o prontuário é controlado pelo profissional via ProntuarioReviewDialog.
      // O auto-save mantém apenas o histórico (avaliacoes_voz) atualizado.

      setIsSaved(true);
      // Invalidate prontuário & evolução queries so data appears immediately
      queryClient.invalidateQueries({ queryKey: ['notas-prontuario'] });
      queryClient.invalidateQueries({ queryKey: ['avaliacoes-voz'] });
      queryClient.invalidateQueries({ queryKey: ['prontuario'] });
      queryClient.invalidateQueries({ queryKey: ['evolucao'] });
      // Invalida a query da avaliação mais recente → AvaliacaoVozAtual recarrega
      // e transiciona para AvaliacaoSecoesEditaveis em vez de ficar preso na
      // visualização interna do VoiceAssessment (voz e escrita ficam idênticos).
      if (pacienteId) {
        queryClient.invalidateQueries({ queryKey: ['avaliacao-voz-latest', pacienteId] });
        queryClient.invalidateQueries({ queryKey: ['timeline_completa', pacienteId] });
        queryClient.invalidateQueries({ queryKey: ['paciente-insights-aval', pacienteId] });
        queryClient.invalidateQueries({ queryKey: ['alerta-relato-paciente', pacienteId] });
        invalidarFontesClinicas(queryClient, pacienteId);
        queryClient.invalidateQueries({ queryKey: ['research-data'] });
      }
      onAssessmentComplete?.(assessmentToSave);

      if (!options?.silent) {
        toast({
          title: '💾 Avaliação salva no histórico',
          description: pacienteId
            ? 'Use "Revisar e enviar ao prontuário" para escolher o que vai para o paciente.'
            : 'Salva no histórico com sucesso.',
        });
      }

      await clearDraft(draftKey);

      return { saved: true, noteWarning };
    } catch (err: any) {
      if (!options?.silent) {
        toast({ title: 'Erro ao salvar', description: err.message, variant: 'destructive' });
      }
      return { saved: false, noteWarning: null };
    } finally {
      setIsSaving(false);
    }
  };

  const uploadAudioToStorage = async (blob: Blob, mimeOverride?: string): Promise<string> => {
    if (!user) throw new Error('Usuário não autenticado');
    const mime = mimeOverride || audioMimeType;
    const ext = mime.includes('webm') ? 'webm' : mime.includes('mp4') ? 'm4a' : 'ogg';
    const path = `${user.id}/${Date.now()}.${ext}`;
    const { error: upError } = await supabase.storage
      .from('audio-temp')
      .upload(path, blob, { contentType: mime, upsert: false });
    if (upError) throw new Error(`Falha no upload do áudio: ${upError.message}`);
    const { data: signedData, error: signError } = await supabase.storage
      .from('audio-temp')
      .createSignedUrl(path, 3600); // 1 hora
    if (signError || !signedData?.signedUrl) {
      // tenta limpar o upload falho
      await supabase.storage.from('audio-temp').remove([path]);
      throw new Error(`Falha ao gerar link do áudio: ${signError?.message || 'unknown'}`);
    }
    uploadedAudioPathRef.current = path;
    return signedData.signedUrl;
  };

  const processAssessment = async () => {
    let processouOk = false;
    const text = editedTranscript.trim();
    if (!audioBase64 && text.length < 20) {
      toast({ title: 'Conteúdo insuficiente', description: 'Adicione mais conteúdo ou grave áudio.', variant: 'destructive' });
      return;
    }

    setIsProcessing(true);
    setIsSaved(false);

    try {
      const body: any = { serviceType, patientName, patientAge, patientSex, perfilProfissional };
      if (condutas.trim()) body.condutasProfissional = condutas.trim();
      reavaliacaoRef.current = avaliacaoAnterior
        ? { modo: modoReavaliacao, anterior_id: avaliacaoAnterior.id, anterior_em: avaliacaoAnterior.created_at }
        : null;
      if (avaliacaoAnterior && modoReavaliacao === 'atualizar') {
        body.avaliacaoAnterior = {
          data: avaliacaoAnterior.created_at,
          profissao: rotuloPerfil(perfilEfetivo) || null,
          resumo: resumoDaAvaliacaoAnterior(avaliacaoAnterior),
        };
      }

      // Injeta contexto do paciente: últimas 3 avaliações + MyID score
      if (pacienteId) {
        try {
          const [histRes, myidRes] = await Promise.all([
            supabase
              .from('avaliacoes_voz')
              .select('created_at, queixa_principal, classificacao_severidade, resultado')
              .eq('paciente_id', pacienteId)
              .or(FILTRO_SO_PROFISSIONAL)
              .order('created_at', { ascending: false })
              .limit(3),
            supabase
              .from('avaliacoes_identidade')
              .select('myid_score')
              .eq('paciente_id', pacienteId)
              .order('created_at', { ascending: false })
              .limit(1)
              .maybeSingle(),
          ]);
          const historico = histRes.data ?? [];
          const myidScore = myidRes.data?.myid_score;
          if (historico.length > 0 || myidScore != null) {
            const linhas: string[] = ['HISTÓRICO DO PACIENTE (use para comparação e evolução):'];
            if (myidScore != null) linhas.push(`• MyID Score atual: ${myidScore}/100`);
            historico.forEach((av: any, i: number) => {
              const data = new Date(av.created_at).toLocaleDateString('pt-BR');
              const eva = av.resultado?.dor?.intensidade_eva ?? av.resultado?.dor?.intensidade ?? '';
              linhas.push(`• Sessão ${i + 1} (${data}): ${av.queixa_principal || '—'}, Severidade: ${av.classificacao_severidade || '—'}${eva ? `, EVA: ${eva}` : ''}`);
            });
            body.patientContext = linhas.join('\n');
          }
        } catch { /* contexto histórico é melhor-esforço */ }
      }

      // O áudio precisa chegar ao Gemini em WAV: o navegador grava webm/opus (e o
      // iPhone mp4/AAC), que o Gemini REJEITA (400). Caminho preferido: o WAV
      // capturado direto do microfone durante a gravação (pcmWavRef) — não passa
      // pelo decodeAudioData, que falha em webm/opus longo. Fallback: converter o
      // blob gravado (upload de arquivo / rascunho restaurado). Se NADA der WAV,
      // NÃO enviamos opus (falha garantida) — avisamos e paramos.
      // "Usar só o texto": zera as fontes de áudio para nada ser enviado.
      let envBase64 = ignorarAudio ? null : audioBase64;
      let envBlob = ignorarAudio ? null : audioBlob;
      let envMime = audioMimeType;
      let converteu = false;
      // Gravação/arquivo LONGO: o WAV 16kHz fica enorme (~2 MB/min → 24 min ≈
      // 47 MB) e estourava a memória do servidor (erro 546) e o limite do Whisper
      // (25 MB). Como o Groq/Whisper aceita o formato NATIVO comprimido (webm no
      // Android, mp4/AAC no iOS), para áudio longo enviamos o ORIGINAL comprimido
      // (~10x menor) e NÃO convertemos para WAV. Considera longo por TEMPO
      // (>10 min gravados) OU por TAMANHO do arquivo comprimido (>8 MB) — este
      // último cobre o "Enviar áudio" (upload), onde recordingTime é 0.
      const audioLongo = !!audioBlob && (recordingTime > 600 || audioBlob.size > 8 * 1024 * 1024);
      if (!ignorarAudio && audioLongo) {
        console.info(`[voice] áudio longo (${Math.round(recordingTime / 60)} min) — enviando original comprimido (${audioMimeType}) para o Groq, sem converter p/ WAV.`);
      } else if (!ignorarAudio && pcmWavRef.current && pcmWavRef.current.size > 44) {
        const wav = pcmWavRef.current;
        envBlob = wav;
        envMime = 'audio/wav';
        envBase64 = await blobParaBase64(wav);
        converteu = true;
      } else if (!ignorarAudio && audioBlob) {
        try {
          const wav = await audioParaWav(audioBlob);
          envBlob = wav;
          envMime = 'audio/wav';
          envBase64 = await blobParaBase64(wav);
          converteu = true;
        } catch (e) {
          console.warn('[voice] conversão p/ WAV falhou', e);
        }
      }

      // Se não conseguimos WAV, ANTES descartávamos o áudio (o Gemini recusa
      // webm/opus). Agora o servidor transcreve com o Groq/Whisper, que aceita o
      // formato NATIVO do aparelho (webm no Android, mp4/AAC no iOS). Então, se a
      // conversão falhar, enviamos o áudio ORIGINAL — envBase64/envBlob/envMime já
      // apontam para ele (audioBase64/audioBlob/audioMimeType). Nada a descartar.
      if (!ignorarAudio && audioBlob && !converteu) {
        console.info('[voice] WAV indisponível — enviando áudio original para transcrição no servidor (Groq).');
      }

      // Áudio longo (>90s gravado OU >3.5MB base64) → signedUrl para evitar timeout
      const isLongAudio = recordingTime > 90;
      const mins = Math.round(recordingTime / 60);
      if (envBase64 && (isLongAudio || envBase64.length > 3.5 * 1024 * 1024)) {
        if (!envBlob) {
          toast({
            title: 'Áudio não disponível',
            description: 'O áudio é muito longo para envio direto e não pode ser recuperado deste rascunho. Grave novamente.',
            variant: 'destructive',
          });
          setIsProcessing(false);
          return;
        }
        toast({
          title: isLongAudio ? 'Enviando áudio longo...' : 'Enviando áudio...',
          description: isLongAudio
            ? `Áudio de ${mins} min sendo carregado. Aguarde ${mins >= 7 ? '3-5 min' : mins >= 4 ? '2-3 min' : '1-2 min'} enquanto a IA transcreve e analisa.`
            : 'O áudio está sendo carregado para processamento.',
        });
        // Reaproveita o upload em segundo plano só se NÃO convertemos (o pré-upload
        // é do mp4 original). Se convertemos, sobe o WAV.
        const pre = preUploadRef.current;
        const preValido = !converteu && pre && (Date.now() - pre.ts) < 50 * 60 * 1000;
        const signedUrl = preValido ? pre!.url : await uploadAudioToStorage(envBlob, envMime);
        body.signedUrl = signedUrl;
        body.audioMimeType = envMime;
      } else if (envBase64) {
        body.audioBase64 = envBase64;
        body.audioMimeType = envMime;
      }

      if (text.length >= 20) {
        body.transcript = contextPrefix ? `${contextPrefix}\n\n${text}` : text;
      } else if (contextPrefix) {
        body.transcript = contextPrefix;
      }

      // Create a job row BEFORE calling the edge function.  The function will
      // save its result there, so if the browser tab closes mid-processing the
      // result survives and the user sees it on the next app open.
      if (user && pacienteId && !appendMode) {
        try {
          const { data: jobData } = await supabase
            .from('voice_assessment_jobs' as any)
            .insert({
              terapeuta_id: user.id,
              paciente_id: pacienteId,
              audio_path: uploadedAudioPathRef.current,
              audio_mime_type: audioMimeType,
              input_params: {
                serviceType, patientName, patientAge, patientSex,
                perfilProfissional,
                ...(body.patientContext ? { patientContext: body.patientContext } : {}),
                ...(text.length >= 20 ? { transcript: text } : {}),
                ...(body.condutasProfissional ? { condutasProfissional: body.condutasProfissional } : {}),
              },
              status: 'pending',
            })
            .select('id')
            .single();
          if (jobData?.id) {
            body.jobId = jobData.id;
            activeJobIdRef.current = jobData.id;
          }
        } catch {
          // Job row creation is best-effort — processing continues without it.
        }
      }

      const { data, error } = await supabase.functions.invoke('voice-assessment', { body });
      if (error) {
        // supabase-js wraps non-2xx as FunctionsHttpError — try to read the JSON body for the real message
        let serverMessage = error.message;
        let transcricaoRecuperada = '';
        try {
          const ctx = (error as any).context;
          if (ctx && typeof ctx.json === 'function') {
            const errBody = await ctx.json();
            if (errBody?.error) serverMessage = errBody.error;
            // O servidor já transcreveu o áudio (Groq/Whisper) antes de falhar na
            // análise (ex.: limite da IA). Ele devolve a transcrição para não
            // perdermos a gravação — o usuário só reenvia o texto (bem mais leve).
            if (typeof errBody?.transcricao === 'string') transcricaoRecuperada = errBody.transcricao.trim();
          }
        } catch { /* ignore */ }
        // Se a resposta foi cortada no caminho (ex.: 504 do gateway), o servidor
        // já gravou a transcrição no job assim que o Whisper terminou.
        if (!transcricaoRecuperada && body.jobId) {
          const { data: jobRow } = await supabase
            .from('voice_assessment_jobs' as any)
            .select('transcricao')
            .eq('id', body.jobId)
            .maybeSingle();
          const salva = (jobRow as { transcricao?: string | null } | null)?.transcricao;
          if (typeof salva === 'string') transcricaoRecuperada = salva.trim();
        }
        const e = new Error(serverMessage) as Error & { transcricaoRecuperada?: string };
        if (transcricaoRecuperada.length > 0) e.transcricaoRecuperada = transcricaoRecuperada;
        throw e;
      }
      if (data?.error) throw new Error(data.error);

      const generatedAssessment = data.assessment;
      const generatedTranscript = data.transcricao && text.length < 20 ? data.transcricao : text;
      const aiAvatarEvents: Array<{
        regiao_id: string; sistema: string; tipo_diagnostico: string;
        tipo_achado: string; severidade: number; estrutura?: string;
      }> = Array.isArray(data.avatar_events) ? data.avatar_events : [];

      setAssessment(generatedAssessment);
      setEditedTranscript(generatedTranscript);

      // Extrai mapa de dor (regiões + estruturas) a partir da transcrição — SEMPRE roda,
      // usando o catálogo padrão do Body3DAvatar quando o chamador não fornece um.
      let autoPainMap: Record<string, number> | null = null;
      let painFindings: Array<{ region_id: string; intensity: number; structures: string[] }> = [];
      const activeCatalog = painRegionsCatalog?.regions?.length ? painRegionsCatalog : DEFAULT_PAIN_CATALOG;
      if (generatedTranscript) {
        try {
          const { data: painData, error: painErr } = await supabase.functions.invoke('extract-pain-from-voice', {
            body: {
              transcript: generatedTranscript,
              regions: activeCatalog.regions,
              catalog: activeCatalog.catalog,
            },
          });
          if (painErr || painData?.error) {
            throw new Error(painData?.error || painErr?.message || 'Falha na extração de dor');
          }
          if (painData?.findings?.length) {
            const map: Record<string, number> = {};
            painData.findings.forEach((f: any) => { map[f.region_id] = f.intensity; });
            autoPainMap = map;
            painFindings = painData.findings;
            setExtractedPainMap(map);
            // Espera o chamador gravar as regiões: logo abaixo o auto-avatar lê o que já está gravado para não repetir a mesma região.
            if (onPainExtracted) await onPainExtracted(painData.findings);
            toast({
              title: '🎯 Avatar atualizado pela IA',
              description: `${painData.findings.length} região(ões) marcada(s) automaticamente.`,
            });
          } else {
            toast({
              title: 'Nenhuma região de dor identificada',
              description: 'A IA não encontrou menção a região anatômica específica neste relato.',
            });
          }
        } catch (e) {
          console.warn('[VoiceAssessment] pain extraction failed', e);
          toast({
            title: 'Mapa de dor não atualizado',
            description: e instanceof Error ? e.message : 'Falha ao extrair regiões de dor da transcrição.',
            variant: 'destructive',
          });
        }
      }

      // Auto-população do avatar clínico (eventos_clinicos_anatomicos) — combina:
      // 1) regiões de dor já extraídas pela IA acima (mais precisas, vocabulário livre)
      // 2) palavras-chave clínicas/sistêmicas encontradas no texto da avaliação
      if (pacienteId && user) {
        await (async () => {
        try {
          const LENTE_TO_TIPO: Record<string, string> = {
            'Fisioterapia': 'diagnostico_fisioterapia',
            'Neurociência da Dor': 'diagnostico_fisioterapia',
            'Reabilitação Esportiva': 'diagnostico_fisioterapia',
            'Osteopatia': 'diagnostico_fisioterapia',
            'Quiropraxia': 'diagnostico_fisioterapia',
            'Posturologia': 'diagnostico_fisioterapia',
            'Integrada': 'achado_clinico',
          };
          const textoBase = [
            generatedTranscript,                                           // raw speech — catches terms AI may omit from SOAP
            generatedAssessment.queixa_principal || '',
            generatedAssessment.mecanismo_lesao || '',
            generatedAssessment.tempo_evolucao || '',
            generatedAssessment.dor?.localizacao || '',
            generatedAssessment.dor?.tipo || '',
            ...(generatedAssessment.hipoteses_diagnosticas || []).map((h: any) => h.diagnostico || ''),
            ...(generatedAssessment.red_flags || []),
            generatedAssessment.resumo_clinico || '',
            generatedAssessment.soap?.subjetivo || '',
            generatedAssessment.soap?.objetivo || '',
            generatedAssessment.soap?.avaliacao || '',
          ].join(' ');
          const regioesPorPalavraChave = encontrarSintomasEmTexto(textoBase);
          // Quando o chamador fornece onPainExtracted, ele já persiste as regiões de dor
          // extraídas pela IA (ex.: ResumoConsultaPresencial.tsx) — evita duplicar o mesmo achado.
          const regioesPorDor = onPainExtracted ? [] : painFindings.map(f => ({
            regiao_id: f.region_id,
            sistema: 'musculoesqueletico' as const,
            termo: f.structures?.join(', ') || 'dor relatada',
            tipo_diagnostico: undefined as string | undefined,
            severidade_override: undefined as number | undefined,
            estrutura_override: undefined as string | undefined,
          }));
          // Eventos diretos do AI (avatar_events) — mais precisos que keyword matching
          const regioesPorAI = aiAvatarEvents
            .filter(ev => !painFindings.some(f => f.region_id === ev.regiao_id)) // não duplicar com extract-pain
            .map(ev => ({
              regiao_id: ev.regiao_id,
              sistema: ev.sistema as import('@/hooks/useEventosAnatomicos').SistemaCorporal,
              termo: ev.tipo_achado,
              tipo_diagnostico: ev.tipo_diagnostico,
              severidade_override: ev.severidade,
              estrutura_override: ev.estrutura,
            }));
          // Keyword path fills gaps not covered by AI events
          const regioesPorPalavraChaveFiltered = regioesPorPalavraChave
            .filter(kw => !aiAvatarEvents.some(ev => ev.regiao_id === kw.regiao_id))
            .map(kw => ({
              ...kw,
              tipo_diagnostico: kw.tipo_diagnostico as string | undefined,
              severidade_override: undefined as number | undefined,
              estrutura_override: undefined as string | undefined,
            }));
          const regioesSemDuplicataLocal = [...regioesPorDor, ...regioesPorAI, ...regioesPorPalavraChaveFiltered];
          if (regioesSemDuplicataLocal.length === 0) return;

          // Filtra regiões que já têm achado ATIVO no Avatar Clínico (de uma avaliação
          // anterior) — evita duplicar quando o paciente faz uma nova avaliação relatando
          // a mesma dor que já está registrada.
          const jaAtivas = await regioesAtivasNoAvatar(pacienteId);
          const vistas = new Set<string>();
          const regioes = regioesSemDuplicataLocal.filter(r => {
            const k = `${r.sistema}|${r.regiao_id}`;
            if (vistas.has(k) || jaAtivas.has(r.regiao_id)) return false;
            vistas.add(k);
            return true;
          });
          if (regioes.length === 0) return;

          const hipPrincipal = generatedAssessment.hipoteses_diagnosticas?.[0];
          const tipoDiag = LENTE_TO_TIPO[hipPrincipal?.lente_clinica || ''] || 'achado_clinico';
          const severidadeBase = Math.min(5, Math.max(1, Math.round((generatedAssessment.dor?.intensidade_eva || 5) / 2)));
          const hoje = new Date().toISOString().split('T')[0];

          // Garante que tipo_achado e notas estejam em PT-BR:
          // queixa_principal vem da IA (deve ser PT-BR pelo prompt) — hipotese como fallback
          const tipoAchadoPtBr = (generatedAssessment.queixa_principal as string | undefined)?.trim()
            || (hipPrincipal?.diagnostico as string | undefined)?.trim()
            || 'Avaliação por voz — IA';

          const eventos = regioes
            .map(r => {
              const achadoDor = painFindings.find(f => f.region_id === r.regiao_id);
              const severidade = r.severidade_override || (achadoDor ? Math.min(5, Math.max(1, Math.round(achadoDor.intensity / 2))) : severidadeBase);
              const estruturaField = r.estrutura_override || (achadoDor?.structures?.join(', ') || null);
              // A IA NÃO confirma achado sozinha: tudo entra como PENDENTE de
              // revisão (tipo_diagnostico 'relato_paciente') e aparece na área
              // "Revisão" do Avatar Clínico. Só vira histórico do avatar quando o
              // profissional confirma. A classificação sugerida pela IA fica em
              // metadata para referência ao confirmar.
              const sugestaoTipo = r.tipo_diagnostico || tipoDiag;
              return {
                paciente_id: pacienteId,
                terapeuta_id: user.id,
                regiao_id: r.regiao_id,
                sistema: r.sistema,
                // AI events carry specific clinical descriptions; generic path uses the assessment queixa
                tipo_achado: r.tipo_diagnostico ? r.termo : tipoAchadoPtBr,
                tipo_diagnostico: 'relato_paciente',
                severidade,
                status: 'ativo',
                origem: 'voz_ia',
                data_inicio: hoje,
                notas_clinicas: generatedAssessment.resumo_clinico || null,
                visivel_paciente: false,
                estrutura: estruturaField,
                metadata: { hipoteses: generatedAssessment.hipoteses_diagnosticas?.slice(0, 3) || [], avaliacao_origem: 'voz_ia', termo: r.termo, sugestao_tipo: sugestaoTipo, sugestao_severidade: severidade },
              };
            });

          const { error: insErr } = await supabase
            .from('eventos_clinicos_anatomicos' as any)
            .insert(eventos);
          if (insErr) throw insErr;

          queryClient.invalidateQueries({ queryKey: ['eventos-anatomicos', pacienteId] });
          queryClient.invalidateQueries({ queryKey: ['eventos-anatomicos-count', pacienteId] });
          queryClient.invalidateQueries({ queryKey: ['timeline_completa', pacienteId] });
          queryClient.invalidateQueries({ queryKey: ['paciente-insights-avatar', pacienteId] });
          toast({
            title: '🧍 Achados enviados para revisão',
            description: `${eventos.length} achado(s) detectado(s) — confirme no Avatar Clínico para entrar no histórico.`,
          });
        } catch (e) {
          console.warn('[VoiceAssessment] auto-avatar save failed:', e);
          toast({
            title: 'Avatar clínico não atualizado',
            description: e instanceof Error ? e.message : 'Falha ao registrar os achados desta avaliação no avatar.',
            variant: 'destructive',
          });
        }
        })();
      }

      const saveResult = await saveAssessment(generatedAssessment, generatedTranscript, {
        silent: true,
        painMapOverride: painMap ?? autoPainMap ?? null,
      });

      if (saveResult.saved) {
        processouOk = true;
        // O job já virou avaliação salva: sem isto o banner "concluída em segundo
        // plano" reaparecia por 2h e o "Salvar" dele duplicava a avaliação.
        const jobId = activeJobIdRef.current;
        if (jobId) {
          activeJobIdRef.current = null;
          void supabase.from('voice_assessment_jobs' as any).delete().eq('id', jobId).then(() => {}, () => { /* best-effort */ });
        }
      }
      setStep('result');
      toast({
        title: saveResult.saved ? '✅ Avaliação gerada e salva!' : '✅ Avaliação gerada!',
        description: saveResult.saved
          ? 'Salva automaticamente. Edite à vontade — as alterações são salvas sozinhas.'
          : 'Não consegui salvar automaticamente; use o botão para tentar novamente.',
      });
    } catch (err: any) {
      console.error('[VoiceAssessment] processAssessment error:', err);
      const transcricaoRecuperada: string = err?.transcricaoRecuperada || '';
      if (transcricaoRecuperada.length >= 20) {
        // A gravação JÁ foi transcrita no servidor — não faça o profissional
        // regravar 6+ minutos por causa de um limite momentâneo da IA. Mostra a
        // transcrição para revisão e troca o áudio por texto: reenviar "Gerar
        // Avaliação" agora manda só o texto (não re-transcreve, análise bem mais leve).
        setEditedTranscript((prev) => (prev && prev.trim().length >= 20 ? prev : transcricaoRecuperada));
        setAudioBase64(null);
        setAudioBlob(null);
        pcmWavRef.current = null;
        setStep('review');
        toast({
          title: 'Transcrição preservada — é só gerar de novo',
          description: `${err?.message || 'A IA está ocupada no momento.'} Sua transcrição está pronta abaixo; toque em "Gerar Avaliação" novamente em alguns instantes (agora envia só o texto).`,
        });
      } else {
        toast({
          title: 'Erro ao processar',
          description: err?.message || 'Falha desconhecida. Tente novamente em instantes.',
          variant: 'destructive',
        });
      }
    } finally {
      setIsProcessing(false);
      // Remove o áudio só no sucesso: em erro (timeout/546 em gravação longa) ele
      // é o que permite "Recuperar avaliação" depois.
      const orphanPath = uploadedAudioPathRef.current;
      if (orphanPath && processouOk) {
        uploadedAudioPathRef.current = null;
        void supabase.storage.from('audio-temp').remove([orphanPath]).catch(() => { /* noop */ });
      }
    }
  };

  const toggleSection = (key: string) => {
    setExpandedSections(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const removeSection = (key: string) => {
    if (!confirm('Excluir esta seção da avaliação? Você pode reprocessar com a IA depois para regenerá-la.')) return;
    setHiddenSections(prev => ({ ...prev, [key]: true }));
    if (assessment) {
      const updated = { ...assessment };
      const fieldMap: Record<string, string | string[]> = {
        soap: 'soap',
        resumo: 'resumo_clinico',
        dor: 'dor',
        funcionalidade: 'funcionalidade',
        psicossocial: 'fatores_psicossociais',
        redflags: 'red_flags',
        multi: 'raciocinio_multidisciplinar',
        hipoteses: 'hipoteses_diagnosticas',
        cif: 'cif_codes',
        diretriz: 'diretriz_tratamento',
        plano: 'plano_tratamento',
        insights: 'insights_baseados_evidencia',
      };
      const f = fieldMap[key];
      if (f && typeof f === 'string') {
        delete updated[f];
        setAssessment(updated);
        setIsSaved(false);
      }
    }
  };

  const copyAssessment = () => {
    if (!assessment) return;
    const text = `AVALIAÇÃO CLÍNICA POR VOZ — ${SERVICE_LABELS[serviceType]}
Paciente: ${patientName || 'N/I'}

${assessment.resumo_clinico}

Queixa Principal: ${assessment.queixa_principal || 'N/I'}
Classificação: ${assessment.classificacao_severidade || 'N/I'}

DOR:
- Local: ${assessment.dor?.localizacao || 'N/I'}
- EVA: ${assessment.dor?.intensidade_eva || 'N/I'}/10
- Tipo: ${assessment.dor?.tipo || 'N/I'}

HIPÓTESES:
${assessment.hipoteses_diagnosticas?.map((h: any) => `- ${h.diagnostico} (${h.probabilidade}) — ${h.evidencia}`).join('\n') || 'Sem hipóteses registradas.'}

INSIGHTS BASEADOS EM EVIDÊNCIAS:
${assessment.insights_baseados_evidencia?.map((i: any) => `- ${i.insight} (${i.referencia})`).join('\n') || 'Sem insights registrados.'}
`;
    navigator.clipboard.writeText(text);
    toast({ title: 'Copiado!' });
  };

  const resetAll = () => {
    setTranscript('');
    setCondutas('');
    setEditedTranscript('');
    setAudioBase64(null);
    setAudioBlob(null);
    pcmWavRef.current = null;
    setAssessment(null);
    setIsSaved(false);
    setRecordingTime(0);
    setEditingField(null);
    setStep('record');
    savedAssessmentIdRef.current = null;
    savedNoteIdRef.current = null;
    void clearDraft(draftKey);
  };

  // Full JSON editor — edits EVERY field of the assessment in a single place
  const openFullEditor = () => {
    if (!assessment) return;
    setFullEditorJson(JSON.stringify(assessment, null, 2));
    setFullEditorError(null);
    setShowFullEditor(true);
  };

  const saveFullEditor = () => {
    try {
      const parsed = JSON.parse(fullEditorJson);
      setAssessment(parsed);
      setIsSaved(false);
      setShowFullEditor(false);
      setFullEditorError(null);
      toast({ title: '✏️ Avaliação atualizada', description: 'Lembre-se de salvar no prontuário.' });
    } catch (e: any) {
      setFullEditorError(e?.message || 'JSON inválido');
    }
  };

  // ── Cria uma Diretriz Oficial a partir da diretriz_tratamento gerada pela IA ──
  // intent: 'aprovar' = salva ativa + nota no prontuário | 'personalizar' = abre editor para refinar
  const criarDiretrizDaVoz = async (intent: 'aprovar' | 'personalizar' = 'aprovar') => {
    if (!user || !assessment?.diretriz_tratamento || !pacienteId) {
      toast({
        title: 'Não foi possível criar a diretriz',
        description: !pacienteId
          ? 'Esta avaliação não está vinculada a um paciente.'
          : 'A IA não gerou uma diretriz nesta análise.',
        variant: 'destructive',
      });
      return;
    }
    // Chancela: ativar a diretriz de tratamento (status ativo) é ato do
    // Fisioterapeuta (ou clínica que o tenha). "Personalizar" só cria rascunho.
    if (intent === 'aprovar' && !chancelaFisio.pode) {
      toast({ title: 'Chancela restrita', description: chancelaFisio.motivo, variant: 'destructive' });
      return;
    }

    setCreatingDiretriz(true);
    try {
      const diretriz = assessment.diretriz_tratamento;
      const queixa = assessment.queixa_principal || 'Avaliação por voz';
      const classif = assessment.classificacao_severidade || 'N/I';
      const origemDiretriz = mode === 'written' ? 'ia_escrita' : 'ia_voz';

      const diretrizSnapshot = createDiretrizSnapshotFromVoz(diretriz, { origem: origemDiretriz });
      if (!diretrizSnapshot) throw new Error('Diretriz indisponível nesta avaliação.');

      const objetivoGeral = `Plano clínico em 3 fases para "${queixa}" — gerado a partir de avaliação por ${mode === 'written' ? 'texto' : 'voz'} (${classif}).`;

      // 1) Cria o registro principal de protocolo
      const { data: prot, error: protErr } = await (supabase as any)
        .from('protocolos')
        .insert({
          terapeuta_id: user.id,
          paciente_id: pacienteId,
          titulo: `Diretriz — ${queixa}`,
          descricao: assessment.resumo_clinico || null,
          objetivo_geral: objetivoGeral,
          duracao_total: '12 semanas',
          frequencia: diretriz.frequencia_sugerida || '2-3x por semana',
          status: intent === 'personalizar' ? 'rascunho' : 'ativo',
          origem: origemDiretriz,
          scores_avaliacao: {
            origem: origemDiretriz,
            classificacao: classif,
            queixa_principal: queixa,
            prognostico: diretriz.prognostico || null,
            criterios_alta: diretriz.criterios_alta || [],
            diretriz_snapshot: diretrizSnapshot,
          },
        })
        .select('id')
        .single();

      if (protErr) throw protErr;
      const protocoloId = prot.id;

      // 2) Cria as 3 fases
      const fasesPayload = diretrizSnapshot.fases.map((fase) => ({
        protocolo_id: protocoloId,
        numero_fase: fase.numero,
        titulo: fase.titulo,
        semanas_inicio: fase.semanas_inicio,
        semanas_fim: fase.semanas_fim,
        objetivos: [fase.objetivo, ...fase.demandasAlvo, ...(fase.criteriosProgressao || [])].filter(Boolean),
        sessoes_por_semana: 2,
      }));

      const { error: fasesErr } = await (supabase as any)
        .from('protocolo_fases')
        .insert(fasesPayload);
      if (fasesErr) throw fasesErr;

      // 3) Cruza referência: ao invés de criar nota duplicada `conduta_diretriz`,
      //    atualiza a nota original `avaliacao_voz` com o protocolo_id criado.
      try {
        const { data: notaVoz } = await (supabase as any)
          .from('notas_prontuario')
          .select('id, dados_extras')
          .eq('paciente_id', pacienteId)
          .eq('terapeuta_id', user.id)
          .eq('tipo', 'avaliacao_voz')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (notaVoz?.id) {
          await (supabase as any)
            .from('notas_prontuario')
            .update({
              dados_extras: {
                ...(notaVoz.dados_extras || {}),
                diretriz_protocolo_id: protocoloId,
                diretriz_origem: origemDiretriz,
                diretriz_classificacao: classif,
              },
            })
            .eq('id', notaVoz.id);
        }
      } catch (e) {
        console.warn('[criarDiretrizDaVoz] cross-ref update falhou (não bloqueante):', e);
      }

      setDiretrizCreatedId(protocoloId);
      queryClient.invalidateQueries({ queryKey: ['protocolos-paciente'] });
      queryClient.invalidateQueries({ queryKey: ['notas-prontuario'] });
      queryClient.invalidateQueries({ queryKey: ['evolucao-paciente'] });

      if (intent === 'personalizar') {
        toast({
          title: '✏️ Rascunho criado — vamos personalizar',
          description: 'Abrindo a aba Diretrizes para você ajustar fases, exercícios e técnicas.',
        });
        navigate(`/pacientes/${pacienteId}?tab=diretrizes&protocolo=${protocoloId}`);
      } else {
        toast({
          title: '✅ Diretriz aprovada e enviada ao prontuário',
          description: 'Diretriz oficial registrada e visível na aba Diretrizes do paciente.',
        });
      }
    } catch (err: any) {
      console.error('Erro ao criar diretriz a partir da voz:', err);
      toast({
        title: 'Erro ao criar diretriz',
        description: err?.message || 'Tente novamente.',
        variant: 'destructive',
      });
    } finally {
      setCreatingDiretriz(false);
    }
  };

  // Inline edit helpers for AI fields
  const startEditField = (field: string, currentValue: string) => {
    setEditingField(field);
    setEditFieldValue(currentValue);
  };

  const saveFieldEdit = (field: string) => {
    if (!assessment) return;
    const updated = { ...assessment };

    if (field === 'resumo_clinico') {
      updated.resumo_clinico = editFieldValue;
    } else if (field === 'dor_localizacao') {
      updated.dor = { ...updated.dor, localizacao: editFieldValue };
    } else if (field === 'dor_eva') {
      updated.dor = { ...updated.dor, intensidade_eva: editFieldValue };
    } else if (field === 'dor_tipo') {
      updated.dor = { ...updated.dor, tipo: editFieldValue };
    } else if (field === 'funcionalidade_impacto') {
      updated.funcionalidade = { ...updated.funcionalidade, nivel_impacto: editFieldValue };
    } else if (field === 'funcionalidade_limitacoes') {
      updated.funcionalidade = { ...updated.funcionalidade, limitacoes_avds: editFieldValue.split('\n').filter(Boolean) };
    } else if (field === 'red_flags') {
      updated.red_flags = editFieldValue.split('\n').filter(Boolean);
    } else if (field === 'hipoteses') {
      // Parse "diagnostico | probabilidade | evidencia" per line
      updated.hipoteses_diagnosticas = editFieldValue.split('\n').filter(Boolean).map((line: string) => {
        const parts = line.split('|').map((p: string) => p.trim());
        return { diagnostico: parts[0] || line, probabilidade: parts[1] || 'Média', evidencia: parts[2] || '' };
      });
    } else if (field === 'classificacao') {
      updated.classificacao_severidade = editFieldValue;
    } else if (field === 'queixa_principal') {
      updated.queixa_principal = editFieldValue;
    }

    setAssessment(updated);
    setIsSaved(false);
    setEditingField(null);
  };

  const renderEditable = (field: string, value: string, multiline?: boolean) => (
    <EditableInline
      field={field}
      value={value}
      multiline={multiline}
      editingField={editingField}
      editFieldValue={editFieldValue}
      setEditFieldValue={setEditFieldValue}
      onStart={startEditField}
      onSave={saveFieldEdit}
      onCancel={() => setEditingField(null)}
    />
  );

  // ‚îÄ‚îÄ Step 3: Assessment Results ‚îÄ‚îÄ
  if (step === 'result' && assessment) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <Stethoscope className="h-5 w-5 text-primary" />
            <h3 className="font-bold text-lg">Avaliação por Voz</h3>
            <Badge variant="outline" className="text-[10px] border-primary/40 text-primary gap-1">
              <Sparkles className="h-3 w-3" />Multidisciplinar IA
            </Badge>
            <Badge className={cn('text-xs', SEVERITY_COLORS[assessment.classificacao_severidade] || 'bg-muted')}>
              {assessment.classificacao_severidade}
            </Badge>
          </div>
          <div className="flex gap-2 flex-wrap">
            <Button variant="outline" size="sm" onClick={openFullEditor} className="border-primary/40 text-primary">
              <Edit3 className="h-4 w-4 mr-1" />Editor Completo
            </Button>
            <Button variant="outline" size="sm" onClick={() => setIsEditingTranscript(prev => !prev)}>
              <FileText className="h-4 w-4 mr-1" />{isEditingTranscript ? 'Fechar Texto' : 'Ver/Editar Texto'}
            </Button>
            <Button variant="outline" size="sm" onClick={copyAssessment}><Copy className="h-4 w-4 mr-1" />Copiar</Button>
            {!isSaved ? (
              <Button size="sm" onClick={() => saveAssessment()} disabled={isSaving} className="bg-primary text-primary-foreground">
                {isSaving ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Save className="h-4 w-4 mr-1" />}
                {isSaving ? 'Salvando...' : 'Salvar no Prontuário'}
              </Button>
            ) : (
              <Badge variant="outline" className="text-green-600 border-green-300 py-1.5 px-3 gap-1">
                {autoSaveStatus === 'saving' ? (
                  <><Loader2 className="h-4 w-4 animate-spin" />Salvando edição…</>
                ) : (
                  <><CheckCircle2 className="h-4 w-4" />Salvo automaticamente</>
                )}
              </Badge>
            )}
            {pacienteId && isSaved && (
              <Button size="sm" onClick={() => setShowProntuarioReview(true)} className="bg-primary text-primary-foreground">
                <FileText className="h-4 w-4 mr-1" />
                {savedNoteIdRef.current ? 'Revisar envio ao prontuário' : 'Revisar e enviar ao prontuário'}
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={resetAll}><RotateCcw className="h-4 w-4 mr-1" />Nova</Button>
          </div>
        </div>

        {/* ── Editor Completo (JSON estruturado de toda a avaliação) ── */}
        {showFullEditor && (
          <Card className="border-primary/40 ring-2 ring-primary/20">
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <Edit3 className="h-4 w-4 text-primary" />
                  <span className="font-semibold text-sm">Editor Completo da Avaliação</span>
                </div>
                <p className="text-xs text-muted-foreground">Edite qualquer campo. Mantenha o formato JSON válido.</p>
              </div>
              <Textarea
                value={fullEditorJson}
                onChange={(e) => { setFullEditorJson(e.target.value); setFullEditorError(null); }}
                className="min-h-[420px] text-xs font-mono"
                spellCheck={false}
              />
              {fullEditorError && (
                <p className="text-xs text-destructive flex items-center gap-1">
                  <AlertTriangle className="h-3 w-3" />{fullEditorError}
                </p>
              )}
              <div className="flex gap-2">
                <Button size="sm" onClick={saveFullEditor} className="bg-primary text-primary-foreground">
                  <CheckCircle2 className="h-4 w-4 mr-1" />Aplicar Alterações
                </Button>
                <Button size="sm" variant="outline" onClick={() => setShowFullEditor(false)}>Cancelar</Button>
              </div>
            </CardContent>
          </Card>
        )}

        {isEditingTranscript && (
          <Card className="border-primary/20">
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-primary" />
                  <span className="font-semibold text-sm">Transcrição / Texto Base</span>
                </div>
                <p className="text-xs text-muted-foreground">{editedTranscript.split(/\s+/).filter(Boolean).length} palavras</p>
              </div>
              <Textarea
                value={editedTranscript}
                onChange={(e) => { setEditedTranscript(e.target.value); setIsSaved(false); }}
                className="min-h-[160px] text-sm"
                placeholder="Texto da transcrição..."
              />
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => { setAudioBase64(null); setAudioBlob(null); pcmWavRef.current = null; setTranscript(''); setRecordingTime(0); setStep('record'); }}>
                  <Mic className="h-4 w-4 mr-1" />Gravar Mais Áudio
                </Button>
                <Button
                  size="sm"
                  onClick={() => { setIsSaved(false); processAssessment(); }}
                  disabled={isProcessing || editedTranscript.trim().length < 20}
                  className="bg-primary text-primary-foreground"
                >
                  {isProcessing ? <><Loader2 className="h-4 w-4 mr-1 animate-spin" />Reprocessando...</> : <><Brain className="h-4 w-4 mr-1" />Reprocessar com IA</>}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* ── SOAP — estrutura padrão de prontuário ── */}
        {assessment.soap && (
          <SectionCard icon={Layers} title="📋 SOAP — Prontuário Estruturado" sectionKey="soap" expanded={expandedSections} toggle={toggleSection} onRemove={removeSection} hidden={hiddenSections}>
            <div className="space-y-3 text-sm">
              <div>
                <span className="text-xs font-bold text-primary uppercase tracking-wide">S — Subjetivo</span>
                <p className="text-muted-foreground leading-relaxed mt-0.5">{assessment.soap.subjetivo}</p>
              </div>
              <div>
                <span className="text-xs font-bold text-primary uppercase tracking-wide">O — Objetivo</span>
                <p className="text-muted-foreground leading-relaxed mt-0.5">{assessment.soap.objetivo}</p>
              </div>
              <div>
                <span className="text-xs font-bold text-primary uppercase tracking-wide">A — Avaliação</span>
                <p className="text-muted-foreground leading-relaxed mt-0.5">{assessment.soap.avaliacao}</p>
              </div>
              <div>
                <span className="text-xs font-bold text-primary uppercase tracking-wide">P — Plano</span>
                <p className="text-muted-foreground leading-relaxed mt-0.5">{assessment.soap.plano}</p>
              </div>

              {pacienteId && (
                <div className="pt-2 mt-2 border-t border-border">
                  <Button
                    size="sm"
                    variant={soapNoteSaved ? 'outline' : 'default'}
                    disabled={savingSoapNote || soapNoteSaved}
                    onClick={async () => {
                      try {
                        setSavingSoapNote(true);
                        const filled = buildSoapFromVoice(assessment, transcript);
                        const subjetivo = assessment.soap?.subjetivo || filled.subjectivo;
                        const objetivo = assessment.soap?.objetivo || filled.objetivo;
                        const avaliacao = assessment.soap?.avaliacao || filled.avaliacao;
                        const plano = assessment.soap?.plano || filled.plano;
                        const descricao = `📝 S — SUBJETIVO\n${subjetivo}\n\n🔍 O — OBJETIVO\n${objetivo}\n\n🧠 A — AVALIAÇÃO\n${avaliacao}\n\n📋 P — PLANO\n${plano}`;
                        const titulo = `Nota SOAP — Avaliação por Voz — ${new Date().toLocaleDateString('pt-BR')}`;
                        await adicionarNotaProntuario({
                          pacienteId,
                          tipo: 'soap_note',
                          titulo,
                          descricao,
                          dadosExtras: { subjetivo, objetivo, avaliacao, plano, origem: 'avaliacao_voz' },
                        });
                        setSoapNoteSaved(true);
                        toast({ title: '✅ Nota SOAP salva no prontuário' });
                      } catch (err: any) {
                        toast({ title: 'Erro ao salvar nota SOAP', description: err?.message, variant: 'destructive' });
                      } finally {
                        setSavingSoapNote(false);
                      }
                    }}
                    className="w-full gap-1.5 h-8 text-xs"
                  >
                    {savingSoapNote ? <Loader2 className="icon-sm animate-spin" /> : <Wand2 className="icon-sm" />}
                    {soapNoteSaved ? 'Nota SOAP salva no prontuário' : 'Salvar como nota SOAP no prontuário'}
                  </Button>
                </div>
              )}
            </div>
          </SectionCard>
        )}

        {assessment.comparacao_avaliacao_anterior && (
          <ComparacaoAnteriorCard
            comparacao={assessment.comparacao_avaliacao_anterior}
            desde={assessment._meta?.reavaliacao?.anterior_em ?? reavaliacaoRef.current?.anterior_em}
          />
        )}

        <SectionCard icon={FileText} title="Resumo Clínico" sectionKey="resumo" expanded={expandedSections} toggle={toggleSection} onRemove={removeSection} hidden={hiddenSections}>
          <div className="text-sm text-muted-foreground leading-relaxed">
            {renderEditable("resumo_clinico", assessment.resumo_clinico || 'N/I', true)}
          </div>
          <div className="flex flex-wrap gap-2 mt-2">
            {assessment.queixa_principal && (
              <Badge variant="secondary" className="cursor-pointer" onClick={() => startEditField('queixa_principal', assessment.queixa_principal)}>
                QP: {editingField === 'queixa_principal' ? '' : assessment.queixa_principal}
                {editingField === 'queixa_principal' && (
                  <input value={editFieldValue} onChange={e => setEditFieldValue(e.target.value)}
                    className="ml-1 bg-transparent border-b text-xs w-32" autoFocus
                    onKeyDown={e => { if (e.key === 'Enter') saveFieldEdit('queixa_principal'); }}
                    onBlur={() => saveFieldEdit('queixa_principal')} />
                )}
              </Badge>
            )}
            {assessment.tempo_evolucao && <Badge variant="outline">⏱ {assessment.tempo_evolucao}</Badge>}
          </div>
          <div className="mt-2">
            <span className="text-xs text-muted-foreground">Classificação: </span>
            {renderEditable("classificacao", assessment.classificacao_severidade || 'N/I')}
          </div>
        </SectionCard>

        <SectionCard icon={Activity} title="Análise da Dor" sectionKey="dor" expanded={expandedSections} toggle={toggleSection} onRemove={removeSection} hidden={hiddenSections}>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div><span className="text-muted-foreground">Local:</span> <strong>{renderEditable("dor_localizacao", assessment.dor?.localizacao || 'N/I')}</strong></div>
            <div><span className="text-muted-foreground">EVA:</span> <strong className="text-lg">{renderEditable("dor_eva", String(assessment.dor?.intensidade_eva ?? 'N/I'))}/10</strong></div>
            <div><span className="text-muted-foreground">Tipo:</span> <strong>{renderEditable("dor_tipo", assessment.dor?.tipo || 'N/I')}</strong></div>
            <div><span className="text-muted-foreground">Padrão:</span> <strong>{assessment.dor?.padrao_temporal || 'N/I'}</strong></div>
          </div>
          {assessment.dor?.fatores_agravantes?.length > 0 && (
            <div className="mt-2">
              <span className="text-xs text-muted-foreground">Agravantes:</span>
              <div className="flex flex-wrap gap-1 mt-1">
                {assessment.dor.fatores_agravantes.map((f: string, i: number) => (
                  <Badge key={i} variant="outline" className="text-xs border-destructive/30 text-destructive">{f}</Badge>
                ))}
              </div>
            </div>
          )}
          {assessment.dor?.fatores_atenuantes?.length > 0 && (
            <div className="mt-2">
              <span className="text-xs text-muted-foreground">Atenuantes:</span>
              <div className="flex flex-wrap gap-1 mt-1">
                {assessment.dor.fatores_atenuantes.map((f: string, i: number) => (
                  <Badge key={i} variant="outline" className="text-xs border-green-500/30 text-green-700">{f}</Badge>
                ))}
              </div>
            </div>
          )}
        </SectionCard>

        <SectionCard icon={Activity} title="Funcionalidade" sectionKey="funcionalidade" expanded={expandedSections} toggle={toggleSection} onRemove={removeSection} hidden={hiddenSections}>
          <div className="mb-2">
            <span className="text-xs text-muted-foreground">Impacto: </span>
            {renderEditable("funcionalidade_impacto", assessment.funcionalidade?.nivel_impacto || 'N/I')}
          </div>
          {assessment.funcionalidade?.limitacoes_avds?.length > 0 && (
            <div className="mt-2">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs text-muted-foreground">Limitações AVDs:</span>
                <Button variant="ghost" size="sm" className="h-5 text-[10px] text-primary"
                  onClick={() => startEditField('funcionalidade_limitacoes', assessment.funcionalidade.limitacoes_avds.map((l: any) => typeof l === 'string' ? l : JSON.stringify(l)).join('\n'))}>
                  <Edit3 className="h-3 w-3 mr-1" />Editar
                </Button>
              </div>
              {editingField === 'funcionalidade_limitacoes' ? (
                <div className="space-y-1">
                  <Textarea value={editFieldValue} onChange={e => setEditFieldValue(e.target.value)} className="text-sm min-h-[60px]" autoFocus placeholder="Uma limitação por linha" />
                  <div className="flex gap-1">
                    <Button size="sm" variant="ghost" className="h-6 text-xs" onClick={() => saveFieldEdit('funcionalidade_limitacoes')}><CheckCircle2 className="h-3 w-3 mr-1" />OK</Button>
                    <Button size="sm" variant="ghost" className="h-6 text-xs" onClick={() => setEditingField(null)}>Cancelar</Button>
                  </div>
                </div>
              ) : (
                <ul className="text-sm text-muted-foreground space-y-1">
                  {assessment.funcionalidade.limitacoes_avds.map((l: any, i: number) => <li key={i}>• {typeof l === 'string' ? l : JSON.stringify(l)}</li>)}
                </ul>
              )}
            </div>
          )}
        </SectionCard>

        <SectionCard icon={Brain} title="Fatores Psicossociais" sectionKey="psicossocial" expanded={expandedSections} toggle={toggleSection} onRemove={removeSection} hidden={hiddenSections}>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div>Catastrofização: <strong>{assessment.fatores_psicossociais?.catastrofizacao}</strong></div>
            <div>Medo-evitação: <strong>{assessment.fatores_psicossociais?.medo_evitacao}</strong></div>
            <div>Sono: <strong>{assessment.fatores_psicossociais?.qualidade_sono || 'N/I'}</strong></div>
            <div>Estresse: <strong>{assessment.fatores_psicossociais?.estresse || 'N/I'}</strong></div>
          </div>
          {assessment.fatores_psicossociais?.observacoes && (
            <p className="text-xs text-muted-foreground mt-2 italic">{assessment.fatores_psicossociais.observacoes}</p>
          )}
        </SectionCard>

        <SectionCard icon={AlertTriangle} title="🚨 Red Flags" sectionKey="redflags" expanded={expandedSections} toggle={toggleSection} onRemove={removeSection} hidden={hiddenSections} danger>
          <div className="flex items-center justify-between mb-1">
            <span className="text-xs text-muted-foreground">{assessment.red_flags?.length || 0} red flag(s)</span>
            <Button variant="ghost" size="sm" className="h-5 text-[10px] text-primary"
              onClick={() => startEditField('red_flags', (assessment.red_flags || []).map((rf: any) => typeof rf === 'string' ? rf : (rf?.descricao || JSON.stringify(rf))).join('\n'))}>
              <Edit3 className="h-3 w-3 mr-1" />Editar
            </Button>
          </div>
          {editingField === 'red_flags' ? (
            <div className="space-y-1">
              <Textarea value={editFieldValue} onChange={e => setEditFieldValue(e.target.value)} className="text-sm min-h-[60px]" autoFocus placeholder="Uma red flag por linha" />
              <div className="flex gap-1">
                <Button size="sm" variant="ghost" className="h-6 text-xs" onClick={() => saveFieldEdit('red_flags')}><CheckCircle2 className="h-3 w-3 mr-1" />OK</Button>
                <Button size="sm" variant="ghost" className="h-6 text-xs" onClick={() => setEditingField(null)}>Cancelar</Button>
              </div>
            </div>
          ) : assessment.red_flags?.length > 0 ? (
            <ul className="space-y-1">
              {assessment.red_flags.map((rf: any, i: number) => {
                const texto = typeof rf === 'string' ? rf : (rf?.diagnostico || rf?.descricao || JSON.stringify(rf));
                const reforcada = (assessment.red_flags_reforcadas || []).some((r: string) => r === texto);
                return (
                  <li key={i} className="text-sm text-destructive flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 mt-0.5 flex-shrink-0" />
                    <span>
                      {texto}
                      {reforcada && (
                        <span className="ml-1.5 rounded-full bg-destructive/10 px-1.5 py-0.5 text-[10px] font-semibold text-destructive align-middle">
                          detectada automaticamente
                        </span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground italic">Nenhuma red flag identificada</p>
          )}
          {assessment.red_flags_reforcadas?.length > 0 && (
            <p className="mt-2 text-[10px] text-muted-foreground italic">
              {assessment.red_flags_reforcadas.length} red flag(s) foram identificadas por verificação determinística de palavras-chave, complementando a análise da IA — revise com atenção.
            </p>
          )}
        </SectionCard>

        <SectionCard icon={Stethoscope} title="Hipóteses Diagnósticas" sectionKey="hipoteses" expanded={expandedSections} toggle={toggleSection} onRemove={removeSection} hidden={hiddenSections}>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs text-muted-foreground">{assessment.hipoteses_diagnosticas?.length || 0} hipótese(s)</span>
            <Button variant="ghost" size="sm" className="h-5 text-[10px] text-primary"
              onClick={() => startEditField('hipoteses', (assessment.hipoteses_diagnosticas || []).map((h: any) => `${h.diagnostico} | ${h.probabilidade} | ${h.evidencia || ''}`).join('\n'))}>
              <Edit3 className="h-3 w-3 mr-1" />Editar
            </Button>
          </div>
          {editingField === 'hipoteses' ? (
            <div className="space-y-1">
              <Textarea value={editFieldValue} onChange={e => setEditFieldValue(e.target.value)} className="text-sm min-h-[80px]" autoFocus
                placeholder="Formato: Diagnóstico | Probabilidade | Evidência (uma por linha)" />
              <div className="flex gap-1">
                <Button size="sm" variant="ghost" className="h-6 text-xs" onClick={() => saveFieldEdit('hipoteses')}><CheckCircle2 className="h-3 w-3 mr-1" />OK</Button>
                <Button size="sm" variant="ghost" className="h-6 text-xs" onClick={() => setEditingField(null)}>Cancelar</Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {assessment.hipoteses_diagnosticas?.map((h: any, i: number) => (
                <div key={i} className="border border-border/50 rounded-lg p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-sm">{typeof h.diagnostico === 'string' ? h.diagnostico : JSON.stringify(h.diagnostico)}</span>
                    <Badge variant={h.probabilidade === 'Alta' ? 'default' : 'outline'} className="text-xs">
                      {typeof h.probabilidade === 'string' ? h.probabilidade : JSON.stringify(h.probabilidade)}
                    </Badge>
                  </div>
                  {h.lente_clinica && (
                    <Badge variant="outline" className="text-[10px] mt-1 border-primary/30 text-primary">
                      <Sparkles className="h-2.5 w-2.5 mr-1" />{h.lente_clinica}
                    </Badge>
                  )}
                  {h.unidade_relacionada && <p className="text-xs text-muted-foreground mt-0.5">UC: {typeof h.unidade_relacionada === 'string' ? h.unidade_relacionada : JSON.stringify(h.unidade_relacionada)}</p>}
                  <p className="text-xs text-muted-foreground mt-1 italic">📖 {typeof h.evidencia === 'string' ? h.evidencia : JSON.stringify(h.evidencia)}</p>
                </div>
              ))}
            </div>
          )}
        </SectionCard>

        {/* ── RACIOCÍNIO MULTIDISCIPLINAR ── */}
        {assessment.raciocinio_multidisciplinar && (
          <SectionCard icon={Users} title="🧠 Raciocínio Multidisciplinar" sectionKey="multi" expanded={expandedSections} toggle={toggleSection} onRemove={removeSection} hidden={hiddenSections}>
            <p className="text-xs text-muted-foreground mb-3 italic">A visão de cada especialidade sobre este caso.</p>
            <div className="grid sm:grid-cols-2 gap-3">
              {Object.entries({
                fisioterapia_musculoesqueletica: '🦴 Fisioterapia Musculoesquelética',
                neurociencia_da_dor: '🧬 Neurociência da Dor',
                reabilitacao_esportiva: '🏃 Reabilitação Esportiva',
                osteopatia: '🌿 Osteopatia',
                quiropraxia: '⚙️ Quiropraxia',
                posturologia: '📐 Posturologia',
              }).map(([key, label]) => {
                const value = assessment.raciocinio_multidisciplinar?.[key];
                if (!value) return null;
                return (
                  <div key={key} className="rounded-lg border border-border/50 bg-muted/30 p-3">
                    <p className="text-xs font-semibold text-foreground mb-1">{label}</p>
                    <p className="text-xs text-muted-foreground leading-relaxed">{value}</p>
                  </div>
                );
              })}
            </div>
          </SectionCard>
        )}

        {/* ── CIF (ICF) ── */}
        {assessment.cif_codes?.length > 0 && (
          <SectionCard icon={Tag} title="🏷️ Mapeamento CIF (ICF)" sectionKey="cif" expanded={expandedSections} toggle={toggleSection} onRemove={removeSection} hidden={hiddenSections}>
            <p className="text-xs text-muted-foreground mb-2 italic">Classificação Internacional de Funcionalidade — qualificador 0 (sem problema) a 4 (completo).</p>
            <div className="space-y-1.5">
              {assessment.cif_codes.map((c: any, i: number) => (
                <div key={i} className="flex items-start gap-2 p-2 rounded-md border border-border/50 hover:bg-muted/30 transition-colors">
                  <Badge variant="outline" className="text-[10px] font-mono shrink-0 mt-0.5">{c.codigo}</Badge>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm">{c.descricao}</p>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-[10px] text-muted-foreground uppercase">
                        {c.categoria === 'b' ? 'Função' : c.categoria === 's' ? 'Estrutura' : c.categoria === 'd' ? 'Atividade' : 'Ambiental'}
                      </span>
                      <span className="text-[10px] font-medium text-foreground">Q{c.qualificador}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </SectionCard>
        )}

        {/* ── DIRETRIZ DE TRATAMENTO EM 3 FASES ── */}
        {assessment.diretriz_tratamento && (
          <SectionCard icon={CheckCircle2} title="🎯 Plano de Reabilitação Cinético-Funcional — 3 Fases" sectionKey="diretriz" expanded={expandedSections} toggle={toggleSection} onRemove={removeSection} hidden={hiddenSections}>
            <div className="space-y-4">
              {[
                { key: 'fase_1_alivio', label: 'FASE 1 — Alívio & Proteção', color: 'border-l-amber-500' },
                { key: 'fase_2_carga', label: 'FASE 2 — Carga Progressiva', color: 'border-l-blue-500' },
                { key: 'fase_3_retorno', label: 'FASE 3 — Retorno Funcional', color: 'border-l-emerald-500' },
              ].map(({ key, label, color }) => {
                const fase = assessment.diretriz_tratamento?.[key];
                if (!fase) return null;
                return (
                  <div key={key} className={cn('border-l-4 pl-3 py-1', color)}>
                    <div className="flex items-center justify-between mb-1.5">
                      <p className="text-xs font-bold uppercase tracking-wide">{label}</p>
                      {fase.duracao_semanas && <Badge variant="outline" className="text-[10px]">{fase.duracao_semanas}</Badge>}
                    </div>
                    {fase.objetivos?.length > 0 && (
                      <div className="mb-2">
                        <p className="text-[10px] font-semibold text-muted-foreground uppercase mb-0.5">Objetivos</p>
                        <ul className="text-xs text-muted-foreground space-y-0.5">
                          {fase.objetivos.map((o: string, i: number) => <li key={i}>• {o}</li>)}
                        </ul>
                      </div>
                    )}
                    {fase.tecnicas?.length > 0 && (
                      <div className="space-y-1.5">
                        {fase.tecnicas.map((t: any, i: number) => (
                          <div key={i} className="bg-muted/40 rounded-md p-2">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <span className="font-medium text-xs">{t.tecnica}</span>
                              <div className="flex items-center gap-1">
                                {t.lente_clinica && <Badge variant="outline" className="text-[9px] border-primary/30 text-primary">{t.lente_clinica}</Badge>}
                                <Badge variant="outline" className="text-[9px]">N{t.nivel_evidencia}</Badge>
                              </div>
                            </div>
                            <p className="text-[11px] text-muted-foreground mt-0.5">{t.justificativa}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
              {assessment.diretriz_tratamento.frequencia_sugerida && (
                <p className="text-xs"><strong>Frequência:</strong> {assessment.diretriz_tratamento.frequencia_sugerida}</p>
              )}
              {assessment.diretriz_tratamento.prognostico && (
                <p className="text-xs"><strong>Prognóstico:</strong> {assessment.diretriz_tratamento.prognostico}</p>
              )}
              {assessment.diretriz_tratamento.criterios_alta?.length > 0 && (
                <div>
                  <p className="text-[10px] font-semibold text-muted-foreground uppercase mb-0.5">Critérios de Alta</p>
                  <ul className="text-xs text-muted-foreground space-y-0.5">
                    {assessment.diretriz_tratamento.criterios_alta.map((c: string, i: number) => <li key={i}>✓ {c}</li>)}
                  </ul>
                </div>
              )}

              {/* CTA — transformar em Diretriz Oficial */}
              {pacienteId && (
                <div className="pt-3 mt-3 border-t border-border">
                  {diretrizCreatedId ? (
                    <div className="flex items-center gap-2 p-2 rounded-md bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 text-xs">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Diretriz oficial criada e disponível na aba Diretrizes do paciente.</span>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <Button
                        size="sm"
                        onClick={() => setShowReviewDialog(true)}
                        disabled={creatingDiretriz}
                        className="w-full gap-1.5 h-10 bg-primary text-primary-foreground"
                      >
                        {creatingDiretriz
                          ? <Loader2 className="icon-sm animate-spin shrink-0" />
                          : <Sparkles className="icon-sm shrink-0" />}
                        Revisar diretriz IA
                      </Button>
                      <p className="text-[10px] text-muted-foreground text-center">
                        Veja a sugestão completa antes de aprovar, editar ou descartar.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </SectionCard>
        )}

        <SectionCard icon={CheckCircle2} title="Plano de Tratamento (resumo)" sectionKey="plano" expanded={expandedSections} toggle={toggleSection} onRemove={removeSection} hidden={hiddenSections}>
          {assessment.plano_tratamento?.objetivos_curto_prazo?.length > 0 && (
            <div className="mb-3">
              <span className="text-xs font-semibold text-muted-foreground uppercase">Curto Prazo</span>
              <ul className="text-sm space-y-1 mt-1">
                {assessment.plano_tratamento.objetivos_curto_prazo.map((o: any, i: number) => <li key={i}>• {typeof o === 'string' ? o : JSON.stringify(o)}</li>)}
              </ul>
            </div>
          )}
          {assessment.plano_tratamento?.tecnicas_recomendadas?.length > 0 && (
            <div className="mb-3">
              <span className="text-xs font-semibold text-muted-foreground uppercase">Técnicas Recomendadas</span>
              <div className="space-y-2 mt-1">
                {assessment.plano_tratamento.tecnicas_recomendadas.map((t: any, i: number) => (
                  <div key={i} className="bg-secondary/50 rounded-lg p-2">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-sm">{t.tecnica}</span>
                      <Badge variant="outline" className="text-xs">Nível {t.nivel_evidencia}</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">{t.justificativa}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
          <p className="text-sm"><strong>Prognóstico:</strong> {assessment.plano_tratamento?.prognostico}</p>
        </SectionCard>

        <SectionCard icon={Lightbulb} title="Insights Baseados em Evidências" sectionKey="insights" expanded={expandedSections} toggle={toggleSection} onRemove={removeSection} hidden={hiddenSections}>
          <div className="space-y-3">
            {assessment.insights_baseados_evidencia?.map((ins: any, i: number) => (
              <div key={i} className="border-l-2 border-primary/40 pl-3">
                <p className="text-sm font-medium">{ins.insight}</p>
                <div className="flex items-center gap-2 mt-1">
                  <BookOpen className="h-3 w-3 text-muted-foreground" />
                  <span className="text-xs text-muted-foreground italic">{ins.referencia}</span>
                  <Badge variant="outline" className="text-xs ml-auto">{ins.relevancia_clinica}</Badge>
                </div>
              </div>
            ))}
          </div>
        </SectionCard>
      </div>
    );
  }

  // ── Step 2: Review & Edit Transcript ──
  if (step === 'review') {
    return (
      <div className="space-y-4">
        <Card className="border-primary/20">
          <CardContent className="p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="h-14 w-14 rounded-full flex items-center justify-center bg-accent/10">
                <Edit3 className="h-7 w-7 text-accent-foreground" />
              </div>
              <div>
                <h3 className="font-bold text-lg">Revisar Transcrição</h3>
                <p className="text-sm text-muted-foreground">
                  {audioBase64 && !ignorarAudio
                    ? 'Áudio capturado! Adicione contexto ou anotações extras (opcional). A IA transcreverá o áudio automaticamente.'
                    : 'Corrija erros, adicione informações ou complete trechos antes de gerar a avaliação.'}
                </p>
              </div>
            </div>

            {audioBase64 && (
              ignorarAudio ? (
                <div className="flex items-center justify-between gap-2 mb-3 p-2 rounded-lg bg-muted text-muted-foreground text-sm">
                  <span className="flex items-center gap-2"><Edit3 className="h-4 w-4 shrink-0" /> Usando só o texto — o áudio gravado não será enviado.</span>
                  <button type="button" onClick={() => setIgnorarAudio(false)} className="text-xs font-semibold text-primary underline underline-offset-2 shrink-0">Usar o áudio</button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 mb-3 p-2 rounded-lg bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-300 text-sm">
                  <span className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 shrink-0" /> Áudio gravado ({formatTime(recordingTime)}) — será transcrito pela IA</span>
                  <button type="button" onClick={() => setIgnorarAudio(true)} className="text-xs font-semibold underline underline-offset-2 shrink-0">Usar só o texto</button>
                </div>
              )
            )}

            <Textarea
              value={editedTranscript}
              onChange={(e) => setEditedTranscript(e.target.value)}
              placeholder={audioBase64 && !ignorarAudio ? "Notas adicionais (opcional)..." : "Digite ou cole a avaliação aqui..."}
              className="min-h-[200px] text-sm"
            />
            {editedTranscript && <p className="text-xs text-muted-foreground mt-1">{editedTranscript.split(/\s+/).filter(Boolean).length} palavras</p>}

            {avaliacaoAnterior && perfilEfetivo && (
              <EscolhaReavaliacao anterior={avaliacaoAnterior} perfil={perfilEfetivo} modo={modoReavaliacao} onModo={setModoReavaliacao} />
            )}

            <div className="flex gap-2 mt-4">
              <Button variant="outline" onClick={() => { setIgnorarAudio(false); setStep('record'); }}>
                <RotateCcw className="h-4 w-4 mr-2" />Voltar
              </Button>
              <Button
                onClick={processAssessment}
                disabled={isProcessing || ((ignorarAudio || !audioBase64) && editedTranscript.trim().length < 20)}
                className="bg-primary text-primary-foreground"
              >
                {isProcessing ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Analisando...</> : <><Brain className="h-4 w-4 mr-2" />Gerar Avaliação</>}
              </Button>
            </div>
          </CardContent>
        </Card>

        {isProcessing && (
          <Card className="border-primary/20">
            <CardContent className="p-6 flex flex-col items-center gap-3">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-sm text-muted-foreground text-center">
                {audioBase64
                  ? 'Transcrevendo áudio + consultando sua base científica + cruzando 6 lentes clínicas...'
                  : 'Consultando sua base científica + cruzando 6 lentes clínicas...'}
              </p>
              <div className="flex flex-wrap gap-1.5 justify-center max-w-md">
                <Badge variant="outline" className="text-[10px]">🦴 Fisio</Badge>
                <Badge variant="outline" className="text-[10px]">🧬 Neurociência</Badge>
                <Badge variant="outline" className="text-[10px]">🏃 Esporte</Badge>
                <Badge variant="outline" className="text-[10px]">🌿 Osteopatia</Badge>
                <Badge variant="outline" className="text-[10px]">⚙️ Quiropraxia</Badge>
                <Badge variant="outline" className="text-[10px]">📐 Posturologia</Badge>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    );
  }

  // ── Written-only mode ──
  if (mode === 'written') {
    const wordCount = editedTranscript.split(/\s+/).filter(Boolean).length;
    return (
      <div className="space-y-4">
        <Card className="border-accent/30">
          <CardContent className="p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="h-14 w-14 rounded-full flex items-center justify-center bg-accent/10">
                <FileText className="h-7 w-7 text-accent-foreground" />
              </div>
              <div>
                <h3 className="font-bold text-lg">Avaliação Escrita</h3>
                <p className="text-sm text-muted-foreground">
                  {SERVICE_LABELS[serviceType]} — Descreva o caso e a IA monta as seções editáveis.
                </p>
              </div>
            </div>

            <Textarea
              value={editedTranscript}
              onChange={(e) => setEditedTranscript(e.target.value)}
              placeholder="Descreva o caso clínico: queixa principal, história, sintomas, achados, contexto..."
              className="min-h-[220px] text-sm"
            />
            <p className="text-xs text-muted-foreground mt-1">
              {wordCount} palavras {wordCount < 20 && '— mínimo 20 palavras para gerar.'}
            </p>

            {avaliacaoAnterior && perfilEfetivo && (
              <EscolhaReavaliacao anterior={avaliacaoAnterior} perfil={perfilEfetivo} modo={modoReavaliacao} onModo={setModoReavaliacao} />
            )}

            <div className="flex gap-2 mt-4">
              <Button
                onClick={processAssessment}
                disabled={isProcessing || editedTranscript.trim().length < 20}
                className="bg-primary text-primary-foreground"
              >
                {isProcessing ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Analisando...</> : <><Brain className="h-4 w-4 mr-2" />Gerar Avaliação</>}
              </Button>
            </div>
          </CardContent>
        </Card>

        {isProcessing && (
          <Card className="border-primary/20">
            <CardContent className="p-6 flex flex-col items-center gap-3">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-sm text-muted-foreground text-center">
                Consultando sua base científica + cruzando 6 lentes clínicas...
              </p>
            </CardContent>
          </Card>
        )}
      </div>
    );
  }

  // ── Step 1: Recording UI ──
  return (
    <div className="space-y-4">
      {recuperaveis.length > 0 && (
        <Card className="border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-700">
          <CardContent className="py-3 px-4 space-y-2">
            <div className="flex items-center gap-2">
              <RotateCcw className="h-4 w-4 text-amber-600 dark:text-amber-400 flex-shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-amber-900 dark:text-amber-100">Gravação salva não processada</p>
                <p className="text-xs text-amber-700 dark:text-amber-300">
                  Encontramos áudio deste paciente no servidor que não virou avaliação. Recupere sem regravar.
                </p>
              </div>
            </div>
            <div className="space-y-1.5">
              {recuperaveis.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-2 rounded-lg bg-background/60 border border-amber-200 dark:border-amber-800 px-3 py-2">
                  <span className="text-xs text-muted-foreground">
                    Gravação de {new Date(r.created_at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                  </span>
                  <Button size="sm" className="h-7 text-xs bg-amber-600 hover:bg-amber-700 text-white"
                    disabled={!!recuperandoId}
                    onClick={() => recuperarGravacao(r)}>
                    {recuperandoId === r.id
                      ? <><Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />Recuperando…</>
                      : <><RotateCcw className="h-3.5 w-3.5 mr-1" />Recuperar</>}
                  </Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {resumableJob && (
        <Card className="border-blue-300 bg-blue-50 dark:bg-blue-950/30 dark:border-blue-700">
          <CardContent className="py-3 px-4 flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="h-4 w-4 text-blue-600 dark:text-blue-400 flex-shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-blue-900 dark:text-blue-100">Avaliação concluída em segundo plano</p>
                <p className="text-xs text-blue-700 dark:text-blue-300">Processada enquanto o app estava fechado — clique para ver o resultado.</p>
              </div>
            </div>
            <div className="flex gap-2 flex-shrink-0">
              <Button size="sm" className="h-7 text-xs bg-blue-600 hover:bg-blue-700 text-white"
                onClick={() => {
                  setAssessment(resumableJob.resultado.assessment);
                  setEditedTranscript(resumableJob.transcricao);
                  setStep('result');
                  setResumableJob(null);
                  // Mark job as seen by deleting it
                  void supabase.from('voice_assessment_jobs' as any).delete().eq('id', resumableJob.id).then(() => {}, () => { /* best-effort */ });
                }}>
                Ver resultado
              </Button>
              <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => {
                setResumableJob(null);
                void supabase.from('voice_assessment_jobs' as any).delete().eq('id', resumableJob.id).then(() => {}, () => { /* best-effort */ });
              }}>
                Ignorar
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card className="border-primary/20">
        <CardContent className="p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className={cn(
              'h-14 w-14 rounded-full flex items-center justify-center transition-all',
              isRecording ? 'bg-destructive/10 animate-pulse' : 'bg-primary/10'
            )}>
              {isRecording ? <Mic className="h-7 w-7 text-destructive" /> : <MicOff className="h-7 w-7 text-primary" />}
            </div>
            <div>
              <h3 className="font-bold text-lg">Avaliação por Voz</h3>
              <p className="text-sm text-muted-foreground">
                {SERVICE_LABELS[serviceType]} — {isRecording ? 'Gravando áudio...' : 'Grave a consulta ou digite/cole a transcrição'}
              </p>
            </div>
          </div>

          {!isRecording && (
            <div className="flex items-start gap-3 mb-3 p-3 rounded-lg border max-sm:rounded-none max-sm:border-0 max-sm:border-y max-sm:border-border/40 max-sm:px-0">
              <Switch
                id="filtro-ruido-celular"
                checked={filtroRuido}
                onCheckedChange={(ligado) => { setFiltroRuido(ligado); salvarFiltroRuido(ligado); }}
                className="mt-0.5"
              />
              <div className="space-y-0.5">
                <Label htmlFor="filtro-ruido-celular" className="text-sm font-medium">Filtro de ruído e eco do celular</Label>
                <p className="text-xs text-muted-foreground">
                  {filtroRuido
                    ? 'Ligado: isola quem está perto do aparelho. Se o celular fica na mesa entre duas pessoas, desligar costuma transcrever melhor.'
                    : 'Desligado: o microfone capta a sala de forma mais natural, o que costuma ajudar quando há duas pessoas falando.'}
                </p>
              </div>
            </div>
          )}

          {editedTranscript.trim().length > 0 && !isRecording && (
            <div className="flex items-center gap-2 mb-3 p-2 rounded-lg bg-muted text-muted-foreground text-sm">
              <FileText className="h-4 w-4 flex-shrink-0" />
              <span>Texto existente: {editedTranscript.split(/\s+/).filter(Boolean).length} palavras — grave mais áudio ou adicione texto para complementar.</span>
            </div>
          )}

          <div className="flex gap-2 items-center mb-4">
            {!isRecording ? (
              <Button onClick={startRecording} className="bg-primary text-primary-foreground">
                <Mic className="h-4 w-4 mr-2" />Iniciar Gravação
              </Button>
            ) : (
              <>
                <Button onClick={stopRecording} variant="destructive">
                  <MicOff className="h-4 w-4 mr-2" />Parar Gravação
                </Button>
                <div className={cn(
                  'flex items-center gap-1.5 text-sm font-mono',
                  recordingTime >= 600 ? 'text-red-500' : recordingTime >= 420 ? 'text-amber-500' : 'text-destructive',
                )}>
                  <Clock className="h-4 w-4" />
                  {formatTime(recordingTime)}
                  {recordingTime >= 540 && <span className="text-[10px] font-sans ml-1 opacity-80">máx 10min</span>}
                </div>
              </>
            )}
          </div>

          <TextoAoVivo ouvindo={isRecording} transcrevendo={false} texto={aoVivoTexto} indisponivel={aoVivoIndisponivel} className="mb-3" />

          {/* Medidor de nível de áudio — visível apenas durante gravação */}
          {isRecording && (
            <div className="flex items-center gap-2 mb-3">
              <Volume2 className="h-3.5 w-3.5 text-destructive flex-shrink-0" />
              <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-75"
                  style={{
                    width: `${audioLevel}%`,
                    backgroundColor: audioLevel > 70 ? '#dc2626' : audioLevel > 35 ? '#f97316' : '#22c55e',
                  }}
                />
              </div>
              <span className="text-xs text-muted-foreground font-mono w-8 text-right">{audioLevel}%</span>
            </div>
          )}

          <div className="flex gap-2 items-center mb-4">
            {!isRecording && (
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-md border border-input bg-background hover:bg-muted text-sm cursor-pointer transition-colors">
                <FileText className="h-4 w-4" />
                <span>Enviar áudio</span>
                <input
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    if (file.size > 25 * 1024 * 1024) {
                      toast({ title: 'Arquivo muito grande', description: 'Máximo 25MB (equivale a ~2h de áudio opus/webm).', variant: 'destructive' });
                      return;
                    }
                    const reader = new FileReader();
                    reader.onloadend = () => {
                      const result = reader.result as string;
                      const base64 = result.split(',')[1];
                      setAudioBase64(base64);
                      setAudioBlob(file);
                      pcmWavRef.current = null; // arquivo enviado usa a conversão pós-upload
                      setAudioMimeType(file.type || 'audio/mpeg');
                      // estimate duration display via file size
                      setRecordingTime(0);
                      toast({ title: 'Áudio carregado', description: `${file.name} (${(file.size/1024/1024).toFixed(1)}MB)` });
                    };
                    reader.readAsDataURL(file);
                  }}
                />
              </label>
            )}
            {(audioBase64 || transcript.trim().length > 20 || editedTranscript.trim().length > 20) && !isRecording && (
              <Button onClick={goToReview} className="bg-accent text-accent-foreground">
                <Edit3 className="h-4 w-4 mr-2" />{appendMode ? 'Capturar e Adicionar' : 'Revisar e Processar'}
              </Button>
            )}
          </div>

          {audioBase64 && !isRecording && (
            <div className="flex items-center gap-2 mb-3 p-2 rounded-lg bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-300 text-sm">
              <CheckCircle2 className="h-4 w-4" />
              <span>Áudio capturado ({formatTime(recordingTime)}) — pronto para processar</span>
            </div>
          )}

          <div className="relative">
            <p className="text-xs text-muted-foreground mb-1">Ou cole/digite a transcrição manualmente:</p>
            <Textarea
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder="Cole ou digite a transcrição aqui (alternativa ao áudio)..."
              className="min-h-[100px] text-sm"
            />
          </div>
          {!appendMode && (
            <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/[0.04] p-3 space-y-1.5 max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent max-sm:p-0 max-sm:pt-1 max-sm:dark:bg-transparent">
              <p className="text-sm font-semibold">Condutas e técnicas do terapeuta <span className="font-normal text-muted-foreground">(opcional)</span></p>
              <p className="text-xs text-muted-foreground">
                O que você já quer avaliar ou tratar. Entra obrigatoriamente na diretriz, evolui pelas fases e a literatura complementa. No plano, aparece com ★.
              </p>
              <Textarea
                value={condutas}
                onChange={(e) => setCondutas(e.target.value)}
                placeholder={'Ex.:\n• Avaliar escoliose\n• Tratar iliopsoas e diafragma\n• Mobilização neural do nervo femoral\n• Mobilização articular L1, L2 e L5'}
                className="min-h-[96px] text-sm bg-background"
              />
            </div>
          )}
          {transcript.length > 0 && (
            <div className="flex items-center justify-between mt-1">
              <p className="text-xs text-muted-foreground">{transcript.split(/\s+/).filter(Boolean).length} palavras</p>
              {!isRecording && transcript.trim().length > 20 && (
                <Button variant="ghost" size="sm" onClick={goToReview} className="text-xs text-primary">
                  Revisar antes de processar →
                </Button>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Pre-review modal: Aprovar | Editar | Descartar */}
      {assessment?.diretriz_tratamento && pacienteId && (
        <DiretrizIAReviewDialog
          open={showReviewDialog}
          onOpenChange={(v) => { if (!creatingDiretriz) setShowReviewDialog(v); }}
          diretriz={assessment.diretriz_tratamento}
          queixa={assessment.queixa_principal}
          classificacao={assessment.classificacao_severidade}
          origem={(mode as string) === 'written' ? 'ia_escrita' : 'ia_voz'}
          loading={creatingDiretriz}
          onAprovar={async () => {
            await criarDiretrizDaVoz('aprovar');
            setShowReviewDialog(false);
          }}
          onEditar={async () => {
            await criarDiretrizDaVoz('personalizar');
            setShowReviewDialog(false);
          }}
          onDescartar={() => setShowReviewDialog(false)}
        />
      )}

      {pacienteId && assessment && (
        <ProntuarioReviewDialog
          open={showProntuarioReview}
          onOpenChange={setShowProntuarioReview}
          assessment={assessment}
          pacienteId={pacienteId}
          servico={serviceType}
          avaliacaoId={savedAssessmentIdRef.current}
          noteId={savedNoteIdRef.current}
          myidContext={myidContext}
          painMap={painMap}
          onSaved={(id) => { savedNoteIdRef.current = id; }}
        />
      )}
    </div>
  );
}

// ── Collapsible Section Card ──
function SectionCard({ icon: Icon, title, sectionKey, expanded, toggle, children, danger, onRemove, hidden }: {
  icon: any; title: string; sectionKey: string;
  expanded: Record<string, boolean>; toggle: (k: string) => void;
  children: React.ReactNode; danger?: boolean;
  onRemove?: (k: string) => void;
  hidden?: Record<string, boolean>;
}) {
  if (hidden?.[sectionKey]) return null;
  const isOpen = expanded[sectionKey];
  return (
    <Card className={cn('transition-all', danger && 'border-destructive/30 bg-destructive/5')}>
      <div className="w-full flex items-center justify-between p-4 hover:bg-muted/30 transition-colors">
        <button onClick={() => toggle(sectionKey)} className="flex items-center gap-2 flex-1 text-left">
          <Icon className={cn('h-4 w-4', danger ? 'text-destructive' : 'text-primary')} />
          <span className="font-semibold text-sm">{title}</span>
        </button>
        <div className="flex items-center gap-1">
          {onRemove && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
              onClick={(e) => { e.stopPropagation(); onRemove(sectionKey); }}
              title="Excluir esta seção"
            >
              <Trash2 className="icon-sm" />
            </Button>
          )}
          <button onClick={() => toggle(sectionKey)} className="p-1">
            {isOpen ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
          </button>
        </div>
      </div>
      {isOpen && <CardContent className="pt-0 pb-4 px-4">{children}</CardContent>}
    </Card>
  );
}
