import { CartaoDaEtapa, CLASSE_DO_BOTAO, QuadroDeEntrada } from '@/admin/Quadro';

export default function PerdiCelular({ aoVoltar }: { aoVoltar: () => void }) {
  return (
    <QuadroDeEntrada>
      <CartaoDaEtapa>
        <div className="flex flex-col gap-2.5">
          <h1 className="text-[28px] font-bold leading-[1.15] tracking-[-0.01em]">Perdi o celular</h1>
          <p className="text-[15px] leading-normal text-[#566074]">Calma, tem saída. Veja qual é o seu caso.</p>
        </div>
        <div className="flex flex-col gap-3">
          <section className="rounded-xl border border-[#D9DEE8] p-4">
            <h2 className="text-[15px] font-bold">Tenho o segundo celular cadastrado</h2>
            <p className="mt-1 text-sm leading-normal text-[#566074]">
              Volte, digite o código que aparece nele e entre normalmente. Depois, em Segurança, remova o celular perdido e adicione um novo.
            </p>
          </section>
          <section className="rounded-xl border border-[#D9DEE8] p-4">
            <h2 className="text-[15px] font-bold">Não tenho o segundo celular</h2>
            <p className="mt-1 text-sm leading-normal text-[#566074]">
              Não dá para recuperar por e-mail, e isso é de propósito: quem roubar a sua senha não consegue entrar. O acesso é refeito por fora do painel,
              pela conta de administração do banco de dados, que só você tem.
            </p>
          </section>
        </div>
        <button type="button" onClick={aoVoltar} className={CLASSE_DO_BOTAO}>Voltar para o código</button>
      </CartaoDaEtapa>
    </QuadroDeEntrada>
  );
}
