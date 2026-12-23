import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { agruparChave, ativarCelular, cancelarCadastroDeCelular, prepararCelular, type NovoCelular } from '@/admin/celulares';
import CampoDeCodigo from '@/admin/CampoDeCodigo';
import { CLASSE_DO_BOTAO, MensagemDeErro } from '@/admin/Quadro';

const PASSOS = [
  'Instale um app autenticador no celular: Google Authenticator, Microsoft Authenticator ou Authy.',
  'Abra o app e aponte a câmera para o desenho abaixo.',
  'Digite aqui os 6 números que o app mostrar.',
];

/** Os 3 passos para cadastrar um celular: serve para a primeira vez e para "Adicionar celular" em Segurança. */
export default function CadastroDeCelular({ aoAtivar, aoCancelar }: { aoAtivar: () => void; aoCancelar?: () => void }) {
  const [novo, setNovo] = useState<NovoCelular | null>(null);
  const [codigo, setCodigo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const iniciou = useRef(false);

  useEffect(() => {
    if (iniciou.current) return;
    iniciou.current = true;
    prepararCelular().then(setNovo).catch((e: Error) => setErro(e.message));
  }, []);

  async function ativar(evento: FormEvent) {
    evento.preventDefault();
    if (!novo || enviando) return;
    setEnviando(true);
    setErro(null);
    const resultado = await ativarCelular(novo.fatorId, codigo);
    setEnviando(false);
    if (resultado.ok) {
      aoAtivar();
      return;
    }
    setCodigo('');
    setErro(resultado.mensagem);
  }

  async function cancelar() {
    if (novo) await cancelarCadastroDeCelular(novo.fatorId);
    aoCancelar?.();
  }

  return (
    <div className="flex flex-col gap-5">
      <ol className="flex flex-col gap-3">
        {PASSOS.map((texto, i) => (
          <li key={texto} className="flex items-start gap-3 text-[15px] leading-normal">
            <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-[#203A60] text-[13px] font-bold text-white" aria-hidden="true">{i + 1}</span>
            <span>{texto}</span>
          </li>
        ))}
      </ol>

      <div className="flex flex-col items-center gap-3 rounded-xl border border-[#D9DEE8] bg-[#F4F6FA] p-4">
        {novo ? (
          <>
            <img src={novo.desenho} alt="Desenho para o app autenticador ler com a câmera" width={176} height={176} className="h-44 w-44 rounded-lg bg-white p-2" />
            <p className="text-center text-[13px] leading-normal text-[#566074]">
              Não consegue apontar a câmera? Digite esta chave no app:
              <b className="mt-1 block select-all font-mono text-sm tracking-wide text-[#141A26]">{agruparChave(novo.chave)}</b>
            </p>
          </>
        ) : (
          <div className="flex h-44 items-center justify-center text-[#566074]" role="status" aria-label="Preparando o desenho">
            {erro ? null : <Loader2 className="h-5 w-5 animate-spin" />}
          </div>
        )}
      </div>

      <form onSubmit={ativar} className="flex flex-col gap-4">
        <CampoDeCodigo valor={codigo} aoMudar={setCodigo} autoFoco={false} />
        <MensagemDeErro texto={erro} />
        <button type="submit" disabled={!novo || enviando || codigo.length !== 6} className={CLASSE_DO_BOTAO}>
          {enviando && <Loader2 className="h-4 w-4 animate-spin" />}
          Ativar celular
        </button>
        {aoCancelar && (
          <button type="button" onClick={cancelar} className="text-sm font-semibold text-[#203A60] underline underline-offset-2">Cancelar</button>
        )}
      </form>
    </div>
  );
}
