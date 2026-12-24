import { useState } from 'react';
import { TERMO_LGPD_CURTO } from '@/lib/lgpd/termo';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Eye, EyeOff, Loader2, UserPlus, CheckCircle2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import LogoIcon from '@/components/LogoIcon';
import logoFull from '@/assets/logo-myhealthid-horizontal.png';
import { useUtmCapture, getCapturedUtm } from '@/hooks/useUtmCapture';
import { corpoDoConvite, textoDoNomeVisivel, textoDoBonus, type ConviteRecebido } from '@/lib/convitePublico';

interface CadastroClienteProps {
  slug?: string;
  convite?: ConviteRecebido;
}

export default function CadastroCliente({ slug: slugDoConvite, convite }: CadastroClienteProps = {}) {
  useUtmCapture();
  const params = useParams<{ slug: string }>();
  const slug = slugDoConvite ?? params.slug;
  const navigate = useNavigate();
  const { toast } = useToast();

  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [aceitouTermos, setAceitouTermos] = useState(false);
  const [nomeVisivel, setNomeVisivel] = useState(false);
  const [form, setForm] = useState({ nome: '', email: '', telefone: '', password: '' });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slug) return;
    if (!aceitouTermos) {
      toast({ title: 'Aceite os termos LGPD para continuar', variant: 'destructive' });
      return;
    }
    const telDigits = form.telefone.replace(/\D/g, '');
    if (telDigits.length < 10) {
      toast({ title: 'WhatsApp / telefone obrigatório', description: 'Usaremos para lembretes e comunicações.', variant: 'destructive' });
      return;
    }
    setSubmitting(true);

    try {
      const utm = getCapturedUtm();
      const res = await supabase.functions.invoke('register-patient', {
        body: {
          slug,
          nome: form.nome,
          email: form.email,
          telefone: form.telefone,
          password: form.password,
          lgpd_aceite: true,
          origem_utm: utm || null,
          ...(convite ? { convite: corpoDoConvite(convite, nomeVisivel) } : {}),
        },
      });

      if (res.error || res.data?.error) {
        const msg = res.data?.error || 'Tente novamente.';
        toast({
          title: msg.includes('inválido') ? 'Link inválido' : 'Erro no cadastro',
          description: msg,
          variant: 'destructive',
        });
        setSubmitting(false);
        return;
      }

      setSuccess(true);

      // Auto-login
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: form.email,
        password: form.password,
      });

      if (signInErr) {
        toast({
          title: 'Cadastro realizado!',
          description: 'Agora entre no portal com seu e-mail e senha.',
        });
        setTimeout(() => navigate('/paciente/login'), 2000);
      } else {
        toast({ title: 'Bem-vindo(a)!', description: 'Redirecionando ao seu portal...' });
        setTimeout(() => navigate('/paciente/dashboard', { replace: true }), 1500);
      }
    } catch {
      toast({ title: 'Erro', description: 'Erro de conexão. Tente novamente.', variant: 'destructive' });
      setSubmitting(false);
    }
  };

  if (success) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background p-6 text-center gap-4">
        <div className="w-16 h-16 rounded-full bg-emerald-100 dark:bg-emerald-900/30 flex items-center justify-center">
          <CheckCircle2 className="h-8 w-8 text-emerald-600" />
        </div>
        <h1 className="text-xl font-bold text-foreground">Cadastro realizado!</h1>
        <p className="text-sm text-muted-foreground">Redirecionando ao portal...</p>
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] flex flex-col lg:flex-row bg-background">
      {/* Branding panel (desktop) */}
      <div
        className="hidden md:flex flex-col lg:w-1/2 p-8 lg:p-12 justify-between"
        style={{ background: 'linear-gradient(160deg, hsl(213 55% 16%) 0%, hsl(213 55% 8%) 100%)' }}
      >
        <div className="flex items-center gap-3">
          <LogoIcon size={44} />
          <div>
            <div className="text-sm font-black text-white tracking-wide">
              My Health <span style={{ color: 'hsl(190 85% 50%)' }}>ID</span>
            </div>
            <div className="text-xs text-white/50">Portal do Paciente</div>
          </div>
        </div>
        <div>
          {convite ? (
            <h2 className="text-3xl lg:text-4xl font-black text-white leading-tight mb-4">
              {convite.primeiroNome} convidou você para<br />
              <span style={{ color: 'hsl(190 85% 50%)' }}>cuidar da saúde junto</span>
            </h2>
          ) : (
            <h2 className="text-3xl lg:text-4xl font-black text-white leading-tight mb-4">
              Comece sua jornada de<br />
              <span style={{ color: 'hsl(190 85% 50%)' }}>saúde integrada</span>
            </h2>
          )}
          <p className="text-white/60 text-sm leading-relaxed max-w-md">
            Cadastre-se para acessar seu portal personalizado com evolução, exercícios guiados, agenda interativa e muito mais.
          </p>
          <div className="mt-8 grid grid-cols-2 gap-3">
            {[
              { icon: '📊', label: 'Evolução & MyID' },
              { icon: '🏋️', label: 'Exercícios Guiados' },
              { icon: '📅', label: 'Agenda Interativa' },
              { icon: '💊', label: 'Diário de Saúde' },
            ].map(f => (
              <div key={f.label} className="flex items-center gap-2 text-white/50 text-xs bg-white/5 rounded-lg px-3 py-2">
                <span>{f.icon}</span>
                <span>{f.label}</span>
              </div>
            ))}
          </div>
        </div>
        <p className="text-white/20 text-xs">My Health ID © 2026</p>
      </div>

      {/* Mobile header */}
      <div className="md:hidden w-full py-4 px-4 shrink-0 bg-white border-b border-border/40">
        <img src={logoFull} alt="My Health ID — Sua saúde, sua identidade." className="w-full max-w-[300px] mx-auto h-auto object-contain" />
      </div>

      {/* Form panel */}
      <div className="flex-1 flex items-center justify-center p-4 sm:p-6 lg:p-8 overflow-y-auto">
        <div className="w-full max-w-sm">
          <div className="text-center mb-5">
            <div className="inline-flex items-center justify-center w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-primary/10 mb-3">
              <UserPlus className="h-6 w-6 sm:h-7 sm:w-7 text-primary" />
            </div>
            <h1 className="text-lg sm:text-xl font-black text-foreground">
              {convite ? `${convite.primeiroNome} convidou você` : 'Criar sua conta'}
            </h1>
            <p className="text-muted-foreground text-xs mt-1">
              {convite ? textoDoBonus(convite.bonus) : 'Preencha seus dados para acessar o portal do paciente'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="nome" className="text-xs">Nome completo</Label>
              <Input
                id="nome"
                placeholder="Seu nome completo"
                value={form.nome}
                onChange={(e) => setForm(f => ({ ...f, nome: e.target.value }))}
                required
                className="h-11 rounded-xl text-[16px] sm:text-sm"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="email" className="text-xs">E-mail</Label>
              <Input
                id="email"
                type="email"
                placeholder="seu@email.com"
                value={form.email}
                onChange={(e) => setForm(f => ({ ...f, email: e.target.value }))}
                required
                className="h-11 rounded-xl text-[16px] sm:text-sm"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="telefone" className="text-xs">WhatsApp / Telefone *</Label>
              <Input
                id="telefone"
                type="tel"
                placeholder="(11) 98765-4321"
                value={form.telefone}
                onChange={(e) => setForm(f => ({ ...f, telefone: e.target.value }))}
                required
                className="h-11 rounded-xl text-[16px] sm:text-sm"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="password" className="text-xs">Senha</Label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Mínimo 8 caracteres"
                  value={form.password}
                  onChange={(e) => setForm(f => ({ ...f, password: e.target.value }))}
                  required
                  minLength={8}
                  className="pr-10 h-11 rounded-xl text-[16px] sm:text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <label className="flex items-start gap-2 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={aceitouTermos}
                onChange={(e) => setAceitouTermos(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-border accent-primary"
              />
              <span className="text-[11px] text-muted-foreground leading-snug">
                {TERMO_LGPD_CURTO}
              </span>
            </label>

            {convite && (
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={nomeVisivel}
                  onChange={(e) => setNomeVisivel(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-border accent-primary"
                />
                <span className="text-[11px] text-muted-foreground leading-snug">
                  {textoDoNomeVisivel(convite.primeiroNome)}
                </span>
              </label>
            )}

            <Button type="submit" className="w-full h-11 rounded-xl font-bold text-sm" disabled={submitting || !aceitouTermos}>
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : convite ? 'Criar minha conta' : 'Cadastrar e acessar portal'}
            </Button>
            {convite && convite.bonus > 0 && (
              <p className="text-center text-[11px] text-muted-foreground">
                Os bônus entram depois da sua primeira sessão feita.
              </p>
            )}
          </form>

          <p className="text-center text-[11px] text-muted-foreground mt-4">
            Já tem conta?{' '}
            <button
              onClick={() => navigate('/paciente/login')}
              className="font-semibold hover:underline"
              style={{ color: 'hsl(190 85% 50%)' }}
            >
              Entrar
            </button>
          </p>
        </div>
      </div>

      <p className="md:hidden text-center text-[10px] text-muted-foreground/40 py-3 shrink-0">
        My Health ID © 2026
      </p>
    </div>
  );
}
