/**
 * Módulo de Fechamento de Caixa Contínuo & Conferência de Estoque (SMK System)
 *
 * REGRA DE OURO DO FECHAMENTO CONTÍNUO:
 * - Cada fechamento começa EXATAMENTE no instante (`closedAt`) em que o fechamento anterior foi salvo.
 * - Se um dia foi esquecido sem fechar, ele acumula automaticamente no próximo fechamento.
 * - Se o caixa foi fechado às 16h e houve vendas após as 16h, todas as vendas pós-16h entram
 *   automaticamente no próximo fechamento, com descrição resumida separada por dia.
 * - 100% ISOLADO do Caixa Real Oficial (não soma, não subtrai e não altera o saldo oficial).
 */

import { supabase } from "@/lib/supabase";
import { getSaoPauloDateParts, getCurrentCycle } from "@/lib/financialCycles";
import {
  isOrderFiado,
  isOrderFiadoPending,
  extractFiadoInfo,
  getOrderDisplayPaymentMethod,
} from "@/lib/fiadoSales";
import { isOrderNational, extractNationalInfo } from "@/lib/nationalSales";

export const SYSTEM_CASH_CLOSING_KEY = "__SYSTEM_SMK_CASH_CLOSINGS__";
const OFFICIAL_SMOKING_PODS_COMPANY_ID = "d7e1c479-32b4-40b8-b2d7-42fe4db1f8b5";
const LOCAL_STORAGE_PREFIX = "smk_cash_closings_v1_";

export type CashPaymentBucket = "PIX" | "DINHEIRO" | "CARTAO" | "FIADO_PENDENTE" | "OUTRO";
export type CashClosingCompareMode = "CAIXA_TOTAL" | "MOVIMENTO_DIA";
export type CashClosingStatus = "BATIDO" | "QUEBRA" | "SOBRA";

export interface DailyCashSaleRow {
  id: string;
  dateKey: string; // YYYY-MM-DD (SP)
  dateShort: string; // DD/MM
  timeStr: string; // HH:mm
  createdAt: string;
  eventMs: number;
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
  isPriorFiadoSettlement?: boolean; // Fiado de data anterior quitado dentro deste período
  fiadoUpfrontPaid: number;
}

export interface DailyCashDayGroup {
  dateKey: string; // YYYY-MM-DD
  dateLabel: string; // DD/MM
  fullDateLabel: string; // DD/MM/YYYY
  subtitle?: string; // Ex: "após 16:00"
  ordersCount: number;
  podsSold: number;
  cashTotal: number;
  sales: DailyCashSaleRow[];
}

export interface CashClosingDayBreakdown {
  dateKey: string;
  dateLabel: string;
  subtitle?: string;
  ordersCount: number;
  podsSold: number;
  cashTotal: number;
}

export interface DailySoldFlavorRow {
  key: string;
  brand: string;
  model: string;
  flavor: string;
  qtySold: number;
  remainingStock: number | null;
  hadBefore: number | null;
  datesShort: string[]; // Ex: ["26/12", "27/12"]
}

export interface AvailableStockFlavorItem {
  id: string;
  key: string;
  brand: string;
  model: string;
  flavor: string;
  currentStock: number;
  soldInPeriod: number; // > 0 se saiu neste período (para destacar!)
  hadBefore: number;
}

export interface AvailableStockModelGroup {
  modelKey: string;
  brand: string;
  model: string;
  totalStock: number;
  totalSoldInPeriod: number;
  flavors: AvailableStockFlavorItem[];
}

export interface DailyStockSummary {
  hadBefore: number;
  soldCount: number;
  restockedCount: number;
  remainingCount: number;
  soldFlavors: DailySoldFlavorRow[];
  availableStockGroups: AvailableStockModelGroup[];
  availableFlavorsCount: number;
}

export interface ContinuousCashSummary {
  periodStartAt: string; // ISO
  periodEndAt: string; // ISO
  hasPreviousClosing: boolean;
  periodStartLabel: string; // Ex: "26/12 às 16:00" ou "Hoje (26/12) às 00:00"
  periodShortLabel: string; // Ex: "26/12 16:00 → Agora"
  accumulatedDaysCount: number; // Quantos dias distintos existem entre início e fim
  spansMultipleDays: boolean;
  dateKey: string; // Dia final (YYYY-MM-DD)
  dateLabel: string; // Dia final (DD/MM/YYYY)
  dayGroups: DailyCashDayGroup[];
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

export interface CashClosingSaleSnapshot {
  id: string;
  dateKey: string;
  dateShort: string;
  timeStr: string;
  clientName: string;
  itemsSummary: string;
  podsCount: number;
  paymentMethodLabel: string;
  expectedInCash: number;
  totalCharged: number;
  shippingFee: number;
  isNational: boolean;
  isFiadoPending: boolean;
  fiadoUpfrontPaid: number;
}

export interface CashClosingRecord {
  id: string;
  companyId: string;
  dateKey: string; // YYYY-MM-DD do fechamento
  dateLabel: string; // DD/MM/YYYY
  periodStartAt?: string; // ISO de início do turno/período
  periodLabel?: string; // Ex: "26/12 16:00 → 27/12 20:15"
  dayBreakdown?: CashClosingDayBreakdown[];
  salesSnapshot?: CashClosingSaleSnapshot[];
  closedAt: string; // ISO exato do fechamento (âncora do próximo fechamento!)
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
  stockHadBefore?: number;
  stockSoldCount?: number;
  stockRemainingCount?: number;
  soldFlavorsSummary?: string[];
}

export function getTodaySaoPauloDateKey(): string {
  const p = getSaoPauloDateParts(new Date());
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

export function getTodaySaoPauloStartISO(): string {
  return `${getTodaySaoPauloDateKey()}T00:00:00-03:00`;
}

export function getCurrentCycleStartDateKey(): string {
  const cycle = getCurrentCycle();
  return `${cycle.year}-${String(cycle.month).padStart(2, "0")}-14`;
}

export function getCurrentCycleStartISO(): string {
  return `${getCurrentCycleStartDateKey()}T00:00:00-03:00`;
}

export function formatDateKeyToBR(dateKey: string): string {
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return dateKey || "—";
  const [y, m, d] = dateKey.split("-");
  return `${d}/${m}/${y}`;
}

export function formatDateKeyShortBR(dateKey: string): string {
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return dateKey || "—";
  const [, m, d] = dateKey.split("-");
  return `${d}/${m}`;
}

export function formatIsoToShortSP(iso: string): string {
  const p = getSaoPauloDateParts(iso);
  const dd = String(p.day).padStart(2, "0");
  const mm = String(p.month).padStart(2, "0");
  const hh = String(p.hour).padStart(2, "0");
  const mi = String(p.minute).padStart(2, "0");
  return `${dd}/${mm} ${hh}:${mi}`;
}

function getDatePartsSP(rawDate?: string | null): {
  dateKey: string;
  dateShort: string;
  timeStr: string;
  ms: number;
} | null {
  if (!rawDate) return null;
  const d =
    typeof rawDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
      ? new Date(`${rawDate}T12:00:00-03:00`)
      : new Date(rawDate);
  const ms = d.getTime();
  if (!Number.isFinite(ms)) return null;
  const p = getSaoPauloDateParts(d);
  const dateKey = `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
  const dateShort = `${String(p.day).padStart(2, "0")}/${String(p.month).padStart(2, "0")}`;
  const timeStr = `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
  return { dateKey, dateShort, timeStr, ms };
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

function classifyMethodString(rawMethod?: string | null): { bucket: CashPaymentBucket; label: string } {
  const m = String(rawMethod || "PIX").toUpperCase();
  if (m.includes("DINHEIRO") || m.includes("CASH") || m.includes("ESPÉCIE") || m.includes("ESPECIE")) {
    return { bucket: "DINHEIRO", label: "DINHEIRO" };
  }
  if (m.includes("CART") || m.includes("CRED") || m.includes("DEB") || m.includes("MAQUIN") || m.includes("LINK")) {
    return { bucket: "CARTAO", label: "CARTÃO" };
  }
  if (m.includes("PIX")) {
    return { bucket: "PIX", label: "PIX" };
  }
  return { bucket: "OUTRO", label: m || "OUTRO" };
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

  if (isOrderFiado(order)) {
    const info = extractFiadoInfo(order);
    const { bucket, label } = classifyMethodString(info.paidMethod || "PIX");
    return { bucket, label: `FIADO · ${label}`, isFiadoPending: false, fiadoUpfrontPaid: 0 };
  }

  const display = getOrderDisplayPaymentMethod(order);
  const { bucket, label } = classifyMethodString(display);
  return { bucket, label, isFiadoPending: false, fiadoUpfrontPaid: 0 };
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
      // ignore
    }
  }
  return [];
}

function diffDaysBetweenKeys(startKey: string, endKey: string): number {
  const [sy, sm, sd] = startKey.split("-").map(Number);
  const [ey, em, ed] = endKey.split("-").map(Number);
  const s = Date.UTC(sy, (sm || 1) - 1, sd || 1);
  const e = Date.UTC(ey, (em || 1) - 1, ed || 1);
  return Math.max(0, Math.round((e - s) / 86400000));
}

/**
 * Monta o resumo contínuo do caixa e estoque em aberto desde o último fechamento até agora.
 * - Se houver fechamento anterior (ex: ontem às 22h ou hoje às 16h), pega TUDO após `lastClosing.closedAt`
 *   e continua agregando dia após dia até o próximo fechamento ser salvo.
 * - Se ainda NÃO houver nenhum fechamento anterior, agrega continuamente a partir de `initialStartIso`
 *   (por padrão, o início do ciclo financeiro atual), evitando zerar à meia-noite antes do 1º fechamento.
 */
export function buildContinuousCashSummary(params: {
  lastClosing?: CashClosingRecord | null;
  initialStartIso?: string;
  orders: any[];
  products?: any[];
  repurchases?: any[];
  partnerTransactions?: any[];
  officialRealCash: number;
  nowIso?: string;
}): ContinuousCashSummary {
  const {
    lastClosing = null,
    initialStartIso,
    orders = [],
    products = [],
    repurchases = [],
    partnerTransactions = [],
    officialRealCash = 0,
  } = params;

  const hasExplicitEndCutoff = Boolean(params.nowIso);
  const hasPreviousClosing = Boolean(lastClosing?.closedAt);
  const periodStartAt = hasPreviousClosing
    ? lastClosing!.closedAt
    : initialStartIso || getCurrentCycleStartISO();
  const periodEndAt = params.nowIso || new Date().toISOString();

  const startParts = getDatePartsSP(periodStartAt)!;
  const endParts = getDatePartsSP(periodEndAt)!;
  const startMs = startParts.ms;
  const endMs = endParts.ms;

  const isInPeriod = (ms: number) => {
    const afterStart = hasPreviousClosing ? ms > startMs : ms >= startMs;
    if (!afterStart) return false;
    return hasExplicitEndCutoff ? ms <= endMs : true;
  };

  // ── 1. Estoque Atual (base real da prateleira) ──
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

    if (p.id) stockByProductId.set(String(p.id), st);
    const fKey = buildFlavorMatchKey(p.brand, p.name, p.flavor);
    stockByFlavorKey.set(fKey, (stockByFlavorKey.get(fKey) || 0) + st);
  }

  // ── 2. Pedidos dentro do período contínuo + fiados antigos quitados neste período ──
  const sales: DailyCashSaleRow[] = [];
  let totalPodsSold = 0;
  const soldOnPeriodMap = new Map<
    string,
    {
      key: string;
      brand: string;
      model: string;
      flavor: string;
      productId?: string;
      qtySold: number;
      datesSet: Set<string>;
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
    const sp = getDatePartsSP(rawDate);
    if (!sp) continue;

    const createdInPeriod = isInPeriod(sp.ms);

    // Caso especial: fiado criado ANTES do último fechamento, mas PAGO dentro deste período
    if (!createdInPeriod) {
      if (isOrderFiado(order) && !isOrderFiadoPending(order)) {
        const fiadoInfo = extractFiadoInfo(order);
        if (fiadoInfo.paidAt) {
          const paidSp = getDatePartsSP(fiadoInfo.paidAt);
          if (paidSp && isInPeriod(paidSp.ms)) {
            const { summary, prodRevenue } = summarizeOrderItems(order);
            const settledAmount = Number(
              Math.max(0, prodRevenue - (fiadoInfo.upfrontPaid || 0)).toFixed(2)
            );
            const { bucket, label } = classifyMethodString(fiadoInfo.paidMethod || "PIX");

            expectedSalesCashTotal += settledAmount;
            if (bucket === "PIX") {
              pixTotal += settledAmount;
              pixCount += 1;
            } else if (bucket === "DINHEIRO") {
              dinheiroTotal += settledAmount;
              dinheiroCount += 1;
            } else if (bucket === "CARTAO") {
              cartaoTotal += settledAmount;
              cartaoCount += 1;
            } else {
              outroTotal += settledAmount;
              outroCount += 1;
            }

            sales.push({
              id: `${order.id}_fiado_paid`,
              dateKey: paidSp.dateKey,
              dateShort: paidSp.dateShort,
              timeStr: paidSp.timeStr,
              createdAt: fiadoInfo.paidAt,
              eventMs: paidSp.ms,
              clientName: String(order.client_name || "Cliente sem nome").trim(),
              clientPhone: String(order.client_phone || "").trim(),
              itemsSummary: `Quitação fiado (${sp.dateShort}) · ${summary}`,
              podsCount: 0, // Não desconta do estoque de novo (saiu no dia da venda)
              paymentMethodLabel: `FIADO PAGO · ${label}`,
              paymentBucket: bucket,
              productsAmount: settledAmount,
              shippingFee: 0,
              isNational: false,
              totalCharged: settledAmount,
              expectedInCash: settledAmount,
              isFiadoPending: false,
              isPriorFiadoSettlement: true,
              fiadoUpfrontPaid: 0,
            });
          }
        }
      }
      continue;
    }

    const isNational = isOrderNational(order);
    const shippingFee = Number((parseFloat(order.shipping_fee || 0) || 0).toFixed(2));
    const { summary, podsCount, prodRevenue } = summarizeOrderItems(order);
    const { bucket, label, isFiadoPending, fiadoUpfrontPaid } = classifyPaymentBucket(order);

    // Agrupar sabores que saíram no período
    const items = Array.isArray(order.items) ? order.items : [];
    for (const it of items) {
      const qty = Number(it?.quantity) || 1;
      const brand = String(it?.brand || "").trim();
      const model = String(it?.name || it?.product_name || "Produto").trim();
      const flavor = String(it?.flavor || "Padrão").trim();
      const fk = buildFlavorMatchKey(brand, model, flavor);
      const existing = soldOnPeriodMap.get(fk);
      if (existing) {
        existing.qtySold += qty;
        existing.datesSet.add(sp.dateShort);
        if (!existing.productId && (it?.product_id || it?.id)) {
          existing.productId = String(it.product_id || it.id);
        }
      } else {
        soldOnPeriodMap.set(fk, {
          key: fk,
          brand,
          model,
          flavor,
          productId: it?.product_id || it?.id ? String(it.product_id || it.id) : undefined,
          qtySold: qty,
          datesSet: new Set([sp.dateShort]),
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
      dateKey: sp.dateKey,
      dateShort: sp.dateShort,
      timeStr: sp.timeStr,
      createdAt: String(rawDate || ""),
      eventMs: sp.ms,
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

  sales.sort((a, b) => b.eventMs - a.eventMs);

  // ── 3. Agrupar vendas por dia (com descrição clara ex: "26/12 (após 16:00)") ──
  const groupMap = new Map<string, DailyCashDayGroup>();
  for (const sale of sales) {
    let g = groupMap.get(sale.dateKey);
    if (!g) {
      const isStartDayWithPriorClose = hasPreviousClosing && sale.dateKey === startParts.dateKey;
      g = {
        dateKey: sale.dateKey,
        dateLabel: sale.dateShort,
        fullDateLabel: formatDateKeyToBR(sale.dateKey),
        subtitle: isStartDayWithPriorClose ? `após ${startParts.timeStr}` : undefined,
        ordersCount: 0,
        podsSold: 0,
        cashTotal: 0,
        sales: [],
      };
      groupMap.set(sale.dateKey, g);
    }
    g.ordersCount += 1;
    g.podsSold += sale.podsCount;
    g.cashTotal = Number((g.cashTotal + sale.expectedInCash).toFixed(2));
    g.sales.push(sale);
  }
  const dayGroups = Array.from(groupMap.values()).sort((a, b) => b.dateKey.localeCompare(a.dateKey));

  // ── 4. Recompras dentro do período (usa created_at para respeitar hora exata) ──
  let dayRepurchasesTotal = 0;
  let restockedInPeriodTotal = 0;
  const restockedInPeriodByFlavor = new Map<string, number>();

  for (const r of repurchases) {
    if (!r) continue;
    const rawDate = r.created_at || r.purchase_date;
    const sp = getDatePartsSP(rawDate);
    if (!sp || !isInPeriod(sp.ms)) continue;

    const prodAmt = parseFloat(r.stock_purchase_amount || 0) || 0;
    const freightAmt = parseFloat(r.freight_amount || 0) || 0;
    dayRepurchasesTotal += prodAmt + freightAmt;

    const metaItems = parseRepurchaseMetaItems(r);
    for (const it of metaItems) {
      restockedInPeriodTotal += it.qty || 0;
      const fk = buildFlavorMatchKey(it.brand, it.model, it.flavor);
      restockedInPeriodByFlavor.set(fk, (restockedInPeriodByFlavor.get(fk) || 0) + (it.qty || 0));
    }
  }

  // Estoque do período contínuo (Agora = currentTotalStock; Tinha = o que havia no último fechamento)
  const remainingCount = currentTotalStock;
  const hadBefore = Math.max(0, remainingCount + totalPodsSold - restockedInPeriodTotal);

  const soldFlavors: DailySoldFlavorRow[] = Array.from(soldOnPeriodMap.values())
    .map((entry) => {
      let rem: number | null = null;
      if (stockByFlavorKey.has(entry.key)) {
        rem = stockByFlavorKey.get(entry.key)!;
      } else if (entry.productId && stockByProductId.has(entry.productId)) {
        rem = stockByProductId.get(entry.productId)!;
      }
      const restockedDayFlavor = restockedInPeriodByFlavor.get(entry.key) || 0;
      const before = rem !== null ? Math.max(0, rem + entry.qtySold - restockedDayFlavor) : null;

      return {
        key: entry.key,
        brand: entry.brand,
        model: entry.model,
        flavor: entry.flavor,
        qtySold: entry.qtySold,
        remainingStock: rem,
        hadBefore: before,
        datesShort: Array.from(entry.datesSet),
      };
    })
    .sort((a, b) => b.qtySold - a.qtySold || a.model.localeCompare(b.model));

  // ── 4.5. Agrupar todo o estoque disponível atual por Marca + Modelo (com destaque nos sabores que saíram) ──
  const availableGroupMap = new Map<string, AvailableStockModelGroup>();
  let availableFlavorsCount = 0;

  for (const p of products || []) {
    if (!p) continue;
    const isActive = p.is_active !== false;
    const isConfig = p.brand === "__STORE_CONFIG__" || normalizeStr(p.flavor) === "padrao";
    if (!isActive || isConfig) continue;

    const currentStock = Math.max(0, Number(p.stock) || 0);
    if (currentStock <= 0) continue;

    const brand = String(p.brand || "").trim();
    const model = String(p.name || "Produto").trim();
    const flavor = String(p.flavor || "Padrão").trim();
    const fKey = buildFlavorMatchKey(brand, model, flavor);
    const mKey = `${normalizeStr(brand)}|${normalizeStr(model)}`;

    const soldEntry = soldOnPeriodMap.get(fKey);
    const soldInPeriod = soldEntry ? soldEntry.qtySold : 0;
    const restockedFlavor = restockedInPeriodByFlavor.get(fKey) || 0;
    const hadBeforeFlavor = Math.max(0, currentStock + soldInPeriod - restockedFlavor);

    availableFlavorsCount += 1;

    let group = availableGroupMap.get(mKey);
    if (!group) {
      group = {
        modelKey: mKey,
        brand,
        model,
        totalStock: 0,
        totalSoldInPeriod: 0,
        flavors: [],
      };
      availableGroupMap.set(mKey, group);
    }

    group.totalStock += currentStock;
    group.totalSoldInPeriod += soldInPeriod;
    group.flavors.push({
      id: String(p.id || fKey),
      key: fKey,
      brand,
      model,
      flavor,
      currentStock,
      soldInPeriod,
      hadBefore: hadBeforeFlavor,
    });
  }

  // Ordenar: primeiro modelos que tiveram saída no período, depois alfabético; sabores que saíram primeiro dentro de cada modelo
  const availableStockGroups = Array.from(availableGroupMap.values())
    .map((g) => ({
      ...g,
      flavors: [...g.flavors].sort(
        (a, b) =>
          (b.soldInPeriod > 0 ? 1 : 0) - (a.soldInPeriod > 0 ? 1 : 0) ||
          b.soldInPeriod - a.soldInPeriod ||
          a.flavor.localeCompare(b.flavor)
      ),
    }))
    .sort(
      (a, b) =>
        (b.totalSoldInPeriod > 0 ? 1 : 0) - (a.totalSoldInPeriod > 0 ? 1 : 0) ||
        b.totalSoldInPeriod - a.totalSoldInPeriod ||
        `${a.brand} ${a.model}`.localeCompare(`${b.brand} ${b.model}`)
    );

  // ── 5. Saídas operacionais no período ──
  let dayExpensesTotal = 0;
  for (const tx of partnerTransactions) {
    if (!tx) continue;
    const rawDate = tx.created_at || tx.date;
    const sp = getDatePartsSP(rawDate);
    if (!sp || !isInPeriod(sp.ms)) continue;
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

  const dayDiff = diffDaysBetweenKeys(startParts.dateKey, endParts.dateKey);
  const accumulatedDaysCount = dayDiff + 1;
  const spansMultipleDays = dayGroups.length > 1 || dayDiff >= 1;

  const periodStartLabel = hasPreviousClosing
    ? `${startParts.dateShort} às ${startParts.timeStr}`
    : startParts.dateKey === endParts.dateKey
    ? `hoje (${endParts.dateShort}) às 00:00`
    : `${startParts.dateShort} (1º fechamento)`;

  const periodShortLabel = hasPreviousClosing
    ? `${startParts.dateShort} ${startParts.timeStr} → Agora`
    : `${startParts.dateShort} 00:00 → Agora`;

  return {
    periodStartAt,
    periodEndAt,
    hasPreviousClosing,
    periodStartLabel,
    periodShortLabel,
    accumulatedDaysCount,
    spansMultipleDays,
    dateKey: endParts.dateKey,
    dateLabel: formatDateKeyToBR(endParts.dateKey),
    dayGroups,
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
      restockedCount: restockedInPeriodTotal,
      remainingCount,
      soldFlavors,
      availableStockGroups,
      availableFlavorsCount,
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
  const targetCompanyId = (companyId || "").trim();
  if (!targetCompanyId) return [];
  try {
    const { data, error } = await supabase
      .from("smoking_orders")
      .select("id, items")
      .eq("client_phone", SYSTEM_CASH_CLOSING_KEY)
      .eq("company_id", targetCompanyId)
      .limit(1);

    if (!error && data && data.length > 0 && Array.isArray(data[0].items)) {
      const records = (data[0].items as CashClosingRecord[]).sort((a, b) =>
        String(b.closedAt || "").localeCompare(String(a.closedAt || ""))
      );
      saveLocalClosings(records, targetCompanyId);
      return records;
    }

    if (!error && (!data || data.length === 0) && targetCompanyId === OFFICIAL_SMOKING_PODS_COMPANY_ID) {
      const { data: legacyData } = await supabase
        .from("smoking_orders")
        .select("id, items")
        .eq("client_phone", SYSTEM_CASH_CLOSING_KEY)
        .is("company_id", null)
        .limit(1);

      if (legacyData && legacyData.length > 0 && Array.isArray(legacyData[0].items)) {
        const records = (legacyData[0].items as CashClosingRecord[]).sort((a, b) =>
          String(b.closedAt || "").localeCompare(String(a.closedAt || ""))
        );
        saveLocalClosings(records, targetCompanyId);
        return records;
      }
    }
  } catch (err) {
    console.warn("[CashClosing] Erro ao buscar histórico no Supabase (usando cache local):", err);
  }

  return getLocalClosings(targetCompanyId).sort((a, b) =>
    String(b.closedAt || "").localeCompare(String(a.closedAt || ""))
  );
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
  recordInput: Omit<CashClosingRecord, "id" | "closedAt" | "status" | "difference" | "periodLabel">,
  companyId?: string
): Promise<{ records: CashClosingRecord[]; saved: CashClosingRecord; synced: boolean; error?: string }> {
  const targetCompanyId = (companyId || recordInput.companyId || "").trim();
  if (!targetCompanyId) {
    throw new Error("Empresa não identificada na sessão para salvar fechamento de caixa.");
  }
  const closedAt = new Date().toISOString();
  const difference = Number((recordInput.countedCashTotal - recordInput.referenceExpected).toFixed(2));
  const status: CashClosingStatus =
    Math.abs(difference) < 0.01 ? "BATIDO" : difference < 0 ? "QUEBRA" : "SOBRA";

  const periodLabel = recordInput.periodStartAt
    ? `${formatIsoToShortSP(recordInput.periodStartAt)} → ${formatIsoToShortSP(closedAt)}`
    : `${recordInput.dateLabel}`;

  const saved: CashClosingRecord = {
    ...recordInput,
    companyId: targetCompanyId,
    id: `cc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    closedAt,
    periodLabel,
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
  const targetCompanyId = (companyId || "").trim();
  if (!targetCompanyId) {
    return { records: [], synced: false, error: "Empresa não identificada na sessão." };
  }
  const current = await fetchCashClosings(targetCompanyId);
  const next = current.filter((r) => r.id !== recordId);
  const res = await persistCashClosings(next, targetCompanyId);
  return { records: next, synced: res.ok, error: res.error };
}

/**
 * Reconstrói a lista de vendas de um fechamento já salvo (usa salesSnapshot quando disponível,
 * ou filtra allValidOrders pelo intervalo periodStartAt → closedAt como fallback).
 */
export function getSalesForClosingRecord(
  record: CashClosingRecord,
  orders: any[] = []
): CashClosingSaleSnapshot[] {
  if (Array.isArray(record.salesSnapshot) && record.salesSnapshot.length > 0) {
    return record.salesSnapshot;
  }

  const startIso =
    record.periodStartAt ||
    (record.dateKey ? `${record.dateKey}T00:00:00-03:00` : record.closedAt);
  const endIso = record.closedAt;

  const reconstructed = buildContinuousCashSummary({
    lastClosing: record.periodStartAt
      ? ({ closedAt: startIso } as CashClosingRecord)
      : null,
    orders,
    products: [],
    repurchases: [],
    partnerTransactions: [],
    officialRealCash: record.officialRealCashAtClose,
    nowIso: endIso,
  });

  return reconstructed.sales.map((s) => ({
    id: s.id,
    dateKey: s.dateKey,
    dateShort: s.dateShort,
    timeStr: s.timeStr,
    clientName: s.clientName,
    itemsSummary: s.itemsSummary,
    podsCount: s.podsCount,
    paymentMethodLabel: s.paymentMethodLabel,
    expectedInCash: s.expectedInCash,
    totalCharged: s.totalCharged,
    shippingFee: s.shippingFee,
    isNational: s.isNational,
    isFiadoPending: s.isFiadoPending,
    fiadoUpfrontPaid: s.fiadoUpfrontPaid,
  }));
}

/**
 * Conta rapidamente quantas vendas estão em aberto (não fechadas) desde o último fechamento
 * (ou desde o início do ciclo atual se ainda não houver nenhum fechamento salvo).
 */
export function countOpenUnclosedSales(
  lastClosing: CashClosingRecord | null,
  orders: any[] = []
): number {
  const hasPreviousClosing = Boolean(lastClosing?.closedAt);
  const periodStartAt = hasPreviousClosing
    ? lastClosing!.closedAt
    : getCurrentCycleStartISO();
  const startParts = getDatePartsSP(periodStartAt);
  if (!startParts) return 0;
  const startMs = startParts.ms;
  const isAfterStart = (ms: number) => (hasPreviousClosing ? ms > startMs : ms >= startMs);

  let count = 0;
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

    const sp = getDatePartsSP(order.created_at || order.date);
    if (!sp) continue;

    if (isAfterStart(sp.ms)) {
      count += 1;
      continue;
    }

    if (isOrderFiado(order) && !isOrderFiadoPending(order)) {
      const fiadoInfo = extractFiadoInfo(order);
      if (fiadoInfo.paidAt) {
        const paidSp = getDatePartsSP(fiadoInfo.paidAt);
        if (paidSp && isAfterStart(paidSp.ms)) {
          count += 1;
        }
      }
    }
  }
  return count;
}
