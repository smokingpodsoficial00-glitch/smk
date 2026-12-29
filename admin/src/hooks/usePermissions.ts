import { useAuth } from '../contexts/AuthContext';
import type { UserRole } from '../contexts/AuthContext';
import { resolveCompanyPlan, type SmkPlanId } from '../lib/plans';

export const ROLE_PERMISSIONS: Record<UserRole, string[]> = {
  admin:      ['pedidos', 'financeiro', 'estoque', 'clientes', 'marketing', 'socios', 'configuracoes', 'usuarios'],
  gerente:    ['pedidos', 'estoque', 'clientes', 'marketing'],
  atendente:  ['pedidos'],
  financeiro: ['financeiro', 'socios'],
  estoquista: ['estoque'],
};

const OFFICIAL_SMOKING_PODS_COMPANY_ID = 'd7e1c479-32b4-40b8-b2d7-42fe4db1f8b5';

export function usePermissions() {
  const { role, isSuperAdmin, user, company, companyUser } = useAuth();

  // Verifica se o usuário logado é da conta proprietária da Smoking Pods (Master)
  const isSmokingPodsOfficial = 
    company?.id === OFFICIAL_SMOKING_PODS_COMPANY_ID ||
    user?.email?.toLowerCase() === 'smokingpodsoficial00@gmail.com' ||
    companyUser?.email?.toLowerCase() === 'smokingpodsoficial00@gmail.com' ||
    company?.email?.toLowerCase() === 'smokingpodsoficial00@gmail.com' ||
    company?.name?.toLowerCase().includes('smoking pods') ||
    isSuperAdmin;

  const activePlan: SmkPlanId = resolveCompanyPlan(company);

  // Plan Gating real: Catálogo Digital liberado para Matriz Oficial, SuperAdmin ou planos Pro / Fundador
  const hasCatalogAccess: boolean =
    isSmokingPodsOfficial || isSuperAdmin || activePlan !== 'gestao';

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
    activePlan,
    hasCatalogAccess,
    canAccess,
    allowedTabs: ROLE_PERMISSIONS[role] || ['pedidos'],
  };
}


