/**
 * Módulo de Fechamento de Caixa Diário & Conferência de Estoque (SMK System)
 *
 * IMPORTANTE:
 * - 100% ISOLADO do Caixa Real Oficial (não soma, não subtrai e não altera o saldo oficial).
 * - Serve exclusivamente para conferência diária de caixa + estoque e histórico organizacional.
 * - Persistido no Supabase sob chave de sistema __SYSTEM_SMK_CASH_CLOSINGS__ (já filtrada em
 *   todos os relatórios financeiros, CRM, Kanban e KPIs) com espelho em localStorage.
 */

import { supabase } from "@/lib/supabase";
import { getSaoPauloDateParts } from "@/lib/financialCycles";
import {
  isOrderFiado,
  isOrderFiadoPending,
  extractFiadoInfo,
  getOrderDisplayPaymentMethod,
} from "@/lib/fiadoSales";
import { isOrderNational, extractNationalInfo } from "@/lib/nationalSales";

export const SYSTEM_CASH_CLOSING_KEY = "__SYSTEM_SMK_CASH_CLOSINGS__";
const DEFAULT_COMPANY_ID = "d7e1c479-32b4-40b8-b2d7-42fe4db1f8b5";
const LOCAL_STORAGE_PREFIX = "smk_cash_closings_v1_";

export type CashPaymentBucket = "PIX" | "DINHEIRO" | "CARTAO" | "FIADO_PENDENTE" | "OUTRO";
export type CashClosingCompareMode = "CAIXA_TOTAL" | "MOVIMENTO_DIA";
export type CashClosingStatus = "BATIDO" | "QUEBRA" | "SOBRA";

export interface DailyCashSaleRow {
  id: string;
  timeStr: string;
  createdAt: string;
  clientName: string;
  clientPhone: string;
  itemsSummary: string;
  podsCount: number;
  paymentMethodLabel: string;
  paymentBucket: CashPaymentBucket;
  productsAmount: number;
  shippingFee: number;
  isNational: boolean;
  totalCharged: number;
  expectedInCash: number;
  isFiadoPending: boolean;
  fiadoUpfrontPaid: number;
}

export interface DailySoldFlavorRow {
  key: string;
  brand: string;
  model: string;
  flavor: string;
  qtySold: number;
  remainingStock: number | null; // Estoque restante desse sabor ao fim do dia selecionado
  hadBefore: number | null; // Estoque desse sabor antes das vendas do dia
}

export interface DailyStockSummary {
  hadBefore: number; // Quantas peças tinha antes do dia
  soldCount: number; // Quantas peças saíram nas vendas do dia
  restockedCount: number; // Quantas peças entraram por recompra no dia
  remainingCount: number; // Quantas peças sobraram no estoque ao fim do dia
  soldFlavors: DailySoldFlavorRow[];
}

export interface DailyCashSummary {
  dateKey: string; // YYYY-MM-DD
  dateLabel: string; // DD/MM/YYYY
  sales: DailyCashSaleRow[];
  totalOrdersCount: number;
  totalPodsSold: number;
  pixTotal: number;
  pixCount: number;
  dinheiroTotal: number;
  dinheiroCount: number;
  cartaoTotal: number;
  cartaoCount: number;
  outroTotal: number;
  outroCount: number;
  fiadoPendingTotal: number;
  fiadoPendingCount: number;
  localShippingTotal: number;
  expectedSalesCashTotal: number;
  dayRepurchasesTotal: number;
  dayExpensesTotal: number;
  netDayMovement: number;
  officialRealCashSnapshot: number;
  stock: DailyStockSummary;
}

export interface CashClosingRecord {
  id: string;
  companyId: string;
  dateKey: string; // YYYY-MM-DD
  dateLabel: string; // DD/MM/YYYY
  closedAt: string; // ISO
  closedBy: string;
  ordersCount: number;
  podsSold: number;
  pixTotal: number;
  dinheiroTotal: number;
  cartaoTotal: number;
  outroTotal: number;
  fiadoPendingTotal: number;
  localShippingTotal: number;
  dayOutflowsTotal: number;
  expectedDayCash: number;
  officialRealCashAtClose: number;
  compareMode: CashClosingCompareMode;
  referenceExpected: number;
  countedCashTotal: number;
  countedPix?: number | null;
  countedDinheiro?: number | null;
  difference: number;
  status: CashClosingStatus;
  notes: string;
  // Snapshot de estoque no fechamento
  stockHadBefore?: number;
  stockSoldCount?: number;
  stockRemainingCount?: number;
  soldFlavorsSummary?: string[];
}

export function getTodaySaoPauloDateKey(): string {
  const p = getSaoPauloDateParts(new Date());
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

export function formatDateKeyToBR(dateKey: string): string {
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return dateKey || "—";
  const [y, m, d] = dateKey.split("-");
  return `${d}/${m}/${y}`;
}

export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, (d || 1) + deltaDays, 12, 0, 0);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

function getOrderDateKeySP(rawDate?: string | null): { dateKey: string; timeStr: string } | null {
  if (!rawDate) return null;
  const p = getSaoPauloDateParts(rawDate);
  if (!p || !Number.isFinite(p.year)) return null;
  const dateKey = `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
  const timeStr = `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
  return { dateKey, timeStr };
}

function normalizeStr(val?: string | null): string {
  return String(val || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function buildFlavorMatchKey(brand?: string | null, model?: string | null, flavor?: string | null): string {
  return `${normalizeStr(brand)}|${normalizeStr(model)}|${normalizeStr(flavor)}`;
}

function classifyPaymentBucket(order: any): {
  bucket: CashPaymentBucket;
  label: string;
  isFiadoPending: boolean;
  fiadoUpfrontPaid: number;
} {
  if (isOrderFiadoPending(order)) {
    const info = extractFiadoInfo(order);
    return {
      bucket: "FIADO_PENDENTE",
      label: info.upfrontPaid > 0 ? "FIADO (ENTRADA)" : "FIADO",
      isFiadoPending: true,
      fiadoUpfrontPaid: Number((info.upfrontPaid || 0).toFixed(2)),
    };
  }

  const display = getOrderDisplayPaymentMethod(order).toUpperCase();

  if (isOrderFiado(order)) {
    const info = extractFiadoInfo(order);
    const paidM = (info.paidMethod || "PIX").toUpperCase();
    if (paidM.includes("DINHEIRO") || paidM.includes("ESPÉCIE") || paidM.includes("ESPECIE")) {
      return { bucket: "DINHEIRO", label: "FIADO · DINHEIRO", isFiadoPending: false, fiadoUpfrontPaid: 0 };
    }
    if (paidM.includes("CART") || paidM.includes("CRED") || paidM.includes("DEB")) {
      return { bucket: "CARTAO", label: "FIADO · CARTÃO", isFiadoPending: false, fiadoUpfrontPaid: 0 };
    }
    return { bucket: "PIX", label: "FIADO · PIX", isFiadoPending: false, fiadoUpfrontPaid: 0 };
  }

  if (display.includes("DINHEIRO") || display.includes("CASH") || display.includes("ESPÉCIE") || display.includes("ESPECIE")) {
    return { bucket: "DINHEIRO", label: "DINHEIRO", isFiadoPending: false, fiadoUpfrontPaid: 0 };
  }
  if (
    display.includes("CART") ||
    display.includes("CRED") ||
    display.includes("DEB") ||
    display.includes("MAQUIN") ||
    display.includes("LINK")
  ) {
    return { bucket: "CARTAO", label: "CARTÃO", isFiadoPending: false, fiadoUpfrontPaid: 0 };
  }
  if (display.includes("PIX")) {
    return { bucket: "PIX", label: "PIX", isFiadoPending: false, fiadoUpfrontPaid: 0 };
  }

  return {
    bucket: "OUTRO",
    label: display || "OUTRO",
    isFiadoPending: false,
    fiadoUpfrontPaid: 0,
  };
}

function summarizeOrderItems(order: any): { summary: string; podsCount: number; prodRevenue: number } {
  const items = Array.isArray(order?.items) ? order.items : [];
  if (items.length === 0) {
    const shippingFee = parseFloat(order?.shipping_fee || 0) || 0;
    const isNational = isOrderNational(order);
    const totalAmt = parseFloat(order?.total_amount || 0) || 0;
    const prodRev = Math.max(0, totalAmt - (isNational ? 0 : shippingFee));
    return {
      summary: "Venda registrada",
      podsCount: 1,
      prodRevenue: Number(prodRev.toFixed(2)),
    };
  }

  let podsCount = 0;
  let prodRevenue = 0;
  const parts: string[] = [];

  for (const item of items) {
    const qty = Number(item?.quantity) || 1;
    const price = Number(item?.price ?? item?.unit_price) || 0;
    podsCount += qty;
    prodRevenue += qty * price;

    const model = [item?.brand, item?.name].filter(Boolean).join(" ").trim() || "Produto";
    const flavor = item?.flavor ? ` (${item.flavor})` : "";
    parts.push(`${qty}x ${model}${flavor}`);
  }

  return {
    summary: parts.join(", "),
    podsCount,
    prodRevenue: Number(prodRevenue.toFixed(2)),
  };
}

function parseRepurchaseMetaItems(repurchase: any): Array<{ brand: string; model: string; flavor: string; qty: number }> {
  if (Array.isArray(repurchase?.meta?.items)) {
    return repurchase.meta.items.map((it: any) => ({
      brand: String(it?.brand || ""),
      model: String(it?.model || it?.name || ""),
      flavor: String(it?.flavor || ""),
      qty: Number(it?.qty ?? it?.quantity) || 0,
    }));
  }
  const notes = String(repurchase?.notes || "");
  const marker = "|||SMK_META:";
  const idx = notes.indexOf(marker);
  if (idx !== -1) {
    try {
      const parsed = JSON.parse(notes.slice(idx + marker.length));
      if (Array.isArray(parsed?.items)) {
        return parsed.items.map((it: any) => ({
          brand: String(it?.brand || ""),
          model: String(it?.model || it?.name || ""),
          flavor: String(it?.flavor || ""),
          qty: Number(it?.qty ?? it?.quantity) || 0,
        }));
      }
    } catch {
      // ignore invalid meta
    }
  }
  return [];
}

/**
 * Monta o resumo completo de caixa + conferência de estoque de um dia específico (America/Sao_Paulo).
 */
export function buildDailyCashSummary(params: {
  dateKey: string;
  orders: any[];
  products?: any[];
  repurchases?: any[];
  partnerTransactions?: any[];
  officialRealCash: number;
}): DailyCashSummary {
  const {
    dateKey,
    orders = [],
    products = [],
    repurchases = [],
    partnerTransactions = [],
    officialRealCash = 0,
  } = params;

  // ── 1. Estoque Atual (base para conferência física) ──
  let currentTotalStock = 0;
  const stockByProductId = new Map<string, number>();
  const stockByFlavorKey = new Map<string, number>();

  for (const p of products || []) {
    if (!p) continue;
    const isActive = p.is_active !== false;
    const isConfig = p.brand === "__STORE_CONFIG__" || normalizeStr(p.flavor) === "padrao";
    if (!isActive || isConfig) continue;

    const st = Math.max(0, Number(p.stock) || 0);
    currentTotalStock += st;

    if (p.id) {
      stockByProductId.set(String(p.id), st);
    }
    const fKey = buildFlavorMatchKey(p.brand, p.name, p.flavor);
    stockByFlavorKey.set(fKey, (stockByFlavorKey.get(fKey) || 0) + st);
  }

  // ── 2. Processar pedidos do dia + vendas posteriores ao dateKey (para reconstruir estoque de dias passados) ──
  const sales: DailyCashSaleRow[] = [];
  let totalPodsSold = 0;
  let soldAfterDateTotal = 0;
  const soldAfterByFlavorKey = new Map<string, number>();
  const soldOnDayMap = new Map<
    string,
    {
      key: string;
      brand: string;
      model: string;
      flavor: string;
      productId?: string;
      qtySold: number;
    }
  >();

  let pixTotal = 0;
  let pixCount = 0;
  let dinheiroTotal = 0;
  let dinheiroCount = 0;
  let cartaoTotal = 0;
  let cartaoCount = 0;
  let outroTotal = 0;
  let outroCount = 0;
  let fiadoPendingTotal = 0;
  let fiadoPendingCount = 0;
  let localShippingTotal = 0;
  let expectedSalesCashTotal = 0;

  for (const order of orders) {
    if (!order) continue;
    const isCancelled =
      order.delivery_status === "CANCELADO" ||
      order.status === "CANCELADO" ||
      order.payment_status === "CANCELADO";
    if (isCancelled) continue;

    if (typeof order.client_phone === "string" && order.client_phone.startsWith("__SYSTEM_")) {
      continue;
    }

    const rawDate = order.created_at || order.date;
    const sp = getOrderDateKeySP(rawDate);
    if (!sp) continue;

    // Vendas posteriores ao dia selecionado (usadas para reconstruir estoque exato de dias anteriores)
    if (sp.dateKey > dateKey) {
      const items = Array.isArray(order.items) ? order.items : [];
      if (items.length === 0) {
        soldAfterDateTotal += 1;
      } else {
        for (const it of items) {
          const qty = Number(it?.quantity) || 1;
          soldAfterDateTotal += qty;
          const fk = buildFlavorMatchKey(it?.brand, it?.name, it?.flavor);
          soldAfterByFlavorKey.set(fk, (soldAfterByFlavorKey.get(fk) || 0) + qty);
        }
      }
      continue;
    }

    if (sp.dateKey !== dateKey) continue;

    const isNational = isOrderNational(order);
    const shippingFee = Number((parseFloat(order.shipping_fee || 0) || 0).toFixed(2));
    const { summary, podsCount, prodRevenue } = summarizeOrderItems(order);
    const { bucket, label, isFiadoPending, fiadoUpfrontPaid } = classifyPaymentBucket(order);

    // Agrupar sabores que saíram no dia
    const items = Array.isArray(order.items) ? order.items : [];
    for (const it of items) {
      const qty = Number(it?.quantity) || 1;
      const brand = String(it?.brand || "").trim();
      const model = String(it?.name || it?.product_name || "Produto").trim();
      const flavor = String(it?.flavor || "Padrão").trim();
      const fk = buildFlavorMatchKey(brand, model, flavor);
      const existing = soldOnDayMap.get(fk);
      if (existing) {
        existing.qtySold += qty;
        if (!existing.productId && (it?.product_id || it?.id)) {
          existing.productId = String(it.product_id || it.id);
        }
      } else {
        soldOnDayMap.set(fk, {
          key: fk,
          brand,
          model,
          flavor,
          productId: it?.product_id || it?.id ? String(it.product_id || it.id) : undefined,
          qtySold: qty,
        });
      }
    }

    let nationalShippingProfit = 0;
    if (isNational) {
      const info = extractNationalInfo(order);
      const shipCharged = info.shippingFeeCharged || shippingFee;
      const shipCost = info.shippingCostReal || 0;
      nationalShippingProfit = Math.max(0, Number((shipCharged - shipCost).toFixed(2)));
    } else {
      localShippingTotal += shippingFee;
    }

    const totalCharged = Number(
      (parseFloat(order.total_amount || 0) || prodRevenue + shippingFee).toFixed(2)
    );

    let expectedInCash = 0;
    if (isFiadoPending) {
      const fiadoInfo = extractFiadoInfo(order);
      fiadoPendingCount += 1;
      fiadoPendingTotal += Number((fiadoInfo.amountOwed || 0).toFixed(2));
      expectedInCash = fiadoUpfrontPaid;
      if (fiadoUpfrontPaid > 0) {
        pixTotal += fiadoUpfrontPaid;
        expectedSalesCashTotal += fiadoUpfrontPaid;
      }
    } else {
      expectedInCash = Number((prodRevenue + nationalShippingProfit).toFixed(2));
      expectedSalesCashTotal += expectedInCash;

      if (bucket === "PIX") {
        pixTotal += expectedInCash;
        pixCount += 1;
      } else if (bucket === "DINHEIRO") {
        dinheiroTotal += expectedInCash;
        dinheiroCount += 1;
      } else if (bucket === "CARTAO") {
        cartaoTotal += expectedInCash;
        cartaoCount += 1;
      } else {
        outroTotal += expectedInCash;
        outroCount += 1;
      }
    }

    totalPodsSold += podsCount;

    sales.push({
      id: String(order.id || `sale_${sales.length}`),
      timeStr: sp.timeStr,
      createdAt: String(rawDate || ""),
      clientName: String(order.client_name || "Cliente sem nome").trim(),
      clientPhone: String(order.client_phone || "").trim(),
      itemsSummary: summary,
      podsCount,
      paymentMethodLabel: label,
      paymentBucket: bucket,
      productsAmount: prodRevenue,
      shippingFee,
      isNational,
      totalCharged,
      expectedInCash,
      isFiadoPending,
      fiadoUpfrontPaid,
    });
  }

  sales.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  // ── 3. Recompras do dia e posteriores ao dateKey ──
  let dayRepurchasesTotal = 0;
  let restockedOnDayTotal = 0;
  let restockedAfterDateTotal = 0;
  const restockedOnDayByFlavor = new Map<string, number>();
  const restockedAfterByFlavor = new Map<string, number>();

  for (const r of repurchases) {
    if (!r) continue;
    const rawDate = r.purchase_date || r.created_at;
    const sp = getOrderDateKeySP(rawDate);
    if (!sp) continue;

    const metaItems = parseRepurchaseMetaItems(r);
    const totalQtyInRep = metaItems.reduce((s, it) => s + (it.qty || 0), 0);

    if (sp.dateKey > dateKey) {
      restockedAfterDateTotal += totalQtyInRep;
      for (const it of metaItems) {
        const fk = buildFlavorMatchKey(it.brand, it.model, it.flavor);
        restockedAfterByFlavor.set(fk, (restockedAfterByFlavor.get(fk) || 0) + (it.qty || 0));
      }
      continue;
    }

    if (sp.dateKey === dateKey) {
      const prodAmt = parseFloat(r.stock_purchase_amount || 0) || 0;
      const freightAmt = parseFloat(r.freight_amount || 0) || 0;
      dayRepurchasesTotal += prodAmt + freightAmt;
      restockedOnDayTotal += totalQtyInRep;
      for (const it of metaItems) {
        const fk = buildFlavorMatchKey(it.brand, it.model, it.flavor);
        restockedOnDayByFlavor.set(fk, (restockedOnDayByFlavor.get(fk) || 0) + (it.qty || 0));
      }
    }
  }

  // Reconstrução exata do estoque ao fim do dia e antes do dia
  const remainingCount = Math.max(0, currentTotalStock + soldAfterDateTotal - restockedAfterDateTotal);
  const hadBefore = Math.max(0, remainingCount + totalPodsSold - restockedOnDayTotal);

  const soldFlavors: DailySoldFlavorRow[] = Array.from(soldOnDayMap.values())
    .map((entry) => {
      let currentFlavorStock: number | null = null;
      if (stockByFlavorKey.has(entry.key)) {
        currentFlavorStock = stockByFlavorKey.get(entry.key)!;
      } else if (entry.productId && stockByProductId.has(entry.productId)) {
        currentFlavorStock = stockByProductId.get(entry.productId)!;
      }

      if (currentFlavorStock === null) {
        return {
          key: entry.key,
          brand: entry.brand,
          model: entry.model,
          flavor: entry.flavor,
          qtySold: entry.qtySold,
          remainingStock: null,
          hadBefore: null,
        };
      }

      const soldAfterFlavor = soldAfterByFlavorKey.get(entry.key) || 0;
      const restockedAfterFlavor = restockedAfterByFlavor.get(entry.key) || 0;
      const restockedDayFlavor = restockedOnDayByFlavor.get(entry.key) || 0;

      const rem = Math.max(0, currentFlavorStock + soldAfterFlavor - restockedAfterFlavor);
      const before = Math.max(0, rem + entry.qtySold - restockedDayFlavor);

      return {
        key: entry.key,
        brand: entry.brand,
        model: entry.model,
        flavor: entry.flavor,
        qtySold: entry.qtySold,
        remainingStock: rem,
        hadBefore: before,
      };
    })
    .sort((a, b) => b.qtySold - a.qtySold || a.model.localeCompare(b.model));

  // ── 4. Saídas operacionais do dia ──
  let dayExpensesTotal = 0;
  for (const tx of partnerTransactions) {
    if (!tx) continue;
    const rawDate = tx.date || tx.created_at;
    const sp = getOrderDateKeySP(rawDate);
    if (!sp || sp.dateKey !== dateKey) continue;
    const amt = parseFloat(tx.amount || 0) || 0;
    if (amt <= 0) continue;
    const destCat = String(tx.destination_category || "").toUpperCase();
    if (destCat === "PAGO_PELO_SOCIO") continue;
    if (
      tx.type === "DESPESA_OPERACIONAL" ||
      tx.type === "RETIRADA_CAPITAL" ||
      tx.type === "PRO_LABORE" ||
      tx.type === "DISTRIBUICAO_LUCRO"
    ) {
      dayExpensesTotal += amt;
    }
  }

  const roundedExpected = Number(expectedSalesCashTotal.toFixed(2));
  const roundedRep = Number(dayRepurchasesTotal.toFixed(2));
  const roundedExp = Number(dayExpensesTotal.toFixed(2));

  return {
    dateKey,
    dateLabel: formatDateKeyToBR(dateKey),
    sales,
    totalOrdersCount: sales.length,
    totalPodsSold,
    pixTotal: Number(pixTotal.toFixed(2)),
    pixCount,
    dinheiroTotal: Number(dinheiroTotal.toFixed(2)),
    dinheiroCount,
    cartaoTotal: Number(cartaoTotal.toFixed(2)),
    cartaoCount,
    outroTotal: Number(outroTotal.toFixed(2)),
    outroCount,
    fiadoPendingTotal: Number(fiadoPendingTotal.toFixed(2)),
    fiadoPendingCount,
    localShippingTotal: Number(localShippingTotal.toFixed(2)),
    expectedSalesCashTotal: roundedExpected,
    dayRepurchasesTotal: roundedRep,
    dayExpensesTotal: roundedExp,
    netDayMovement: Number((roundedExpected - roundedRep - roundedExp).toFixed(2)),
    officialRealCashSnapshot: Number((officialRealCash || 0).toFixed(2)),
    stock: {
      hadBefore,
      soldCount: totalPodsSold,
      restockedCount: restockedOnDayTotal,
      remainingCount,
      soldFlavors,
    },
  };
}

// ─── Persistência Isolada (Supabase __SYSTEM_SMK_CASH_CLOSINGS__ + localStorage) ──

function getLocalClosings(companyId: string): CashClosingRecord[] {
  try {
    const raw = localStorage.getItem(`${LOCAL_STORAGE_PREFIX}${companyId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalClosings(records: CashClosingRecord[], companyId: string): void {
  try {
    localStorage.setItem(`${LOCAL_STORAGE_PREFIX}${companyId}`, JSON.stringify(records));
  } catch {
    // ignore storage quota errors
  }
}

export async function fetchCashClosings(companyId?: string): Promise<CashClosingRecord[]> {
  const targetCompanyId = companyId || DEFAULT_COMPANY_ID;
  try {
    const { data, error } = await supabase
      .from("smoking_orders")
      .select("id, items")
      .eq("client_phone", SYSTEM_CASH_CLOSING_KEY)
      .eq("company_id", targetCompanyId)
      .limit(1);

    if (!error && data && data.length > 0 && Array.isArray(data[0].items)) {
      const records = data[0].items as CashClosingRecord[];
      saveLocalClosings(records, targetCompanyId);
      return records;
    }

    if (!error && (!data || data.length === 0) && targetCompanyId === DEFAULT_COMPANY_ID) {
      const { data: legacyData } = await supabase
        .from("smoking_orders")
        .select("id, items")
        .eq("client_phone", SYSTEM_CASH_CLOSING_KEY)
        .is("company_id", null)
        .limit(1);

      if (legacyData && legacyData.length > 0 && Array.isArray(legacyData[0].items)) {
        const records = legacyData[0].items as CashClosingRecord[];
        saveLocalClosings(records, targetCompanyId);
        return records;
      }
    }
  } catch (err) {
    console.warn("[CashClosing] Erro ao buscar histórico no Supabase (usando cache local):", err);
  }

  return getLocalClosings(targetCompanyId);
}

async function persistCashClosings(
  records: CashClosingRecord[],
  companyId: string
): Promise<{ ok: boolean; error?: string }> {
  const trimmed = records.slice(0, 180);
  saveLocalClosings(trimmed, companyId);

  try {
    const { data: existingRows, error: selectErr } = await supabase
      .from("smoking_orders")
      .select("id")
      .eq("client_phone", SYSTEM_CASH_CLOSING_KEY)
      .eq("company_id", companyId)
      .limit(1);

    if (selectErr) {
      return { ok: false, error: selectErr.message };
    }

    if (existingRows && existingRows.length > 0) {
      const { error: updateErr } = await supabase
        .from("smoking_orders")
        .update({ items: trimmed })
        .eq("id", existingRows[0].id);

      if (updateErr) return { ok: false, error: updateErr.message };
      return { ok: true };
    }

    const { error: insertErr } = await supabase.from("smoking_orders").insert({
      client_phone: SYSTEM_CASH_CLOSING_KEY,
      client_name: "System Config Cash Closings",
      shipping_address: "SYSTEM_CONFIG",
      items: trimmed,
      total_amount: 0,
      company_id: companyId,
    });

    if (insertErr) return { ok: false, error: insertErr.message };
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || "Erro ao sincronizar no Supabase" };
  }
}

export async function saveCashClosingRecord(
  recordInput: Omit<CashClosingRecord, "id" | "closedAt" | "status" | "difference">,
  companyId?: string
): Promise<{ records: CashClosingRecord[]; saved: CashClosingRecord; synced: boolean; error?: string }> {
  const targetCompanyId = companyId || recordInput.companyId || DEFAULT_COMPANY_ID;
  const difference = Number((recordInput.countedCashTotal - recordInput.referenceExpected).toFixed(2));
  const status: CashClosingStatus =
    Math.abs(difference) < 0.01 ? "BATIDO" : difference < 0 ? "QUEBRA" : "SOBRA";

  const saved: CashClosingRecord = {
    ...recordInput,
    companyId: targetCompanyId,
    id: `cc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    closedAt: new Date().toISOString(),
    difference: Math.abs(difference) < 0.01 ? 0 : difference,
    status,
  };

  const current = await fetchCashClosings(targetCompanyId);
  const next = [saved, ...current];
  const res = await persistCashClosings(next, targetCompanyId);

  return {
    records: next,
    saved,
    synced: res.ok,
    error: res.error,
  };
}

export async function deleteCashClosingRecord(
  recordId: string,
  companyId?: string
): Promise<{ records: CashClosingRecord[]; synced: boolean; error?: string }> {
  const targetCompanyId = companyId || DEFAULT_COMPANY_ID;
  const current = await fetchCashClosings(targetCompanyId);
  const next = current.filter((r) => r.id !== recordId);
  const res = await persistCashClosings(next, targetCompanyId);
  return { records: next, synced: res.ok, error: res.error };
}
