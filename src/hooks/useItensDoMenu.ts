import {
  CalendarDays, Users, Settings, MessageCircle,
  Sun, DollarSign, Store, ClipboardList, LayoutGrid, ShoppingCart, Building2, Award, Gift, Receipt, UsersRound, type LucideIcon,
} from 'lucide-react';
import { useClinicaContext } from '@/hooks/useClinicaContext';
import { useEhAdministradorDaClinica } from '@/hooks/useEhAdministradorDaClinica';
import { useEhDonoFiscal } from '@/hooks/useEhDonoFiscal';
import { useIsSuperAdmin } from '@/hooks/useIsSuperAdmin';
import { useServicosAtivos } from '@/hooks/useServicosAtivos';
import { usePlanoAtivo, temAcessoModulo } from '@/hooks/usePlanoAtivo';

type ServiceKey = 'eventos';

export interface ItemDoMenu {
  label: string;
  href: string;
  icon: LucideIcon;
  hasBadge?: boolean;
  vitrineBadge?: boolean;
  chancelaBadge?: boolean;
  /** Aviso com a quantidade de trocas de bônus esperando entrega. */
  bonusBadge?: boolean;
  serviceKey?: ServiceKey;
  modulo?: string;
  /** Recepção não vê o cartão de cuidado dos clientes (só o profissional que atende e o administrador). */
  ocultoParaRecepcao?: boolean;
  /** A recepção não vê os cartões, então tem esta página só com as trocas de bônus para entregar. */
  soParaRecepcao?: boolean;
  /** Notas fiscais são do administrador da clínica ou de quem atende sozinho; a equipe não vê. */
  soParaDonoFiscal?: boolean;
  /** A visão da equipe é só de quem administra uma clínica; quem atende sozinho não tem equipe. */
  soParaAdministradorDaClinica?: boolean;
  separatorAfter?: boolean;
  match?: string;
  queryFlag?: string;
  queryExclude?: string;
}

// UMA home só: "Hoje". O painel clínico completo (/inicio-app) é alcançado
// pelos tiles da própria Hoje — não concorre mais no menu.
export const ITENS_DO_MENU: ItemDoMenu[] = [
  { label: 'Hoje', href: '/hoje', icon: Sun },
  { label: 'Agenda', href: '/agenda', icon: CalendarDays, hasBadge: true, modulo: 'agenda' },
  // Pacientes só fica ativo quando NÃO está na sub-aba financeira (senão colidia
  // com o item "Financeiro", que abre /pacientes?tab=financeiro).
  { label: 'Pacientes', href: '/pacientes', icon: Users, modulo: 'pacientes', queryExclude: 'tab=financeiro' },
  { label: 'Cartões', href: '/cartoes-dos-clientes', icon: Award, ocultoParaRecepcao: true, bonusBadge: true },
  { label: 'Trocas de bônus', href: '/trocas-de-bonus', icon: Gift, soParaRecepcao: true, bonusBadge: true },
  { label: 'Aplicações', href: '/aplicacoes', icon: LayoutGrid, modulo: 'aplicacoes' },
  // Zap navega pra /crm/inbox (redireciona pra /crm?tab=inbox → pathname /crm).
  { label: 'Zap', href: '/crm/inbox', icon: MessageCircle, separatorAfter: true, modulo: 'crm', match: '/crm' },
  { label: 'Financeiro', href: '/pacientes?tab=financeiro', icon: DollarSign, modulo: 'financeiro_avancado', match: '/pacientes', queryFlag: 'tab=financeiro' },
  { label: 'Minhas vendas', href: '/minhas-vendas', icon: ShoppingCart },
  { label: 'Notas fiscais', href: '/notas-fiscais', icon: Receipt, soParaDonoFiscal: true },
  // Aparece para quem tem o plano Clínica e para quem já é da equipe de uma clínica (sem plano próprio).
  { label: 'Minha clínica', href: '/clinica', icon: Building2, modulo: 'multi_profissional' },
  { label: 'Equipe da clínica', href: '/equipe-da-clinica', icon: UsersRound, soParaAdministradorDaClinica: true },
  { label: 'Controle CASSI', href: '/controle-cassi', icon: ClipboardList },
  { label: 'Vitrine', href: '/vitrine', icon: Store, vitrineBadge: true, separatorAfter: true, modulo: 'funil_vendas' },
  // Exercícios, Chancela e Admin ficam dentro de Configurações; o aviso de planos aguardando chancela fica neste item.
  { label: 'Configurações', href: '/configuracoes', icon: Settings, chancelaBadge: true },
];

export function itemEstaAtivo(
  item: Pick<ItemDoMenu, 'href' | 'match' | 'queryFlag' | 'queryExclude'>,
  pathname: string,
  search: string,
): boolean {
  const base = item.match ?? item.href;
  const pathOk = base === '/' ? pathname === '/' : pathname.startsWith(base);
  if (!pathOk) return false;
  if (item.queryFlag && !search.includes(item.queryFlag)) return false;
  if (item.queryExclude && search.includes(item.queryExclude)) return false;
  return true;
}

/** Itens do menu do profissional que o plano e o serviço do usuário liberam (mesma regra no menu lateral e na barra de baixo). */
export function useItensDoMenu(): ItemDoMenu[] {
  const { servicos } = useServicosAtivos();
  const isSuperAdmin = useIsSuperAdmin();
  const { data: plano } = usePlanoAtivo();
  const { contexto: contextoClinica } = useClinicaContext();
  const recepcao = contextoClinica?.papel === 'recepcao';
  const donoFiscal = useEhDonoFiscal();
  const administradorDaClinica = useEhAdministradorDaClinica();
  return ITENS_DO_MENU.filter(item =>
    !(item.ocultoParaRecepcao && recepcao) &&
    !(item.soParaRecepcao && !recepcao) &&
    !(item.soParaDonoFiscal && !donoFiscal) &&
    !(item.soParaAdministradorDaClinica && !administradorDaClinica) &&
    (!item.serviceKey || servicos[item.serviceKey]) &&
    (!item.modulo || isSuperAdmin || temAcessoModulo(plano, item.modulo) || (item.href === '/clinica' && !!contextoClinica)),
  );
}
