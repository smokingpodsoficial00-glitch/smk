import { useAuth } from '../contexts/AuthContext';
import type { UserRole } from '../contexts/AuthContext';

export const ROLE_PERMISSIONS: Record<UserRole, string[]> = {
  admin:      ['pedidos', 'financeiro', 'estoque', 'clientes', 'marketing', 'socios', 'configuracoes', 'usuarios'],
  gerente:    ['pedidos', 'estoque', 'clientes', 'marketing'],
  atendente:  ['pedidos'],
  financeiro: ['financeiro', 'socios'],
  estoquista: ['estoque'],
};

export function usePermissions() {
  const { role, isSuperAdmin, user, company, companyUser } = useAuth();

  // Verifica se o usuário logado é da conta proprietária da Smoking Pods (Master)
  const isSmokingPodsOfficial = 
    user?.email?.toLowerCase() === 'smokingpodsoficial00@gmail.com' ||
    companyUser?.email?.toLowerCase() === 'smokingpodsoficial00@gmail.com' ||
    company?.email?.toLowerCase() === 'smokingpodsoficial00@gmail.com' ||
    company?.name?.toLowerCase().includes('smoking pods') ||
    isSuperAdmin;

  const canAccess = (tabOrRoute: string): boolean => {
    // Rotas exclusivas da conta principal Smoking Pods (Master) — não aparecem para outros clientes do SaaS
    if (tabOrRoute === 'gestao-saas' || tabOrRoute === 'atacado') {
      return isSmokingPodsOfficial;
    }

    if (isSuperAdmin) return true;
    const allowedTabs = ROLE_PERMISSIONS[role] || ['pedidos'];
    return allowedTabs.includes(tabOrRoute);
  };

  return {
    role,
    isSuperAdmin,
    isSmokingPodsOfficial,
    isMasterAdmin: isSmokingPodsOfficial,
    canAccess,
    allowedTabs: ROLE_PERMISSIONS[role] || ['pedidos'],
  };
}

