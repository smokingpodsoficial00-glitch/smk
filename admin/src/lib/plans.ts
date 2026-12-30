export type SmkPlanId = 'gestao' | 'combo' | 'fundador';

export interface SmkPlanDefinition {
  id: SmkPlanId;
  name: string;
  shortName: string;
  priceCartao: number;
  pricePix: number;
  cartaoDiscount: number;
  hasCatalog: boolean;
  maxCatalogItems: number | null; // null = ilimitado
  canAccessCRM: boolean;
  canAccessMarketing: boolean;
  canAccessSocios: boolean;
  canAccessStagnantRadar: boolean;
  canAccessReplenishment: boolean;
  canAccessPromotions: boolean;
  isFounder: boolean;
  badge?: string;
  description: string;
  features: string[];
}

export const OFFICIAL_SMOKING_PODS_COMPANY_ID = 'd7e1c479-32b4-40b8-b2d7-42fe4db1f8b5';
export const GESTAO_MAX_CATALOG_VARIATIONS = 25;
export const COMMERCIAL_WHATSAPP_NUMBER = '5511977300561';
export const OFFICIAL_PIX_KEY = 'cc0c1ec5-cf52-4481-ada0-af0a862a7462';
export const OFFICIAL_PIX_NAME = 'Eduardo de Oliveira Pizza';

export const SMK_PLANS: Record<SmkPlanId, SmkPlanDefinition> = {
  gestao: {
    id: 'gestao',
    name: 'SMK Gestão',
    shortName: 'SMK Gestão',
    priceCartao: 119.0,
    pricePix: 127.0,
    cartaoDiscount: 8.0,
    hasCatalog: true,
    maxCatalogItems: GESTAO_MAX_CATALOG_VARIATIONS,
    canAccessCRM: false,
    canAccessMarketing: false,
    canAccessSocios: false,
    canAccessStagnantRadar: false,
    canAccessReplenishment: false,
    canAccessPromotions: false,
    isFounder: false,
    description: 'Operação essencial completa + Catálogo Digital na Bio para até 25 variações/sabores ativos.',
    features: [
      'Painel Kanban de Pedidos, Venda Manual e Controle de Fiado',
      'Estoque com baixa automática e entrada de lotes',
      'Financeiro completo: Visão Geral, 24h, Faturamento, Caixa Real, Fechamento de Caixa e DRE',
      'Catálogo Digital na Bio com até 25 variações/sabores ativos (unidades livres)',
      'Carrinho de compras pronto direto no WhatsApp',
      'Suporte técnico via WhatsApp',
    ],
  },
  combo: {
    id: 'combo',
    name: 'SMK Pro',
    shortName: 'SMK Pro',
    priceCartao: 167.0,
    pricePix: 177.0,
    cartaoDiscount: 10.0,
    hasCatalog: true,
    maxCatalogItems: null,
    canAccessCRM: true,
    canAccessMarketing: true,
    canAccessSocios: true,
    canAccessStagnantRadar: true,
    canAccessReplenishment: true,
    canAccessPromotions: true,
    isFounder: false,
    badge: 'Carro-Chefe • Recomendado',
    description: 'Tudo do SMK Gestão + Catálogo Ilimitado com promoções, CRM 21d, Sócios, Radar Parado, Reposição e Marketing.',
    features: [
      'Tudo incluso no plano SMK Gestão',
      'Catálogo Digital na Bio ILIMITADO + Promoções e descontos de vitrine',
      'CRM completo: Ranking RFM, Histórico de Vendas e Follow-up de Recompra (21 dias)',
      'Divisão de Sócios, Pró-Labore e proteção do caixa de reposição',
      'Radar de Estoque Parado e Planejador de Reposição',
      'Módulo Marketing: Campanhas, Listas e Disparos',
      'Suporte Prioritário VIP via WhatsApp',
    ],
  },
  fundador: {
    id: 'fundador',
    name: 'SMK Pro — Oferta Fundador',
    shortName: 'SMK Pro Fundador',
    priceCartao: 137.0,
    pricePix: 147.0,
    cartaoDiscount: 10.0,
    hasCatalog: true,
    maxCatalogItems: null,
    canAccessCRM: true,
    canAccessMarketing: true,
    canAccessSocios: true,
    canAccessStagnantRadar: true,
    canAccessReplenishment: true,
    canAccessPromotions: true,
    isFounder: true,
    badge: 'Condição Fundador • 12 meses travados',
    description: 'SMK Pro completo e ilimitado para as 5 primeiras lojas fundadoras com mensalidade travada por 12 meses.',
    features: [
      'Tudo incluso no plano SMK Pro (Catálogo Ilimitado, CRM, Sócios, Radar Parado, Reposição e Marketing)',
      'Condição exclusiva das 5 primeiras vagas fundadoras',
      'Valor travado por 12 meses sem reajustes',
      'Promoções e descontos de vitrine no catálogo',
      'Suporte Prioritário VIP via WhatsApp',
    ],
  },
};

export function normalizePlanId(raw?: string | null): SmkPlanId {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'gestao') return 'gestao';
  if (val === 'fundador') return 'fundador';
  return 'combo';
}

export function resolveCompanyPlan(
  company?: { template_type?: string | null; payment_gateway?: any } | null
): SmkPlanId {
  const raw = company?.payment_gateway?.plan || company?.template_type;
  return normalizePlanId(raw);
}

export function formatPlanBRL(amount: number): string {
  return amount.toFixed(2).replace('.', ',');
}

export function getAsaasUrlForPlan(plan: SmkPlanId): string | null {
  const env = (import.meta as any).env || {};
  let raw = '';
  if (plan === 'gestao') {
    raw = env.VITE_ASAAS_GESTAO_URL || '';
  } else if (plan === 'fundador') {
    raw = env.VITE_ASAAS_FUNDADOR_URL || '';
  } else {
    raw = env.VITE_ASAAS_PRO_URL || env.VITE_ASAAS_COMBO_URL || '';
  }
  const trimmed = String(raw).trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

export function getPlanCheckoutAction(
  plan: SmkPlanId,
  customer?: { storeName?: string; managerName?: string; phone?: string; email?: string }
): { url: string; isAsaas: boolean } {
  const asaasUrl = getAsaasUrlForPlan(plan);
  if (asaasUrl) {
    return { url: asaasUrl, isAsaas: true };
  }

  const def = SMK_PLANS[plan];
  const lines = [
    `Olá! Quero assinar o plano *${def.name}* no cartão recorrente (*R$ ${formatPlanBRL(def.priceCartao)}/mês*${def.isFounder ? ' — condição fundador com valor travado por 12 meses' : ''}).`,
  ];
  if (customer?.storeName || customer?.managerName || customer?.phone || customer?.email) {
    lines.push('');
    lines.push('*Dados da Minha Loja:*');
    if (customer.storeName) lines.push(`• Loja: ${customer.storeName}`);
    if (customer.managerName) lines.push(`• Responsável: ${customer.managerName}`);
    if (customer.phone) lines.push(`• WhatsApp: ${customer.phone}`);
    if (customer.email) lines.push(`• E-mail: ${customer.email}`);
  }
  lines.push('');
  lines.push('Pode me enviar o link oficial do cartão para ativar meu acesso?');

  return {
    url: `https://wa.me/${COMMERCIAL_WHATSAPP_NUMBER}?text=${encodeURIComponent(lines.join('\n'))}`,
    isAsaas: false,
  };
}

export function getUpgradeToProWhatsAppUrl(storeName?: string | null, featureHint?: string | null): string {
  const def = SMK_PLANS.combo;
  const lojaLabel = storeName?.trim() ? ` da loja *${storeName.trim()}*` : '';
  const reason = featureHint?.trim() ? ` para liberar *${featureHint.trim()}*` : ' para liberar todos os recursos ilimitados';
  const msg =
    `Olá! Quero fazer upgrade${lojaLabel} do plano *SMK Gestão* para o *${def.name}* ` +
    `(R$ ${formatPlanBRL(def.priceCartao)}/mês no cartão ou R$ ${formatPlanBRL(def.pricePix)}/mês no Pix)${reason}!`;
  return `https://wa.me/${COMMERCIAL_WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`;
}

// ─── Controle Automático de Vencimento e Inadimplência (D-5, D-0, D+1..D+2, D+3) ───

export type SubscriptionBillingPhase = 'active' | 'expiring_soon' | 'grace_period' | 'suspended';

export interface SubscriptionStatusInfo {
  phase: SubscriptionBillingPhase;
  daysRemaining: number | null; // >0 faltam X dias, 0 vence hoje, <0 vencido há |X| dias
  daysOverdue: number;
  expiresAtIso: string | null;
  expiresAtLabel: string | null; // DD/MM/YYYY
  isSuspended: boolean;
  reason: 'manual_block' | 'overdue' | null;
}

function getSaoPauloMidnightUtcMs(dateInput: Date | string): number | null {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (!Number.isFinite(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(d);
  const map: Record<string, number> = {};
  for (const p of parts) {
    if (p.type === 'year' || p.type === 'month' || p.type === 'day') {
      map[p.type] = parseInt(p.value, 10);
    }
  }
  if (!map.year || !map.month || !map.day) return null;
  return Date.UTC(map.year, map.month - 1, map.day);
}

export function formatIsoDateBR(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return null;
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

export function getDefaultNewSubscriptionExpiryISO(days = 30): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

export function evaluateSubscriptionStatus(
  company?: {
    id?: string | null;
    is_active?: boolean | null;
    plan_expires_at?: string | null;
    billing_status?: string | null;
  } | null,
  isExempt = false
): SubscriptionStatusInfo {
  if (!company || isExempt || company.id === OFFICIAL_SMOKING_PODS_COMPANY_ID) {
    return {
      phase: 'active',
      daysRemaining: null,
      daysOverdue: 0,
      expiresAtIso: company?.plan_expires_at || null,
      expiresAtLabel: formatIsoDateBR(company?.plan_expires_at),
      isSuspended: false,
      reason: null,
    };
  }

  const expiresAtIso = company.plan_expires_at || null;
  const expiresAtLabel = formatIsoDateBR(expiresAtIso);

  if (company.is_active === false) {
    return {
      phase: 'suspended',
      daysRemaining: null,
      daysOverdue: 0,
      expiresAtIso,
      expiresAtLabel,
      isSuspended: true,
      reason: 'manual_block',
    };
  }

  // Contas existentes sem plan_expires_at preenchido (NULL) nunca sofrem bloqueio retroativo
  if (!expiresAtIso) {
    return {
      phase: 'active',
      daysRemaining: null,
      daysOverdue: 0,
      expiresAtIso: null,
      expiresAtLabel: null,
      isSuspended: false,
      reason: null,
    };
  }

  const todayMs = getSaoPauloMidnightUtcMs(new Date());
  const expiryMs = getSaoPauloMidnightUtcMs(expiresAtIso);
  if (todayMs === null || expiryMs === null) {
    return {
      phase: 'active',
      daysRemaining: null,
      daysOverdue: 0,
      expiresAtIso,
      expiresAtLabel,
      isSuspended: false,
      reason: null,
    };
  }

  const daysRemaining = Math.round((expiryMs - todayMs) / 86400000);

  if (daysRemaining <= -3) {
    return {
      phase: 'suspended',
      daysRemaining,
      daysOverdue: Math.abs(daysRemaining),
      expiresAtIso,
      expiresAtLabel,
      isSuspended: true,
      reason: 'overdue',
    };
  }

  if (daysRemaining < 0) {
    // D+1 e D+2 (tolerância de 48h)
    return {
      phase: 'grace_period',
      daysRemaining,
      daysOverdue: Math.abs(daysRemaining),
      expiresAtIso,
      expiresAtLabel,
      isSuspended: false,
      reason: null,
    };
  }

  if (daysRemaining <= 5) {
    // D-5 até D-0
    return {
      phase: 'expiring_soon',
      daysRemaining,
      daysOverdue: 0,
      expiresAtIso,
      expiresAtLabel,
      isSuspended: false,
      reason: null,
    };
  }

  return {
    phase: 'active',
    daysRemaining,
    daysOverdue: 0,
    expiresAtIso,
    expiresAtLabel,
    isSuspended: false,
    reason: null,
  };
}
