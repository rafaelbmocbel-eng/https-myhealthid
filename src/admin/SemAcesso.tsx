import { CartaoDaEtapa, CLASSE_DO_BOTAO, CLASSE_DO_BOTAO_SECUNDARIO, QuadroDeEntrada } from '@/admin/Quadro';

const ENDERECO_DO_APP = 'https://www.myhealthid.com.br';

export default function SemAcesso({ aoSair }: { aoSair: () => void }) {
  return (
    <QuadroDeEntrada>
      <CartaoDaEtapa>
        <div className="flex flex-col gap-2.5">
          <h1 className="text-[28px] font-bold leading-[1.15] tracking-[-0.01em]">Esta conta não tem acesso</h1>
          <p className="text-[15px] leading-normal text-[#566074]">
            O painel é só para o dono do aplicativo. Para usar o My Health ID, entre pelo endereço de sempre.
          </p>
        </div>
        <div className="flex flex-col gap-3">
          <a href={ENDERECO_DO_APP} className={CLASSE_DO_BOTAO}>Ir para o My Health ID</a>
          <button type="button" onClick={aoSair} className={CLASSE_DO_BOTAO_SECUNDARIO}>Sair desta conta</button>
        </div>
      </CartaoDaEtapa>
    </QuadroDeEntrada>
  );
}
