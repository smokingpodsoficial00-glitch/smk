import { useState, useMemo, useEffect } from "react";
import {
  X,
  ClipboardCheck,
  History,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  AlertTriangle,
  TrendingUp,
  Trash2,
  Loader2,
  Box,
} from "lucide-react";
import { formatBRL } from "@/lib/cart";
import {
  buildDailyCashSummary,
  fetchCashClosings,
  saveCashClosingRecord,
  deleteCashClosingRecord,
  getTodaySaoPauloDateKey,
  shiftDateKey,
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
  const todayKey = useMemo(() => getTodaySaoPauloDateKey(), [isOpen]);
  const [activeTab, setActiveTab] = useState<"fechamento" | "historico">("fechamento");
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const [paymentFilter, setPaymentFilter] = useState<"ALL" | CashPaymentBucket>("ALL");

  // Conferência
  const [compareMode, setCompareMode] = useState<CashClosingCompareMode>("CAIXA_TOTAL");
  const [useSplitInputs, setUseSplitInputs] = useState(false);
  const [countedTotalInput, setCountedTotalInput] = useState("");
  const [countedPixInput, setCountedPixInput] = useState("");
  const [countedDinheiroInput, setCountedDinheiroInput] = useState("");
  const [notesInput, setNotesInput] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Histórico
  const [closings, setClosings] = useState<CashClosingRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedDateKey(getTodaySaoPauloDateKey());
    setPaymentFilter("ALL");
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

  const dailySummary = useMemo(() => {
    return buildDailyCashSummary({
      dateKey: selectedDateKey,
      orders,
      products,
      repurchases,
      partnerTransactions,
      officialRealCash,
    });
  }, [selectedDateKey, orders, products, repurchases, partnerTransactions, officialRealCash]);

  const filteredSales = useMemo(() => {
    if (paymentFilter === "ALL") return dailySummary.sales;
    return dailySummary.sales.filter((s) => s.paymentBucket === paymentFilter);
  }, [dailySummary.sales, paymentFilter]);

  const parseAmount = (raw: string): number | null => {
    const cleaned = raw.trim().replace(/\./g, "").replace(",", ".");
    if (!cleaned) return null;
    const val = Number(cleaned);
    return Number.isFinite(val) ? Number(val.toFixed(2)) : null;
  };

  const referenceExpected =
    compareMode === "CAIXA_TOTAL"
      ? dailySummary.officialRealCashSnapshot
      : dailySummary.expectedSalesCashTotal;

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

  const existingClosingForDate = useMemo(
    () => closings.find((c) => c.dateKey === selectedDateKey),
    [closings, selectedDateKey]
  );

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
      const flavorsSummary = dailySummary.stock.soldFlavors.map((f) => {
        const name = [f.brand, f.model].filter(Boolean).join(" ").trim();
        return `${f.qtySold}x ${name} (${f.flavor})`;
      });

      const res = await saveCashClosingRecord(
        {
          companyId: companyId || "",
          dateKey: dailySummary.dateKey,
          dateLabel: dailySummary.dateLabel,
          closedBy: operatorName || "Admin",
          ordersCount: dailySummary.totalOrdersCount,
          podsSold: dailySummary.totalPodsSold,
          pixTotal: dailySummary.pixTotal,
          dinheiroTotal: dailySummary.dinheiroTotal,
          cartaoTotal: dailySummary.cartaoTotal,
          outroTotal: dailySummary.outroTotal,
          fiadoPendingTotal: dailySummary.fiadoPendingTotal,
          localShippingTotal: dailySummary.localShippingTotal,
          dayOutflowsTotal: Number(
            (dailySummary.dayRepurchasesTotal + dailySummary.dayExpensesTotal).toFixed(2)
          ),
          expectedDayCash: dailySummary.expectedSalesCashTotal,
          officialRealCashAtClose: dailySummary.officialRealCashSnapshot,
          compareMode,
          referenceExpected,
          countedCashTotal,
          countedPix: useSplitInputs ? countedPixVal : null,
          countedDinheiro: useSplitInputs ? countedDinheiroVal : null,
          notes: notesInput.trim(),
          stockHadBefore: dailySummary.stock.hadBefore,
          stockSoldCount: dailySummary.stock.soldCount,
          stockRemainingCount: dailySummary.stock.remainingCount,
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
      setSuccessMessage("Fechamento salvo no histórico.");
      setTimeout(() => {
        setSuccessMessage(null);
        setActiveTab("historico");
      }, 700);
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
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-5 animate-in fade-in duration-150">
      <div className="bg-[#0d0d0f] border border-white/12 rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl text-white overflow-hidden">
        {/* ━━━ HEADER MINIMALISTA ━━━ */}
        <div className="px-5 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <ClipboardCheck className="size-4 text-emerald-400 shrink-0" />
            <h3 className="text-sm font-extrabold text-white tracking-tight">
              Fechamento de Caixa
            </h3>
            {existingClosingForDate && activeTab === "fechamento" && (
              <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 rounded-full">
                Conferido
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* Abas enxutas */}
            <div className="inline-flex bg-white/[0.04] p-0.5 rounded-lg border border-white/10">
              <button
                type="button"
                onClick={() => setActiveTab("fechamento")}
                className={`px-2.5 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                  activeTab === "fechamento"
                    ? "bg-white text-black"
                    : "text-white/55 hover:text-white"
                }`}
              >
                Dia
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("historico")}
                className={`px-2.5 py-1 rounded-md text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                  activeTab === "historico"
                    ? "bg-white text-black"
                    : "text-white/55 hover:text-white"
                }`}
              >
                <span>Histórico</span>
                {closings.length > 0 && (
                  <span className="text-[10px] opacity-70">{closings.length}</span>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-white/50 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              title="Fechar"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        {/* ━━━ CONTEÚDO ━━━ */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-5 space-y-4">
          {activeTab === "fechamento" && (
            <>
              {/* Linha de Data + Caixa Real Oficial */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedDateKey((prev) => shiftDateKey(prev, -1))}
                    className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/10 border border-white/10 text-white/70 hover:text-white cursor-pointer"
                    title="Dia anterior"
                  >
                    <ChevronLeft className="size-3.5" />
                  </button>
                  <input
                    type="date"
                    value={selectedDateKey}
                    max={todayKey}
                    onChange={(e) => {
                      if (e.target.value) setSelectedDateKey(e.target.value);
                    }}
                    className="bg-white/[0.04] border border-white/10 rounded-lg px-2.5 py-1 text-xs font-bold text-white focus:outline-none cursor-pointer [color-scheme:dark]"
                  />
                  <button
                    type="button"
                    disabled={selectedDateKey >= todayKey}
                    onClick={() => setSelectedDateKey((prev) => shiftDateKey(prev, 1))}
                    className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/10 border border-white/10 text-white/70 hover:text-white disabled:opacity-25 disabled:cursor-not-allowed cursor-pointer"
                    title="Próximo dia"
                  >
                    <ChevronRight className="size-3.5" />
                  </button>
                  {selectedDateKey !== todayKey && (
                    <button
                      type="button"
                      onClick={() => setSelectedDateKey(todayKey)}
                      className="text-[11px] font-bold text-emerald-400 hover:underline px-1.5 cursor-pointer"
                    >
                      Hoje
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-4 text-xs text-white/55">
                  <span>
                    Entrou hoje:{" "}
                    <strong className="text-white">
                      {formatBRL(dailySummary.expectedSalesCashTotal)}
                    </strong>
                  </span>
                  {dailySummary.localShippingTotal > 0 && (
                    <span>
                      Motoboy:{" "}
                      <strong className="text-white/80">
                        {formatBRL(dailySummary.localShippingTotal)}
                      </strong>
                    </span>
                  )}
                  <span>
                    Caixa Real:{" "}
                    <strong className="text-emerald-400">
                      {formatBRL(dailySummary.officialRealCashSnapshot)}
                    </strong>
                  </span>
                </div>
              </div>

              {/* 1. Resumo por Forma de Pagamento (Minimalista em 1 faixa) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/10 bg-white/[0.025] border border-white/10 rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setPaymentFilter((f) => (f === "PIX" ? "ALL" : "PIX"))}
                  className={`p-3 text-left transition-colors cursor-pointer ${
                    paymentFilter === "PIX" ? "bg-emerald-500/10" : "hover:bg-white/[0.03]"
                  }`}
                >
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 block">
                    Pix ({dailySummary.pixCount})
                  </span>
                  <span className="text-base font-black text-white mt-0.5 block">
                    {formatBRL(dailySummary.pixTotal)}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentFilter((f) => (f === "DINHEIRO" ? "ALL" : "DINHEIRO"))}
                  className={`p-3 text-left transition-colors cursor-pointer ${
                    paymentFilter === "DINHEIRO" ? "bg-amber-500/10" : "hover:bg-white/[0.03]"
                  }`}
                >
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 block">
                    Dinheiro ({dailySummary.dinheiroCount})
                  </span>
                  <span className="text-base font-black text-white mt-0.5 block">
                    {formatBRL(dailySummary.dinheiroTotal)}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentFilter((f) => (f === "CARTAO" ? "ALL" : "CARTAO"))}
                  className={`p-3 text-left transition-colors cursor-pointer ${
                    paymentFilter === "CARTAO" ? "bg-sky-500/10" : "hover:bg-white/[0.03]"
                  }`}
                >
                  <span className="text-[10px] font-bold uppercase tracking-wider text-sky-400 block">
                    Cartão ({dailySummary.cartaoCount})
                  </span>
                  <span className="text-base font-black text-white mt-0.5 block">
                    {formatBRL(dailySummary.cartaoTotal)}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setPaymentFilter((f) => (f === "FIADO_PENDENTE" ? "ALL" : "FIADO_PENDENTE"))
                  }
                  className={`p-3 text-left transition-colors cursor-pointer ${
                    paymentFilter === "FIADO_PENDENTE"
                      ? "bg-orange-500/10"
                      : "hover:bg-white/[0.03]"
                  }`}
                >
                  <span className="text-[10px] font-bold uppercase tracking-wider text-orange-300 block">
                    Fiado ({dailySummary.fiadoPendingCount})
                  </span>
                  <span className="text-base font-black text-orange-300 mt-0.5 block">
                    {formatBRL(dailySummary.fiadoPendingTotal)}
                  </span>
                </button>
              </div>

              {/* 2. Grade 2 colunas: Clientes do Dia + Conferência de Estoque */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Coluna A: Clientes que Compraram */}
                <div className="border border-white/10 rounded-xl bg-black/30 flex flex-col overflow-hidden">
                  <div className="px-3.5 py-2.5 border-b border-white/10 flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-white/70">
                      Vendas do Dia ({filteredSales.length})
                    </span>
                    {paymentFilter !== "ALL" && (
                      <button
                        type="button"
                        onClick={() => setPaymentFilter("ALL")}
                        className="text-[10px] font-bold text-emerald-400 hover:underline cursor-pointer"
                      >
                        Ver todas
                      </button>
                    )}
                  </div>

                  {filteredSales.length === 0 ? (
                    <div className="p-6 text-center text-xs text-white/35">
                      Nenhuma venda neste dia.
                    </div>
                  ) : (
                    <div className="max-h-56 overflow-y-auto custom-scrollbar divide-y divide-white/5">
                      {filteredSales.map((sale) => (
                        <div
                          key={sale.id}
                          className="px-3.5 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] font-mono text-white/40">
                                {sale.timeStr}
                              </span>
                              <span className="font-bold text-white truncate">
                                {sale.clientName}
                              </span>
                              <span
                                className={`text-[9px] font-bold px-1.5 py-0.2 rounded border shrink-0 ${paymentBadgeStyle(
                                  sale.paymentBucket
                                )}`}
                              >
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
                              <span className="block text-[9px] text-white/35">
                                +{formatBRL(sale.shippingFee)} frete
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Coluna B: Conferência de Estoque (Tinha / Saíram / Sobraram + Sabores) */}
                <div className="border border-white/10 rounded-xl bg-black/30 flex flex-col overflow-hidden">
                  <div className="px-3.5 py-2.5 border-b border-white/10 flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-white/70 flex items-center gap-1.5">
                      <Box className="size-3.5 text-emerald-400" />
                      Estoque do Dia
                    </span>
                    {dailySummary.stock.restockedCount > 0 && (
                      <span className="text-[10px] font-semibold text-emerald-400">
                        +{dailySummary.stock.restockedCount} un recompra hoje
                      </span>
                    )}
                  </div>

                  {/* 3 Números Essenciais */}
                  <div className="grid grid-cols-3 divide-x divide-white/10 border-b border-white/10 bg-white/[0.02]">
                    <div className="px-3 py-2.5 text-center">
                      <span className="text-[10px] text-white/45 uppercase font-bold block">
                        Tinha
                      </span>
                      <span className="text-base font-extrabold text-white/85">
                        {dailySummary.stock.hadBefore}
                      </span>
                    </div>
                    <div className="px-3 py-2.5 text-center">
                      <span className="text-[10px] text-rose-400/80 uppercase font-bold block">
                        Saíram
                      </span>
                      <span className="text-base font-extrabold text-rose-400">
                        -{dailySummary.stock.soldCount}
                      </span>
                    </div>
                    <div className="px-3 py-2.5 text-center">
                      <span className="text-[10px] text-emerald-400 uppercase font-bold block">
                        Sobraram
                      </span>
                      <span className="text-base font-black text-emerald-400">
                        {dailySummary.stock.remainingCount}
                      </span>
                    </div>
                  </div>

                  {/* Sabores que saíram */}
                  {dailySummary.stock.soldFlavors.length === 0 ? (
                    <div className="p-6 text-center text-xs text-white/35">
                      Nenhum pod saiu neste dia.
                    </div>
                  ) : (
                    <div className="max-h-40 overflow-y-auto custom-scrollbar divide-y divide-white/5">
                      {dailySummary.stock.soldFlavors.map((item) => (
                        <div
                          key={item.key}
                          className="px-3.5 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 flex-1 flex items-center gap-2">
                            <span className="text-[11px] font-black text-rose-400 bg-rose-500/10 border border-rose-500/20 px-1.5 py-0.5 rounded shrink-0">
                              -{item.qtySold}
                            </span>
                            <div className="min-w-0">
                              <span className="font-bold text-white truncate block">
                                {[item.brand, item.model].filter(Boolean).join(" ")}
                              </span>
                              <span className="text-[11px] text-white/50 truncate block">
                                {item.flavor}
                              </span>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            {item.remainingStock === null ? (
                              <span className="text-[10px] text-white/35">—</span>
                            ) : item.remainingStock === 0 ? (
                              <span className="text-[10px] font-bold text-orange-300 bg-orange-500/10 border border-orange-500/25 px-2 py-0.5 rounded-full">
                                Zerou (0)
                              </span>
                            ) : (
                              <span className="text-[11px] font-bold text-emerald-400">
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

              {/* 3. Conferência de Caixa & Registro (Compacto) */}
              <div className="border border-white/12 rounded-xl bg-white/[0.025] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex bg-black/50 p-0.5 rounded-lg border border-white/10">
                    <button
                      type="button"
                      onClick={() => {
                        setCompareMode("CAIXA_TOTAL");
                        setFormError(null);
                      }}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                        compareMode === "CAIXA_TOTAL"
                          ? "bg-white text-black"
                          : "text-white/55 hover:text-white"
                      }`}
                    >
                      Caixa Oficial ({formatBRL(dailySummary.officialRealCashSnapshot)})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCompareMode("MOVIMENTO_DIA");
                        setFormError(null);
                      }}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                        compareMode === "MOVIMENTO_DIA"
                          ? "bg-white text-black"
                          : "text-white/55 hover:text-white"
                      }`}
                    >
                      Vendas do Dia ({formatBRL(dailySummary.expectedSalesCashTotal)})
                    </button>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setUseSplitInputs((v) => !v)}
                      className="text-[11px] text-white/50 hover:text-white underline cursor-pointer"
                    >
                      {useSplitInputs ? "Total único" : "Separar Pix + Dinheiro"}
                    </button>
                    <button
                      type="button"
                      onClick={handleFillExact}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 cursor-pointer"
                    >
                      Bateu exato
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                  {/* Valor conferido */}
                  <div className="sm:col-span-5">
                    {useSplitInputs ? (
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="text-[10px] font-bold text-emerald-400 uppercase block mb-1">
                            Pix / Conta
                          </label>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={countedPixInput}
                            onChange={(e) => setCountedPixInput(e.target.value)}
                            placeholder="0,00"
                            className="w-full bg-black/60 border border-white/15 rounded-lg px-3 py-2 text-sm font-bold text-white placeholder:text-white/25 focus:outline-none focus:border-emerald-500/50"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-amber-400 uppercase block mb-1">
                            Dinheiro
                          </label>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={countedDinheiroInput}
                            onChange={(e) => setCountedDinheiroInput(e.target.value)}
                            placeholder="0,00"
                            className="w-full bg-black/60 border border-white/15 rounded-lg px-3 py-2 text-sm font-bold text-white placeholder:text-white/25 focus:outline-none focus:border-amber-500/50"
                          />
                        </div>
                      </div>
                    ) : (
                      <div>
                        <label className="text-[10px] font-bold text-white/55 uppercase block mb-1">
                          Quanto tem no caixa (R$)
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={countedTotalInput}
                          onChange={(e) => setCountedTotalInput(e.target.value)}
                          placeholder={`Esperado: ${referenceExpected.toFixed(2).replace(".", ",")}`}
                          className="w-full bg-black/60 border border-white/15 rounded-lg px-3 py-2 text-sm font-black text-white placeholder:text-white/25 focus:outline-none focus:border-emerald-500/50"
                        />
                      </div>
                    )}
                  </div>

                  {/* Observação */}
                  <div className="sm:col-span-4">
                    <label className="text-[10px] font-bold text-white/55 uppercase block mb-1">
                      Observação{" "}
                      {liveStatus && liveStatus !== "BATIDO" ? (
                        <span className="text-amber-400 normal-case">(obrigatória)</span>
                      ) : (
                        <span className="text-white/35 normal-case">(opcional)</span>
                      )}
                    </label>
                    <input
                      type="text"
                      value={notesInput}
                      onChange={(e) => setNotesInput(e.target.value)}
                      placeholder="Motivo da quebra, sobra ou estoque..."
                      className="w-full bg-black/60 border border-white/15 rounded-lg px-3 py-2 text-xs text-white placeholder:text-white/25 focus:outline-none focus:border-emerald-500/50"
                    />
                  </div>

                  {/* Botão Salvar */}
                  <div className="sm:col-span-3">
                    <button
                      type="button"
                      disabled={isSaving || countedCashTotal === null}
                      onClick={handleRegisterClosing}
                      className="w-full py-2 px-3 rounded-lg text-xs font-extrabold bg-emerald-500 hover:bg-emerald-400 disabled:opacity-35 disabled:cursor-not-allowed text-black transition-all cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      {isSaving ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <>
                          <ClipboardCheck className="size-3.5" />
                          <span>Salvar</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Feedback da diferença + aviso discreto */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                  <div>
                    {liveStatus === "BATIDO" && (
                      <span className="inline-flex items-center gap-1.5 font-bold text-emerald-400">
                        <CheckCircle2 className="size-3.5" />
                        Caixa batido (R$ 0,00)
                      </span>
                    )}
                    {liveStatus === "QUEBRA" && (
                      <span className="inline-flex items-center gap-1.5 font-bold text-rose-400">
                        <AlertTriangle className="size-3.5" />
                        Quebra de {formatBRL(Math.abs(liveDifference || 0))}
                      </span>
                    )}
                    {liveStatus === "SOBRA" && (
                      <span className="inline-flex items-center gap-1.5 font-bold text-amber-300">
                        <TrendingUp className="size-3.5" />
                        Sobra de +{formatBRL(Math.abs(liveDifference || 0))}
                      </span>
                    )}
                    {formError && (
                      <span className="text-rose-400 font-semibold ml-2">{formError}</span>
                    )}
                    {successMessage && (
                      <span className="text-emerald-400 font-semibold">{successMessage}</span>
                    )}
                  </div>
                  <span className="text-[10px] text-white/35">
                    Apenas conferência • não altera o Caixa Real
                  </span>
                </div>
              </div>
            </>
          )}

          {/* ═══════════════════════════════════════════════════════════════════ */}
          {/* ABA 2: HISTÓRICO DE FECHAMENTOS (MINIMALISTA)                       */}
          {/* ═══════════════════════════════════════════════════════════════════ */}
          {activeTab === "historico" && (
            <div className="space-y-3">
              {/* Barra única de resumo */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-white/[0.025] border border-white/10 text-xs">
                <div className="flex items-center gap-4 flex-wrap">
                  <span className="text-white/55">
                    Fechamentos: <strong className="text-white">{historyStats.total}</strong>
                  </span>
                  <span className="text-white/55">
                    Batidos: <strong className="text-emerald-400">{historyStats.batidos}</strong>
                  </span>
                  <span className="text-white/55">
                    Quebra total:{" "}
                    <strong className="text-rose-400">
                      -{formatBRL(historyStats.totalQuebra)}
                    </strong>
                  </span>
                  <span className="text-white/55">
                    Sobra total:{" "}
                    <strong className="text-amber-300">
                      +{formatBRL(historyStats.totalSobra)}
                    </strong>
                  </span>
                </div>
              </div>

              {loadingHistory ? (
                <div className="py-10 flex items-center justify-center gap-2 text-xs text-white/45">
                  <Loader2 className="size-4 animate-spin text-emerald-400" />
                  <span>Carregando...</span>
                </div>
              ) : closings.length === 0 ? (
                <div className="py-10 text-center space-y-1.5 border border-white/10 rounded-xl bg-black/30">
                  <History className="size-6 text-white/25 mx-auto" />
                  <p className="text-xs font-bold text-white/65">Nenhum fechamento salvo ainda</p>
                </div>
              ) : (
                <div className="divide-y divide-white/10 border border-white/10 rounded-xl bg-black/30 overflow-hidden">
                  {closings.map((rec) => {
                    const closedTime = (() => {
                      try {
                        return new Date(rec.closedAt).toLocaleString("pt-BR", {
                          timeZone: "America/Sao_Paulo",
                          day: "2-digit",
                          month: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        });
                      } catch {
                        return rec.dateLabel;
                      }
                    })();

                    return (
                      <div key={rec.id} className="p-3.5 space-y-2 hover:bg-white/[0.02]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-black text-white">{rec.dateLabel}</span>

                            {rec.status === "BATIDO" && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                Batido
                              </span>
                            )}
                            {rec.status === "QUEBRA" && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300 border border-rose-500/30">
                                Quebra -{formatBRL(Math.abs(rec.difference))}
                              </span>
                            )}
                            {rec.status === "SOBRA" && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                Sobra +{formatBRL(Math.abs(rec.difference))}
                              </span>
                            )}

                            <span className="text-[11px] text-white/50">
                              Esperado <strong className="text-white/80">{formatBRL(rec.referenceExpected)}</strong> → Conferido{" "}
                              <strong className="text-white">{formatBRL(rec.countedCashTotal)}</strong>
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            <span className="text-[10px] text-white/35">{closedTime}</span>
                            {confirmDeleteId === rec.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={deletingId === rec.id}
                                  onClick={() => handleDeleteClosing(rec.id)}
                                  className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500 text-white cursor-pointer"
                                >
                                  {deletingId === rec.id ? "..." : "Excluir"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-0.5 rounded text-[10px] font-bold bg-white/10 text-white/70 cursor-pointer"
                                >
                                  Não
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(rec.id)}
                                className="p-1 rounded text-white/30 hover:text-rose-400 transition-colors cursor-pointer"
                                title="Excluir"
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-white/55">
                          <span>Pix {formatBRL(rec.pixTotal)}</span>
                          <span>· Dinheiro {formatBRL(rec.dinheiroTotal)}</span>
                          {rec.cartaoTotal > 0 && <span>· Cartão {formatBRL(rec.cartaoTotal)}</span>}
                          {rec.fiadoPendingTotal > 0 && (
                            <span className="text-orange-300/80">
                              · Fiado {formatBRL(rec.fiadoPendingTotal)}
                            </span>
                          )}
                          {rec.stockRemainingCount !== undefined && (
                            <span className="text-emerald-400/85">
                              · Estoque: {rec.stockHadBefore ?? "—"} → -{rec.stockSoldCount ?? rec.podsSold} → Sobraram{" "}
                              <strong>{rec.stockRemainingCount}</strong>
                            </span>
                          )}
                        </div>

                        {rec.notes && (
                          <p className="text-xs text-white/75 bg-white/[0.03] border border-white/8 rounded-lg px-2.5 py-1.5">
                            {rec.notes}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
