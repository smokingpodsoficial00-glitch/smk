export type SmkPlanId = 'gestao' | 'combo' | 'fundador';

export interface SmkPlanDefinition {
  id: SmkPlanId;
  name: string;
  shortName: string;
  priceCartao: number;
  pricePix: number;
  cartaoDiscount: number;
  hasCatalog: boolean;
  isFounder: boolean;
  badge?: string;
  description: string;
  features: string[];
}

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
    hasCatalog: false,
    isFounder: false,
    description: 'Gestão completa de pedidos, estoque, financeiro/DRE, fiado, sócios e CRM de recompra.',
    features: [
      'Painel Kanban de Pedidos (Preparando, Em Rota, Entregue)',
      'Controle de Estoque com baixa automática por venda',
      'Financeiro completo, DRE, Caixa Real e Lucro Líquido por produto',
      'Controle de Fiado com baixa e histórico de quitações',
      'Divisão de Sócios e proteção do caixa de reposição',
      'Radar de Estoque Parado e alerta de recompra no CRM (ciclo de 21 dias)',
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
    isFounder: false,
    badge: 'Mais Vendido • Recomendado',
    description: 'Tudo do SMK Gestão + Catálogo Digital Oficial na Bio sincronizado em tempo real.',
    features: [
      'Tudo incluso no plano SMK Gestão',
      'Catálogo Digital Oficial na Bio sincronizado em tempo real',
      'Carrinho de compras pronto direto no WhatsApp',
      'Fotos dos modelos e sabores atualizados automaticamente',
      'Zero retrabalho digitando lista de sabores no WhatsApp',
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
    isFounder: true,
    badge: 'Condição Fundador • 12 meses travados',
    description: 'SMK Pro completo para as 5 primeiras lojas fundadoras com mensalidade travada por 12 meses.',
    features: [
      'Tudo incluso no plano SMK Pro (Gestão + Catálogo Digital na Bio)',
      'Condição exclusiva das 5 primeiras vagas fundadoras',
      'Valor travado por 12 meses sem reajustes',
      'Estoque e sabores sincronizados em tempo real no catálogo',
      'Carrinho de compras pronto direto no WhatsApp',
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

export function getUpgradeToProWhatsAppUrl(storeName?: string | null): string {
  const def = SMK_PLANS.combo;
  const lojaLabel = storeName?.trim() ? ` da loja *${storeName.trim()}*` : '';
  const msg =
    `Olá! Quero fazer upgrade${lojaLabel} do plano *SMK Gestão* para o *${def.name}* ` +
    `(R$ ${formatPlanBRL(def.priceCartao)}/mês no cartão ou R$ ${formatPlanBRL(def.pricePix)}/mês no Pix) ` +
    `para liberar meu Catálogo Digital na Bio!`;
  return `https://wa.me/${COMMERCIAL_WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`;
}
