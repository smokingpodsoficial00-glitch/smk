import { supabase } from "@/lib/supabase";
import { fetchProductCostsMap } from "@/lib/productCosts";

export const OFFICIAL_SMOKING_PODS_COMPANY_ID = "d7e1c479-32b4-40b8-b2d7-42fe4db1f8b5";

// ─── Regras Oficiais de Negócio — Atacado Smoking Pods ──────────────────────
export const WHOLESALE_MIN_ORDER_QTY = 10;
export const WHOLESALE_TIER_30_QTY = 30;
export const WHOLESALE_DISCOUNT_10_29 = 10; // R$ 10 abaixo do varejo
export const WHOLESALE_DISCOUNT_30_PLUS = 15; // R$ 15 abaixo do varejo
export const WHOLESALE_MIN_PROFIT_30_PLUS = 5; // Trava obrigatória mínima (+R$ 5,00/un)
export const WHOLESALE_TARGET_MIN_PROFIT_10_29 = 8; // Referência ideal (+R$ 8 a R$ 10/un em 10-29)
export const WHOLESALE_DEFAULT_SHIPPING_FEE = 30; // Taxa padrão de envio/logística
export const WHOLESALE_DEADLINE_DAYS = 5; // Prazo máximo de entrega após confirmação do Pix
export const WHOLESALE_DEFAULT_SUPPLIER = "Lotus Pod";

export type WholesaleOrderStatus = "em_andamento" | "concluido" | "cancelado";

export function normalizeWholesaleOrderStatus(raw?: string | null): WholesaleOrderStatus {
  if (raw === "concluido" || raw === "entregue") return "concluido";
  if (raw === "cancelado") return "cancelado";
  return "em_andamento";
}

export const WHOLESALE_ORDER_STATUS_META: Record<
  WholesaleOrderStatus,
  {
    label: string;
    shortLabel: string;
    stepIndex: number;
    badgeClass: string;
    nextStatus?: WholesaleOrderStatus;
    nextActionLabel?: string;
  }
> = {
  em_andamento: {
    label: "Programado (Aguardando Entrega)",
    shortLabel: "Programados / Em Andamento",
    stepIndex: 1,
    badgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/35",
    nextStatus: "concluido",
    nextActionLabel: "Concluir Entrega",
  },
  concluido: {
    label: "Concluído (Entregue)",
    shortLabel: "Concluídos",
    stepIndex: 2,
    badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/35",
  },
  cancelado: {
    label: "Cancelado",
    shortLabel: "Cancelado",
    stepIndex: 0,
    badgeClass: "bg-rose-500/15 text-rose-300 border-rose-500/35",
  },
};

export type WholesaleCashflowEntryType =
  | "entrada"
  | "saida"
  | "reinvestimento"
  | "retirada_lucro";

export interface WholesaleClient {
  id: string;
  company_id: string;
  name: string;
  whatsapp: string;
  business_city: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface RetailPriceReference {
  model_key: string;
  display_name: string;
  brand: string;
  name: string;
  retail_price: number;
  cost_price: number;
  ref_price_10: number;
  ref_price_30: number;
  total_stock?: number;
}

export interface WholesaleOrderItem {
  model_key: string;
  model_name: string;
  supplier_name: string;
  qty: number;
  unit_cost: number;
  unit_price: number;
  applied_tier: "10-29" | "30+" | "manual";
}

export interface WholesaleOrder {
  id: string;
  company_id: string;
  client_id?: string | null;
  client_name: string;
  client_whatsapp: string;
  client_address: string;
  client_business_city: string;
  items: WholesaleOrderItem[];
  total_qty: number;
  assorted_flavors: boolean;
  pix_confirmed: boolean;
  pix_confirmed_at: string;
  delivery_deadline_at: string;
  status: WholesaleOrderStatus;
  subtotal_revenue: number;
  shipping_charged: number;
  supplier_cost_total: number;
  pickup_real_cost: number;
  net_profit: number;
  notes: string;
  delivered_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface WholesaleCashflowEntry {
  id: string;
  company_id: string;
  order_id?: string | null;
  entry_type: WholesaleCashflowEntryType;
  category: string;
  description: string;
  amount: number;
  entry_date: string; // YYYY-MM-DD
  created_at: string;
}

export interface WholesaleDeadlineInfo {
  deadlineDateStr: string;
  daysRemaining: number;
  label: string;
  severity: "delivered" | "cancelled" | "ok" | "warning" | "today" | "overdue";
}

export interface WholesaleFinanceKPIs {
  totalOrdersCount: number;
  activePipelineCount: number;
  deliveredCount: number;
  totalPiecesSold: number;
  revenuePixTotal: number;
  merchandiseRevenueTotal: number;
  supplierCostTotal: number;
  shippingChargedTotal: number;
  pickupRealCostTotal: number;
  shippingNetResult: number;
  netProfitTotal: number;
  avgProfitPerPiece: number;
  avgTicket: number;
  // Eficiência Comercial B2B
  marginPct: number;
  avgProfitPerOrder: number;
  avgPricePerPiece: number;
  avgPiecesPerOrder: number;
  tier10Pieces: number;
  tier30Pieces: number;
  tier10AvgProfitPerPiece: number;
  tier30AvgProfitPerPiece: number;
  deliveryCompletionPct: number;
  // Caixa real exclusivo do atacado
  cashPixInflow: number;
  cashSupplierPaidOutflow: number;
  cashPickupPaidOutflow: number;
  cashReservedForSupplierPurchases: number;
  manualEntradas: number;
  manualSaidas: number;
  reinvestimentos: number;
  retiradasLucro: number;
  realWholesaleCashBalance: number;
  freeWholesaleCashBalance: number;
}

export interface WholesaleResellerProfile {
  id: string;
  client_id?: string | null;
  name: string;
  whatsapp: string;
  business_city: string;
  notes: string;
  ordersCount: number;
  totalPieces: number;
  totalSpent: number;
  totalNetProfitGenerated: number;
  lastOrderAt: string | null;
  whatsappBatchUrl: string;
}

export type WholesaleStorageMode = "supabase" | "local";

// ─── Utilitários puros ──────────────────────────────────────────────────────

export function normalizeWholesalePhone(raw?: string | null): string {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  return digits.startsWith("55") ? digits : `55${digits}`;
}

export function formatWholesalePhoneDisplay(raw?: string | null): string {
  const d = String(raw || "").replace(/\D/g, "");
  const local = d.startsWith("55") && d.length >= 12 ? d.slice(2) : d;
  if (local.length === 11) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`;
  }
  if (local.length === 10) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
  }
  return raw || "";
}

export function formatBRLWholesale(value?: number | null): string {
  const n = typeof value === "number" && Number.isFinite(value) ? value : 0;
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function roundMoney(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function buildWholesaleModelKey(brand: string, name: string): string {
  return `${(brand || "").trim().toLowerCase()}__${(name || "").trim().toLowerCase()}`;
}

export function formatModelDisplayName(brand: string, name: string): string {
  const b = (brand || "").trim();
  const n = (name || "").trim();
  if (!b) return n || "Modelo";
  if (n.toLowerCase().includes(b.toLowerCase())) return n;
  return `${b} ${n}`.trim();
}

export function toSPDateISO(date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  } catch {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
}

export function formatSPDateBR(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

function generateLocalId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `ws-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

// ─── Precificação Referencial & Trava de Margem Obrigatória ─────────────────

export function computeSuggestedWholesaleTierPrices(params: {
  retailPrice: number;
  supplierCost: number;
}): { price10: number; price30: number } {
  const retail = roundMoney(Math.max(0, params.retailPrice || 0));
  const cost = roundMoney(Math.max(0, params.supplierCost || 0));

  if (retail <= 0) {
    return {
      price10: roundMoney(cost + 10),
      price30: roundMoney(cost + WHOLESALE_MIN_PROFIT_30_PLUS),
    };
  }

  const raw10 = roundMoney(Math.max(0, retail - WHOLESALE_DISCOUNT_10_29));
  const raw30 = roundMoney(Math.max(0, retail - WHOLESALE_DISCOUNT_30_PLUS));

  return {
    price10: cost > 0 ? roundMoney(Math.max(raw10, cost + WHOLESALE_TARGET_MIN_PROFIT_10_29)) : raw10,
    price30: cost > 0 ? roundMoney(Math.max(raw30, cost + WHOLESALE_MIN_PROFIT_30_PLUS)) : raw30,
  };
}

export function resolveOrderItemUnitPrice(
  ref: Pick<RetailPriceReference, "ref_price_10" | "ref_price_30">,
  totalOrderQty: number
): { unitPrice: number; tier: "10-29" | "30+" } {
  if (totalOrderQty >= WHOLESALE_TIER_30_QTY) {
    return { unitPrice: roundMoney(ref.ref_price_30), tier: "30+" };
  }
  return { unitPrice: roundMoney(ref.ref_price_10), tier: "10-29" };
}

export function calculateWholesaleOrderTotals(params: {
  items: WholesaleOrderItem[];
  shippingCharged: number;
  pickupRealCost: number;
}): {
  totalQty: number;
  subtotalRevenue: number;
  supplierCostTotal: number;
  shippingCharged: number;
  pickupRealCost: number;
  netProfit: number;
  hasUnderMarginItem: boolean;
  underMarginItems: Array<{ model_name: string; unitProfit: number }>;
} {
  let totalQty = 0;
  let subtotalRevenue = 0;
  let supplierCostTotal = 0;
  const underMarginItems: Array<{ model_name: string; unitProfit: number }> = [];

  for (const it of params.items) {
    const qty = Math.max(0, Math.floor(Number(it.qty) || 0));
    const unitPrice = roundMoney(Math.max(0, Number(it.unit_price) || 0));
    const unitCost = roundMoney(Math.max(0, Number(it.unit_cost) || 0));
    totalQty += qty;
    subtotalRevenue += qty * unitPrice;
    supplierCostTotal += qty * unitCost;

    const unitProfit = roundMoney(unitPrice - unitCost);
    if (qty > 0 && unitCost > 0 && unitProfit < WHOLESALE_MIN_PROFIT_30_PLUS) {
      underMarginItems.push({ model_name: it.model_name, unitProfit });
    }
  }

  const shippingCharged = roundMoney(Math.max(0, Number(params.shippingCharged) || 0));
  const pickupRealCost = roundMoney(Math.max(0, Number(params.pickupRealCost) || 0));
  subtotalRevenue = roundMoney(subtotalRevenue);
  supplierCostTotal = roundMoney(supplierCostTotal);
  const netProfit = roundMoney(subtotalRevenue - supplierCostTotal + shippingCharged - pickupRealCost);

  return {
    totalQty,
    subtotalRevenue,
    supplierCostTotal,
    shippingCharged,
    pickupRealCost,
    netProfit,
    hasUnderMarginItem: underMarginItems.length > 0,
    underMarginItems,
  };
}

// ─── Contagem Regressiva de 5 Dias a partir da Data do Pix ──────────────────

export function computeDeadlineIsoFromPix(pixConfirmedAtIso: string): string {
  const base = new Date(pixConfirmedAtIso);
  const validBase = isNaN(base.getTime()) ? new Date() : base;
  return new Date(validBase.getTime() + WHOLESALE_DEADLINE_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

export function getWholesaleDeadlineStatus(
  deliveryDeadlineIso: string,
  status: WholesaleOrderStatus,
  nowDate = new Date()
): WholesaleDeadlineInfo {
  const normStatus = normalizeWholesaleOrderStatus(status);
  const parsed = new Date(deliveryDeadlineIso);
  const validDeadline = isNaN(parsed.getTime()) ? new Date(computeDeadlineIsoFromPix(new Date().toISOString())) : parsed;
  const deadlineDateStr = toSPDateISO(validDeadline);
  const todayStr = toSPDateISO(nowDate);

  const [ty, tm, td] = todayStr.split("-").map(Number);
  const [dy, dm, dd] = deadlineDateStr.split("-").map(Number);
  const todayMid = new Date(ty, tm - 1, td).getTime();
  const deadlineMid = new Date(dy, dm - 1, dd).getTime();
  const daysRemaining = Math.round((deadlineMid - todayMid) / (24 * 60 * 60 * 1000));

  if (normStatus === "concluido") {
    return {
      deadlineDateStr,
      daysRemaining,
      label: "Concluído / Entregue",
      severity: "delivered",
    };
  }
  if (normStatus === "cancelado") {
    return {
      deadlineDateStr,
      daysRemaining,
      label: "Cancelado",
      severity: "cancelled",
    };
  }
  if (daysRemaining < 0) {
    const abs = Math.abs(daysRemaining);
    return {
      deadlineDateStr,
      daysRemaining,
      label: abs === 1 ? "Atrasado 1 dia" : `Atrasado ${abs} dias`,
      severity: "overdue",
    };
  }
  if (daysRemaining === 0) {
    return {
      deadlineDateStr,
      daysRemaining: 0,
      label: "Vence hoje",
      severity: "today",
    };
  }
  if (daysRemaining === 1) {
    return {
      deadlineDateStr,
      daysRemaining: 1,
      label: "Falta 1 dia",
      severity: "warning",
    };
  }
  return {
    deadlineDateStr,
    daysRemaining,
    label: `Faltam ${daysRemaining} dias`,
    severity: daysRemaining <= 2 ? "warning" : "ok",
  };
}

// ─── Motor Financeiro 100% Isolado de Atacado ───────────────────────────────

export function computeWholesaleFinanceKPIs(
  orders: WholesaleOrder[],
  cashflowEntries: WholesaleCashflowEntry[]
): WholesaleFinanceKPIs {
  const normalized = orders.map((o) => ({ ...o, status: normalizeWholesaleOrderStatus(o.status) }));
  const validOrders = normalized.filter((o) => o.status !== "cancelado");
  const activePipelineCount = validOrders.filter((o) => o.status === "em_andamento").length;
  const deliveredCount = validOrders.filter((o) => o.status === "concluido").length;

  let totalPiecesSold = 0;
  let merchandiseRevenueTotal = 0;
  let supplierCostTotal = 0;
  let shippingChargedTotal = 0;
  let pickupRealCostTotal = 0;
  let netProfitTotal = 0;

  let cashPixInflow = 0;
  let cashSupplierPaidOutflow = 0;
  let cashPickupPaidOutflow = 0;
  let cashReservedForSupplierPurchases = 0;

  let tier10Pieces = 0;
  let tier10ProfitSum = 0;
  let tier30Pieces = 0;
  let tier30ProfitSum = 0;

  for (const o of validOrders) {
    const qty = Number(o.total_qty) || 0;
    const sub = Number(o.subtotal_revenue) || 0;
    const ship = Number(o.shipping_charged) || 0;
    const supCost = Number(o.supplier_cost_total) || 0;
    const pickupCost = Number(o.pickup_real_cost) || 0;
    const orderNet = roundMoney(sub - supCost + ship - pickupCost);

    totalPiecesSold += qty;
    merchandiseRevenueTotal += sub;
    shippingChargedTotal += ship;
    supplierCostTotal += supCost;
    pickupRealCostTotal += pickupCost;
    netProfitTotal += orderNet;

    for (const it of o.items || []) {
      const iq = Number(it.qty) || 0;
      const iprofit = roundMoney(((Number(it.unit_price) || 0) - (Number(it.unit_cost) || 0)) * iq);
      if (it.applied_tier === "30+" || qty >= WHOLESALE_TIER_30_QTY) {
        tier30Pieces += iq;
        tier30ProfitSum += iprofit;
      } else {
        tier10Pieces += iq;
        tier10ProfitSum += iprofit;
      }
    }

    if (o.pix_confirmed) {
      cashPixInflow += sub + ship;
    }

    if (o.status === "em_andamento") {
      // Pix já entrou no caixa, custo da mercadoria fica separado para compra no fornecedor
      cashReservedForSupplierPurchases += supCost;
    } else if (o.status === "concluido") {
      cashSupplierPaidOutflow += supCost;
      cashPickupPaidOutflow += pickupCost;
    }
  }

  let manualEntradas = 0;
  let manualSaidas = 0;
  let reinvestimentos = 0;
  let retiradasLucro = 0;

  for (const entry of cashflowEntries) {
    const amt = Math.max(0, Number(entry.amount) || 0);
    if (entry.entry_type === "entrada") manualEntradas += amt;
    else if (entry.entry_type === "saida") manualSaidas += amt;
    else if (entry.entry_type === "reinvestimento") reinvestimentos += amt;
    else if (entry.entry_type === "retirada_lucro") retiradasLucro += amt;
  }

  const revenuePixTotal = roundMoney(cashPixInflow);
  const shippingNetResult = roundMoney(shippingChargedTotal - pickupRealCostTotal);
  const realWholesaleCashBalance = roundMoney(
    cashPixInflow -
      cashSupplierPaidOutflow -
      cashPickupPaidOutflow +
      manualEntradas -
      manualSaidas -
      reinvestimentos -
      retiradasLucro
  );
  const freeWholesaleCashBalance = roundMoney(realWholesaleCashBalance - cashReservedForSupplierPurchases);

  const marginPct = revenuePixTotal > 0 ? roundMoney((netProfitTotal / revenuePixTotal) * 100) : 0;
  const avgProfitPerOrder = validOrders.length > 0 ? roundMoney(netProfitTotal / validOrders.length) : 0;
  const avgPricePerPiece = totalPiecesSold > 0 ? roundMoney(merchandiseRevenueTotal / totalPiecesSold) : 0;
  const avgPiecesPerOrder = validOrders.length > 0 ? roundMoney(totalPiecesSold / validOrders.length) : 0;
  const tier10AvgProfitPerPiece = tier10Pieces > 0 ? roundMoney(tier10ProfitSum / tier10Pieces) : 0;
  const tier30AvgProfitPerPiece = tier30Pieces > 0 ? roundMoney(tier30ProfitSum / tier30Pieces) : 0;
  const deliveryCompletionPct = validOrders.length > 0 ? roundMoney((deliveredCount / validOrders.length) * 100) : 0;

  return {
    totalOrdersCount: validOrders.length,
    activePipelineCount,
    deliveredCount,
    totalPiecesSold,
    revenuePixTotal,
    merchandiseRevenueTotal: roundMoney(merchandiseRevenueTotal),
    supplierCostTotal: roundMoney(supplierCostTotal),
    shippingChargedTotal: roundMoney(shippingChargedTotal),
    pickupRealCostTotal: roundMoney(pickupRealCostTotal),
    shippingNetResult,
    netProfitTotal: roundMoney(netProfitTotal),
    avgProfitPerPiece: totalPiecesSold > 0 ? roundMoney(netProfitTotal / totalPiecesSold) : 0,
    avgTicket: validOrders.length > 0 ? roundMoney(revenuePixTotal / validOrders.length) : 0,
    marginPct,
    avgProfitPerOrder,
    avgPricePerPiece,
    avgPiecesPerOrder,
    tier10Pieces,
    tier30Pieces,
    tier10AvgProfitPerPiece,
    tier30AvgProfitPerPiece,
    deliveryCompletionPct,
    cashPixInflow: roundMoney(cashPixInflow),
    cashSupplierPaidOutflow: roundMoney(cashSupplierPaidOutflow),
    cashPickupPaidOutflow: roundMoney(cashPickupPaidOutflow),
    cashReservedForSupplierPurchases: roundMoney(cashReservedForSupplierPurchases),
    manualEntradas: roundMoney(manualEntradas),
    manualSaidas: roundMoney(manualSaidas),
    reinvestimentos: roundMoney(reinvestimentos),
    retiradasLucro: roundMoney(retiradasLucro),
    realWholesaleCashBalance,
    freeWholesaleCashBalance,
  };
}

// ─── Carteira de Revendedores (CRM B2B) ─────────────────────────────────────

export function buildWholesaleResellerProfiles(
  clients: WholesaleClient[],
  orders: WholesaleOrder[],
  storeName = "Smoking Pods"
): WholesaleResellerProfile[] {
  const byPhone = new Map<string, WholesaleResellerProfile>();

  const makeBatchUrl = (phone: string, name: string) => {
    const norm = normalizeWholesalePhone(phone);
    const firstName = (name || "parceiro").trim().split(/\s+/)[0] || "parceiro";
    const msg = `Salve, ${firstName}! Vamos fechar um novo lote de atacado aqui na ${storeName}. Quer aproveitar pra encaixar sua encomenda (a partir de 10 peças) nesse pedido?`;
    return norm ? `https://wa.me/${norm}?text=${encodeURIComponent(msg)}` : "";
  };

  for (const c of clients) {
    const phoneKey = normalizeWholesalePhone(c.whatsapp) || c.id;
    byPhone.set(phoneKey, {
      id: c.id,
      client_id: c.id,
      name: c.name,
      whatsapp: c.whatsapp,
      business_city: c.business_city || "",
      notes: c.notes || "",
      ordersCount: 0,
      totalPieces: 0,
      totalSpent: 0,
      totalNetProfitGenerated: 0,
      lastOrderAt: null,
      whatsappBatchUrl: makeBatchUrl(c.whatsapp, c.name),
    });
  }

  for (const o of orders) {
    if (o.status === "cancelado") continue;
    const phoneKey = normalizeWholesalePhone(o.client_whatsapp) || o.client_id || o.id;
    let profile = byPhone.get(phoneKey);
    if (!profile) {
      profile = {
        id: o.client_id || `derived-${phoneKey}`,
        client_id: o.client_id || null,
        name: o.client_name,
        whatsapp: o.client_whatsapp,
        business_city: o.client_business_city || "",
        notes: "",
        ordersCount: 0,
        totalPieces: 0,
        totalSpent: 0,
        totalNetProfitGenerated: 0,
        lastOrderAt: null,
        whatsappBatchUrl: makeBatchUrl(o.client_whatsapp, o.client_name),
      };
      byPhone.set(phoneKey, profile);
    }

    profile.ordersCount += 1;
    profile.totalPieces += Number(o.total_qty) || 0;
    profile.totalSpent = roundMoney(
      profile.totalSpent + (Number(o.subtotal_revenue) || 0) + (Number(o.shipping_charged) || 0)
    );
    profile.totalNetProfitGenerated = roundMoney(profile.totalNetProfitGenerated + (Number(o.net_profit) || 0));
    if (!profile.business_city && o.client_business_city) {
      profile.business_city = o.client_business_city;
    }

    const orderDate = o.pix_confirmed_at || o.created_at;
    if (!profile.lastOrderAt || new Date(orderDate).getTime() > new Date(profile.lastOrderAt).getTime()) {
      profile.lastOrderAt = orderDate;
    }
  }

  return Array.from(byPhone.values()).sort((a, b) => b.totalSpent - a.totalSpent);
}

// ─── Referência Leve de Preços do Catálogo (Somente Leitura, sem imagens) ───

export async function fetchRetailPriceReferences(companyId?: string): Promise<RetailPriceReference[]> {
  const cid = (companyId || "").trim();
  if (!cid) return [];
  try {
    const [productsRes, costsMap] = await Promise.all([
      supabase
        .from("smoking_products")
        .select("id, brand, name, price, cost_price, stock, is_active")
        .eq("company_id", cid)
        .neq("brand", "__STORE_CONFIG__"),
      fetchProductCostsMap(cid),
    ]);

    const data = productsRes.data;
    if (productsRes.error || !Array.isArray(data)) return [];

    const byKey = new Map<string, RetailPriceReference>();
    for (const r of data) {
      if (r.is_active === false || String(r.brand || "").startsWith("__")) continue;
      const brand = String(r.brand || "").trim();
      const name = String(r.name || "").trim();
      if (!name && !brand) continue;
      const key = buildWholesaleModelKey(brand, name);
      const cleanKey = `${brand.toLowerCase().replace(/\s+/g, "")}__${name.toLowerCase().replace(/\s+/g, "")}`;
      const retail = roundMoney(parseFloat(String(r.price || 0)) || 0);
      const dbCost = parseFloat(String(r.cost_price || 0));
      const mapCost = costsMap[key] || costsMap[cleanKey] || costsMap[r.id] || 0;
      const cost = roundMoney(!isNaN(dbCost) && dbCost > 0 ? dbCost : mapCost);
      const rowStock = Math.max(0, parseInt(String(r.stock || 0), 10) || 0);

      const prev = byKey.get(key);
      if (prev) {
        prev.total_stock = (prev.total_stock || 0) + rowStock;
        if (cost > 0 && prev.cost_price <= 0) {
          prev.cost_price = cost;
          const sug = computeSuggestedWholesaleTierPrices({ retailPrice: prev.retail_price, supplierCost: cost });
          prev.ref_price_10 = sug.price10;
          prev.ref_price_30 = sug.price30;
        }
        continue;
      }

      const suggested = computeSuggestedWholesaleTierPrices({ retailPrice: retail, supplierCost: cost });
      byKey.set(key, {
        model_key: key,
        display_name: formatModelDisplayName(brand, name),
        brand,
        name,
        retail_price: retail,
        cost_price: cost,
        ref_price_10: suggested.price10,
        ref_price_30: suggested.price30,
        total_stock: rowStock,
      });
    }

    return Array.from(byKey.values()).sort((a, b) =>
      a.display_name.localeCompare(b.display_name, "pt-BR")
    );
  } catch {
    return [];
  }
}

// ─── Persistência Dual Leve (Supabase Primário + Fallback LocalStorage) ─────

function lsKey(entity: string, companyId: string): string {
  return `smk_wholesale_b2b_${entity}_v1_${companyId}`;
}

function readLocal<T>(entity: string, companyId: string): T[] {
  try {
    if (typeof localStorage === "undefined") return [];
    const raw = localStorage.getItem(lsKey(entity, companyId));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocal<T>(entity: string, companyId: string, rows: T[]): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(lsKey(entity, companyId), JSON.stringify(rows));
    }
  } catch {}
}

function isMissingTableOrRlsError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || "");
  const msg = String(err.message || "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    code === "42501" ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table") ||
    msg.includes("schema cache") ||
    msg.includes("permission denied")
  );
}

export async function loadWholesaleWorkspace(companyId?: string): Promise<{
  storageMode: WholesaleStorageMode;
  clients: WholesaleClient[];
  orders: WholesaleOrder[];
  cashflowEntries: WholesaleCashflowEntry[];
}> {
  const cid = (companyId || "").trim();
  if (!cid) {
    return { storageMode: "local", clients: [], orders: [], cashflowEntries: [] };
  }
  let storageMode: WholesaleStorageMode = "supabase";

  const [clientsRes, ordersRes, cashRes] = await Promise.all([
    supabase.from("wholesale_clients").select("*").eq("company_id", cid).order("created_at", { ascending: false }),
    supabase.from("wholesale_orders").select("*").eq("company_id", cid).order("created_at", { ascending: false }),
    supabase.from("wholesale_cashflow_entries").select("*").eq("company_id", cid).order("entry_date", { ascending: false }),
  ]);

  let clients: WholesaleClient[];
  if (!clientsRes.error && Array.isArray(clientsRes.data)) {
    clients = clientsRes.data as WholesaleClient[];
    writeLocal("clients", cid, clients);
  } else {
    if (isMissingTableOrRlsError(clientsRes.error)) storageMode = "local";
    clients = readLocal<WholesaleClient>("clients", cid);
  }

  let orders: WholesaleOrder[];
  if (!ordersRes.error && Array.isArray(ordersRes.data)) {
    orders = (ordersRes.data as any[]).map((r) => ({
      ...r,
      client_address: r.client_address || "",
      status: normalizeWholesaleOrderStatus(r.status),
      items: Array.isArray(r.items) ? r.items : [],
      total_qty: Number(r.total_qty) || 0,
      subtotal_revenue: Number(r.subtotal_revenue) || 0,
      shipping_charged: Number(r.shipping_charged) || 0,
      supplier_cost_total: Number(r.supplier_cost_total) || 0,
      pickup_real_cost: Number(r.pickup_real_cost) || 0,
      net_profit: Number(r.net_profit) || 0,
    }));
    writeLocal("orders", cid, orders);
  } else {
    if (isMissingTableOrRlsError(ordersRes.error)) storageMode = "local";
    orders = readLocal<WholesaleOrder>("orders", cid).map((r) => ({
      ...r,
      client_address: r.client_address || "",
      status: normalizeWholesaleOrderStatus(r.status),
    }));
  }

  let cashflowEntries: WholesaleCashflowEntry[];
  if (!cashRes.error && Array.isArray(cashRes.data)) {
    cashflowEntries = (cashRes.data as any[]).map((r) => ({
      ...r,
      amount: Number(r.amount) || 0,
    }));
    writeLocal("cashflow", cid, cashflowEntries);
  } else {
    if (isMissingTableOrRlsError(cashRes.error)) storageMode = "local";
    cashflowEntries = readLocal<WholesaleCashflowEntry>("cashflow", cid);
  }

  return { storageMode, clients, orders, cashflowEntries };
}

export async function saveWholesaleClient(
  payload: { id?: string; name: string; whatsapp: string; business_city?: string; notes?: string },
  companyId?: string
): Promise<WholesaleClient> {
  const cid = (companyId || "").trim();
  if (!cid) {
    throw new Error("Empresa não identificada na sessão para salvar revendedor.");
  }
  const nowIso = new Date().toISOString();
  const normPhone = normalizeWholesalePhone(payload.whatsapp) || payload.whatsapp.trim();
  const current = readLocal<WholesaleClient>("clients", cid);

  const existing =
    (payload.id ? current.find((c) => c.id === payload.id) : undefined) ||
    current.find((c) => normalizeWholesalePhone(c.whatsapp) === normPhone && normPhone.length >= 10);

  const saved: WholesaleClient = {
    id: existing?.id || payload.id || generateLocalId(),
    company_id: cid,
    name: payload.name.trim(),
    whatsapp: normPhone,
    business_city: (payload.business_city ?? existing?.business_city ?? "").trim(),
    notes: (payload.notes ?? existing?.notes ?? "").trim(),
    created_at: existing?.created_at || nowIso,
    updated_at: nowIso,
  };

  const nextList = existing
    ? current.map((c) => (c.id === saved.id ? saved : c))
    : [saved, ...current];
  writeLocal("clients", cid, nextList);

  try {
    if (existing) {
      await supabase.from("wholesale_clients").update(saved).eq("id", saved.id).eq("company_id", cid);
    } else {
      await supabase.from("wholesale_clients").insert(saved);
    }
  } catch {}

  return saved;
}

export async function deleteWholesaleClient(id: string, companyId?: string): Promise<void> {
  const cid = (companyId || "").trim();
  if (!cid) return;
  const current = readLocal<WholesaleClient>("clients", cid);
  writeLocal("clients", cid, current.filter((c) => c.id !== id));
  try {
    await supabase.from("wholesale_clients").delete().eq("id", id).eq("company_id", cid);
  } catch {}
}

export async function deleteWholesaleResellerWithOrders(
  target: { clientId?: string | null; whatsapp?: string; name?: string },
  companyId?: string
): Promise<{ removedClientIds: string[]; removedOrderIds: string[] }> {
  const cid = (companyId || "").trim();
  if (!cid) return { removedClientIds: [], removedOrderIds: [] };
  const normPhone = normalizeWholesalePhone(target.whatsapp);
  const normName = (target.name || "").trim().toLowerCase();

  const currentClients = readLocal<WholesaleClient>("clients", cid);
  const removedClientIds: string[] = [];
  const nextClients = currentClients.filter((c) => {
    const matchId = Boolean(target.clientId && c.id === target.clientId);
    const matchPhone = Boolean(normPhone && normalizeWholesalePhone(c.whatsapp) === normPhone);
    const matchName = Boolean(!normPhone && normName && c.name.trim().toLowerCase() === normName);
    if (matchId || matchPhone || matchName) {
      removedClientIds.push(c.id);
      return false;
    }
    return true;
  });
  writeLocal("clients", cid, nextClients);

  const currentOrders = readLocal<WholesaleOrder>("orders", cid);
  const removedOrderIds: string[] = [];
  const nextOrders = currentOrders.filter((o) => {
    const matchId = Boolean(
      (target.clientId && o.client_id === target.clientId) ||
        (o.client_id && removedClientIds.includes(o.client_id))
    );
    const matchPhone = Boolean(normPhone && normalizeWholesalePhone(o.client_whatsapp) === normPhone);
    const matchName = Boolean(!normPhone && normName && o.client_name.trim().toLowerCase() === normName);
    if (matchId || matchPhone || matchName) {
      removedOrderIds.push(o.id);
      return false;
    }
    return true;
  });
  writeLocal("orders", cid, nextOrders);

  try {
    for (const oid of removedOrderIds) {
      await supabase.from("wholesale_orders").delete().eq("id", oid).eq("company_id", cid);
    }
    for (const rcid of removedClientIds) {
      await supabase.from("wholesale_clients").delete().eq("id", rcid).eq("company_id", cid);
    }
  } catch {}

  return { removedClientIds, removedOrderIds };
}

export async function createWholesaleOrder(
  payload: {
    client_name: string;
    client_whatsapp: string;
    client_address?: string;
    client_business_city?: string;
    items: WholesaleOrderItem[];
    assorted_flavors?: boolean;
    pix_confirmed: boolean;
    pix_confirmed_at: string;
    delivery_deadline_at?: string;
    shipping_charged: number;
    pickup_real_cost?: number;
    notes?: string;
  },
  companyId?: string
): Promise<{ order: WholesaleOrder; client: WholesaleClient }> {
  const cid = (companyId || "").trim();
  if (!cid) {
    throw new Error("Empresa não identificada na sessão para registrar encomenda.");
  }
  const nowIso = new Date().toISOString();

  const client = await saveWholesaleClient(
    {
      name: payload.client_name,
      whatsapp: payload.client_whatsapp,
      business_city: payload.client_business_city || "",
    },
    cid
  );

  const totals = calculateWholesaleOrderTotals({
    items: payload.items,
    shippingCharged: payload.shipping_charged,
    pickupRealCost: payload.pickup_real_cost || 0,
  });

  const pixIso = payload.pix_confirmed_at || nowIso;
  const deadlineIso = payload.delivery_deadline_at || computeDeadlineIsoFromPix(pixIso);

  const order: WholesaleOrder = {
    id: generateLocalId(),
    company_id: cid,
    client_id: client.id,
    client_name: client.name,
    client_whatsapp: client.whatsapp,
    client_address: (payload.client_address || "").trim(),
    client_business_city: client.business_city,
    items: payload.items,
    total_qty: totals.totalQty,
    assorted_flavors: payload.assorted_flavors !== false,
    pix_confirmed: payload.pix_confirmed,
    pix_confirmed_at: pixIso,
    delivery_deadline_at: deadlineIso,
    status: "em_andamento",
    subtotal_revenue: totals.subtotalRevenue,
    shipping_charged: totals.shippingCharged,
    supplier_cost_total: totals.supplierCostTotal,
    pickup_real_cost: totals.pickupRealCost,
    net_profit: totals.netProfit,
    notes: (payload.notes || "").trim(),
    delivered_at: null,
    created_at: nowIso,
    updated_at: nowIso,
  };

  const current = readLocal<WholesaleOrder>("orders", cid);
  writeLocal("orders", cid, [order, ...current]);

  try {
    await supabase.from("wholesale_orders").insert(order);
  } catch {}

  return { order, client };
}

export async function updateWholesaleOrder(
  id: string,
  updates: Partial<WholesaleOrder>,
  companyId?: string
): Promise<WholesaleOrder | null> {
  const cid = (companyId || "").trim();
  if (!cid) return null;
  const nowIso = new Date().toISOString();
  const current = readLocal<WholesaleOrder>("orders", cid);
  const existing = current.find((o) => o.id === id);
  if (!existing) return null;

  const nextStatus = updates.status
    ? normalizeWholesaleOrderStatus(updates.status)
    : normalizeWholesaleOrderStatus(existing.status);

  const merged: WholesaleOrder = {
    ...existing,
    ...updates,
    status: nextStatus,
    updated_at: nowIso,
  };

  const totals = calculateWholesaleOrderTotals({
    items: merged.items,
    shippingCharged: merged.shipping_charged,
    pickupRealCost: merged.pickup_real_cost,
  });
  merged.total_qty = totals.totalQty;
  merged.subtotal_revenue = totals.subtotalRevenue;
  merged.supplier_cost_total = totals.supplierCostTotal;
  merged.net_profit = totals.netProfit;

  if (nextStatus === "concluido" && !merged.delivered_at) {
    merged.delivered_at = nowIso;
  } else if (nextStatus === "em_andamento") {
    merged.delivered_at = null;
  }

  writeLocal("orders", cid, current.map((o) => (o.id === id ? merged : o)));

  try {
    await supabase.from("wholesale_orders").update(merged).eq("id", id).eq("company_id", cid);
  } catch {}

  return merged;
}

export async function deleteWholesaleOrder(id: string, companyId?: string): Promise<void> {
  const cid = (companyId || "").trim();
  if (!cid) return;
  const current = readLocal<WholesaleOrder>("orders", cid);
  writeLocal("orders", cid, current.filter((o) => o.id !== id));
  try {
    await supabase.from("wholesale_orders").delete().eq("id", id).eq("company_id", cid);
  } catch {}
}

export async function createWholesaleCashflowEntry(
  payload: {
    entry_type: WholesaleCashflowEntryType;
    category: string;
    description: string;
    amount: number;
    entry_date?: string;
    order_id?: string | null;
  },
  companyId?: string
): Promise<WholesaleCashflowEntry> {
  const cid = (companyId || "").trim();
  if (!cid) {
    throw new Error("Empresa não identificada na sessão para registrar lançamento de atacado.");
  }
  const nowIso = new Date().toISOString();

  const entry: WholesaleCashflowEntry = {
    id: generateLocalId(),
    company_id: cid,
    order_id: payload.order_id || null,
    entry_type: payload.entry_type,
    category: payload.category.trim() || "geral",
    description: payload.description.trim(),
    amount: roundMoney(Math.max(0, Number(payload.amount) || 0)),
    entry_date: payload.entry_date || toSPDateISO(new Date()),
    created_at: nowIso,
  };

  const current = readLocal<WholesaleCashflowEntry>("cashflow", cid);
  writeLocal("cashflow", cid, [entry, ...current]);

  try {
    await supabase.from("wholesale_cashflow_entries").insert(entry);
  } catch {}

  return entry;
}

export async function deleteWholesaleCashflowEntry(id: string, companyId?: string): Promise<void> {
  const cid = (companyId || "").trim();
  if (!cid) return;
  const current = readLocal<WholesaleCashflowEntry>("cashflow", cid);
  writeLocal("cashflow", cid, current.filter((e) => e.id !== id));
  try {
    await supabase.from("wholesale_cashflow_entries").delete().eq("id", id).eq("company_id", cid);
  } catch {}
}
