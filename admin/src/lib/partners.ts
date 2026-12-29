import { supabase } from "@/lib/supabase";
import { isOrderNational, extractNationalInfo } from "./nationalSales";
import { isCompanyEntityPartner, isCompanyExpenseTransaction } from "./partnerPayroll";
import {
  calculateUnifiedFinancials,
  type UnifiedFinancialOverview,
  type StockValuationOverview,
  type RealCashOverview,
  type OperationalEquityOverview,
  type CapTableOverview,
  type PartnerEquityShare,
  calculateStockValuation,
  calculateRealCashOverview,
  calculateCapTable
} from "./unifiedFinancialEngine";
import { buildDefaultPayrollConfig, type PayrollConfig } from "./partnerPayroll";

export type PartnerTransactionType = 
  | 'APORTE'              // Entrada de capital novo do sócio na empresa (Altera Capital e % de Equity)
  | 'RETIRADA_CAPITAL'    // Retirada de capital investido pelo sócio (Reduz Capital e % de Equity)
  | 'DISTRIBUICAO_LUCRO'  // Dividendos pagos ao sócio (Saída de caixa)
  | 'PRO_LABORE'          // Remuneração / Salário dos sócios (Saída de caixa / distribuição de lucro)
  | 'COMPRA_ESTOQUE'      // Compra de pods com caixa
  | 'DESPESA_OPERACIONAL' // Custo / Despesa operacional da empresa
  | 'REINVESTIMENTO_LUCRO';

export interface Partner {
  id: string;
  company_id?: string | null;
  name: string;
  email?: string | null;
  phone?: string | null;
  role: string;
  avatar_color: string;
  is_active: boolean;
  notes?: string | null;
  created_at: string;
  updated_at?: string | null;
}

export interface PartnerTransaction {
  id: string;
  company_id?: string | null;
  partner_id?: string | null;
  partner_name?: string | null;
  type: PartnerTransactionType;
  amount: number;
  date: string; // YYYY-MM-DD (Data efetiva)
  description: string;
  destination_category: string; // Origem/destino financeiro (CAIXA_GERAL, ESTOQUE, PAGO_PELO_SOCIO, CONTA_SOCIO, OPERACAO, FUNDO_REINVESTIMENTO)
  payment_status?: 'PAGO' | 'PENDENTE' | null; // Status de pagamento quando aplicável
  idempotency_key?: string | null;
  created_at: string;
}

export interface PartnerTransactionIntegrityIssue {
  transactionId: string;
  issueType:
    | 'MISSING_OR_FOREIGN_COMPANY_ID'
    | 'UNLINKED_PARTNER_ID'
    | 'UNCLASSIFIED_TYPE_OR_CATEGORY'
    | 'INVALID_AMOUNT_OR_DATE'
    | 'DUPLICATE_CANDIDATE'
    | 'PERSONAL_PARTNER_EXPENSE';
  description: string;
  transaction: PartnerTransaction;
}

export interface PartnerTransactionIntegrityReport {
  totalEvaluated: number;
  validCount: number;
  issuesCount: number;
  missingCompanyId: PartnerTransactionIntegrityIssue[];
  unlinkedPartnerTransactions: PartnerTransactionIntegrityIssue[];
  unclassifiedOrInvalidType: PartnerTransactionIntegrityIssue[];
  invalidAmountOrDate: PartnerTransactionIntegrityIssue[];
  duplicateCandidates: PartnerTransactionIntegrityIssue[];
  personalPartnerExpenses: PartnerTransactionIntegrityIssue[];
  isFullyConsistent: boolean;
}

export interface PartnerFinancialMetrics {
  partner: Partner;
  equityPercentage: number; // Derivado: (netCapitalInvested / totalNetCapitalInvested) * 100
  grossCapitalContributed: number; // Soma de APORTE do sócio
  capitalWithdrawn: number; // Soma de RETIRADA_CAPITAL do sócio
  netCapitalInvested: number; // Aportes - Retiradas
  dividendsReceived: number;
  proLaboreReceived: number;
  
  // PROJEÇÃO AUTOMÁTICA DE LUCRO SOBRE O CAPITAL (Consumindo a Margem Oficial do Financeiro)
  officialProfitMarginPct: number; // Margem oficial consumida da Inteligência Financeira
  projectedProfit: number; // Capital Investido * (Margem Oficial / 100)
  projectedEconomicEquity: number; // Capital Investido + Lucro Projetado
  projectedROI: number; // (Lucro Projetado / Capital Investido) * 100 (equivalente à Margem %)
  
  // RESULTADO REAL HISTÓRICO & PATRIMÔNIO REAL (Consumido da Inteligência Financeira)
  partnerEconomicEquity: number; // companyEconomicEquity * (equityPercentage / 100)
  economicProfitShare: number; // netProfitRealized * (equityPercentage / 100) -> "Parcela do Lucro Realizado"
  economicGain: number; // partnerEconomicEquity - netCapitalInvested
  simplifiedROI: number; // (economicGain / netCapitalInvested) * 100
  stockCostShare: number; // stockAssetCost * (equityPercentage / 100)
  stockRetailShare: number; // stockAssetRetail * (equityPercentage / 100)
  stockPodUnitsEquivalent: number; // stockAssetUnits * (equityPercentage / 100)
}

export interface CompanyFinancialOverview {
  // 1. Dados Financeiros Oficiais (FONTE ÚNICA: DRE da Inteligência Financeira)
  grossRevenue: number; // Faturamento Bruto Real
  cmv: number; // Custo Reposição (CMV)
  logisticsFee: number; // Frete Total (Logística)
  operationalExpenses: number; // Marketing (Meta Ads) e outras despesas
  netProfitRealized: number; // Lucro Líquido Real das Vendas
  netProfitMarginPct: number; // Margem líquida calculada no DRE
  officialProfitMarginPct: number; // MARGEM OFICIAL ATIVA UTILIZADA PARA PROJEÇÕES
  retainedProfit: number;
  totalOrdersCount: number;
  totalPodsSold: number;

  // 2. Projeções Totais da Sociedade (Baseadas na Margem Oficial)
  companyTotalProjectedProfit: number; // Total de Lucro Projetado para todos os aportes
  companyTotalProjectedEquity: number; // Total de Capital + Lucro Projetado

  // 3. Estoque Oficial
  stockAssetUnits: number; // Pods no estoque ativo
  stockAssetCost: number; // Custo dos Pods na Prateleira
  stockAssetRetail: number; // Valor de Venda do Estoque
  stockPotentialGrossMargin: number; // Lucro Potencial do Estoque

  // 4. Tesouraria & Caixa
  netCashAvailable: number; // Saldo em Conta / Caixa Disponível Oficial
  realCash: number; // Caixa Real = Faturamento Bruto - Total Gasto em Reposições de Estoque
  stockPurchases: number; // Total acumulado gasto em reposições de estoque

  // 5. Patrimônio Oficial da Loja (FONTE DE VERDADE: Caixa em Conta + Venda Total do Estoque)
  companyEconomicEquity: number;

  // 6. Estrutura Societária (Cap Table Automático)
  totalNetCapitalInvested: number;
  totalEquitySum: number;
  isCapTableBalanced: boolean;
  hasDefinedCapital: boolean;
  partnerMetrics: PartnerFinancialMetrics[];
}

export const TRANSACTION_TYPE_CONFIG: Record<PartnerTransactionType, {
  label: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  isPartnerSpecific: boolean;
  cashFlowImpact: 'ENTRADA' | 'SAIDA' | 'NEUTRO';
  altersCapital: boolean;
  descriptionPlaceholder: string;
}> = {
  APORTE: {
    label: 'Aporte de Capital',
    badgeBg: 'bg-emerald-500/10',
    badgeText: 'text-emerald-400',
    badgeBorder: 'border-emerald-500/20',
    isPartnerSpecific: true,
    cashFlowImpact: 'ENTRADA',
    altersCapital: true,
    descriptionPlaceholder: 'Ex: Aporte de capital do sócio'
  },
  RETIRADA_CAPITAL: {
    label: 'Retirada de Capital',
    badgeBg: 'bg-rose-500/10',
    badgeText: 'text-rose-400',
    badgeBorder: 'border-rose-500/20',
    isPartnerSpecific: true,
    cashFlowImpact: 'SAIDA',
    altersCapital: true,
    descriptionPlaceholder: 'Ex: Retirada de capital do sócio'
  },
  DISTRIBUICAO_LUCRO: {
    label: 'Distribuição de Lucro',
    badgeBg: 'bg-amber-500/10',
    badgeText: 'text-amber-400',
    badgeBorder: 'border-amber-500/20',
    isPartnerSpecific: true,
    cashFlowImpact: 'SAIDA',
    altersCapital: false,
    descriptionPlaceholder: 'Ex: Pagamento de dividendos'
  },
  PRO_LABORE: {
    label: 'Salário / Pró-Labore',
    badgeBg: 'bg-purple-500/10',
    badgeText: 'text-purple-400',
    badgeBorder: 'border-purple-500/20',
    isPartnerSpecific: true,
    cashFlowImpact: 'SAIDA',
    altersCapital: false,
    descriptionPlaceholder: 'Ex: Pagamento de salário do sócio'
  },
  COMPRA_ESTOQUE: {
    label: 'Compra de Estoque (Lote)',
    badgeBg: 'bg-blue-500/10',
    badgeText: 'text-blue-400',
    badgeBorder: 'border-blue-500/20',
    isPartnerSpecific: false,
    cashFlowImpact: 'SAIDA',
    altersCapital: false,
    descriptionPlaceholder: 'Ex: Pagamento de lote'
  },
  DESPESA_OPERACIONAL: {
    label: 'Custo da Empresa',
    badgeBg: 'bg-orange-500/10',
    badgeText: 'text-orange-400',
    badgeBorder: 'border-orange-500/20',
    isPartnerSpecific: false,
    cashFlowImpact: 'SAIDA',
    altersCapital: false,
    descriptionPlaceholder: 'Ex: Embalagens, taxas, tráfego pago'
  },
  REINVESTIMENTO_LUCRO: {
    label: 'Reinvestimento de Lucro',
    badgeBg: 'bg-cyan-500/10',
    badgeText: 'text-cyan-400',
    badgeBorder: 'border-cyan-500/20',
    isPartnerSpecific: false,
    cashFlowImpact: 'NEUTRO',
    altersCapital: false,
    descriptionPlaceholder: 'Ex: Retenção de lucro'
  }
};

const OFFICIAL_SMOKING_PODS_COMPANY_ID = "d7e1c479-32b4-40b8-b2d7-42fe4db1f8b5";
const LOCAL_STORAGE_PARTNERS_KEY = "smk_partners_list_v4";
const LOCAL_STORAGE_TRANSACTIONS_KEY = "smk_partner_transactions_v4";

export const DEFAULT_MODEL_COSTS: Record<string, number> = {
  "elfbar__ice king": 70,
  "lost mary__dura 35k": 65,
  "elfbar__bc15k": 48,
  "oxbar__50k": 65,
  "oxbar__g30k pro": 58,
  "ignite__v50": 65,
  "ignite__v80 ultra slim": 55,
  "ignite__frozen 20k": 65,
  "ignite__v250": 68,
  "elfbar__duke": 70,
  "elfbar__te30k": 65,
};

// ─── Dados Reais Informados: Eduardo (R$ 500,00) | Gabriel (R$ 605,00) ──────
// Emails, telefones e notas definidos como NULL conforme auditoria de dados reais
export const INITIAL_DEFAULT_PARTNERS: Partner[] = [
  {
    id: "p1-eduardo",
    company_id: OFFICIAL_SMOKING_PODS_COMPANY_ID,
    name: "Eduardo",
    email: null,
    phone: null,
    role: "Sócio",
    avatar_color: "#10b981",
    is_active: true,
    notes: null,
    created_at: new Date().toISOString()
  },
  {
    id: "p2-gabriel",
    company_id: OFFICIAL_SMOKING_PODS_COMPANY_ID,
    name: "Gabriel",
    email: null,
    phone: null,
    role: "Sócio",
    avatar_color: "#3b82f6",
    is_active: true,
    notes: null,
    created_at: new Date().toISOString()
  }
];

// Transações iniciais padrão zeradas para novo ciclo (Clean Slate)
export const INITIAL_DEFAULT_TRANSACTIONS: PartnerTransaction[] = [];

// ─── Funções de Cache Local (Secundário / Fallback de Contingência) ──────────

export function getLocalPartners(companyId?: string): Partner[] {
  const cid = (companyId || "").trim();
  if (!cid) return [];
  const isMatrix = cid === OFFICIAL_SMOKING_PODS_COMPANY_ID;
  const key = isMatrix ? LOCAL_STORAGE_PARTNERS_KEY : `${cid}_${LOCAL_STORAGE_PARTNERS_KEY}`;
  try {
    const raw = localStorage.getItem(key);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {}

  if (isMatrix) {
    saveLocalPartners(INITIAL_DEFAULT_PARTNERS, OFFICIAL_SMOKING_PODS_COMPANY_ID);
    return INITIAL_DEFAULT_PARTNERS;
  }
  return [];
}

export function saveLocalPartners(partners: Partner[], companyId?: string) {
  const cid = (companyId || "").trim();
  if (!cid) return;
  const isMatrix = cid === OFFICIAL_SMOKING_PODS_COMPANY_ID;
  const key = isMatrix ? LOCAL_STORAGE_PARTNERS_KEY : `${cid}_${LOCAL_STORAGE_PARTNERS_KEY}`;
  try {
    localStorage.setItem(key, JSON.stringify(partners));
  } catch (e) {}
}

export function getLocalPartnerTransactions(companyId?: string): PartnerTransaction[] {
  const cid = (companyId || "").trim();
  if (!cid) return [];
  const isMatrix = cid === OFFICIAL_SMOKING_PODS_COMPANY_ID;
  const key = isMatrix ? LOCAL_STORAGE_TRANSACTIONS_KEY : `${cid}_${LOCAL_STORAGE_TRANSACTIONS_KEY}`;
  try {
    const raw = localStorage.getItem(key);
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((tx: any) => !tx.company_id || tx.company_id === cid);
      }
    }
  } catch (e) {}
  return [];
}

export function saveLocalPartnerTransactions(transactions: PartnerTransaction[], companyId?: string) {
  const cid = (companyId || "").trim();
  if (!cid) return;
  const isMatrix = cid === OFFICIAL_SMOKING_PODS_COMPANY_ID;
  const key = isMatrix ? LOCAL_STORAGE_TRANSACTIONS_KEY : `${cid}_${LOCAL_STORAGE_TRANSACTIONS_KEY}`;
  try {
    localStorage.setItem(key, JSON.stringify(transactions));
  } catch (e) {}
}

// ─── Operações de Sócios (Supabase Primário com Isolamento por Company ID) ───

export async function fetchPartners(companyId?: string): Promise<Partner[]> {
  const targetCompanyId = (companyId || "").trim();
  if (!targetCompanyId) return [];
  try {
    const { data, error } = await supabase
      .from("smoking_partners")
      .select("*")
      .eq("company_id", targetCompanyId)
      .order("created_at", { ascending: true });

    if (!error && data) {
      // Sincroniza cache local com os dados oficiais do Supabase
      saveLocalPartners(data, targetCompanyId);
      return data;
    }

    if (error) {
      console.warn("[Partners] Erro ao buscar parceiros no Supabase (ativando fallback local):", error.message);
    }
  } catch (e: any) {
    console.warn("[Partners] Exceção ao consultar Supabase (ativando fallback local):", e?.message || e);
  }

  return getLocalPartners(targetCompanyId);
}

export async function createPartner(payload: {
  companyId?: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  role?: string;
  avatarColor?: string;
  initialInvestment?: number;
  notes?: string | null;
}): Promise<Partner> {
  const targetCompanyId = (payload.companyId || "").trim();
  if (!targetCompanyId) {
    throw new Error("Empresa não identificada na sessão para cadastrar sócio.");
  }
  const newId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `partner_${Date.now()}`;

  const partnerPayload = {
    id: newId,
    company_id: targetCompanyId,
    name: payload.name.trim(),
    email: payload.email?.trim() || null,
    phone: payload.phone?.trim() || null,
    role: payload.role?.trim() || 'Sócio',
    avatar_color: payload.avatarColor || '#10b981',
    is_active: true,
    notes: payload.notes?.trim() || null,
  };

  let savedPartner: Partner = {
    ...partnerPayload,
    created_at: new Date().toISOString(),
    updated_at: null
  };

  try {
    const { data, error } = await supabase
      .from("smoking_partners")
      .insert(partnerPayload)
      .select()
      .single();

    if (!error && data) {
      savedPartner = data as Partner;
    } else if (error) {
      console.warn("[Partners] Erro ao cadastrar parceiro no Supabase (usando fallback local):", error.message);
    }
  } catch (e: any) {
    console.warn("[Partners] Exceção ao inserir parceiro no Supabase (usando fallback local):", e?.message || e);
  }

  // Atualiza cache local após tentativa remota
  const current = getLocalPartners(targetCompanyId).filter(p => p.id !== savedPartner.id);
  saveLocalPartners([...current, savedPartner], targetCompanyId);

  // Se houver investimento inicial, gera a transação de aporte correspondente
  if (payload.initialInvestment && Number(payload.initialInvestment) > 0) {
    await createPartnerTransaction({
      companyId: targetCompanyId,
      partnerId: savedPartner.id,
      partnerName: savedPartner.name,
      type: 'APORTE',
      amount: Number(payload.initialInvestment),
      date: new Date().toISOString().split('T')[0],
      description: 'Aporte inicial de capital',
      destinationCategory: 'ESTOQUE'
    });
  }

  return savedPartner;
}

export async function updatePartner(
  partnerId: string,
  payload: Partial<Partner>,
  companyId?: string
): Promise<boolean> {
  const targetCompanyId = (companyId || payload.company_id || "").trim();
  if (!targetCompanyId) return false;
  const updateData: any = {
    updated_at: new Date().toISOString()
  };
  if (payload.name !== undefined) updateData.name = payload.name;
  if (payload.email !== undefined) updateData.email = payload.email;
  if (payload.phone !== undefined) updateData.phone = payload.phone;
  if (payload.role !== undefined) updateData.role = payload.role;
  if (payload.avatar_color !== undefined) updateData.avatar_color = payload.avatar_color;
  if (payload.is_active !== undefined) updateData.is_active = payload.is_active;
  if (payload.notes !== undefined) updateData.notes = payload.notes;

  try {
    const { error } = await supabase
      .from("smoking_partners")
      .update(updateData)
      .eq("id", partnerId)
      .eq("company_id", targetCompanyId);

    if (error) {
      console.warn("[Partners] Erro ao atualizar parceiro no Supabase:", error.message);
    }
  } catch (e: any) {
    console.warn("[Partners] Exceção ao atualizar parceiro no Supabase:", e?.message || e);
  }

  // Sincroniza cache local
  const current = getLocalPartners(targetCompanyId);
  const updated = current.map(p => p.id === partnerId ? { ...p, ...payload, updated_at: updateData.updated_at } : p);
  saveLocalPartners(updated, targetCompanyId);

  return true;
}

export async function deletePartner(partnerId: string, companyId?: string): Promise<boolean> {
  const targetCompanyId = (companyId || "").trim();
  if (!targetCompanyId) return false;
  try {
    const { error } = await supabase
      .from("smoking_partners")
      .delete()
      .eq("id", partnerId)
      .eq("company_id", targetCompanyId);

    if (error) {
      console.warn("[Partners] Erro ao excluir parceiro no Supabase:", error.message);
    }
  } catch (e: any) {
    console.warn("[Partners] Exceção ao excluir parceiro no Supabase:", e?.message || e);
  }

  // Sincroniza cache local
  const current = getLocalPartners(targetCompanyId);
  const updated = current.filter(p => p.id !== partnerId);
  saveLocalPartners(updated, targetCompanyId);

  return true;
}

// ─── Operações de Transações Societárias (Supabase Primário — Leitura Segura e Não-Destrutiva) ───

export async function fetchPartnerTransactions(companyId?: string): Promise<PartnerTransaction[]> {
  const targetCompanyId = (companyId || "").trim();
  if (!targetCompanyId) return [];
  try {
    const { data, error } = await supabase
      .from("smoking_partner_transactions")
      .select("*")
      .eq("company_id", targetCompanyId)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false });

    if (!error && Array.isArray(data)) {
      saveLocalPartnerTransactions(data as PartnerTransaction[], targetCompanyId);
      return data as PartnerTransaction[];
    }

    if (error) {
      console.warn("[Partners] Erro ao buscar transações de sócios no Supabase (ativando fallback local preservado):", error.message);
    }
  } catch (e: any) {
    console.warn("[Partners] Exceção ao consultar transações de sócios no Supabase (ativando fallback local preservado):", e?.message || e);
  }

  return getLocalPartnerTransactions(targetCompanyId);
}

const inFlightTransactions = new Map<string, Promise<PartnerTransaction>>();
const completedIdempotentTransactions = new Map<string, { tx: PartnerTransaction; timestamp: number }>();

function generateSecureUUID(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  // Fallback RFC4122 v4 UUID gerado via crypto.getRandomValues ou Math.random
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function isValidUUID(str: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(str);
}

export async function createPartnerTransaction(payload: {
  companyId?: string;
  partnerId?: string | null;
  partnerName?: string | null;
  type: PartnerTransactionType;
  amount: number;
  date?: string;
  description: string;
  destinationCategory?: string;
  paymentStatus?: 'PAGO' | 'PENDENTE' | null;
  idempotencyKey?: string;
}): Promise<PartnerTransaction> {
  const targetCompanyId = (payload.companyId || "").trim();
  if (!targetCompanyId) {
    throw new Error("Empresa não identificada na sessão para registrar movimentação societária.");
  }
  const numericAmount = Number(payload.amount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    throw new Error("O valor da movimentação deve ser um número válido maior que zero.");
  }
  const typeConfig = TRANSACTION_TYPE_CONFIG[payload.type];
  if (!typeConfig) {
    throw new Error(`Tipo de movimentação inválido: ${payload.type}`);
  }
  if (typeConfig.isPartnerSpecific && !payload.partnerId) {
    throw new Error(`A movimentação do tipo ${payload.type} exige a identificação do sócio (partnerId).`);
  }

  const effectiveDate = payload.date && /^\d{4}-\d{2}-\d{2}/.test(payload.date)
    ? payload.date
    : new Date().toISOString().split("T")[0];

  const defaultDestinationByType: Record<PartnerTransactionType, string> = {
    APORTE: 'CAIXA_GERAL',
    RETIRADA_CAPITAL: 'CAIXA_GERAL',
    PRO_LABORE: 'CAIXA_GERAL',
    DISTRIBUICAO_LUCRO: 'CAIXA_GERAL',
    DESPESA_OPERACIONAL: 'CAIXA_GERAL',
    COMPRA_ESTOQUE: 'ESTOQUE',
    REINVESTIMENTO_LUCRO: 'FUNDO_REINVESTIMENTO',
  };
  const resolvedDestinationCategory =
    payload.destinationCategory?.trim() || defaultDestinationByType[payload.type] || 'CAIXA_GERAL';

  const idempotencyKey = payload.idempotencyKey?.trim();
  const cacheKey = idempotencyKey ? `${targetCompanyId}:${idempotencyKey}` : '';

  // 1. Deduplicação em memória rápida (anti duplo-clique / retry imediato dentro de 60s)
  if (cacheKey) {
    const cached = completedIdempotentTransactions.get(cacheKey);
    if (cached && (Date.now() - cached.timestamp < 60000)) {
      console.info("[Partners] Transação idempotente já processada retornada do cache:", cacheKey);
      return cached.tx;
    }

    // Single-flight: se a mesma operação com a mesma chave estiver em voo, reaproveita a Promise
    if (inFlightTransactions.has(cacheKey)) {
      console.info("[Partners] Transação com mesma chave em andamento (single-flight):", cacheKey);
      return inFlightTransactions.get(cacheKey)!;
    }
  }

  const executionPromise = (async () => {
    // 2. Se temos idempotencyKey, verifica no banco de dados se ela já foi gravada anteriormente
    // Isso garante recuperação perfeita mesmo se a conexão tiver caído após a gravação da primeira tentativa
    if (idempotencyKey) {
      try {
        const { data: existingTx, error: checkErr } = await supabase
          .from("smoking_partner_transactions")
          .select("*")
          .eq("company_id", targetCompanyId)
          .eq("idempotency_key", idempotencyKey)
          .maybeSingle();

        if (!checkErr && existingTx) {
          console.info("[Partners] Transação idempotente já existente localizada no Supabase:", existingTx.id);
          const foundTx = existingTx as PartnerTransaction;
          completedIdempotentTransactions.set(cacheKey, { tx: foundTx, timestamp: Date.now() });
          return foundTx;
        }
      } catch (checkEx) {
        // Se a coluna idempotency_key ainda não existir no schema físico, ignora o erro de coluna inexistente
        console.warn("[Partners] Verificação prévia de idempotência no banco ignorada:", checkEx);
      }
    }

    // 3. Garante que o campo 'id' seja SEMPRE um UUID estritamente válido
    // Se a idempotencyKey fornecida for um UUID válido, podemos usá-la com segurança como id estável;
    // caso contrário, geramos um UUID v4 novo e compatível com a restrição UUID do PostgreSQL.
    const newId = idempotencyKey && isValidUUID(idempotencyKey)
      ? idempotencyKey
      : generateSecureUUID();

    const txPayload: any = {
      id: newId,
      company_id: targetCompanyId,
      partner_id: payload.partnerId || null,
      type: payload.type,
      amount: Number(numericAmount.toFixed(2)),
      date: effectiveDate,
      description: payload.description.trim(),
      destination_category: resolvedDestinationCategory,
    };

    if (idempotencyKey) {
      txPayload.idempotency_key = idempotencyKey;
    }

    let savedTx: PartnerTransaction | null = null;
    let dbErrorMsg: string | null = null;

    try {
      // 4. Inserção no Supabase com validação estrita de idempotência
      let { data, error } = await supabase
        .from("smoking_partner_transactions")
        .insert(txPayload)
        .select()
        .single();

      // Se der erro de coluna inexistente (migration 010 ainda não executada no Supabase):
      // BLOQUEIO EXPLÍCITO DE SEGURANÇA: Não mascarar falha como sucesso nem permitir operações financeiras
      // sem garantia real de idempotência contra duplicidade.
      if (error && (error.code === '42703' || error.message?.includes('idempotency_key'))) {
        const migrationMissingMsg = 
          "Operação interrompida por segurança: O banco de dados ainda não possui a proteção de idempotência ativa (coluna 'idempotency_key' inexistente). " +
          "Para evitar duplicações financeiras em caso de oscilação de rede, execute a migration 010 (backend/migrations/010_partners_security_and_idempotency.sql) no SQL Editor do Supabase.";
        console.error("[Partners]", migrationMissingMsg);
        throw new Error(migrationMissingMsg);
      }

      if (!error && data) {
        savedTx = data as PartnerTransaction;
      } else if (error) {
        // 5. Conflito de unicidade (violação do índice uq_partner_tx_company_idempotency ou da Primary Key)
        if (error.code === '23505' || error.message?.includes('duplicate key') || error.message?.includes('violates unique constraint')) {
          console.info("[Partners] Conflito de unicidade detectado. Consultando transação gravada anteriormente...");
          
          let existingData: any = null;
          if (idempotencyKey) {
            const { data: byKey } = await supabase
              .from("smoking_partner_transactions")
              .select("*")
              .eq("company_id", targetCompanyId)
              .eq("idempotency_key", idempotencyKey)
              .maybeSingle();
            existingData = byKey;
          }

          if (!existingData) {
            const { data: byId } = await supabase
              .from("smoking_partner_transactions")
              .select("*")
              .eq("id", newId)
              .maybeSingle();
            existingData = byId;
          }

          if (existingData) {
            savedTx = existingData as PartnerTransaction;
          } else {
            dbErrorMsg = `Conflito de unicidade sem recuperação: ${error.message}`;
          }
        } else {
          dbErrorMsg = `Falha ao persistir transação no banco de dados: ${error.message}`;
        }
      }
    } catch (e: any) {
      dbErrorMsg = `Exceção de rede ou banco ao inserir transação: ${e?.message || e}`;
    }

    // 6. Integridade Rígida: NÃO considerar operação concluída se a gravação no Supabase falhar
    if (!savedTx) {
      const finalError = new Error(dbErrorMsg || "Erro desconhecido ao salvar transação no banco.");
      console.error("[Partners]", finalError.message);
      throw finalError;
    }

    // 7. Sincroniza cache local e de idempotência com o registro real gravado
    try {
      const current = getLocalPartnerTransactions(targetCompanyId).filter(t => t.id !== savedTx!.id);
      saveLocalPartnerTransactions([savedTx, ...current], targetCompanyId);
    } catch (cacheErr) {
      console.warn("[Partners] Aviso ao atualizar cache local:", cacheErr);
    }

    if (cacheKey) {
      completedIdempotentTransactions.set(cacheKey, { tx: savedTx, timestamp: Date.now() });
    }

    return savedTx;
  })();

  if (cacheKey) {
    inFlightTransactions.set(cacheKey, executionPromise);
  }

  try {
    return await executionPromise;
  } finally {
    if (cacheKey) {
      inFlightTransactions.delete(cacheKey);
    }
  }
}

export async function updatePartnerTransaction(
  transactionId: string,
  payload: Partial<PartnerTransaction>,
  companyId?: string
): Promise<boolean> {
  const targetCompanyId = (companyId || "").trim();
  if (!targetCompanyId) return false;
  const updateData: any = {};
  if (payload.partner_id !== undefined) updateData.partner_id = payload.partner_id;
  if (payload.type !== undefined) updateData.type = payload.type;
  if (payload.amount !== undefined) updateData.amount = payload.amount;
  if (payload.date !== undefined) updateData.date = payload.date;
  if (payload.description !== undefined) updateData.description = payload.description;
  if (payload.destination_category !== undefined) updateData.destination_category = payload.destination_category;

  try {
    const { error } = await supabase
      .from("smoking_partner_transactions")
      .update(updateData)
      .eq("id", transactionId)
      .eq("company_id", targetCompanyId);

    if (error) {
      console.warn("[Partners] Erro ao atualizar transação no Supabase:", error.message);
    }
  } catch (e: any) {
    console.warn("[Partners] Exceção ao atualizar transação no Supabase:", e?.message || e);
  }

  // Sincroniza cache local
  const current = getLocalPartnerTransactions(targetCompanyId);
  const updated = current.map(t => t.id === transactionId ? { ...t, ...payload } : t);
  saveLocalPartnerTransactions(updated, targetCompanyId);

  return true;
}

export async function deletePartnerTransaction(transactionId: string, companyId?: string): Promise<PartnerTransaction[]> {
  const targetCompanyId = (companyId || "").trim();
  if (!targetCompanyId) return [];
  try {
    const { error } = await supabase
      .from("smoking_partner_transactions")
      .delete()
      .eq("id", transactionId)
      .eq("company_id", targetCompanyId);

    if (error) {
      console.warn("[Partners] Erro ao excluir transação no Supabase:", error.message);
    }
  } catch (e: any) {
    console.warn("[Partners] Exceção ao excluir transação no Supabase:", e?.message || e);
  }

  // Sincroniza cache local
  const current = getLocalPartnerTransactions(targetCompanyId);
  const updated = current.filter(t => t.id !== transactionId);
  saveLocalPartnerTransactions(updated, targetCompanyId);

  return updated;
}

/**
 * Auditoria de Integridade de Movimentações Societárias e Financeiras (Somente Leitura)
 * Identifica movimentações sem company_id, sem vínculo válido de sócio, sem classificação,
 * com valores/datas inválidos, possíveis duplicidades e despesas pagas pessoalmente por sócios.
 */
export function auditPartnerTransactionsIntegrity(
  transactions: PartnerTransaction[],
  partners: Partner[],
  companyId: string = ""
): PartnerTransactionIntegrityReport {
  const missingCompanyId: PartnerTransactionIntegrityIssue[] = [];
  const unlinkedPartnerTransactions: PartnerTransactionIntegrityIssue[] = [];
  const unclassifiedOrInvalidType: PartnerTransactionIntegrityIssue[] = [];
  const invalidAmountOrDate: PartnerTransactionIntegrityIssue[] = [];
  const duplicateCandidates: PartnerTransactionIntegrityIssue[] = [];
  const personalPartnerExpenses: PartnerTransactionIntegrityIssue[] = [];

  const validTypes = new Set<string>(Object.keys(TRANSACTION_TYPE_CONFIG));
  const partnerIdSet = new Set<string>((partners || []).map(p => p.id));
  const seenFingerprints = new Map<string, string>();
  const seenIdempotencyKeys = new Map<string, string>();
  const transactionsWithIssues = new Set<string>();

  for (const tx of transactions || []) {
    const txId = tx.id || 'UNKNOWN_ID';

    // 1. Verificar company_id
    if (!tx.company_id || tx.company_id !== companyId) {
      missingCompanyId.push({
        transactionId: txId,
        issueType: 'MISSING_OR_FOREIGN_COMPANY_ID',
        description: !tx.company_id
          ? 'Movimentação sem company_id definido.'
          : `Movimentação pertence a outro company_id (${tx.company_id}).`,
        transaction: tx,
      });
      transactionsWithIssues.add(txId);
    }

    // 2. Verificar tipo e categoria de origem/destino
    if (!tx.type || !validTypes.has(tx.type) || !tx.destination_category || !tx.destination_category.trim()) {
      unclassifiedOrInvalidType.push({
        transactionId: txId,
        issueType: 'UNCLASSIFIED_TYPE_OR_CATEGORY',
        description: `Tipo (${tx.type || 'vazio'}) ou origem/destino (${tx.destination_category || 'vazio'}) sem classificação válida.`,
        transaction: tx,
      });
      transactionsWithIssues.add(txId);
    }

    // 3. Verificar vínculo com sócio quando aplicável
    const typeConfig = tx.type ? TRANSACTION_TYPE_CONFIG[tx.type] : undefined;
    if (typeConfig?.isPartnerSpecific) {
      if (!tx.partner_id || (!partnerIdSet.has(tx.partner_id) && tx.partner_id !== 'p1-eduardo' && tx.partner_id !== 'p2-gabriel')) {
        unlinkedPartnerTransactions.push({
          transactionId: txId,
          issueType: 'UNLINKED_PARTNER_ID',
          description: `Movimentação societária (${tx.type}) sem vínculo válido de partner_id (${tx.partner_id || 'NULL'}).`,
          transaction: tx,
        });
        transactionsWithIssues.add(txId);
      }
    }

    // 4. Verificar valor e data efetiva
    const amt = Number(tx.amount);
    const hasValidDate = typeof tx.date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(tx.date);
    if (!Number.isFinite(amt) || amt <= 0 || !hasValidDate) {
      invalidAmountOrDate.push({
        transactionId: txId,
        issueType: 'INVALID_AMOUNT_OR_DATE',
        description: `Valor (${tx.amount}) ou data efetiva (${tx.date || 'vazia'}) inválidos.`,
        transaction: tx,
      });
      transactionsWithIssues.add(txId);
    }

    // 5. Verificar duplicidades (por idempotency_key ou assinatura exata no mesmo dia)
    if (tx.idempotency_key) {
      const idemKey = `${tx.company_id || companyId}:${tx.idempotency_key}`;
      if (seenIdempotencyKeys.has(idemKey)) {
        duplicateCandidates.push({
          transactionId: txId,
          issueType: 'DUPLICATE_CANDIDATE',
          description: `Chave de idempotência duplicada (${tx.idempotency_key}) com registro ${seenIdempotencyKeys.get(idemKey)}.`,
          transaction: tx,
        });
        transactionsWithIssues.add(txId);
      } else {
        seenIdempotencyKeys.set(idemKey, txId);
      }
    }

    const fingerprint = `${tx.company_id || ''}|${tx.partner_id || ''}|${tx.type || ''}|${Number(tx.amount || 0).toFixed(2)}|${(tx.date || '').slice(0, 10)}|${(tx.description || '').trim().toLowerCase()}`;
    if (seenFingerprints.has(fingerprint)) {
      duplicateCandidates.push({
        transactionId: txId,
        issueType: 'DUPLICATE_CANDIDATE',
        description: `Possível lançamento duplicado (mesmo sócio, tipo, valor, data e descrição do registro ${seenFingerprints.get(fingerprint)}).`,
        transaction: tx,
      });
      transactionsWithIssues.add(txId);
    } else {
      seenFingerprints.set(fingerprint, txId);
    }

    // 6. Identificar despesas pagas pessoalmente por sócios (exigem classificação explícita)
    if (
      tx.type === 'DESPESA_OPERACIONAL' &&
      (tx.destination_category === 'PAGO_PELO_SOCIO' || (tx.partner_id && !isCompanyExpenseTransaction(tx, partners)))
    ) {
      personalPartnerExpenses.push({
        transactionId: txId,
        issueType: 'PERSONAL_PARTNER_EXPENSE',
        description: `Despesa operacional associada ao sócio (${tx.partner_id || tx.partner_name || 'N/A'}) — requer classificação explícita (empresa vs reembolso/aporte).`,
        transaction: tx,
      });
    }
  }

  const totalEvaluated = (transactions || []).length;
  const issuesCount =
    missingCompanyId.length +
    unlinkedPartnerTransactions.length +
    unclassifiedOrInvalidType.length +
    invalidAmountOrDate.length +
    duplicateCandidates.length;

  return {
    totalEvaluated,
    validCount: Math.max(0, totalEvaluated - transactionsWithIssues.size),
    issuesCount,
    missingCompanyId,
    unlinkedPartnerTransactions,
    unclassifiedOrInvalidType,
    invalidAmountOrDate,
    duplicateCandidates,
    personalPartnerExpenses,
    isFullyConsistent: issuesCount === 0,
  };
}

// ─── Motor Financeiro Unificado (FONTE ÚNICA DE VERDADE DO FINANCEIRO) ──────

export function calculatePartnersFinancials(params: {
  partners: Partner[];
  transactions: PartnerTransaction[];
  orders: any[];
  products: any[];
  persistedCosts: Record<string, number>;
  operationalExpenses?: number;
  repurchases?: any[];
  totalFiadosPending?: number;
  payrollConfig?: PayrollConfig;
  companyId?: string;
  wholesaleRealCash?: number;
}): CompanyFinancialOverview {
  const {
    partners = [],
    transactions = [],
    orders = [],
    products = [],
    persistedCosts = {},
    operationalExpenses = 0,
    repurchases = [],
    totalFiadosPending = 0,
    payrollConfig,
    companyId = "",
    wholesaleRealCash = 0,
  } = params;

  const activePayrollConfig = payrollConfig || buildDefaultPayrollConfig(partners);

  // Executa os cálculos centrais no Motor Financeiro Unificado
  const unified = calculateUnifiedFinancials({
    companyId,
    orders,
    products,
    repurchases,
    partners,
    partnerTransactions: transactions,
    payrollConfig: activePayrollConfig,
    persistedCosts,
    wholesaleRealCash,
  });

  const activePartners = partners.filter(p => p.is_active !== false && !isCompanyEntityPartner(p.name));
  const hasDefinedCapital = unified.capTable.isCapTableCalculable;

  const partnerMetrics: PartnerFinancialMetrics[] = activePartners.map(partner => {
    const share = unified.capTable.partnerShares.find(s => s.partner.id === partner.id);
    const equityPct = share ? share.equityPercentage : 0;
    const netCapitalInvested = share ? share.netCapitalInvested : 0;
    const grossCapitalContributed = share ? share.grossCapitalContributed : 0;
    const capitalWithdrawn = share ? share.capitalWithdrawn : 0;
    const proLaboreReceived = share ? share.proLaboreReceived : 0;
    const dividendsReceived = share ? share.dividendsReceived : 0;

    const partnerEconomicEquity = share ? share.shareOfTotalCompanyEquity : 0;
    const stockCostShare = share ? share.shareOfStockAtCost : 0;
    const stockRetailShare = share ? share.shareOfStockAtRetail : 0;
    const stockPodUnitsEquivalent = unified.stock.totalUnitsInStock > 0 && hasDefinedCapital
      ? Number(((unified.stock.totalUnitsInStock * equityPct) / 100).toFixed(1))
      : 0;

    return {
      partner,
      equityPercentage: equityPct,
      grossCapitalContributed,
      capitalWithdrawn,
      netCapitalInvested,
      dividendsReceived,
      proLaboreReceived,
      officialProfitMarginPct: unified.profitMargin,
      projectedProfit: 0,
      projectedEconomicEquity: partnerEconomicEquity,
      projectedROI: 0,
      partnerEconomicEquity,
      economicProfitShare: 0,
      economicGain: 0,
      simplifiedROI: 0,
      stockCostShare,
      stockRetailShare,
      stockPodUnitsEquivalent
    };
  });

  return {
    grossRevenue: unified.grossRevenue,
    realCash: unified.equity.realCash,
    stockPurchases: unified.allTimeMetrics.stockPurchases,
    cmv: unified.cmv,
    logisticsFee: unified.logisticsFee,
    operationalExpenses: unified.companyExpenses + (operationalExpenses || 0),
    netProfitRealized: unified.netProfit,
    netProfitMarginPct: unified.profitMargin,
    officialProfitMarginPct: unified.profitMargin,
    retainedProfit: Math.max(0, unified.netProfit),
    totalOrdersCount: unified.totalOrders,
    totalPodsSold: unified.totalPodsSold,
    companyTotalProjectedProfit: 0,
    companyTotalProjectedEquity: unified.equity.totalCompanyEquityAtRetail,
    stockAssetUnits: unified.stock.totalUnitsInStock,
    stockAssetCost: unified.stock.stockAssetCost,
    stockAssetRetail: unified.stock.stockAssetRetail,
    stockPotentialGrossMargin: unified.stock.commercialPotentialMargin,
    netCashAvailable: Math.max(0, unified.equity.realCash),
    companyEconomicEquity: unified.equity.totalCompanyEquityAtRetail,
    totalNetCapitalInvested: unified.capTable.totalNetCapitalInvested,
    totalEquitySum: unified.capTable.isCapTableCalculable ? 100 : 0,
    isCapTableBalanced: true,
    hasDefinedCapital,
    partnerMetrics
  };
}

// ─── Simulador Direto de Aportes & Composição Societária ────────────────────

export interface AporteSimulationResult {
  simulatedTargetPartnerId: string;
  isNewPartner: boolean;
  newPartnerName: string;
  aporteAmount: number;
  officialMarginPct: number;
  projectedProfitOnNewAporte: number;
  totalNetCapitalBefore: number;
  totalNetCapitalAfter: number;
  companyEconomicEquityBefore: number;
  companyEconomicEquityAfter: number;
  partnersSimulated: Array<{
    partnerId: string;
    name: string;
    isTarget: boolean;
    capitalBefore: number;
    capitalAfter: number;
    equityPctBefore: number;
    equityPctAfter: number;
    projectedProfitBefore: number;
    projectedProfitAfter: number;
    projectedEquityBefore: number;
    projectedEquityAfter: number;
    economicValueBefore: number;
    economicValueAfter: number;
    stockCostBefore: number;
    stockCostAfter: number;
  }>;
}

export function simulatePartnerAporte(params: {
  targetPartnerId: string | 'NEW';
  newPartnerName?: string;
  aporteAmount: number;
  currentOverview: CompanyFinancialOverview;
  existingPartners: Partner[];
}): AporteSimulationResult {
  const { targetPartnerId, newPartnerName = 'Novo Sócio', aporteAmount, currentOverview, existingPartners } = params;

  const validAporte = Math.max(0, aporteAmount);
  const activeExisting = existingPartners.filter(p => p.is_active !== false && !isCompanyEntityPartner(p.name));

  const margin = currentOverview.officialProfitMarginPct || 21.0;
  const projectedProfitOnNewAporte = validAporte * (margin / 100);

  const totalCapitalBefore = currentOverview.totalNetCapitalInvested;
  const totalCapitalAfter = totalCapitalBefore + validAporte;
  const equityBefore = currentOverview.companyEconomicEquity;
  const equityAfter = equityBefore + validAporte;
  const stockCost = currentOverview.stockAssetCost;

  const isNewPartner = targetPartnerId === 'NEW';

  const partnersSimulated = activeExisting.map(partner => {
    const existingMetric = currentOverview.partnerMetrics.find(m => m.partner.id === partner.id);
    const capBefore = existingMetric ? existingMetric.netCapitalInvested : 0;
    const isTarget = partner.id === targetPartnerId;
    const capAfter = isTarget ? capBefore + validAporte : capBefore;

    const pctBefore = totalCapitalBefore > 0 ? (capBefore / totalCapitalBefore) * 100 : 0;
    const pctAfter = totalCapitalAfter > 0 ? (capAfter / totalCapitalAfter) * 100 : 0;

    const projProfitBefore = capBefore * (margin / 100);
    const projProfitAfter = capAfter * (margin / 100);
    const projEquityBefore = capBefore + projProfitBefore;
    const projEquityAfter = capAfter + projProfitAfter;

    const valBefore = equityBefore * (pctBefore / 100);
    const valAfter = equityAfter * (pctAfter / 100);

    const sCostBefore = stockCost * (pctBefore / 100);
    const sCostAfter = stockCost * (pctAfter / 100);

    return {
      partnerId: partner.id,
      name: partner.name,
      isTarget,
      capitalBefore: capBefore,
      capitalAfter: capAfter,
      equityPctBefore: pctBefore,
      equityPctAfter: pctAfter,
      projectedProfitBefore: projProfitBefore,
      projectedProfitAfter: projProfitAfter,
      projectedEquityBefore: projEquityBefore,
      projectedEquityAfter: projEquityAfter,
      economicValueBefore: valBefore,
      economicValueAfter: valAfter,
      stockCostBefore: sCostBefore,
      stockCostAfter: sCostAfter
    };
  });

  if (isNewPartner && validAporte > 0) {
    const pctAfter = totalCapitalAfter > 0 ? (validAporte / totalCapitalAfter) * 100 : 0;
    const projProfitAfter = validAporte * (margin / 100);
    const projEquityAfter = validAporte + projProfitAfter;
    const valAfter = equityAfter * (pctAfter / 100);
    const sCostAfter = stockCost * (pctAfter / 100);

    partnersSimulated.push({
      partnerId: 'NEW_PARTNER',
      name: newPartnerName || 'Novo Sócio',
      isTarget: true,
      capitalBefore: 0,
      capitalAfter: validAporte,
      equityPctBefore: 0,
      equityPctAfter: pctAfter,
      projectedProfitBefore: 0,
      projectedProfitAfter: projProfitAfter,
      projectedEquityBefore: 0,
      projectedEquityAfter: projEquityAfter,
      economicValueBefore: 0,
      economicValueAfter: valAfter,
      stockCostBefore: 0,
      stockCostAfter: sCostAfter
    });
  }

  return {
    simulatedTargetPartnerId: targetPartnerId,
    isNewPartner,
    newPartnerName,
    aporteAmount: validAporte,
    officialMarginPct: margin,
    projectedProfitOnNewAporte,
    totalNetCapitalBefore: totalCapitalBefore,
    totalNetCapitalAfter: totalCapitalAfter,
    companyEconomicEquityBefore: equityBefore,
    companyEconomicEquityAfter: equityAfter,
    partnersSimulated
  };
}
