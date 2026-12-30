import { useAuth } from '../contexts/AuthContext';
import type { UserRole } from '../contexts/AuthContext';
import {
  resolveCompanyPlan,
  SMK_PLANS,
  evaluateSubscriptionStatus,
  OFFICIAL_SMOKING_PODS_COMPANY_ID,
  type SmkPlanId,
  type SmkPlanDefinition,
  type SubscriptionStatusInfo,
} from '../lib/plans';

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
    company?.id === OFFICIAL_SMOKING_PODS_COMPANY_ID ||
    user?.email?.toLowerCase() === 'smokingpodsoficial00@gmail.com' ||
    companyUser?.email?.toLowerCase() === 'smokingpodsoficial00@gmail.com' ||
    company?.email?.toLowerCase() === 'smokingpodsoficial00@gmail.com' ||
    company?.name?.toLowerCase().includes('smoking pods') ||
    isSuperAdmin;

  const isUnrestricted = isSmokingPodsOfficial || isSuperAdmin;
  const activePlan: SmkPlanId = isUnrestricted ? 'combo' : resolveCompanyPlan(company);
  const planDefinition: SmkPlanDefinition = SMK_PLANS[activePlan];

  // Travas reais por plano (sempre liberado e ilimitado para Matriz Smoking Pods, SuperAdmin, Pro e Fundador)
  const hasCatalogAccess: boolean = true;
  const maxCatalogItems: number | null = isUnrestricted ? null : planDefinition.maxCatalogItems;
  const canAccessCRM: boolean = isUnrestricted || planDefinition.canAccessCRM;
  const canAccessMarketing: boolean = isUnrestricted || planDefinition.canAccessMarketing;
  const canAccessSocios: boolean = isUnrestricted || planDefinition.canAccessSocios;
  const canAccessStagnantRadar: boolean = isUnrestricted || planDefinition.canAccessStagnantRadar;
  const canAccessReplenishment: boolean = isUnrestricted || planDefinition.canAccessReplenishment;
  const canAccessPromotions: boolean = isUnrestricted || planDefinition.canAccessPromotions;

  const subscriptionStatus: SubscriptionStatusInfo = evaluateSubscriptionStatus(
    company,
    isUnrestricted
  );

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
    planDefinition,
    hasCatalogAccess,
    maxCatalogItems,
    canAccessCRM,
    canAccessMarketing,
    canAccessSocios,
    canAccessStagnantRadar,
    canAccessReplenishment,
    canAccessPromotions,
    subscriptionStatus,
    canAccess,
    allowedTabs: ROLE_PERMISSIONS[role] || ['pedidos'],
  };
}
