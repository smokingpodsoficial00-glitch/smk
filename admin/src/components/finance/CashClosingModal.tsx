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
  Plus,
  Search,
  ArrowRight,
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
  onOpenRegisterSale?: () => void;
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
  onOpenRegisterSale,
  onClosingsChanged,
}: CashClosingModalProps) {
  const [activeTab, setActiveTab] = useState<"fechamento" | "estoque" | "historico">("fechamento");
  const [paymentFilter, setPaymentFilter] = useState<"ALL" | CashPaymentBucket>("ALL");
  const [stockSearch, setStockSearch] = useState("");

  // Conferência de caixa
  const [compareMode, setCompareMode] = useState<CashClosingCompareMode>("CAIXA_TOTAL");
  const [countedTotalInput, setCountedTotalInput] = useState("");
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
    setPaymentFilter("ALL");
    setStockSearch("");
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

  // Filtro da tela de visualização do Estoque Disponível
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
      setSuccessMessage("Caixa fechado! Novas vendas entram no próximo fechamento.");
      setTimeout(() => {
        setSuccessMessage(null);
        setActiveTab("historico");
      }, 800);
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

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 animate-in fade-in duration-150">
      <div className="bg-[#0a0a0c] border border-white/10 rounded-3xl max-w-5xl w-full max-h-[90vh] flex flex-col shadow-2xl text-white overflow-hidden">
        {/* ━━━ HEADER TRADICIONAL SMK ━━━ */}
        <div className="px-5 sm:px-6 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0 bg-[#0e0e10]">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-white tracking-tight flex items-center gap-2">
              <ClipboardCheck className="size-5 text-emerald-400" />
              <span>Fechamento de Caixa</span>
            </h3>
            <p className="text-xs text-white/45 mt-0.5">
              {summary.hasPreviousClosing
                ? `Em aberto desde ${summary.periodStartLabel}`
                : summary.periodStartLabel}
              {" · "}Não altera o Caixa Real
            </p>
          </div>

          <div className="flex items-center gap-2">
            {onOpenRegisterSale && (
              <button
                type="button"
                onClick={onOpenRegisterSale}
                className="inline-flex items-center gap-1.5 bg-white hover:bg-white/90 text-black font-bold text-xs px-3.5 py-2 rounded-xl transition-all active:scale-95 cursor-pointer"
              >
                <Plus className="size-3.5 stroke-[2.5]" />
                <span>Registrar Venda</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-white/50 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              title="Fechar"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        {/* ━━━ ABAS NO PADRÃO FINANCEIRO SMK ━━━ */}
        <div className="px-5 sm:px-6 pt-3.5 pb-2 border-b border-white/5 flex items-center gap-2 shrink-0 bg-[#0a0a0c]">
          <button
            type="button"
            onClick={() => setActiveTab("fechamento")}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === "fechamento"
                ? "bg-emerald-500 text-black"
                : "bg-[#0e0e10] text-white/60 hover:text-white border border-white/10"
            }`}
          >
            <ClipboardCheck className="size-3.5" />
            <span>Fechamento</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("estoque")}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === "estoque"
                ? "bg-emerald-500 text-black"
                : "bg-[#0e0e10] text-white/60 hover:text-white border border-white/10"
            }`}
          >
            <Box className="size-3.5" />
            <span>Estoque ({summary.stock.remainingCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("historico")}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === "historico"
                ? "bg-emerald-500 text-black"
                : "bg-[#0e0e10] text-white/60 hover:text-white border border-white/10"
            }`}
          >
            <History className="size-3.5" />
            <span>Histórico{closings.length > 0 ? ` (${closings.length})` : ""}</span>
          </button>
        </div>

        {/* ━━━ CONTEÚDO ━━━ */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-5 sm:p-6 space-y-5">
          {/* ═══════════════════════════════════════════════════════════════════ */}
          {/* ABA 1: FECHAMENTO                                                   */}
          {/* ═══════════════════════════════════════════════════════════════════ */}
          {activeTab === "fechamento" && (
            <>
              {/* Resumo por dia (quando acumula mais de 1 dia ou pós-fechamento) */}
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
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                <button
                  type="button"
                  onClick={() => setPaymentFilter((f) => (f === "PIX" ? "ALL" : "PIX"))}
                  className={`text-left bg-[#0e0e10] rounded-2xl p-4 border transition-all cursor-pointer ${
                    paymentFilter === "PIX"
                      ? "border-emerald-500/50"
                      : "border-white/10 hover:border-white/20"
                  }`}
                >
                  <span className="text-[11px] font-bold text-white/50 uppercase tracking-wider block">
                    Pix
                  </span>
                  <div className="text-xl sm:text-2xl font-extrabold text-white mt-1">
                    {formatBRL(summary.pixTotal)}
                  </div>
                  <span className="text-[11px] text-white/40 mt-0.5 block">
                    {summary.pixCount} {summary.pixCount === 1 ? "venda" : "vendas"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentFilter((f) => (f === "DINHEIRO" ? "ALL" : "DINHEIRO"))}
                  className={`text-left bg-[#0e0e10] rounded-2xl p-4 border transition-all cursor-pointer ${
                    paymentFilter === "DINHEIRO"
                      ? "border-emerald-500/50"
                      : "border-white/10 hover:border-white/20"
                  }`}
                >
                  <span className="text-[11px] font-bold text-white/50 uppercase tracking-wider block">
                    Dinheiro
                  </span>
                  <div className="text-xl sm:text-2xl font-extrabold text-white mt-1">
                    {formatBRL(summary.dinheiroTotal)}
                  </div>
                  <span className="text-[11px] text-white/40 mt-0.5 block">
                    {summary.dinheiroCount} {summary.dinheiroCount === 1 ? "venda" : "vendas"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentFilter((f) => (f === "CARTAO" ? "ALL" : "CARTAO"))}
                  className={`text-left bg-[#0e0e10] rounded-2xl p-4 border transition-all cursor-pointer ${
                    paymentFilter === "CARTAO"
                      ? "border-emerald-500/50"
                      : "border-white/10 hover:border-white/20"
                  }`}
                >
                  <span className="text-[11px] font-bold text-white/50 uppercase tracking-wider block">
                    Cartão
                  </span>
                  <div className="text-xl sm:text-2xl font-extrabold text-white mt-1">
                    {formatBRL(summary.cartaoTotal)}
                  </div>
                  <span className="text-[11px] text-white/40 mt-0.5 block">
                    {summary.cartaoCount} {summary.cartaoCount === 1 ? "venda" : "vendas"}
                  </span>
                </button>

                <div className="bg-[#0e0e10] border border-emerald-500/30 rounded-2xl p-4">
                  <span className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider block">
                    Entrou no Período
                  </span>
                  <div className="text-xl sm:text-2xl font-black text-emerald-400 mt-1">
                    {formatBRL(summary.expectedSalesCashTotal)}
                  </div>
                  <span className="text-[11px] text-white/45 mt-0.5 block">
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
                {/* Vendas do Período */}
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

                {/* Estoque do Período */}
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

                  {/* Tinha / Saíram / Sobraram */}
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

                  {/* Sabores que saíram */}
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
              <div className="bg-[#0e0e10] border border-white/10 rounded-2xl p-4 sm:p-5 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setCompareMode("CAIXA_TOTAL");
                        setFormError(null);
                      }}
                      className={`px-3 py-1.5 rounded-xl font-bold transition-colors cursor-pointer ${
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
                      className={`px-3 py-1.5 rounded-xl font-bold transition-colors cursor-pointer ${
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
                    className="text-xs font-bold text-emerald-400 hover:text-emerald-300 cursor-pointer"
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
                      className="w-full bg-black/50 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm font-bold text-white placeholder:text-white/25 focus:outline-none focus:border-emerald-500/50"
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
                      className="w-full bg-black/50 border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder:text-white/25 focus:outline-none focus:border-emerald-500/50"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <button
                      type="button"
                      disabled={isSaving || countedCashTotal === null}
                      onClick={handleRegisterClosing}
                      className="w-full py-2.5 px-4 rounded-xl text-xs font-extrabold bg-emerald-500 hover:bg-emerald-400 disabled:opacity-35 disabled:cursor-not-allowed text-black transition-all cursor-pointer flex items-center justify-center gap-1.5"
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

          {/* ═══════════════════════════════════════════════════════════════════ */}
          {/* ABA 2: VISUALIZAÇÃO LIMPA DO ESTOQUE DISPONÍVEL                     */}
          {/* ═══════════════════════════════════════════════════════════════════ */}
          {activeTab === "estoque" && (
            <div className="space-y-4">
              {/* Topo simples: Números + Busca */}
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

              {/* Destaque limpo dos sabores que saíram no período */}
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

              {/* Grade limpa de visualização do Estoque Disponível */}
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

          {/* ═══════════════════════════════════════════════════════════════════ */}
          {/* ABA 3: HISTÓRICO                                                    */}
          {/* ═══════════════════════════════════════════════════════════════════ */}
          {activeTab === "historico" && (
            <div className="space-y-3">
              {loadingHistory ? (
                <div className="py-12 flex items-center justify-center gap-2 text-xs text-white/45">
                  <Loader2 className="size-4 animate-spin text-emerald-400" />
                  <span>Carregando histórico...</span>
                </div>
              ) : closings.length === 0 ? (
                <div className="py-12 text-center bg-[#0e0e10] border border-white/10 rounded-2xl text-xs text-white/45">
                  Nenhum fechamento registrado ainda.
                </div>
              ) : (
                closings.map((rec) => (
                  <div
                    key={rec.id}
                    className="bg-[#0e0e10] border border-white/10 rounded-2xl p-4 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="text-xs font-bold text-white">
                          {rec.periodLabel || rec.dateLabel}
                        </span>

                        {rec.status === "BATIDO" && (
                          <span className="text-[11px] font-bold text-emerald-400">
                            Batido (R$ 0,00)
                          </span>
                        )}
                        {rec.status === "QUEBRA" && (
                          <span className="text-[11px] font-bold text-rose-400">
                            Quebra -{formatBRL(Math.abs(rec.difference))}
                          </span>
                        )}
                        {rec.status === "SOBRA" && (
                          <span className="text-[11px] font-bold text-amber-300">
                            Sobra +{formatBRL(Math.abs(rec.difference))}
                          </span>
                        )}

                        <span className="text-xs text-white/45">
                          Esperado {formatBRL(rec.referenceExpected)} → Conferido{" "}
                          <strong className="text-white">{formatBRL(rec.countedCashTotal)}</strong>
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
                            className="p-1.5 rounded-lg text-white/30 hover:text-rose-400 transition-colors cursor-pointer"
                            title="Excluir"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {rec.dayBreakdown && rec.dayBreakdown.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-white/60">
                        {rec.dayBreakdown.map((d) => (
                          <span key={d.dateKey}>
                            <strong className="text-white">
                              {d.dateLabel}
                              {d.subtitle ? ` (${d.subtitle})` : ""}
                            </strong>
                            : {d.ordersCount} {d.ordersCount === 1 ? "venda" : "vendas"} ·{" "}
                            {formatBRL(d.cashTotal)}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/55">
                      <span>Pix {formatBRL(rec.pixTotal)}</span>
                      <span>Dinheiro {formatBRL(rec.dinheiroTotal)}</span>
                      {rec.cartaoTotal > 0 && <span>Cartão {formatBRL(rec.cartaoTotal)}</span>}
                      {rec.fiadoPendingTotal > 0 && (
                        <span>Fiado {formatBRL(rec.fiadoPendingTotal)}</span>
                      )}
                      {rec.stockRemainingCount !== undefined && (
                        <span className="text-emerald-400">
                          Estoque: {rec.stockHadBefore ?? "—"} → -{rec.stockSoldCount ?? rec.podsSold} → Sobraram {rec.stockRemainingCount} un
                        </span>
                      )}
                    </div>

                    {rec.notes && (
                      <p className="text-xs text-white/75 bg-black/40 border border-white/10 rounded-xl px-3 py-2">
                        {rec.notes}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
