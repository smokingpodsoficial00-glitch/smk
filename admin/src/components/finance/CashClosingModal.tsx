import { useState, useMemo, useEffect } from "react";
import {
  X,
  ClipboardCheck,
  CheckCircle2,
  AlertTriangle,
  TrendingUp,
  Loader2,
  Box,
  Plus,
  Search,
  ArrowRight,
  History,
} from "lucide-react";
import { formatBRL } from "@/lib/cart";
import {
  buildContinuousCashSummary,
  fetchCashClosings,
  saveCashClosingRecord,
  getCurrentCycleStartDateKey,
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
  initialClosings?: CashClosingRecord[];
  onOpenRegisterSale?: () => void;
  onOpenHistoryTab?: () => void;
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
  initialClosings,
  onOpenRegisterSale,
  onOpenHistoryTab,
  onClosingsChanged,
}: CashClosingModalProps) {
  const [activeTab, setActiveTab] = useState<"fechamento" | "estoque">("fechamento");
  const [paymentFilter, setPaymentFilter] = useState<"ALL" | CashPaymentBucket>("ALL");
  const [stockSearch, setStockSearch] = useState("");

  // Conferência de caixa
  const [compareMode, setCompareMode] = useState<CashClosingCompareMode>("CAIXA_TOTAL");
  const [countedTotalInput, setCountedTotalInput] = useState("");
  const [notesInput, setNotesInput] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [closings, setClosings] = useState<CashClosingRecord[]>(initialClosings || []);
  const [firstClosingStartDate, setFirstClosingStartDate] = useState<string>(() =>
    getCurrentCycleStartDateKey()
  );
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    if (initialClosings) setClosings(initialClosings);
  }, [initialClosings]);

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab("fechamento");
    setPaymentFilter("ALL");
    setStockSearch("");
    setFormError(null);
    setSuccessMessage(null);
    setRefreshTick((t) => t + 1);
    fetchCashClosings(companyId).then((records) => {
      setClosings(records);
      onClosingsChanged?.(records);
    });
  }, [isOpen, companyId]);

  const lastClosing = closings.length > 0 ? closings[0] : null;

  const summary = useMemo(() => {
    const initialStartIso =
      !lastClosing && firstClosingStartDate
        ? `${firstClosingStartDate}T00:00:00-03:00`
        : undefined;
    return buildContinuousCashSummary({
      lastClosing,
      initialStartIso,
      orders,
      products,
      repurchases,
      partnerTransactions,
      officialRealCash,
    });
  }, [
    lastClosing,
    firstClosingStartDate,
    orders,
    products,
    repurchases,
    partnerTransactions,
    officialRealCash,
    refreshTick,
  ]);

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

  const filteredStockGroups = useMemo(() => {
    const q = stockSearch.trim().toLowerCase();
    if (!q) return summary.stock.availableStockGroups;
    return summary.stock.availableStockGroups
      .map((g) => {
        const flavors = g.flavors.filter((f) =>
          `${f.brand} ${f.model} ${f.flavor}`.toLowerCase().includes(q)
        );
        return {
          ...g,
          flavors,
          totalStock: flavors.reduce((s, f) => s + f.currentStock, 0),
        };
      })
      .filter((g) => g.flavors.length > 0);
  }, [summary.stock.availableStockGroups, stockSearch]);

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

  const countedCashTotal = parseAmount(countedTotalInput);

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

  const handleFillExact = () => {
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
          ? "Informe a observação explicando a quebra."
          : "Informe a observação explicando a sobra."
      );
      return;
    }

    try {
      setIsSaving(true);
      const flavorsSummary = summary.stock.soldFlavors.map((f) => {
        const name = [f.brand, f.model].filter(Boolean).join(" ").trim();
        const restLabel =
          f.remainingStock === 0
            ? " (Zerou)"
            : f.remainingStock !== null
            ? ` (Restam ${f.remainingStock})`
            : "";
        return `${f.qtySold}x ${name} — ${f.flavor}${restLabel}`;
      });

      const dayBreakdown = summary.dayGroups.map((g) => ({
        dateKey: g.dateKey,
        dateLabel: g.dateLabel,
        subtitle: g.subtitle,
        ordersCount: g.ordersCount,
        podsSold: g.podsSold,
        cashTotal: g.cashTotal,
      }));

      const salesSnapshot = summary.sales.map((s) => ({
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

      const res = await saveCashClosingRecord(
        {
          companyId: companyId || "",
          dateKey: summary.dateKey,
          dateLabel: summary.dateLabel,
          periodStartAt: summary.periodStartAt,
          dayBreakdown,
          salesSnapshot,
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
          countedPix: null,
          countedDinheiro: null,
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
      setNotesInput("");
      setSuccessMessage("Fechamento salvo no Histórico de Caixa!");
      setTimeout(() => {
        setSuccessMessage(null);
        onClose();
        onOpenHistoryTab?.();
      }, 700);
    } catch (err: any) {
      setFormError(err?.message || "Erro ao salvar fechamento.");
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-5 animate-in fade-in duration-150">
      <div className="bg-[#0a0a0c] border border-white/10 rounded-t-3xl sm:rounded-3xl max-w-5xl w-full h-[94dvh] sm:h-auto sm:max-h-[90vh] flex flex-col shadow-2xl text-white overflow-hidden pb-[env(safe-area-inset-bottom,0px)]">
        {/* ━━━ HEADER TRADICIONAL SMK ━━━ */}
        <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 shrink-0 bg-[#0e0e10]">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-sm sm:text-lg font-bold text-white tracking-tight flex items-center gap-2">
                <ClipboardCheck className="size-4 sm:size-5 text-emerald-400 shrink-0" />
                <span className="truncate">Fechamento de Caixa</span>
              </h3>
              <p className="text-[11px] sm:text-xs text-white/45 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                <span>
                  {summary.hasPreviousClosing
                    ? `Em aberto desde ${summary.periodStartLabel}`
                    : `Em aberto desde ${summary.periodStartLabel}`}
                </span>
                {summary.dayGroups.length > 1 && (
                  <span className="text-emerald-400 font-semibold">
                    · {summary.dayGroups.length} dias acumulados
                  </span>
                )}
                <span className="hidden sm:inline">· Não altera o Caixa Real</span>
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="sm:hidden p-1.5 rounded-xl text-white/60 hover:text-white bg-white/5 hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              title="Fechar"
            >
              <X className="size-4" />
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {!summary.hasPreviousClosing && (
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-black/40 border border-white/10 text-[11px] text-white/60 flex-1 sm:flex-initial justify-center">
                <span>Desde:</span>
                <input
                  type="date"
                  value={firstClosingStartDate}
                  onChange={(e) => {
                    if (e.target.value) setFirstClosingStartDate(e.target.value);
                  }}
                  className="bg-transparent text-white font-semibold text-[11px] focus:outline-none cursor-pointer [color-scheme:dark]"
                />
              </label>
            )}
            {onOpenRegisterSale && (
              <button
                type="button"
                onClick={onOpenRegisterSale}
                className="inline-flex items-center justify-center gap-1.5 bg-white hover:bg-white/90 text-black font-bold text-xs px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl transition-all active:scale-95 cursor-pointer flex-1 sm:flex-initial"
              >
                <Plus className="size-3.5 stroke-[2.5]" />
                <span>Registrar Venda</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="hidden sm:flex p-2 rounded-xl text-white/50 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              title="Fechar"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        {/* ━━━ ABAS DO MODAL (FECHAMENTO + ESTOQUE) ━━━ */}
        <div className="px-4 sm:px-6 pt-3 pb-2 border-b border-white/5 flex items-center justify-between gap-2 shrink-0 bg-[#0a0a0c] overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab("fechamento")}
              className={`px-3 sm:px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === "fechamento"
                  ? "bg-emerald-500 text-black"
                  : "bg-[#0e0e10] text-white/60 hover:text-white border border-white/10"
              }`}
            >
              <ClipboardCheck className="size-3.5 shrink-0" />
              <span>Fechamento</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("estoque")}
              className={`px-3 sm:px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === "estoque"
                  ? "bg-emerald-500 text-black"
                  : "bg-[#0e0e10] text-white/60 hover:text-white border border-white/10"
              }`}
            >
              <Box className="size-3.5 shrink-0" />
              <span>Estoque ({summary.stock.remainingCount})</span>
            </button>
          </div>

          {onOpenHistoryTab && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenHistoryTab();
              }}
              className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-semibold text-white/60 hover:text-emerald-400 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <History className="size-3.5 shrink-0" />
              <span>Histórico ({closings.length})</span>
            </button>
          )}
        </div>

        {/* ━━━ CONTEÚDO ━━━ */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-3.5 sm:p-6 space-y-4 sm:space-y-5 pb-8 sm:pb-6">
          {activeTab === "fechamento" && (
            <>
              {summary.dayGroups.length > 0 &&
                (summary.dayGroups.length > 1 || summary.hasPreviousClosing) && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-white/60">
                    {summary.dayGroups.map((g) => (
                      <span
                        key={g.dateKey}
                        className="px-3 py-1 rounded-xl bg-[#0e0e10] border border-white/10"
                      >
                        <strong className="text-white">
                          {g.dateLabel}
                          {g.subtitle ? ` (${g.subtitle})` : ""}
                        </strong>
                        {" · "}
                        {g.ordersCount} {g.ordersCount === 1 ? "venda" : "vendas"} ·{" "}
                        <strong className="text-emerald-400">{formatBRL(g.cashTotal)}</strong>
                      </span>
                    ))}
                  </div>
                )}

              {/* 4 KPIs Tradicionais Sóbrios */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
                <button
                  type="button"
                  onClick={() => setPaymentFilter((f) => (f === "PIX" ? "ALL" : "PIX"))}
                  className={`text-left bg-[#0e0e10] rounded-2xl p-3 sm:p-4 border transition-all cursor-pointer min-w-0 ${
                    paymentFilter === "PIX"
                      ? "border-emerald-500/50"
                      : "border-white/10 hover:border-white/20"
                  }`}
                >
                  <span className="text-[10px] sm:text-[11px] font-bold text-white/50 uppercase tracking-wider block">
                    Pix
                  </span>
                  <div className="text-lg sm:text-2xl font-extrabold text-white mt-0.5 sm:mt-1 truncate">
                    {formatBRL(summary.pixTotal)}
                  </div>
                  <span className="text-[10px] sm:text-[11px] text-white/40 mt-0.5 block">
                    {summary.pixCount} {summary.pixCount === 1 ? "venda" : "vendas"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentFilter((f) => (f === "DINHEIRO" ? "ALL" : "DINHEIRO"))}
                  className={`text-left bg-[#0e0e10] rounded-2xl p-3 sm:p-4 border transition-all cursor-pointer min-w-0 ${
                    paymentFilter === "DINHEIRO"
                      ? "border-emerald-500/50"
                      : "border-white/10 hover:border-white/20"
                  }`}
                >
                  <span className="text-[10px] sm:text-[11px] font-bold text-white/50 uppercase tracking-wider block">
                    Dinheiro
                  </span>
                  <div className="text-lg sm:text-2xl font-extrabold text-white mt-0.5 sm:mt-1 truncate">
                    {formatBRL(summary.dinheiroTotal)}
                  </div>
                  <span className="text-[10px] sm:text-[11px] text-white/40 mt-0.5 block">
                    {summary.dinheiroCount} {summary.dinheiroCount === 1 ? "venda" : "vendas"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentFilter((f) => (f === "CARTAO" ? "ALL" : "CARTAO"))}
                  className={`text-left bg-[#0e0e10] rounded-2xl p-3 sm:p-4 border transition-all cursor-pointer min-w-0 ${
                    paymentFilter === "CARTAO"
                      ? "border-emerald-500/50"
                      : "border-white/10 hover:border-white/20"
                  }`}
                >
                  <span className="text-[10px] sm:text-[11px] font-bold text-white/50 uppercase tracking-wider block">
                    Cartão
                  </span>
                  <div className="text-lg sm:text-2xl font-extrabold text-white mt-0.5 sm:mt-1 truncate">
                    {formatBRL(summary.cartaoTotal)}
                  </div>
                  <span className="text-[10px] sm:text-[11px] text-white/40 mt-0.5 block">
                    {summary.cartaoCount} {summary.cartaoCount === 1 ? "venda" : "vendas"}
                  </span>
                </button>

                <div className="bg-[#0e0e10] border border-emerald-500/30 rounded-2xl p-3 sm:p-4 min-w-0">
                  <span className="text-[10px] sm:text-[11px] font-bold text-emerald-400 uppercase tracking-wider block truncate">
                    Entrou no Período
                  </span>
                  <div className="text-lg sm:text-2xl font-black text-emerald-400 mt-0.5 sm:mt-1 truncate">
                    {formatBRL(summary.expectedSalesCashTotal)}
                  </div>
                  <span className="text-[10px] sm:text-[11px] text-white/45 mt-0.5 block truncate">
                    {summary.totalOrdersCount}{" "}
                    {summary.totalOrdersCount === 1 ? "venda" : "vendas"} · {summary.totalPodsSold}{" "}
                    un
                    {summary.fiadoPendingTotal > 0
                      ? ` · Fiado ${formatBRL(summary.fiadoPendingTotal)}`
                      : ""}
                  </span>
                </div>
              </div>

              {/* 2 Colunas Limpas: Vendas + Estoque */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-[#0e0e10] border border-white/10 rounded-2xl flex flex-col overflow-hidden">
                  <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
                    <span className="text-xs font-bold text-white/75 uppercase tracking-wider">
                      Vendas ({filteredSalesCount})
                    </span>
                    {paymentFilter !== "ALL" && (
                      <button
                        type="button"
                        onClick={() => setPaymentFilter("ALL")}
                        className="text-[11px] font-semibold text-emerald-400 hover:underline cursor-pointer"
                      >
                        Mostrar todas
                      </button>
                    )}
                  </div>

                  {filteredSalesCount === 0 ? (
                    <div className="p-8 text-center text-xs text-white/40">
                      Nenhuma venda registrada neste período.
                    </div>
                  ) : (
                    <div className="max-h-60 overflow-y-auto custom-scrollbar">
                      {filteredDayGroups.map((group) => (
                        <div key={group.dateKey}>
                          {(filteredDayGroups.length > 1 || group.subtitle) && (
                            <div className="px-4 py-1.5 bg-white/[0.03] border-y border-white/5 flex items-center justify-between text-[11px] font-semibold text-white/60">
                              <span>
                                {group.dateLabel}
                                {group.subtitle ? ` (${group.subtitle})` : ""}
                              </span>
                              <span>{formatBRL(group.cashTotal)}</span>
                            </div>
                          )}
                          <div className="divide-y divide-white/5">
                            {group.sales.map((sale) => (
                              <div
                                key={sale.id}
                                className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2">
                                    <span className="text-[11px] font-mono text-white/35">
                                      {sale.timeStr}
                                    </span>
                                    <span className="font-semibold text-white truncate">
                                      {sale.clientName}
                                    </span>
                                    <span className="text-[10px] font-semibold text-white/55 bg-white/5 px-1.5 py-0.5 rounded shrink-0">
                                      {sale.paymentMethodLabel}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-white/45 truncate mt-0.5">
                                    {sale.itemsSummary}
                                  </p>
                                </div>
                                <div className="text-right shrink-0">
                                  <span
                                    className={`font-bold ${
                                      sale.isFiadoPending ? "text-white/50" : "text-white"
                                    }`}
                                  >
                                    {sale.isFiadoPending
                                      ? sale.fiadoUpfrontPaid > 0
                                        ? formatBRL(sale.fiadoUpfrontPaid)
                                        : formatBRL(sale.totalCharged)
                                      : formatBRL(sale.expectedInCash)}
                                  </span>
                                  {sale.shippingFee > 0 && !sale.isNational && (
                                    <span className="block text-[10px] text-white/35">
                                      +{formatBRL(sale.shippingFee)} frete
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

                <div className="bg-[#0e0e10] border border-white/10 rounded-2xl flex flex-col overflow-hidden">
                  <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
                    <span className="text-xs font-bold text-white/75 uppercase tracking-wider">
                      Estoque do Período
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTab("estoque")}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400 hover:underline cursor-pointer"
                    >
                      <span>Ver disponível ({summary.stock.remainingCount})</span>
                      <ArrowRight className="size-3" />
                    </button>
                  </div>

                  <div className="grid grid-cols-3 divide-x divide-white/10 border-b border-white/10">
                    <div className="p-3 text-center">
                      <span className="text-[10px] font-bold uppercase text-white/45 block">
                        Tinha
                      </span>
                      <span className="text-lg font-extrabold text-white">
                        {summary.stock.hadBefore}
                      </span>
                    </div>
                    <div className="p-3 text-center">
                      <span className="text-[10px] font-bold uppercase text-white/45 block">
                        Saíram
                      </span>
                      <span className="text-lg font-extrabold text-rose-400">
                        -{summary.stock.soldCount}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab("estoque")}
                      className="p-3 text-center hover:bg-white/[0.03] transition-colors cursor-pointer"
                    >
                      <span className="text-[10px] font-bold uppercase text-emerald-400 block">
                        Sobraram
                      </span>
                      <span className="text-lg font-black text-emerald-400">
                        {summary.stock.remainingCount}
                      </span>
                    </button>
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
                          className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 flex-1 flex items-center gap-2">
                            <span className="text-[11px] font-bold text-rose-400 shrink-0">
                              -{item.qtySold}
                            </span>
                            <div className="min-w-0">
                              <span className="font-semibold text-white truncate block">
                                {[item.brand, item.model].filter(Boolean).join(" ")}
                              </span>
                              <span className="text-[11px] text-white/45 truncate block">
                                {item.flavor}
                              </span>
                            </div>
                          </div>
                          <span
                            className={`text-xs font-bold shrink-0 ${
                              item.remainingStock === 0 ? "text-white/45" : "text-emerald-400"
                            }`}
                          >
                            {item.remainingStock === null
                              ? "—"
                              : item.remainingStock === 0
                              ? "Zerou"
                              : `Restam ${item.remainingStock}`}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Conferência & Salvar Fechamento */}
              <div className="bg-[#0e0e10] border border-white/10 rounded-2xl p-3.5 sm:p-5 space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="grid grid-cols-2 sm:flex items-center gap-2 text-[11px] sm:text-xs w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={() => {
                        setCompareMode("CAIXA_TOTAL");
                        setFormError(null);
                      }}
                      className={`px-2.5 sm:px-3 py-2 sm:py-1.5 rounded-xl font-bold transition-colors cursor-pointer text-center truncate ${
                        compareMode === "CAIXA_TOTAL"
                          ? "bg-white text-black"
                          : "bg-black/40 text-white/55 hover:text-white border border-white/10"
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
                      className={`px-2.5 sm:px-3 py-2 sm:py-1.5 rounded-xl font-bold transition-colors cursor-pointer text-center truncate ${
                        compareMode === "MOVIMENTO_DIA"
                          ? "bg-white text-black"
                          : "bg-black/40 text-white/55 hover:text-white border border-white/10"
                      }`}
                    >
                      Só Período ({formatBRL(summary.expectedSalesCashTotal)})
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleFillExact}
                    className="w-full sm:w-auto text-center py-2 sm:py-0 px-3 sm:px-0 rounded-xl bg-emerald-500/10 sm:bg-transparent border border-emerald-500/25 sm:border-0 text-xs font-bold text-emerald-400 hover:text-emerald-300 cursor-pointer active:scale-[0.99] transition-all"
                  >
                    Bateu exato ({formatBRL(referenceExpected)})
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                  <div className="sm:col-span-4">
                    <label className="text-[11px] font-bold text-white/55 uppercase block mb-1">
                      Valor no seu caixa (R$)
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={countedTotalInput}
                      onChange={(e) => setCountedTotalInput(e.target.value)}
                      placeholder={referenceExpected.toFixed(2).replace(".", ",")}
                      className="w-full bg-black/50 border border-white/10 rounded-xl px-3.5 py-2.5 text-base sm:text-sm font-bold text-white placeholder:text-white/25 focus:outline-none focus:border-emerald-500/50"
                    />
                  </div>

                  <div className="sm:col-span-5">
                    <label className="text-[11px] font-bold text-white/55 uppercase block mb-1">
                      Observação {liveStatus && liveStatus !== "BATIDO" ? "(obrigatória)" : ""}
                    </label>
                    <input
                      type="text"
                      value={notesInput}
                      onChange={(e) => setNotesInput(e.target.value)}
                      placeholder="Motivo da quebra, sobra ou anotação..."
                      className="w-full bg-black/50 border border-white/10 rounded-xl px-3.5 py-2.5 text-base sm:text-xs text-white placeholder:text-white/25 focus:outline-none focus:border-emerald-500/50"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <button
                      type="button"
                      disabled={isSaving || countedCashTotal === null}
                      onClick={handleRegisterClosing}
                      className="w-full min-h-[46px] sm:min-h-0 py-2.5 px-4 rounded-xl text-sm sm:text-xs font-extrabold bg-emerald-500 hover:bg-emerald-400 disabled:opacity-35 disabled:cursor-not-allowed text-black transition-all active:scale-[0.98] cursor-pointer flex items-center justify-center gap-1.5"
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
                  <div className="flex flex-wrap items-center gap-3 text-xs pt-0.5">
                    {liveStatus === "BATIDO" && (
                      <span className="inline-flex items-center gap-1.5 font-bold text-emerald-400">
                        <CheckCircle2 className="size-3.5" />
                        Caixa Batido (R$ 0,00)
                      </span>
                    )}
                    {liveStatus === "QUEBRA" && (
                      <span className="inline-flex items-center gap-1.5 font-bold text-rose-400">
                        <AlertTriangle className="size-3.5" />
                        Quebra de -{formatBRL(Math.abs(liveDifference || 0))}
                      </span>
                    )}
                    {liveStatus === "SOBRA" && (
                      <span className="inline-flex items-center gap-1.5 font-bold text-amber-300">
                        <TrendingUp className="size-3.5" />
                        Sobra de +{formatBRL(Math.abs(liveDifference || 0))}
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

          {activeTab === "estoque" && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-4 text-xs text-white/60">
                  <span>
                    Tinha: <strong className="text-white">{summary.stock.hadBefore} un</strong>
                  </span>
                  <span>
                    Saíram: <strong className="text-rose-400">-{summary.stock.soldCount} un</strong>
                  </span>
                  <span>
                    Disponível:{" "}
                    <strong className="text-emerald-400">
                      {summary.stock.remainingCount} un
                    </strong>
                  </span>
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="size-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
                  <input
                    type="text"
                    value={stockSearch}
                    onChange={(e) => setStockSearch(e.target.value)}
                    placeholder="Buscar modelo ou sabor..."
                    className="w-full bg-[#0e0e10] border border-white/10 rounded-xl pl-8 pr-3 py-2 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-emerald-500/40"
                  />
                </div>
              </div>

              {summary.stock.soldFlavors.length > 0 && !stockSearch.trim() && (
                <div className="bg-[#0e0e10] border border-rose-500/25 rounded-2xl p-4 space-y-2.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-rose-400 block">
                    Saíram neste período ({summary.stock.soldCount} un)
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {summary.stock.soldFlavors.map((item) => (
                      <div
                        key={item.key}
                        className="px-3 py-1.5 rounded-xl bg-black/50 border border-white/10 text-xs flex items-center gap-2"
                      >
                        <span className="font-bold text-rose-400">-{item.qtySold}</span>
                        <span className="font-semibold text-white">
                          {[item.brand, item.model].filter(Boolean).join(" ")}
                        </span>
                        <span className="text-white/55">{item.flavor}</span>
                        <span className="text-[11px] font-bold text-emerald-400">
                          {item.remainingStock === 0
                            ? "(Zerou)"
                            : item.remainingStock !== null
                            ? `(Restam ${item.remainingStock})`
                            : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {filteredStockGroups.length === 0 ? (
                <div className="py-12 text-center bg-[#0e0e10] border border-white/10 rounded-2xl text-xs text-white/40">
                  Nenhum modelo encontrado em estoque.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {filteredStockGroups.map((group) => (
                    <div
                      key={group.modelKey}
                      className={`bg-[#0e0e10] rounded-2xl border overflow-hidden ${
                        group.totalSoldInPeriod > 0 ? "border-rose-500/30" : "border-white/10"
                      }`}
                    >
                      <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white truncate">
                          {[group.brand, group.model].filter(Boolean).join(" ")}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          {group.totalSoldInPeriod > 0 && (
                            <span className="text-[10px] font-bold text-rose-400">
                              -{group.totalSoldInPeriod} saiu
                            </span>
                          )}
                          <span className="text-xs font-extrabold text-emerald-400">
                            {group.totalStock} un
                          </span>
                        </div>
                      </div>

                      <div className="divide-y divide-white/5">
                        {group.flavors.map((flav) => (
                          <div
                            key={flav.id}
                            className={`px-4 py-2 flex items-center justify-between gap-2 text-xs ${
                              flav.soldInPeriod > 0 ? "bg-rose-500/[0.04]" : ""
                            }`}
                          >
                            <span
                              className={`truncate ${
                                flav.soldInPeriod > 0 ? "font-bold text-white" : "text-white/75"
                              }`}
                            >
                              {flav.flavor}
                            </span>
                            <div className="flex items-center gap-2.5 shrink-0">
                              {flav.soldInPeriod > 0 && (
                                <span className="text-[10px] font-bold text-rose-400">
                                  -{flav.soldInPeriod} saiu
                                </span>
                              )}
                              <span className="font-bold text-emerald-400">
                                {flav.currentStock} un
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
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
