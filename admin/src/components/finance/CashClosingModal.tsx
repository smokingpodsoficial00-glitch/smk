import { useState, useMemo, useEffect } from "react";
import {
  X,
  ClipboardCheck,
  History,
  Calendar,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  Smartphone,
  Banknote,
  CreditCard,
  Clock,
  Trash2,
  Loader2,
  ShieldCheck,
  Search,
  Truck,
  FileText,
  Sparkles,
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
  repurchases,
  partnerTransactions,
  officialRealCash,
  onClosingsChanged,
}: CashClosingModalProps) {
  const todayKey = useMemo(() => getTodaySaoPauloDateKey(), [isOpen]);
  const [activeTab, setActiveTab] = useState<"fechamento" | "historico">("fechamento");
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const [paymentFilter, setPaymentFilter] = useState<"ALL" | CashPaymentBucket>("ALL");
  const [searchQuery, setSearchQuery] = useState("");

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

  // Histórico
  const [closings, setClosings] = useState<CashClosingRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedDateKey(getTodaySaoPauloDateKey());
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
      repurchases,
      partnerTransactions,
      officialRealCash,
    });
  }, [selectedDateKey, orders, repurchases, partnerTransactions, officialRealCash]);

  const filteredSales = useMemo(() => {
    return dailySummary.sales.filter((sale) => {
      if (paymentFilter !== "ALL" && sale.paymentBucket !== paymentFilter) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        sale.clientName.toLowerCase().includes(q) ||
        sale.itemsSummary.toLowerCase().includes(q) ||
        sale.paymentMethodLabel.toLowerCase().includes(q)
      );
    });
  }, [dailySummary.sales, paymentFilter, searchQuery]);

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

  // KPIs do Histórico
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
      setFormError("Informe o valor conferido no seu caixa antes de registrar.");
      return;
    }

    if (liveStatus !== "BATIDO" && !notesInput.trim()) {
      setFormError(
        liveStatus === "QUEBRA"
          ? "Informe uma observação explicando o motivo da quebra de caixa."
          : "Informe uma observação explicando o motivo da sobra no caixa."
      );
      return;
    }

    try {
      setIsSaving(true);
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
        },
        companyId
      );

      setClosings(res.records);
      onClosingsChanged?.(res.records);
      setCountedTotalInput("");
      setCountedPixInput("");
      setCountedDinheiroInput("");
      setNotesInput("");
      setSuccessMessage("Fechamento registrado no histórico! (Caixa Real Oficial não foi alterado)");
      setTimeout(() => {
        setSuccessMessage(null);
        setActiveTab("historico");
      }, 900);
    } catch (err: any) {
      setFormError(err?.message || "Erro inesperado ao salvar fechamento.");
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

  const getBucketBadge = (bucket: CashPaymentBucket, label: string) => {
    switch (bucket) {
      case "PIX":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
            <Smartphone className="size-2.5" />
            {label}
          </span>
        );
      case "DINHEIRO":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
            <Banknote className="size-2.5" />
            {label}
          </span>
        );
      case "CARTAO":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/15 text-sky-300 border border-sky-500/30">
            <CreditCard className="size-2.5" />
            {label}
          </span>
        );
      case "FIADO_PENDENTE":
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-500/15 text-orange-300 border border-orange-500/30">
            <Clock className="size-2.5" />
            {label}
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/10 text-white/70 border border-white/15">
            {label}
          </span>
        );
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-5 animate-in fade-in duration-200 overflow-y-auto">
      <div className="bg-[#111113] border border-white/15 rounded-3xl max-w-5xl w-full max-h-[92vh] flex flex-col shadow-2xl text-white overflow-hidden">
        {/* ━━━ HEADER ━━━ */}
        <div className="px-5 sm:px-7 py-4 sm:py-5 border-b border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0 bg-[#141417]">
          <div className="flex items-center gap-3">
            <div className="size-10 sm:size-11 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <ClipboardCheck className="size-5 sm:size-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-extrabold text-base sm:text-lg text-white tracking-tight">
                  Fechamento de Caixa
                </h3>
                <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-white/5 text-white/65 border border-white/10 px-2 py-0.5 rounded-full">
                  <ShieldCheck className="size-3 text-emerald-400" />
                  Apenas conferência • Não altera o Caixa Real
                </span>
              </div>
              <p className="text-xs text-white/50 mt-0.5">
                Conferência diária das vendas por forma de pagamento, registro de quebras/sobras e histórico.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2">
            {/* Abas internas */}
            <div className="inline-flex items-center bg-black/50 p-1 rounded-xl border border-white/10">
              <button
                type="button"
                onClick={() => setActiveTab("fechamento")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  activeTab === "fechamento"
                    ? "bg-white text-black shadow-sm"
                    : "text-white/60 hover:text-white"
                }`}
              >
                <ClipboardCheck className="size-3.5" />
                <span>Fechamento</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("historico")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  activeTab === "historico"
                    ? "bg-white text-black shadow-sm"
                    : "text-white/60 hover:text-white"
                }`}
              >
                <History className="size-3.5" />
                <span>Histórico</span>
                {closings.length > 0 && (
                  <span
                    className={`text-[10px] font-black px-1.5 py-0.2 rounded-full ${
                      activeTab === "historico"
                        ? "bg-black/15 text-black"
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
              className="text-white/60 hover:text-white p-2 rounded-xl hover:bg-white/10 transition-colors cursor-pointer"
              title="Fechar"
            >
              <X className="size-5" />
            </button>
          </div>
        </div>

        {/* ━━━ BODY ROLÁVEL ━━━ */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-6 space-y-5">
          {/* ═══════════════════════════════════════════════════════════════════ */}
          {/* ABA 1: FECHAMENTO DO DIA                                            */}
          {/* ═══════════════════════════════════════════════════════════════════ */}
          {activeTab === "fechamento" && (
            <>
              {/* Barra de Data & Referência */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white/[0.03] border border-white/10 rounded-2xl px-4 py-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setSelectedDateKey((prev) => shiftDateKey(prev, -1))}
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-white/70 hover:text-white transition-colors cursor-pointer"
                    title="Dia anterior"
                  >
                    <ChevronLeft className="size-4" />
                  </button>

                  <div className="relative flex items-center gap-2 bg-black/50 border border-white/15 rounded-xl px-3 py-1.5">
                    <Calendar className="size-3.5 text-emerald-400 shrink-0" />
                    <input
                      type="date"
                      value={selectedDateKey}
                      max={todayKey}
                      onChange={(e) => {
                        if (e.target.value) setSelectedDateKey(e.target.value);
                      }}
                      className="bg-transparent text-xs font-bold text-white focus:outline-none cursor-pointer [color-scheme:dark]"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={selectedDateKey >= todayKey}
                    onClick={() => setSelectedDateKey((prev) => shiftDateKey(prev, 1))}
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-white/70 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    title="Próximo dia"
                  >
                    <ChevronRight className="size-4" />
                  </button>

                  {selectedDateKey !== todayKey && (
                    <button
                      type="button"
                      onClick={() => setSelectedDateKey(todayKey)}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25 transition-colors cursor-pointer"
                    >
                      Voltar p/ Hoje
                    </button>
                  )}

                  {existingClosingForDate && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1 rounded-full">
                      <CheckCircle2 className="size-3" />
                      Dia já conferido
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-4 text-xs">
                  <div>
                    <span className="text-white/45 block text-[10px] uppercase font-bold">
                      Vendas do Dia
                    </span>
                    <span className="font-extrabold text-white">
                      {dailySummary.totalOrdersCount}{" "}
                      {dailySummary.totalOrdersCount === 1 ? "cliente" : "clientes"} ·{" "}
                      {dailySummary.totalPodsSold} un
                    </span>
                  </div>
                  <div className="border-l border-white/10 pl-4">
                    <span className="text-white/45 block text-[10px] uppercase font-bold">
                      Caixa Real Oficial
                    </span>
                    <span className="font-black text-emerald-400">
                      {formatBRL(dailySummary.officialRealCashSnapshot)}
                    </span>
                  </div>
                </div>
              </div>

              {/* 4 KPIs por Forma de Pagamento */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-emerald-500/[0.07] border border-emerald-500/25 rounded-2xl p-4 space-y-1">
                  <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                    <Smartphone className="size-3.5" />
                    Pix
                  </span>
                  <div className="text-xl sm:text-2xl font-black text-white">
                    {formatBRL(dailySummary.pixTotal)}
                  </div>
                  <p className="text-[11px] text-white/45">
                    {dailySummary.pixCount}{" "}
                    {dailySummary.pixCount === 1 ? "venda paga" : "vendas pagas"}
                  </p>
                </div>

                <div className="bg-amber-500/[0.07] border border-amber-500/25 rounded-2xl p-4 space-y-1">
                  <span className="text-[10px] font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                    <Banknote className="size-3.5" />
                    Dinheiro
                  </span>
                  <div className="text-xl sm:text-2xl font-black text-white">
                    {formatBRL(dailySummary.dinheiroTotal)}
                  </div>
                  <p className="text-[11px] text-white/45">
                    {dailySummary.dinheiroCount}{" "}
                    {dailySummary.dinheiroCount === 1 ? "venda em espécie" : "vendas em espécie"}
                  </p>
                </div>

                <div className="bg-sky-500/[0.07] border border-sky-500/25 rounded-2xl p-4 space-y-1">
                  <span className="text-[10px] font-bold text-sky-400 uppercase tracking-wider flex items-center gap-1.5">
                    <CreditCard className="size-3.5" />
                    Cartão
                  </span>
                  <div className="text-xl sm:text-2xl font-black text-white">
                    {formatBRL(dailySummary.cartaoTotal)}
                  </div>
                  <p className="text-[11px] text-white/45">
                    {dailySummary.cartaoCount}{" "}
                    {dailySummary.cartaoCount === 1 ? "venda no cartão" : "vendas no cartão"}
                  </p>
                </div>

                <div className="bg-orange-500/[0.07] border border-orange-500/25 rounded-2xl p-4 space-y-1">
                  <span className="text-[10px] font-bold text-orange-300 uppercase tracking-wider flex items-center gap-1.5">
                    <Clock className="size-3.5" />
                    Fiado (A Receber)
                  </span>
                  <div className="text-xl sm:text-2xl font-black text-orange-300">
                    {formatBRL(dailySummary.fiadoPendingTotal)}
                  </div>
                  <p className="text-[11px] text-white/45">
                    {dailySummary.fiadoPendingCount} em aberto (fora do caixa)
                  </p>
                </div>
              </div>

              {/* Faixa Consolidada do Dia */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-white/[0.03] border border-white/10 rounded-2xl px-4 py-3 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-bold text-white/50 uppercase tracking-wider block">
                      Entrou em Vendas ({dailySummary.dateLabel})
                    </span>
                    <span className="text-lg font-black text-emerald-400">
                      {formatBRL(dailySummary.expectedSalesCashTotal)}
                    </span>
                  </div>
                  <Sparkles className="size-4 text-emerald-400/70" />
                </div>

                <div className="bg-white/[0.03] border border-white/10 rounded-2xl px-4 py-3 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-bold text-white/50 uppercase tracking-wider block">
                      Frete Local (Motoboy)
                    </span>
                    <span className="text-lg font-extrabold text-white/80">
                      {formatBRL(dailySummary.localShippingTotal)}
                    </span>
                  </div>
                  <Truck className="size-4 text-white/40" />
                </div>

                <div className="bg-white/[0.03] border border-white/10 rounded-2xl px-4 py-3 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-bold text-white/50 uppercase tracking-wider block">
                      Saídas Lançadas no Dia
                    </span>
                    <span className="text-lg font-extrabold text-rose-300">
                      {formatBRL(dailySummary.dayRepurchasesTotal + dailySummary.dayExpensesTotal)}
                    </span>
                  </div>
                  <TrendingDown className="size-4 text-rose-400/70" />
                </div>
              </div>

              {/* Lista de Clientes do Dia */}
              <div className="bg-black/40 border border-white/10 rounded-2xl overflow-hidden">
                <div className="px-4 py-3 border-b border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="text-xs font-extrabold text-white uppercase tracking-wider">
                      Clientes que Compraram ({filteredSales.length})
                    </h4>
                    <div className="flex items-center gap-1 flex-wrap">
                      {(
                        [
                          { id: "ALL", label: "Todos" },
                          { id: "PIX", label: "Pix" },
                          { id: "DINHEIRO", label: "Dinheiro" },
                          { id: "CARTAO", label: "Cartão" },
                          { id: "FIADO_PENDENTE", label: "Fiado" },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setPaymentFilter(f.id)}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-all cursor-pointer ${
                            paymentFilter === f.id
                              ? "bg-white text-black"
                              : "bg-white/5 text-white/55 hover:text-white"
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="relative w-full sm:w-56">
                    <Search className="size-3.5 text-white/40 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Buscar cliente ou produto..."
                      className="w-full bg-black/60 border border-white/10 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-emerald-500/40"
                    />
                  </div>
                </div>

                {filteredSales.length === 0 ? (
                  <div className="p-8 text-center text-xs text-white/45">
                    Nenhuma venda encontrada para {dailySummary.dateLabel}
                    {paymentFilter !== "ALL" ? " neste filtro de pagamento" : ""}.
                  </div>
                ) : (
                  <div className="max-h-64 overflow-y-auto custom-scrollbar divide-y divide-white/5">
                    {filteredSales.map((sale) => (
                      <div
                        key={sale.id}
                        className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-white/[0.02] transition-colors"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[11px] font-mono text-white/45">
                              {sale.timeStr}
                            </span>
                            <span className="text-xs font-bold text-white truncate">
                              {sale.clientName}
                            </span>
                            {getBucketBadge(sale.paymentBucket, sale.paymentMethodLabel)}
                          </div>
                          <p className="text-[11px] text-white/55 truncate">
                            {sale.itemsSummary}
                          </p>
                        </div>

                        <div className="flex items-center sm:flex-col sm:items-end justify-between gap-1 shrink-0">
                          <span
                            className={`text-xs font-extrabold ${
                              sale.isFiadoPending ? "text-orange-300" : "text-emerald-400"
                            }`}
                          >
                            {sale.isFiadoPending
                              ? sale.fiadoUpfrontPaid > 0
                                ? `Entrada ${formatBRL(sale.fiadoUpfrontPaid)}`
                                : `A receber ${formatBRL(sale.totalCharged)}`
                              : formatBRL(sale.expectedInCash)}
                          </span>
                          {sale.shippingFee > 0 && !sale.isNational && (
                            <span className="text-[10px] text-white/40">
                              + {formatBRL(sale.shippingFee)} motoboy
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Conferência & Registro de Quebra / Sobra */}
              <div className="bg-gradient-to-br from-white/[0.04] to-black/60 border border-white/15 rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
                  <div>
                    <h4 className="text-sm font-extrabold text-white flex items-center gap-2">
                      <ClipboardCheck className="size-4 text-emerald-400" />
                      Conferir Caixa & Registrar Quebra / Sobra
                    </h4>
                    <p className="text-[11px] text-white/50 mt-0.5">
                      Compare o valor que realmente está no seu caixa com o valor esperado do sistema.
                    </p>
                  </div>

                  {/* Modo de Comparação */}
                  <div className="inline-flex items-center bg-black/60 p-1 rounded-xl border border-white/10 self-start sm:self-auto">
                    <button
                      type="button"
                      onClick={() => {
                        setCompareMode("CAIXA_TOTAL");
                        setFormError(null);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                        compareMode === "CAIXA_TOTAL"
                          ? "bg-emerald-500 text-black"
                          : "text-white/60 hover:text-white"
                      }`}
                    >
                      Caixa Real Oficial ({formatBRL(dailySummary.officialRealCashSnapshot)})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCompareMode("MOVIMENTO_DIA");
                        setFormError(null);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                        compareMode === "MOVIMENTO_DIA"
                          ? "bg-emerald-500 text-black"
                          : "text-white/60 hover:text-white"
                      }`}
                    >
                      Só Vendas do Dia ({formatBRL(dailySummary.expectedSalesCashTotal)})
                    </button>
                  </div>
                </div>

                {/* Inputs de Conferência */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                  <div className="lg:col-span-7 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-bold text-white/75 uppercase tracking-wider">
                        {useSplitInputs
                          ? "Quanto tem no caixa agora (Pix/Banco + Dinheiro)"
                          : "Valor Real Conferido no Caixa (R$)"}
                      </label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setUseSplitInputs((v) => !v)}
                          className="text-[11px] font-semibold text-white/55 hover:text-white underline cursor-pointer"
                        >
                          {useSplitInputs ? "Digitar total único" : "Separar Pix + Dinheiro"}
                        </button>
                        <button
                          type="button"
                          onClick={handleFillExact}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 transition-all cursor-pointer"
                        >
                          Bateu exato
                        </button>
                      </div>
                    </div>

                    {useSplitInputs ? (
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <span className="text-[10px] text-emerald-400 font-bold uppercase block mb-1">
                            Pix / Conta Bancária (R$)
                          </span>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={countedPixInput}
                            onChange={(e) => setCountedPixInput(e.target.value)}
                            placeholder="Ex: 450,00"
                            className="w-full bg-black/60 border border-white/15 rounded-xl px-3.5 py-2.5 text-sm font-bold text-white placeholder:text-white/30 focus:outline-none focus:border-emerald-500/50"
                          />
                        </div>
                        <div>
                          <span className="text-[10px] text-amber-400 font-bold uppercase block mb-1">
                            Dinheiro em Mãos (R$)
                          </span>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={countedDinheiroInput}
                            onChange={(e) => setCountedDinheiroInput(e.target.value)}
                            placeholder="Ex: 120,00"
                            className="w-full bg-black/60 border border-white/15 rounded-xl px-3.5 py-2.5 text-sm font-bold text-white placeholder:text-white/30 focus:outline-none focus:border-amber-500/50"
                          />
                        </div>
                      </div>
                    ) : (
                      <input
                        type="text"
                        inputMode="decimal"
                        value={countedTotalInput}
                        onChange={(e) => setCountedTotalInput(e.target.value)}
                        placeholder={`Esperado: ${referenceExpected.toFixed(2).replace(".", ",")}`}
                        className="w-full bg-black/60 border border-white/15 rounded-xl px-4 py-2.5 text-base font-black text-white placeholder:text-white/30 focus:outline-none focus:border-emerald-500/50"
                      />
                    )}

                    {/* Observação */}
                    <div>
                      <label className="text-[11px] font-bold text-white/75 uppercase tracking-wider flex items-center gap-1.5 mb-1">
                        <FileText className="size-3.5 text-white/50" />
                        Observação{" "}
                        {liveStatus && liveStatus !== "BATIDO" ? (
                          <span className="text-amber-400 normal-case font-semibold">
                            (obrigatório explicar a diferença)
                          </span>
                        ) : (
                          <span className="text-white/40 normal-case font-normal">(opcional)</span>
                        )}
                      </label>
                      <textarea
                        rows={2}
                        value={notesInput}
                        onChange={(e) => setNotesInput(e.target.value)}
                        placeholder="Ex: Quebra de R$ 10,00 de troco do motoboy, taxa de cartão, ou cliente transferiu R$ 5 a mais..."
                        className="w-full bg-black/60 border border-white/15 rounded-xl px-3.5 py-2 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-emerald-500/50 resize-none"
                      />
                    </div>
                  </div>

                  {/* Card de Resultado Instantâneo */}
                  <div className="lg:col-span-5 bg-black/60 border border-white/10 rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-white/50">Esperado no sistema:</span>
                      <span className="font-bold text-white">{formatBRL(referenceExpected)}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-white/50">Conferido no caixa:</span>
                      <span className="font-bold text-white">
                        {countedCashTotal !== null ? formatBRL(countedCashTotal) : "—"}
                      </span>
                    </div>

                    <div className="pt-2.5 border-t border-white/10">
                      {liveStatus === null ? (
                        <div className="text-center py-2 text-xs text-white/40">
                          Digite o valor conferido para calcular se bateu ou se houve quebra/sobra.
                        </div>
                      ) : liveStatus === "BATIDO" ? (
                        <div className="bg-emerald-500/15 border border-emerald-500/35 rounded-xl p-3 flex items-center gap-2.5">
                          <CheckCircle2 className="size-5 text-emerald-400 shrink-0" />
                          <div>
                            <div className="text-xs font-extrabold text-emerald-300">
                              Caixa Batido! Tudo em ordem
                            </div>
                            <div className="text-[11px] text-emerald-200/70">
                              Diferença: R$ 0,00
                            </div>
                          </div>
                        </div>
                      ) : liveStatus === "QUEBRA" ? (
                        <div className="bg-rose-500/15 border border-rose-500/35 rounded-xl p-3 flex items-center gap-2.5">
                          <AlertTriangle className="size-5 text-rose-400 shrink-0" />
                          <div>
                            <div className="text-xs font-extrabold text-rose-300">
                              Quebra de Caixa (Faltando)
                            </div>
                            <div className="text-sm font-black text-rose-400">
                              -{formatBRL(Math.abs(liveDifference || 0))}
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="bg-amber-500/15 border border-amber-500/35 rounded-xl p-3 flex items-center gap-2.5">
                          <TrendingUp className="size-5 text-amber-400 shrink-0" />
                          <div>
                            <div className="text-xs font-extrabold text-amber-300">
                              Sobra de Caixa (A mais)
                            </div>
                            <div className="text-sm font-black text-amber-300">
                              +{formatBRL(Math.abs(liveDifference || 0))}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {formError && (
                      <p className="text-[11px] font-semibold text-rose-400 bg-rose-500/10 border border-rose-500/25 rounded-lg px-3 py-2">
                        {formError}
                      </p>
                    )}

                    {successMessage && (
                      <p className="text-[11px] font-semibold text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-lg px-3 py-2">
                        {successMessage}
                      </p>
                    )}

                    <button
                      type="button"
                      disabled={isSaving || countedCashTotal === null}
                      onClick={handleRegisterClosing}
                      className="w-full py-2.5 px-4 rounded-xl text-xs font-extrabold bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed text-black transition-all active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/15"
                    >
                      {isSaving ? (
                        <>
                          <Loader2 className="size-4 animate-spin" />
                          <span>Salvando...</span>
                        </>
                      ) : (
                        <>
                          <ClipboardCheck className="size-4" />
                          <span>Registrar Fechamento de Caixa</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* ═══════════════════════════════════════════════════════════════════ */}
          {/* ABA 2: HISTÓRICO DE FECHAMENTOS                                     */}
          {/* ═══════════════════════════════════════════════════════════════════ */}
          {activeTab === "historico" && (
            <div className="space-y-4">
              {/* Resumo do Histórico */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-white/[0.03] border border-white/10 rounded-2xl p-3.5">
                  <span className="text-[10px] font-bold text-white/50 uppercase tracking-wider block">
                    Fechamentos
                  </span>
                  <div className="text-xl font-black text-white mt-0.5">{historyStats.total}</div>
                </div>
                <div className="bg-emerald-500/[0.07] border border-emerald-500/25 rounded-2xl p-3.5">
                  <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider block">
                    Dias Batidos
                  </span>
                  <div className="text-xl font-black text-emerald-300 mt-0.5">
                    {historyStats.batidos}
                  </div>
                </div>
                <div className="bg-rose-500/[0.07] border border-rose-500/25 rounded-2xl p-3.5">
                  <span className="text-[10px] font-bold text-rose-400 uppercase tracking-wider block">
                    Quebra Acumulada
                  </span>
                  <div className="text-xl font-black text-rose-400 mt-0.5">
                    -{formatBRL(historyStats.totalQuebra)}
                  </div>
                </div>
                <div className="bg-amber-500/[0.07] border border-amber-500/25 rounded-2xl p-3.5">
                  <span className="text-[10px] font-bold text-amber-400 uppercase tracking-wider block">
                    Sobra Acumulada
                  </span>
                  <div className="text-xl font-black text-amber-300 mt-0.5">
                    +{formatBRL(historyStats.totalSobra)}
                  </div>
                </div>
              </div>

              {loadingHistory ? (
                <div className="py-12 flex items-center justify-center gap-2 text-xs text-white/50">
                  <Loader2 className="size-4 animate-spin text-emerald-400" />
                  <span>Carregando histórico de fechamentos...</span>
                </div>
              ) : closings.length === 0 ? (
                <div className="bg-black/40 border border-white/10 rounded-2xl p-10 text-center space-y-2">
                  <History className="size-8 text-white/25 mx-auto" />
                  <p className="text-sm font-bold text-white/75">
                    Nenhum fechamento registrado ainda
                  </p>
                  <p className="text-xs text-white/45">
                    Faça a conferência na aba Fechamento para salvar o primeiro registro do caixa.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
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
                      <div
                        key={rec.id}
                        className="bg-black/50 border border-white/10 hover:border-white/20 rounded-2xl p-4 space-y-3 transition-all"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <span className="text-sm font-black text-white flex items-center gap-1.5">
                              <Calendar className="size-3.5 text-emerald-400" />
                              {rec.dateLabel}
                            </span>

                            {rec.status === "BATIDO" && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
                                <CheckCircle2 className="size-3" />
                                Batido (R$ 0,00)
                              </span>
                            )}
                            {rec.status === "QUEBRA" && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-rose-500/15 text-rose-300 border border-rose-500/35">
                                <AlertTriangle className="size-3" />
                                Quebra -{formatBRL(Math.abs(rec.difference))}
                              </span>
                            )}
                            {rec.status === "SOBRA" && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-amber-500/15 text-amber-300 border border-amber-500/35">
                                <TrendingUp className="size-3" />
                                Sobra +{formatBRL(Math.abs(rec.difference))}
                              </span>
                            )}

                            <span className="text-[10px] font-semibold text-white/45 bg-white/5 px-2 py-0.5 rounded-md">
                              {rec.compareMode === "CAIXA_TOTAL"
                                ? "Ref: Caixa Real Oficial"
                                : "Ref: Vendas do Dia"}
                            </span>
                          </div>

                          <div className="flex items-center gap-2 self-end sm:self-auto">
                            <span className="text-[11px] text-white/40">
                              Fechado em {closedTime}
                            </span>
                            {confirmDeleteId === rec.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={deletingId === rec.id}
                                  onClick={() => handleDeleteClosing(rec.id)}
                                  className="px-2 py-1 rounded-lg text-[10px] font-bold bg-rose-500 text-white hover:bg-rose-400 cursor-pointer"
                                >
                                  {deletingId === rec.id ? "..." : "Confirmar"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 rounded-lg text-[10px] font-bold bg-white/10 text-white/70 hover:text-white cursor-pointer"
                                >
                                  Cancelar
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(rec.id)}
                                className="p-1.5 rounded-lg text-white/35 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                                title="Excluir registro do histórico"
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Números do fechamento */}
                        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-[11px] bg-white/[0.02] border border-white/5 rounded-xl p-2.5">
                          <div>
                            <span className="text-white/40 block text-[10px]">Esperado</span>
                            <span className="font-bold text-white">
                              {formatBRL(rec.referenceExpected)}
                            </span>
                          </div>
                          <div>
                            <span className="text-white/40 block text-[10px]">Conferido</span>
                            <span className="font-bold text-white">
                              {formatBRL(rec.countedCashTotal)}
                            </span>
                          </div>
                          <div>
                            <span className="text-emerald-400/75 block text-[10px]">Pix</span>
                            <span className="font-bold text-emerald-300">
                              {formatBRL(rec.pixTotal)}
                            </span>
                          </div>
                          <div>
                            <span className="text-amber-400/75 block text-[10px]">Dinheiro</span>
                            <span className="font-bold text-amber-300">
                              {formatBRL(rec.dinheiroTotal)}
                            </span>
                          </div>
                          <div>
                            <span className="text-sky-400/75 block text-[10px]">Cartão</span>
                            <span className="font-bold text-sky-300">
                              {formatBRL(rec.cartaoTotal)}
                            </span>
                          </div>
                          <div>
                            <span className="text-white/40 block text-[10px]">Vendas</span>
                            <span className="font-bold text-white/85">
                              {rec.ordersCount} ped · {rec.podsSold} un
                            </span>
                          </div>
                        </div>

                        {/* Detalhe Pix + Dinheiro se preenchido separado */}
                        {(rec.countedPix !== null && rec.countedPix !== undefined) ||
                        (rec.countedDinheiro !== null && rec.countedDinheiro !== undefined) ? (
                          <div className="text-[11px] text-white/50 flex items-center gap-3">
                            <span>Conferência separada:</span>
                            <span>
                              Pix/Banco:{" "}
                              <strong className="text-white/80">
                                {formatBRL(rec.countedPix || 0)}
                              </strong>
                            </span>
                            <span>
                              Dinheiro:{" "}
                              <strong className="text-white/80">
                                {formatBRL(rec.countedDinheiro || 0)}
                              </strong>
                            </span>
                          </div>
                        ) : null}

                        {/* Observação */}
                        {rec.notes && (
                          <div className="bg-white/[0.03] border border-white/10 rounded-xl px-3 py-2 text-xs text-white/80 flex items-start gap-2">
                            <FileText className="size-3.5 text-white/45 shrink-0 mt-0.5" />
                            <span className="leading-relaxed">{rec.notes}</span>
                          </div>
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
