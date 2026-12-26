import { useState, useMemo, useEffect } from "react";
import {
  X,
  ClipboardCheck,
  History,
  CheckCircle2,
  AlertTriangle,
  TrendingUp,
  Trash2,
  Loader2,
  Box,
  Clock,
  Smartphone,
  Banknote,
  CreditCard,
  ArrowRight,
  ArrowLeft,
  Search,
  Check,
  Wallet,
} from "lucide-react";
import { formatBRL } from "@/lib/cart";
import {
  buildContinuousCashSummary,
  fetchCashClosings,
  saveCashClosingRecord,
  deleteCashClosingRecord,
  type CashClosingRecord,
  type CashClosingCompareMode,
  type CashPaymentBucket,
} from "@/lib/cashClosing";

interface CashClosingModalProps {
  isOpen: boolean;
  onClose: () => void;
  companyId?: string;
  operatorName?: string;
  orders: any[];
  products: any[];
  repurchases: any[];
  partnerTransactions: any[];
  officialRealCash: number;
  onClosingsChanged?: (records: CashClosingRecord[]) => void;
}

export function CashClosingModal({
  isOpen,
  onClose,
  companyId,
  operatorName,
  orders,
  products,
  repurchases,
  partnerTransactions,
  officialRealCash,
  onClosingsChanged,
}: CashClosingModalProps) {
  const [activeTab, setActiveTab] = useState<"fechamento" | "estoque" | "historico">("fechamento");
  const [paymentFilter, setPaymentFilter] = useState<"ALL" | CashPaymentBucket>("ALL");

  // Conferência de estoque disponível (checklist visual)
  const [stockSearch, setStockSearch] = useState("");
  const [stockOnlySold, setStockOnlySold] = useState(false);
  const [checkedFlavorKeys, setCheckedFlavorKeys] = useState<Record<string, boolean>>({});

  // Conferência de caixa
  const [compareMode, setCompareMode] = useState<CashClosingCompareMode>("CAIXA_TOTAL");
  const [useSplitInputs, setUseSplitInputs] = useState(false);
  const [countedTotalInput, setCountedTotalInput] = useState("");
  const [countedPixInput, setCountedPixInput] = useState("");
  const [countedDinheiroInput, setCountedDinheiroInput] = useState("");
  const [notesInput, setNotesInput] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Histórico (closings[0] = último fechamento, ponto de partida automático do atual)
  const [closings, setClosings] = useState<CashClosingRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab("fechamento");
    setPaymentFilter("ALL");
    setStockSearch("");
    setStockOnlySold(false);
    setFormError(null);
    setSuccessMessage(null);
    setLoadingHistory(true);
    fetchCashClosings(companyId)
      .then((records) => {
        setClosings(records);
        onClosingsChanged?.(records);
      })
      .finally(() => setLoadingHistory(false));
  }, [isOpen, companyId]);

  const lastClosing = closings.length > 0 ? closings[0] : null;

  const summary = useMemo(() => {
    return buildContinuousCashSummary({
      lastClosing,
      orders,
      products,
      repurchases,
      partnerTransactions,
      officialRealCash,
    });
  }, [lastClosing, orders, products, repurchases, partnerTransactions, officialRealCash]);

  const filteredDayGroups = useMemo(() => {
    if (paymentFilter === "ALL") return summary.dayGroups;
    return summary.dayGroups
      .map((g) => {
        const sales = g.sales.filter((s) => s.paymentBucket === paymentFilter);
        return {
          ...g,
          sales,
          ordersCount: sales.length,
          cashTotal: Number(sales.reduce((acc, s) => acc + s.expectedInCash, 0).toFixed(2)),
        };
      })
      .filter((g) => g.sales.length > 0);
  }, [summary.dayGroups, paymentFilter]);

  const filteredSalesCount = useMemo(
    () => filteredDayGroups.reduce((sum, g) => sum + g.sales.length, 0),
    [filteredDayGroups]
  );

  // Filtragem da tela de Estoque Disponível
  const filteredStockGroups = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    return summary.stock.availableStockGroups
      .map((g) => {
        const flavors = g.flavors.filter((f) => {
          if (stockOnlySold && f.soldInPeriod <= 0) return false;
          if (!q) return true;
          const haystack = `${f.brand} ${f.model} ${f.flavor}`.toLowerCase();
          return haystack.includes(q);
        });
        return {
          ...g,
          flavors,
          totalStock: flavors.reduce((s, f) => s + f.currentStock, 0),
        };
      })
      .filter((g) => g.flavors.length > 0);
  }, [summary.stock.availableStockGroups, stockSearch, stockOnlySold]);

  // Sabores que zeraram neste período (para aparecerem na tela de estoque também!)
  const zeroedFlavorsInPeriod = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    return summary.stock.soldFlavors.filter((f) => {
      if (f.remainingStock !== 0) return false;
      if (!q) return true;
      return `${f.brand} ${f.model} ${f.flavor}`.toLowerCase().includes(q);
    });
  }, [summary.stock.soldFlavors, stockSearch]);

  const checkedCount = useMemo(
    () => Object.values(checkedFlavorKeys).filter(Boolean).length,
    [checkedFlavorKeys]
  );

  const toggleCheckedFlavor = (key: string) => {
    setCheckedFlavorKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const parseAmount = (raw: string): number | null => {
    const cleaned = raw.trim().replace(/\./g, "").replace(",", ".");
    if (!cleaned) return null;
    const val = Number(cleaned);
    return Number.isFinite(val) ? Number(val.toFixed(2)) : null;
  };

  const referenceExpected =
    compareMode === "CAIXA_TOTAL"
      ? summary.officialRealCashSnapshot
      : summary.expectedSalesCashTotal;

  const countedPixVal = parseAmount(countedPixInput);
  const countedDinheiroVal = parseAmount(countedDinheiroInput);
  const countedCashTotal = useSplitInputs
    ? countedPixVal !== null || countedDinheiroVal !== null
      ? Number(((countedPixVal || 0) + (countedDinheiroVal || 0)).toFixed(2))
      : null
    : parseAmount(countedTotalInput);

  const liveDifference =
    countedCashTotal !== null
      ? Number((countedCashTotal - referenceExpected).toFixed(2))
      : null;

  const liveStatus =
    liveDifference === null
      ? null
      : Math.abs(liveDifference) < 0.01
      ? "BATIDO"
      : liveDifference < 0
      ? "QUEBRA"
      : "SOBRA";

  const historyStats = useMemo(() => {
    let batidos = 0;
    let totalQuebra = 0;
    let totalSobra = 0;
    for (const c of closings) {
      if (c.status === "BATIDO") batidos += 1;
      else if (c.status === "QUEBRA") totalQuebra += Math.abs(c.difference);
      else if (c.status === "SOBRA") totalSobra += Math.abs(c.difference);
    }
    return {
      total: closings.length,
      batidos,
      totalQuebra: Number(totalQuebra.toFixed(2)),
      totalSobra: Number(totalSobra.toFixed(2)),
    };
  }, [closings]);

  const handleFillExact = () => {
    setUseSplitInputs(false);
    setCountedTotalInput(referenceExpected.toFixed(2).replace(".", ","));
    setFormError(null);
  };

  const handleRegisterClosing = async () => {
    if (isSaving) return;
    setFormError(null);
    setSuccessMessage(null);

    if (countedCashTotal === null || countedCashTotal < 0) {
      setFormError("Informe o valor conferido no caixa.");
      return;
    }

    if (liveStatus !== "BATIDO" && !notesInput.trim()) {
      setFormError(
        liveStatus === "QUEBRA"
          ? "Explique na observação o motivo da quebra."
          : "Explique na observação o motivo da sobra."
      );
      return;
    }

    try {
      setIsSaving(true);
      const flavorsSummary = summary.stock.soldFlavors.map((f) => {
        const name = [f.brand, f.model].filter(Boolean).join(" ").trim();
        return `${f.qtySold}x ${name} (${f.flavor})`;
      });

      const dayBreakdown = summary.dayGroups.map((g) => ({
        dateKey: g.dateKey,
        dateLabel: g.dateLabel,
        subtitle: g.subtitle,
        ordersCount: g.ordersCount,
        podsSold: g.podsSold,
        cashTotal: g.cashTotal,
      }));

      const res = await saveCashClosingRecord(
        {
          companyId: companyId || "",
          dateKey: summary.dateKey,
          dateLabel: summary.dateLabel,
          periodStartAt: summary.periodStartAt,
          dayBreakdown,
          closedBy: operatorName || "Admin",
          ordersCount: summary.totalOrdersCount,
          podsSold: summary.totalPodsSold,
          pixTotal: summary.pixTotal,
          dinheiroTotal: summary.dinheiroTotal,
          cartaoTotal: summary.cartaoTotal,
          outroTotal: summary.outroTotal,
          fiadoPendingTotal: summary.fiadoPendingTotal,
          localShippingTotal: summary.localShippingTotal,
          dayOutflowsTotal: Number(
            (summary.dayRepurchasesTotal + summary.dayExpensesTotal).toFixed(2)
          ),
          expectedDayCash: summary.expectedSalesCashTotal,
          officialRealCashAtClose: summary.officialRealCashSnapshot,
          compareMode,
          referenceExpected,
          countedCashTotal,
          countedPix: useSplitInputs ? countedPixVal : null,
          countedDinheiro: useSplitInputs ? countedDinheiroVal : null,
          notes: notesInput.trim(),
          stockHadBefore: summary.stock.hadBefore,
          stockSoldCount: summary.stock.soldCount,
          stockRemainingCount: summary.stock.remainingCount,
          soldFlavorsSummary: flavorsSummary,
        },
        companyId
      );

      setClosings(res.records);
      onClosingsChanged?.(res.records);
      setCountedTotalInput("");
      setCountedPixInput("");
      setCountedDinheiroInput("");
      setNotesInput("");
      setCheckedFlavorKeys({});
      setSuccessMessage("Caixa fechado! Novas vendas entram no próximo fechamento.");
      setTimeout(() => {
        setSuccessMessage(null);
        setActiveTab("historico");
      }, 850);
    } catch (err: any) {
      setFormError(err?.message || "Erro ao salvar fechamento.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteClosing = async (id: string) => {
    try {
      setDeletingId(id);
      const res = await deleteCashClosingRecord(id, companyId);
      setClosings(res.records);
      onClosingsChanged?.(res.records);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  const paymentBadgeStyle = (bucket: CashPaymentBucket) => {
    if (bucket === "PIX") return "text-emerald-400 bg-emerald-500/10 border-emerald-500/25";
    if (bucket === "DINHEIRO") return "text-amber-300 bg-amber-500/10 border-amber-500/25";
    if (bucket === "CARTAO") return "text-sky-300 bg-sky-500/10 border-sky-500/25";
    if (bucket === "FIADO_PENDENTE") return "text-orange-300 bg-orange-500/10 border-orange-500/25";
    return "text-white/65 bg-white/5 border-white/10";
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 animate-in fade-in duration-200">
      <div className="bg-[#0e0e10] border border-white/15 rounded-3xl max-w-5xl w-full max-h-[92vh] flex flex-col shadow-2xl text-white overflow-hidden">
        {/* ━━━ HEADER NO PADRÃO TRADICIONAL SMK ━━━ */}
        <div className="px-5 sm:px-7 py-4 sm:py-5 border-b border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3">
            <div className="size-11 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center text-emerald-400 shrink-0">
              <ClipboardCheck className="size-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-lg font-bold text-white tracking-tight">
                  Fechamento de Caixa
                </h3>
                {summary.spansMultipleDays && activeTab === "fechamento" && (
                  <span className="text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30 px-2.5 py-0.5 rounded-full">
                    {summary.dayGroups.length > 1
                      ? `${summary.dayGroups.length} dias acumulados`
                      : "Inclui período anterior"}
                  </span>
                )}
              </div>
              <p className="text-xs text-white/50 mt-0.5 flex items-center gap-1.5">
                <Clock className="size-3 text-emerald-400" />
                <span>
                  {summary.hasPreviousClosing
                    ? `Em aberto desde ${summary.periodStartLabel}`
                    : summary.periodStartLabel}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2">
            {/* Abas no padrão pill tradicional da FinanceDashboard */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setActiveTab("fechamento")}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  activeTab === "fechamento"
                    ? "bg-emerald-500 text-black shadow-md shadow-emerald-500/20"
                    : "bg-white/5 text-white/65 hover:text-white border border-white/10"
                }`}
              >
                <ClipboardCheck className="size-3.5" />
                <span>Fechamento</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("estoque")}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  activeTab === "estoque"
                    ? "bg-emerald-500 text-black shadow-md shadow-emerald-500/20"
                    : "bg-white/5 text-white/65 hover:text-white border border-white/10"
                }`}
              >
                <Box className="size-3.5" />
                <span>Estoque ({summary.stock.remainingCount})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("historico")}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  activeTab === "historico"
                    ? "bg-emerald-500 text-black shadow-md shadow-emerald-500/20"
                    : "bg-white/5 text-white/65 hover:text-white border border-white/10"
                }`}
              >
                <History className="size-3.5" />
                <span>Histórico</span>
                {closings.length > 0 && (
                  <span
                    className={`text-[10px] font-black px-1.5 py-0.2 rounded-full ${
                      activeTab === "historico"
                        ? "bg-black/20 text-black"
                        : "bg-white/10 text-white/80"
                    }`}
                  >
                    {closings.length}
                  </span>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-white/50 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              title="Fechar"
            >
              <X className="size-5" />
            </button>
          </div>
        </div>

        {/* ━━━ BODY ROLÁVEL ━━━ */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-5 sm:p-7 space-y-5">
          {/* ═══════════════════════════════════════════════════════════════════ */}
          {/* ABA 1: FECHAMENTO EM ABERTO                                         */}
          {/* ═══════════════════════════════════════════════════════════════════ */}
          {activeTab === "fechamento" && (
            <>
              {/* Resumo por dia (quando acumula dias anteriores ou vendas pós-fechamento) */}
              {summary.dayGroups.length > 0 &&
                (summary.dayGroups.length > 1 || summary.hasPreviousClosing) && (
                  <div className="bg-black/40 border border-white/10 rounded-2xl px-4 py-3 flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-white/45 mr-1">
                      Dias neste fechamento:
                    </span>
                    {summary.dayGroups.map((g) => (
                      <span
                        key={g.dateKey}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/5 border border-white/10 text-white/80"
                      >
                        <strong className="text-white">
                          {g.dateLabel}
                          {g.subtitle ? ` (${g.subtitle})` : ""}
                        </strong>
                        <span className="text-white/45">
                          · {g.ordersCount} {g.ordersCount === 1 ? "venda" : "vendas"} ({g.podsSold}{" "}
                          un)
                        </span>
                        <strong className="text-emerald-400">{formatBRL(g.cashTotal)}</strong>
                      </span>
                    ))}
                  </div>
                )}

              {/* 4 Cards de Pagamento no Padrão Tradicional SMK */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <button
                  type="button"
                  onClick={() => setPaymentFilter((f) => (f === "PIX" ? "ALL" : "PIX"))}
                  className={`text-left rounded-2xl p-4 sm:p-5 border transition-all cursor-pointer space-y-1.5 ${
                    paymentFilter === "PIX"
                      ? "bg-emerald-500/10 border-emerald-500/50"
                      : "bg-black/40 border-white/15 hover:border-emerald-500/35"
                  }`}
                >
                  <span className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                    <Smartphone className="size-3.5" />
                    Pix
                  </span>
                  <div className="text-xl sm:text-2xl font-black text-white tracking-tight">
                    {formatBRL(summary.pixTotal)}
                  </div>
                  <p className="text-[11px] text-white/45">
                    {summary.pixCount} {summary.pixCount === 1 ? "venda" : "vendas"}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentFilter((f) => (f === "DINHEIRO" ? "ALL" : "DINHEIRO"))}
                  className={`text-left rounded-2xl p-4 sm:p-5 border transition-all cursor-pointer space-y-1.5 ${
                    paymentFilter === "DINHEIRO"
                      ? "bg-amber-500/10 border-amber-500/50"
                      : "bg-black/40 border-white/15 hover:border-amber-500/35"
                  }`}
                >
                  <span className="text-[11px] font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                    <Banknote className="size-3.5" />
                    Dinheiro
                  </span>
                  <div className="text-xl sm:text-2xl font-black text-white tracking-tight">
                    {formatBRL(summary.dinheiroTotal)}
                  </div>
                  <p className="text-[11px] text-white/45">
                    {summary.dinheiroCount} {summary.dinheiroCount === 1 ? "venda" : "vendas"}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentFilter((f) => (f === "CARTAO" ? "ALL" : "CARTAO"))}
                  className={`text-left rounded-2xl p-4 sm:p-5 border transition-all cursor-pointer space-y-1.5 ${
                    paymentFilter === "CARTAO"
                      ? "bg-sky-500/10 border-sky-500/50"
                      : "bg-black/40 border-white/15 hover:border-sky-500/35"
                  }`}
                >
                  <span className="text-[11px] font-bold text-sky-400 uppercase tracking-wider flex items-center gap-1.5">
                    <CreditCard className="size-3.5" />
                    Cartão
                  </span>
                  <div className="text-xl sm:text-2xl font-black text-white tracking-tight">
                    {formatBRL(summary.cartaoTotal)}
                  </div>
                  <p className="text-[11px] text-white/45">
                    {summary.cartaoCount} {summary.cartaoCount === 1 ? "venda" : "vendas"}
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setPaymentFilter((f) => (f === "FIADO_PENDENTE" ? "ALL" : "FIADO_PENDENTE"))
                  }
                  className={`text-left rounded-2xl p-4 sm:p-5 border transition-all cursor-pointer space-y-1.5 ${
                    paymentFilter === "FIADO_PENDENTE"
                      ? "bg-orange-500/10 border-orange-500/50"
                      : "bg-black/40 border-white/15 hover:border-orange-500/35"
                  }`}
                >
                  <span className="text-[11px] font-bold text-orange-300 uppercase tracking-wider flex items-center gap-1.5">
                    <Clock className="size-3.5" />
                    Fiado
                  </span>
                  <div className="text-xl sm:text-2xl font-black text-orange-300 tracking-tight">
                    {formatBRL(summary.fiadoPendingTotal)}
                  </div>
                  <p className="text-[11px] text-white/45">
                    {summary.fiadoPendingCount} em aberto
                  </p>
                </button>
              </div>

              {/* 2 Colunas Tradicionais: Vendas em Aberto + Estoque do Período */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Coluna A: Clientes / Vendas em Aberto */}
                <div className="bg-black/40 border border-white/15 rounded-2xl flex flex-col overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-white/75">
                      Vendas do Período ({filteredSalesCount})
                    </span>
                    <div className="flex items-center gap-2 text-xs">
                      {paymentFilter !== "ALL" && (
                        <button
                          type="button"
                          onClick={() => setPaymentFilter("ALL")}
                          className="text-[11px] font-bold text-emerald-400 hover:underline cursor-pointer"
                        >
                          Limpar filtro
                        </button>
                      )}
                      <span className="font-extrabold text-emerald-400">
                        {formatBRL(summary.expectedSalesCashTotal)}
                      </span>
                    </div>
                  </div>

                  {filteredSalesCount === 0 ? (
                    <div className="p-8 text-center text-xs text-white/40">
                      Nenhuma venda nova neste período.
                    </div>
                  ) : (
                    <div className="max-h-64 overflow-y-auto custom-scrollbar">
                      {filteredDayGroups.map((group) => (
                        <div key={group.dateKey}>
                          {(filteredDayGroups.length > 1 || group.subtitle) && (
                            <div className="px-5 py-2 bg-white/[0.04] border-y border-white/10 flex items-center justify-between text-[11px] font-bold text-white/70 sticky top-0 backdrop-blur-sm">
                              <span>
                                {group.dateLabel}
                                {group.subtitle ? ` (${group.subtitle})` : ""}
                              </span>
                              <span>
                                {group.ordersCount}{" "}
                                {group.ordersCount === 1 ? "venda" : "vendas"} ·{" "}
                                {formatBRL(group.cashTotal)}
                              </span>
                            </div>
                          )}

                          <div className="divide-y divide-white/5">
                            {group.sales.map((sale) => (
                              <div
                                key={sale.id}
                                className="px-5 py-3 flex items-center justify-between gap-3 text-xs hover:bg-white/[0.02] transition-colors"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    <span className="text-[11px] font-mono text-white/40">
                                      {sale.timeStr}
                                    </span>
                                    <span className="font-bold text-white truncate">
                                      {sale.clientName}
                                    </span>
                                    <span
                                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${paymentBadgeStyle(
                                        sale.paymentBucket
                                      )}`}
                                    >
                                      {sale.paymentMethodLabel}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-white/50 truncate mt-1">
                                    {sale.itemsSummary}
                                  </p>
                                </div>
                                <div className="text-right shrink-0">
                                  <span
                                    className={`text-sm font-extrabold ${
                                      sale.isFiadoPending ? "text-orange-300" : "text-white"
                                    }`}
                                  >
                                    {sale.isFiadoPending
                                      ? sale.fiadoUpfrontPaid > 0
                                        ? formatBRL(sale.fiadoUpfrontPaid)
                                        : formatBRL(sale.totalCharged)
                                      : formatBRL(sale.expectedInCash)}
                                  </span>
                                  {sale.shippingFee > 0 && !sale.isNational && (
                                    <span className="block text-[10px] text-white/40">
                                      +{formatBRL(sale.shippingFee)} motoboy
                                    </span>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Coluna B: Estoque do Período + Botão Abrir Estoque Disponível */}
                <div className="bg-black/40 border border-white/15 rounded-2xl flex flex-col overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-white/75 flex items-center gap-2">
                      <Box className="size-4 text-emerald-400" />
                      Estoque do Período
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTab("estoque")}
                      className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-400 hover:text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 px-3 py-1 rounded-xl transition-all cursor-pointer"
                    >
                      <span>Ver disponível ({summary.stock.remainingCount})</span>
                      <ArrowRight className="size-3" />
                    </button>
                  </div>

                  {/* 3 Cards limpos de Estoque */}
                  <div className="grid grid-cols-3 gap-2.5 p-4 border-b border-white/10">
                    <div className="bg-white/[0.03] border border-white/10 rounded-xl p-3 text-center">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-white/50 block">
                        Tinha
                      </span>
                      <span className="text-xl font-black text-white mt-0.5 block">
                        {summary.stock.hadBefore}
                      </span>
                    </div>

                    <div className="bg-rose-500/[0.06] border border-rose-500/25 rounded-xl p-3 text-center">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-rose-400 block">
                        Saíram
                      </span>
                      <span className="text-xl font-black text-rose-400 mt-0.5 block">
                        -{summary.stock.soldCount}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setActiveTab("estoque")}
                      className="bg-emerald-500/[0.08] hover:bg-emerald-500/15 border border-emerald-500/35 rounded-xl p-3 text-center transition-all cursor-pointer group"
                      title="Clique para conferir tudo que tem disponível em estoque"
                    >
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 block">
                        Sobraram
                      </span>
                      <span className="text-xl font-black text-emerald-300 mt-0.5 block group-hover:scale-105 transition-transform">
                        {summary.stock.remainingCount}
                      </span>
                    </button>
                  </div>

                  {/* Sabores que saíram em destaque */}
                  <div className="px-5 pt-3 pb-1.5 flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-white/45">
                      Sabores que saíram ({summary.stock.soldFlavors.length})
                    </span>
                    {summary.stock.restockedCount > 0 && (
                      <span className="text-[10px] font-bold text-emerald-400">
                        +{summary.stock.restockedCount} un recompra
                      </span>
                    )}
                  </div>

                  {summary.stock.soldFlavors.length === 0 ? (
                    <div className="p-6 text-center text-xs text-white/40">
                      Nenhum pod saiu neste período.
                    </div>
                  ) : (
                    <div className="max-h-44 overflow-y-auto custom-scrollbar divide-y divide-white/5">
                      {summary.stock.soldFlavors.map((item) => (
                        <div
                          key={item.key}
                          onClick={() => setActiveTab("estoque")}
                          className="px-5 py-2.5 flex items-center justify-between gap-2 text-xs hover:bg-white/[0.03] transition-colors cursor-pointer"
                        >
                          <div className="min-w-0 flex-1 flex items-center gap-2.5">
                            <span className="text-[11px] font-black text-rose-400 bg-rose-500/15 border border-rose-500/30 px-2 py-0.5 rounded-lg shrink-0">
                              -{item.qtySold}
                            </span>
                            <div className="min-w-0">
                              <span className="font-bold text-white truncate block">
                                {[item.brand, item.model].filter(Boolean).join(" ")}
                              </span>
                              <span className="text-[11px] text-white/50 truncate block">
                                {item.flavor}
                                {summary.dayGroups.length > 1 && item.datesShort.length > 0 && (
                                  <span className="text-white/35">
                                    {" "}
                                    · {item.datesShort.join(", ")}
                                  </span>
                                )}
                              </span>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            {item.remainingStock === null ? (
                              <span className="text-[11px] text-white/35">—</span>
                            ) : item.remainingStock === 0 ? (
                              <span className="text-[10px] font-bold text-orange-300 bg-orange-500/15 border border-orange-500/30 px-2.5 py-0.5 rounded-full">
                                Zerou (0)
                              </span>
                            ) : (
                              <span className="text-xs font-bold text-emerald-400">
                                Restam {item.remainingStock}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Bloco Final: Conferência de Caixa no Padrão Tradicional SMK */}
              <div className="bg-gradient-to-br from-emerald-500/[0.06] via-black/40 to-black/60 border border-white/15 rounded-2xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3.5">
                  <div className="flex items-center gap-2.5">
                    <Wallet className="size-4 text-emerald-400" />
                    <span className="text-sm font-bold text-white">Conferência do Caixa</span>
                    <span className="text-[11px] text-white/40 hidden sm:inline">
                      • Apenas conferência (não altera o Caixa Real)
                    </span>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        setCompareMode("CAIXA_TOTAL");
                        setFormError(null);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        compareMode === "CAIXA_TOTAL"
                          ? "bg-white text-black"
                          : "bg-white/5 text-white/60 hover:text-white border border-white/10"
                      }`}
                    >
                      Caixa Real ({formatBRL(summary.officialRealCashSnapshot)})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCompareMode("MOVIMENTO_DIA");
                        setFormError(null);
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        compareMode === "MOVIMENTO_DIA"
                          ? "bg-white text-black"
                          : "bg-white/5 text-white/60 hover:text-white border border-white/10"
                      }`}
                    >
                      Vendas do Período ({formatBRL(summary.expectedSalesCashTotal)})
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-end">
                  <div className="sm:col-span-4 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-bold text-white/65 uppercase tracking-wider">
                        {useSplitInputs ? "Pix + Dinheiro" : "Valor no seu caixa"}
                      </label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setUseSplitInputs((v) => !v)}
                          className="text-[10px] font-semibold text-white/50 hover:text-white underline cursor-pointer"
                        >
                          {useSplitInputs ? "Total único" : "Separar"}
                        </button>
                        <button
                          type="button"
                          onClick={handleFillExact}
                          className="text-[10px] font-bold text-emerald-400 hover:text-emerald-300 cursor-pointer"
                        >
                          Bateu exato
                        </button>
                      </div>
                    </div>

                    {useSplitInputs ? (
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={countedPixInput}
                          onChange={(e) => setCountedPixInput(e.target.value)}
                          placeholder="Pix (R$)"
                          className="w-full bg-black/60 border border-white/15 rounded-xl px-3 py-2.5 text-xs font-bold text-white placeholder:text-white/30 focus:outline-none focus:border-emerald-500/50"
                        />
                        <input
                          type="text"
                          inputMode="decimal"
                          value={countedDinheiroInput}
                          onChange={(e) => setCountedDinheiroInput(e.target.value)}
                          placeholder="Dinheiro (R$)"
                          className="w-full bg-black/60 border border-white/15 rounded-xl px-3 py-2.5 text-xs font-bold text-white placeholder:text-white/30 focus:outline-none focus:border-amber-500/50"
                        />
                      </div>
                    ) : (
                      <input
                        type="text"
                        inputMode="decimal"
                        value={countedTotalInput}
                        onChange={(e) => setCountedTotalInput(e.target.value)}
                        placeholder={`Esperado: ${referenceExpected.toFixed(2).replace(".", ",")}`}
                        className="w-full bg-black/60 border border-white/15 rounded-xl px-3.5 py-2.5 text-sm font-black text-white placeholder:text-white/30 focus:outline-none focus:border-emerald-500/50"
                      />
                    )}
                  </div>

                  <div className="sm:col-span-5 space-y-1.5">
                    <label className="text-[11px] font-bold text-white/65 uppercase tracking-wider block">
                      Observação{" "}
                      {liveStatus && liveStatus !== "BATIDO" ? (
                        <span className="text-amber-400 normal-case font-semibold">
                          (obrigatória)
                        </span>
                      ) : (
                        <span className="text-white/35 normal-case font-normal">(opcional)</span>
                      )}
                    </label>
                    <input
                      type="text"
                      value={notesInput}
                      onChange={(e) => setNotesInput(e.target.value)}
                      placeholder="Ex: Motivo de quebra, sobra ou conferência de estoque..."
                      className="w-full bg-black/60 border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-emerald-500/50"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <button
                      type="button"
                      disabled={isSaving || countedCashTotal === null}
                      onClick={handleRegisterClosing}
                      className="w-full py-2.5 px-4 rounded-xl text-xs font-extrabold bg-emerald-500 hover:bg-emerald-400 disabled:opacity-35 disabled:cursor-not-allowed text-black transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/15"
                    >
                      {isSaving ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <>
                          <ClipboardCheck className="size-4" />
                          <span>Fechar Caixa</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {(liveStatus || formError || successMessage) && (
                  <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
                    {liveStatus === "BATIDO" && (
                      <span className="inline-flex items-center gap-1.5 font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-3 py-1 rounded-full">
                        <CheckCircle2 className="size-3.5" />
                        Caixa Batido (R$ 0,00)
                      </span>
                    )}
                    {liveStatus === "QUEBRA" && (
                      <span className="inline-flex items-center gap-1.5 font-bold text-rose-400 bg-rose-500/10 border border-rose-500/30 px-3 py-1 rounded-full">
                        <AlertTriangle className="size-3.5" />
                        Quebra de Caixa: -{formatBRL(Math.abs(liveDifference || 0))}
                      </span>
                    )}
                    {liveStatus === "SOBRA" && (
                      <span className="inline-flex items-center gap-1.5 font-bold text-amber-300 bg-amber-500/10 border border-amber-500/30 px-3 py-1 rounded-full">
                        <TrendingUp className="size-3.5" />
                        Sobra de Caixa: +{formatBRL(Math.abs(liveDifference || 0))}
                      </span>
                    )}
                    {formError && <span className="text-rose-400 font-semibold">{formError}</span>}
                    {successMessage && (
                      <span className="text-emerald-400 font-semibold">{successMessage}</span>
                    )}
                  </div>
                )}
              </div>
            </>
          )}

          {/* ═══════════════════════════════════════════════════════════════════ */}
          {/* ABA 2: ESTOQUE DISPONÍVEL PARA CONFERÊNCIA FÍSICA                   */}
          {/* ═══════════════════════════════════════════════════════════════════ */}
          {activeTab === "estoque" && (
            <div className="space-y-5">
              {/* Barra superior com Voltar + KPIs */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setActiveTab("fechamento")}
                  className="inline-flex items-center gap-2 text-xs font-bold text-white/75 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 px-3.5 py-2 rounded-xl transition-all cursor-pointer self-start"
                >
                  <ArrowLeft className="size-3.5" />
                  <span>Voltar ao Fechamento</span>
                </button>

                <div className="flex items-center gap-2.5 flex-wrap text-xs">
                  <span className="px-3 py-1.5 rounded-xl bg-black/40 border border-white/10 text-white/70">
                    Tinha: <strong className="text-white">{summary.stock.hadBefore} un</strong>
                  </span>
                  <span className="px-3 py-1.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-300">
                    Saíram: <strong>-{summary.stock.soldCount} un</strong>
                  </span>
                  <span className="px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300">
                    Disponível agora: <strong>{summary.stock.remainingCount} un</strong>
                  </span>
                  {checkedCount > 0 && (
                    <span className="px-3 py-1.5 rounded-xl bg-white/10 border border-white/15 text-white font-bold">
                      Conferidos: {checkedCount}/{summary.stock.availableFlavorsCount}
                    </span>
                  )}
                </div>
              </div>

              {/* Busca e Filtro rápido */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 bg-black/40 border border-white/15 p-3 rounded-2xl">
                <div className="relative flex-1">
                  <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
                  <input
                    type="text"
                    value={stockSearch}
                    onChange={(e) => setStockSearch(e.target.value)}
                    placeholder="Buscar marca, modelo ou sabor no estoque..."
                    className="w-full bg-black/50 border border-white/10 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder:text-white/40 focus:outline-none focus:border-emerald-500/50"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setStockOnlySold(false)}
                    className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      !stockOnlySold
                        ? "bg-white text-black border-white"
                        : "bg-white/5 text-white/65 border-white/10 hover:text-white"
                    }`}
                  >
                    Todo o Estoque ({summary.stock.remainingCount} un)
                  </button>
                  <button
                    type="button"
                    onClick={() => setStockOnlySold(true)}
                    className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      stockOnlySold
                        ? "bg-rose-500 text-white border-rose-500"
                        : "bg-rose-500/10 text-rose-300 border-rose-500/30 hover:bg-rose-500/20"
                    }`}
                  >
                    Só os que saíram ({summary.stock.soldFlavors.length})
                  </button>
                </div>
              </div>

              {/* Destaque: Sabores que ZERARAM neste período */}
              {zeroedFlavorsInPeriod.length > 0 && (
                <div className="bg-orange-500/[0.06] border border-orange-500/30 rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-orange-300">
                      Zeraram neste período ({zeroedFlavorsInPeriod.length})
                    </span>
                    <span className="text-[11px] text-orange-200/60">
                      Confirme se realmente não sobrou nenhuma unidade
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {zeroedFlavorsInPeriod.map((item) => {
                      const isChecked = Boolean(checkedFlavorKeys[`zero_${item.key}`]);
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => toggleCheckedFlavor(`zero_${item.key}`)}
                          className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                            isChecked
                              ? "bg-emerald-500/10 border-emerald-500/35 opacity-70"
                              : "bg-black/40 border-orange-500/25 hover:border-orange-400/50"
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`size-4 rounded flex items-center justify-center border shrink-0 ${
                                isChecked
                                  ? "bg-emerald-500 border-emerald-500 text-black"
                                  : "border-white/25 bg-black/50"
                              }`}
                            >
                              {isChecked && <Check className="size-3 stroke-[3]" />}
                            </span>
                            <div className="min-w-0">
                              <span className="text-xs font-bold text-white truncate block">
                                {[item.brand, item.model].filter(Boolean).join(" ")}
                              </span>
                              <span className="text-[11px] text-white/55 truncate block">
                                {item.flavor}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[10px] font-black text-rose-300 bg-rose-500/15 border border-rose-500/30 px-2 py-0.5 rounded-lg">
                              -{item.qtySold}
                            </span>
                            <span className="text-[10px] font-bold text-orange-300 bg-orange-500/15 border border-orange-500/30 px-2 py-0.5 rounded-lg">
                              0 un
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Lista Completa do Estoque Disponível Agrupada por Modelo */}
              {filteredStockGroups.length === 0 ? (
                <div className="py-12 text-center bg-black/40 border border-white/15 rounded-2xl text-xs text-white/45">
                  Nenhum item disponível encontrado com esse filtro.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {filteredStockGroups.map((group) => (
                    <div
                      key={group.modelKey}
                      className={`rounded-2xl border overflow-hidden flex flex-col ${
                        group.totalSoldInPeriod > 0
                          ? "bg-[#121215] border-rose-500/30"
                          : "bg-black/40 border-white/15"
                      }`}
                    >
                      {/* Cabeçalho do Modelo */}
                      <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2 bg-white/[0.02]">
                        <div className="min-w-0">
                          <span className="text-xs font-extrabold text-white truncate block">
                            {[group.brand, group.model].filter(Boolean).join(" ")}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {group.totalSoldInPeriod > 0 && (
                            <span className="text-[10px] font-black text-rose-300 bg-rose-500/15 border border-rose-500/30 px-2 py-0.5 rounded-full">
                              -{group.totalSoldInPeriod} saiu
                            </span>
                          )}
                          <span className="text-[11px] font-extrabold text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-0.5 rounded-full">
                            {group.totalStock} un
                          </span>
                        </div>
                      </div>

                      {/* Sabores disponíveis neste modelo */}
                      <div className="divide-y divide-white/5">
                        {group.flavors.map((flav) => {
                          const isChecked = Boolean(checkedFlavorKeys[flav.key]);
                          const soldHere = flav.soldInPeriod > 0;
                          return (
                            <button
                              key={flav.id}
                              type="button"
                              onClick={() => toggleCheckedFlavor(flav.key)}
                              className={`w-full px-4 py-2.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                                isChecked
                                  ? "bg-emerald-500/[0.07] opacity-65"
                                  : soldHere
                                  ? "bg-rose-500/[0.05] hover:bg-rose-500/[0.09]"
                                  : "hover:bg-white/[0.03]"
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span
                                  className={`size-4 rounded flex items-center justify-center border shrink-0 transition-colors ${
                                    isChecked
                                      ? "bg-emerald-500 border-emerald-500 text-black"
                                      : "border-white/25 bg-black/50"
                                  }`}
                                >
                                  {isChecked && <Check className="size-3 stroke-[3]" />}
                                </span>
                                <span
                                  className={`text-xs truncate ${
                                    isChecked
                                      ? "line-through text-white/50"
                                      : soldHere
                                      ? "font-bold text-white"
                                      : "text-white/85"
                                  }`}
                                >
                                  {flav.flavor}
                                </span>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                {soldHere && (
                                  <span className="text-[10px] font-black text-rose-300 bg-rose-500/15 border border-rose-500/30 px-1.5 py-0.5 rounded-md">
                                    -{flav.soldInPeriod} saiu
                                  </span>
                                )}
                                <span className="text-xs font-extrabold text-emerald-400 min-w-[36px] text-right">
                                  {flav.currentStock} un
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════════ */}
          {/* ABA 3: HISTÓRICO DE FECHAMENTOS                                     */}
          {/* ═══════════════════════════════════════════════════════════════════ */}
          {activeTab === "historico" && (
            <div className="space-y-4">
              {/* 4 KPIs no Padrão Tradicional SMK */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                <div className="bg-black/40 border border-white/15 rounded-2xl p-4">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-white/50 block">
                    Fechamentos
                  </span>
                  <div className="text-2xl font-black text-white mt-1">{historyStats.total}</div>
                </div>
                <div className="bg-black/40 border border-emerald-500/30 rounded-2xl p-4">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 block">
                    Dias Batidos
                  </span>
                  <div className="text-2xl font-black text-emerald-300 mt-1">
                    {historyStats.batidos}
                  </div>
                </div>
                <div className="bg-black/40 border border-rose-500/30 rounded-2xl p-4">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-rose-400 block">
                    Quebra Acumulada
                  </span>
                  <div className="text-2xl font-black text-rose-400 mt-1">
                    -{formatBRL(historyStats.totalQuebra)}
                  </div>
                </div>
                <div className="bg-black/40 border border-amber-500/30 rounded-2xl p-4">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 block">
                    Sobra Acumulada
                  </span>
                  <div className="text-2xl font-black text-amber-300 mt-1">
                    +{formatBRL(historyStats.totalSobra)}
                  </div>
                </div>
              </div>

              {loadingHistory ? (
                <div className="py-12 flex items-center justify-center gap-2 text-xs text-white/50">
                  <Loader2 className="size-4 animate-spin text-emerald-400" />
                  <span>Carregando histórico...</span>
                </div>
              ) : closings.length === 0 ? (
                <div className="py-12 text-center space-y-2 border border-dashed border-white/15 rounded-2xl bg-black/40">
                  <History className="size-7 text-white/25 mx-auto" />
                  <p className="text-sm font-bold text-white/70">Nenhum fechamento salvo ainda</p>
                  <p className="text-xs text-white/40">
                    Assim que você fechar o primeiro caixa, o histórico aparecerá aqui.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {closings.map((rec) => (
                    <div
                      key={rec.id}
                      className="bg-black/40 border border-white/15 hover:border-white/25 rounded-2xl p-4 sm:p-5 space-y-3 transition-all"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <span className="text-sm font-extrabold text-white">
                            {rec.periodLabel || rec.dateLabel}
                          </span>

                          {rec.status === "BATIDO" && (
                            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
                              Batido (R$ 0,00)
                            </span>
                          )}
                          {rec.status === "QUEBRA" && (
                            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/35">
                              Quebra -{formatBRL(Math.abs(rec.difference))}
                            </span>
                          )}
                          {rec.status === "SOBRA" && (
                            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/35">
                              Sobra +{formatBRL(Math.abs(rec.difference))}
                            </span>
                          )}

                          <span className="text-xs text-white/50">
                            Esperado{" "}
                            <strong className="text-white/85">
                              {formatBRL(rec.referenceExpected)}
                            </strong>{" "}
                            → Conferido{" "}
                            <strong className="text-white">
                              {formatBRL(rec.countedCashTotal)}
                            </strong>
                          </span>
                        </div>

                        <div>
                          {confirmDeleteId === rec.id ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={deletingId === rec.id}
                                onClick={() => handleDeleteClosing(rec.id)}
                                className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-500 text-white cursor-pointer"
                              >
                                {deletingId === rec.id ? "..." : "Excluir"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white/10 text-white/75 cursor-pointer"
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(rec.id)}
                              className="p-1.5 rounded-lg text-white/35 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                              title="Excluir fechamento"
                            >
                              <Trash2 className="size-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      {rec.dayBreakdown && rec.dayBreakdown.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                          {rec.dayBreakdown.map((d) => (
                            <span
                              key={d.dateKey}
                              className="px-2.5 py-1 rounded-xl bg-white/5 border border-white/10 text-white/75"
                            >
                              <strong className="text-white">
                                {d.dateLabel}
                                {d.subtitle ? ` (${d.subtitle})` : ""}
                              </strong>
                              : {d.ordersCount} {d.ordersCount === 1 ? "venda" : "vendas"} ·{" "}
                              <strong className="text-emerald-400">{formatBRL(d.cashTotal)}</strong>
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/60">
                        <span>
                          Pix <strong className="text-white">{formatBRL(rec.pixTotal)}</strong>
                        </span>
                        <span>
                          Dinheiro{" "}
                          <strong className="text-white">{formatBRL(rec.dinheiroTotal)}</strong>
                        </span>
                        {rec.cartaoTotal > 0 && (
                          <span>
                            Cartão{" "}
                            <strong className="text-white">{formatBRL(rec.cartaoTotal)}</strong>
                          </span>
                        )}
                        {rec.fiadoPendingTotal > 0 && (
                          <span className="text-orange-300">
                            Fiado <strong>{formatBRL(rec.fiadoPendingTotal)}</strong>
                          </span>
                        )}
                        {rec.stockRemainingCount !== undefined && (
                          <span className="text-emerald-400">
                            Estoque: {rec.stockHadBefore ?? "—"} → -
                            {rec.stockSoldCount ?? rec.podsSold} → Sobraram{" "}
                            <strong>{rec.stockRemainingCount} un</strong>
                          </span>
                        )}
                      </div>

                      {rec.notes && (
                        <p className="text-xs text-white/80 bg-white/[0.04] border border-white/10 rounded-xl px-3.5 py-2.5">
                          {rec.notes}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
