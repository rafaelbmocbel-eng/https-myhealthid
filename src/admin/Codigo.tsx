import { useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { confirmarCodigo, type Celular } from '@/admin/celulares';
import CampoDeCodigo from '@/admin/CampoDeCodigo';
import { CartaoDaEtapa, CLASSE_DO_BOTAO, CLASSE_DO_LINK, EtapaChip, MensagemDeErro, QuadroDeEntrada } from '@/admin/Quadro';

export default function Codigo({ celulares, aoConfirmar, aoVoltar, aoPerdi }: {
  celulares: Celular[];
  aoConfirmar: () => void;
  aoVoltar: () => void;
  aoPerdi: () => void;
}) {
  const [codigo, setCodigo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function confirmar(evento: FormEvent) {
    evento.preventDefault();
    if (enviando) return;
    setEnviando(true);
    setErro(null);
    const resultado = await confirmarCodigo(codigo, celulares);
    setEnviando(false);
    if (resultado.ok) {
      aoConfirmar();
      return;
    }
    setCodigo('');
    setErro(resultado.mensagem);
  }

  return (
    <QuadroDeEntrada>
      <CartaoDaEtapa>
        <div className="flex flex-col gap-2.5">
          <EtapaChip etapa={2} />
          <h1 className="text-[28px] font-bold leading-[1.15] tracking-[-0.01em]">Código do celular</h1>
          <p className="text-[15px] leading-normal text-[#566074]">
            Abra o app autenticador no seu celular e digite os 6 números que aparecem para o My Health ID.
          </p>
        </div>
        <form onSubmit={confirmar} className="flex flex-col gap-4">
          <CampoDeCodigo valor={codigo} aoMudar={setCodigo} />
          <p className="-mt-2 text-[13px] text-[#566074]">O código muda a cada 30 segundos.</p>
          <MensagemDeErro texto={erro} />
          <button type="submit" disabled={enviando || codigo.length !== 6} className={CLASSE_DO_BOTAO}>
            {enviando && <Loader2 className="h-4 w-4 animate-spin" />}
            Entrar no painel
          </button>
        </form>
        <div className="flex items-center justify-between">
          <button type="button" onClick={aoVoltar} className={CLASSE_DO_LINK}>Voltar</button>
          <button type="button" onClick={aoPerdi} className={CLASSE_DO_LINK}>Perdi o celular</button>
        </div>
        <p className="text-center text-[13px] leading-normal text-[#566074]">
          Por segurança, o painel pede o código de novo a cada 30 minutos.
        </p>
      </CartaoDaEtapa>
    </QuadroDeEntrada>
  );
}
