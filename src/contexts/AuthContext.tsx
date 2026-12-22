import { createContext, useContext, useEffect, useState, ReactNode, useCallback, useRef } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { withAuthLockRetry } from '@/lib/authLock';
import { apagarTodosOsRascunhos } from '@/lib/rascunhoQuestionario';

interface Profile {
  id: string;
  user_id: string;
  nome: string;
  sobrenome: string;
  email: string;
  telefone?: string;
  crefito?: string;
  especialidade?: string;
  avatar_url?: string;
}

interface AuthContextType {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  authReady: boolean;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signUp: (email: string, password: string, nome: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<{ error: Error | null }>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [authReady, setAuthReady] = useState(false);
  // Já carregamos o perfil ao menos uma vez? Depois disso, um refresh de token
  // (que dispara ao VOLTAR pro app) não deve mais ligar o "loading" global —
  // senão a tela atual pisca o spinner e reinicia o que o usuário estava fazendo.
  const jaCarregouRef = useRef(false);

  const ensureProfessionalProfile = useCallback(async (currentUser: User) => {
    const { data: paciente, error: pacienteError } = await withAuthLockRetry(async () =>
      await supabase
        .from('pacientes')
        .select('id')
        .eq('user_id', currentUser.id)
        .maybeSingle()
    );

    if (pacienteError) throw pacienteError;
    if (paciente) return null;

    // Pacientes autônomos (cadastro pelo portal) não devem receber perfil de profissional.
    // Checa tanto a flag de metadata quanto a tabela portal_pacientes.
    if (currentUser.user_metadata?.is_patient === true) return null;
    // Cliente novo que volta do Google para o portal ainda não tem is_patient nem
    // ficha: criar perfil aqui fazia o login do portal tratá-lo como profissional.
    if (typeof window !== 'undefined' && /^\/(paciente|portaldocliente|portal)(\/|$)/.test(window.location.pathname)) return null;
    const { data: portalPaciente } = await supabase
      .from('portal_pacientes')
      .select('id')
      .eq('user_id', currentUser.id)
      .maybeSingle();
    if (portalPaciente) return null;

    const { data: existingProfile, error: profileError } = await withAuthLockRetry(async () =>
      await supabase
        .from('profiles')
        .select('*')
        .eq('user_id', currentUser.id)
        .maybeSingle()
    );

    if (profileError) throw profileError;
    if (existingProfile) return existingProfile;

    const rawName =
      typeof currentUser.user_metadata?.nome === 'string'
        ? currentUser.user_metadata.nome
        : typeof currentUser.user_metadata?.name === 'string'
          ? currentUser.user_metadata.name
          : currentUser.email?.split('@')[0] ?? 'Profissional';
    const [nome, ...sobrenomeParts] = rawName.trim().split(/\s+/).filter(Boolean);

    const { data: createdProfile, error: insertError } = await withAuthLockRetry(async () =>
      await supabase
        .from('profiles')
        .insert({
          user_id: currentUser.id,
          nome: nome || 'Profissional',
          sobrenome: sobrenomeParts.join(' '),
          email: currentUser.email ?? '',
        })
        .select('*')
        .single()
    );

    if (insertError) throw insertError;
    return createdProfile;
  }, []);

  const fetchProfile = useCallback(async (currentUser: User) => {
    try {
      const data = await ensureProfessionalProfile(currentUser);
      setProfile(data);
    } catch (error) {
      console.error('[Auth] Falha ao buscar perfil:', error);
      setProfile(null);
    } finally {
      jaCarregouRef.current = true;
      setLoading(false);
    }
  }, [ensureProfessionalProfile]);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (_event, nextSession) => {
        setSession(nextSession);
        setUser(nextSession?.user ?? null);
        setAuthReady(true);

        if (nextSession?.user) {
          // Só bloqueia a tela com o spinner no PRIMEIRO carregamento (login).
          // Em refresh de token ao voltar pro app, atualiza o perfil em segundo
          // plano — sem reiniciar a tela em que o usuário estava.
          if (!jaCarregouRef.current) setLoading(true);
          setTimeout(() => {
            void fetchProfile(nextSession.user);
          }, 0);
        } else {
          jaCarregouRef.current = false;
          setProfile(null);
          setLoading(false);
        }
      }
    );

    const bootstrapSession = async () => {
      try {
        const { data: { session: currentSession } } = await withAuthLockRetry(
          () => supabase.auth.getSession(),
          { maxAttempts: 5, baseDelayMs: 300 }
        );

        setSession(currentSession);
        setUser(currentSession?.user ?? null);
        setAuthReady(true);

        if (currentSession?.user) {
          await fetchProfile(currentSession.user);
        } else {
          setLoading(false);
        }
      } catch (error) {
        console.warn('[Auth] Sessão não restaurada (lock timeout?). O listener vai tentar novamente.', error);
        // Don't block the app – onAuthStateChange will fire when lock is released
        setSession(null);
        setUser(null);
        setProfile(null);
        setLoading(false);
        setAuthReady(true);
      }
    };

    void bootstrapSession();

    return () => subscription.unsubscribe();
  }, [fetchProfile]);

  const signIn = async (email: string, password: string) => {
    try {
      const { error } = await withAuthLockRetry(() =>
        supabase.auth.signInWithPassword({ email, password })
      );
      return { error };
    } catch (error) {
      return { error: error instanceof Error ? error : new Error('Falha ao autenticar.') };
    }
  };

  const signUp = async (email: string, password: string, nome: string) => {
    try {
      const { error } = await withAuthLockRetry(() =>
        supabase.auth.signUp({
          email,
          password,
          options: {
            data: { nome, account_type: 'professional' },
            emailRedirectTo: `${window.location.origin}/auth/confirm?next=/hoje`,
          },
        })
      );
      return { error };
    } catch (error) {
      return { error: error instanceof Error ? error : new Error('Falha ao cadastrar.') };
    }
  };

  const resetPassword = async (email: string) => {
    try {
      const { error } = await withAuthLockRetry(() =>
        supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/nova-senha`,
        })
      );
      return { error };
    } catch (error) {
      return { error: error instanceof Error ? error : new Error('Falha ao enviar e-mail de recuperação.') };
    }
  };

  const signOut = async () => {
    apagarTodosOsRascunhos();
    try {
      await withAuthLockRetry(() => supabase.auth.signOut());
    } catch (error) {
      console.error('[Auth] Falha ao sair da sessão:', error);
    }
  };

  return (
    <AuthContext.Provider value={{ user, session, profile, loading, authReady, signIn, signUp, signOut, resetPassword }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
