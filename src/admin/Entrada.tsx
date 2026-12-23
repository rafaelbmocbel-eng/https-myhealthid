import { useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { CartaoDaEtapa, CLASSE_DO_BOTAO, CLASSE_DO_CAMPO, EtapaChip, MensagemDeErro, QuadroDeEntrada } from '@/admin/Quadro';

export default function Entrada() {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function entrar(evento: FormEvent) {
    evento.preventDefault();
    if (enviando) return;
    setEnviando(true);
    setErro(null);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: senha });
    setEnviando(false);
    if (!error) return;
    // Mesma frase para qualquer falha de senha: a tela não revela se o e-mail existe.
    setErro(error.status === 429 ? 'Muitas tentativas seguidas. Espere um minuto e tente de novo.' : 'E-mail ou senha incorretos.');
  }

  return (
    <QuadroDeEntrada>
      <CartaoDaEtapa>
        <div className="flex flex-col gap-2.5">
          <EtapaChip etapa={1} />
          <h1 className="text-[28px] font-bold leading-[1.15] tracking-[-0.01em]">Entrar no painel</h1>
          <p className="text-[15px] leading-normal text-[#566074]">Use o e-mail e a senha da conta do dono.</p>
        </div>
        <form onSubmit={entrar} className="flex flex-col gap-6">
          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5 text-sm font-semibold">
              E-mail
              <input type="email" required autoComplete="username" placeholder="seu@email.com" value={email} onChange={(e) => setEmail(e.target.value)} className={CLASSE_DO_CAMPO} />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold">
              Senha
              <input type="password" required autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} className={CLASSE_DO_CAMPO} />
            </label>
          </div>
          <MensagemDeErro texto={erro} />
          <button type="submit" disabled={enviando || !email || !senha} className={CLASSE_DO_BOTAO}>
            {enviando && <Loader2 className="h-4 w-4 animate-spin" />}
            Continuar
          </button>
        </form>
        <p className="text-center text-[13px] leading-normal text-[#566074]">Depois da senha, o painel pede o código do seu celular.</p>
      </CartaoDaEtapa>
    </QuadroDeEntrada>
  );
}
