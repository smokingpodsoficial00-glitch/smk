import { useState } from "react";
import {
  Wallet,
  TrendingUp,
  Truck,
  Package,
  ArrowDownLeft,
  ArrowUpRight,
  RefreshCcw,
  PiggyBank,
  Plus,
  Trash2,
  AlertTriangle,
  X,
  Receipt,
  Target,
  Percent,
  ReceiptText,
  Box,
  CheckCircle2,
} from "lucide-react";
import {
  formatBRLWholesale,
  formatSPDateBR,
  toSPDateISO,
  type WholesaleCashflowEntry,
  type WholesaleCashflowEntryType,
  type WholesaleFinanceKPIs,
  type WholesaleOrder,
} from "@/lib/wholesale";

interface Props {
  kpis: WholesaleFinanceKPIs;
  orders: WholesaleOrder[];
  cashflowEntries: WholesaleCashflowEntry[];
  onAddCashflowEntry: (payload: {
    entry_type: WholesaleCashflowEntryType;
    category: string;
    description: string;
    amount: number;
    entry_date: string;
  }) => Promise<void>;
  onDeleteCashflowEntry: (id: string) => Promise<void>;
}

const ENTRY_TYPE_META: Record<
  WholesaleCashflowEntryType,
  { label: string; sign: "+" | "-"; badge: string; icon: typeof ArrowUpRight }
> = {
  entrada: {
    label: "Entrada / Aporte",
    sign: "+",
    badge: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    icon: ArrowDownLeft,
  },
  saida: {
    label: "Despesa / Saída",
    sign: "-",
    badge: "bg-rose-500/15 text-rose-300 border-rose-500/30",
    icon: ArrowUpRight,
  },
  reinvestimento: {
    label: "Reinvestimento Atacado",
    sign: "-",
    badge: "bg-sky-500/15 text-sky-300 border-sky-500/30",
    icon: RefreshCcw,
  },
  retirada_lucro: {
    label: "Retirada de Lucro",
    sign: "-",
    badge: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    icon: PiggyBank,
  },
};

export function WholesaleFinanceTab({
  kpis,
  orders,
  cashflowEntries,
  onAddCashflowEntry,
  onDeleteCashflowEntry,
}: Props) {
  const [modalOpen, setModalOpen] = useState(false);
  const [entryType, setEntryType] = useState<WholesaleCashflowEntryType>("entrada");
  const [category, setCategory] = useState("entrada");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [entryDate, setEntryDate] = useState(toSPDateISO(new Date()));
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = parseFloat(amount.replace(",", "."));
    if (isNaN(numeric) || numeric <= 0) {
      alert("Informe um valor válido maior que zero.");
      return;
    }
    if (!description.trim()) {
      alert("Informe uma descrição para a movimentação.");
      return;
    }
    setSaving(true);
    try {
      await onAddCashflowEntry({
        entry_type: entryType,
        category,
        description: description.trim(),
        amount: numeric,
        entry_date: entryDate,
      });
      setDescription("");
      setAmount("");
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const isCashNegative = kpis.realWholesaleCashBalance < 0;
  const marginPct =
    kpis.revenuePixTotal > 0 ? ((kpis.netProfitTotal / kpis.revenuePixTotal) * 100).toFixed(1) : "0.0";
  const reservedPct =
    kpis.realWholesaleCashBalance > 0
      ? Math.min(100, Math.round((kpis.cashReservedForSupplierPurchases / kpis.realWholesaleCashBalance) * 100))
      : 0;

  return (
    <div className="space-y-6">
      {/* ━━━ 3 CARDS GRANDES DE CAIXA REAL (EXATO LAYOUT DO FINANCEIRO TRADICIONAL) ━━━ */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 sm:gap-4">
        {/* Card 1: Caixa Real do Atacado */}
        <div
          className={`p-5 sm:p-6 rounded-3xl border-2 space-y-3 relative overflow-hidden shadow-xl transition-all ${
            isCashNegative
              ? "bg-rose-500/10 border-rose-500/40"
              : "bg-gradient-to-br from-emerald-500/15 via-emerald-500/5 to-black/80 border-emerald-500/40 shadow-emerald-950/20"
          }`}
        >
          <div className="flex items-center justify-between flex-wrap gap-2">
            <span
              className={`text-xs font-black uppercase tracking-wider flex items-center gap-2 ${
                isCashNegative ? "text-rose-400" : "text-emerald-400"
              }`}
            >
              <Wallet className="size-5" />
              <span>Caixa Real do Atacado</span>
            </span>
            <span
              className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                isCashNegative
                  ? "bg-rose-500/20 text-rose-300 border-rose-500/30"
                  : "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
              }`}
            >
              {isCashNegative ? "Déficit Real" : "Superávit Real"}
            </span>
          </div>

          <div className="pt-1">
            <div
              className={`text-2xl sm:text-3xl lg:text-4xl font-black tracking-tight ${
                isCashNegative ? "text-rose-400" : "text-emerald-300"
              }`}
            >
              {formatBRLWholesale(kpis.realWholesaleCashBalance)}
            </div>
            <p className="text-[11px] text-white/50 mt-1.5 leading-snug">
              Fatia exclusiva do atacado (compõe o Caixa Real Oficial no Financeiro). Livre após compras pendentes:{" "}
              <strong className={kpis.freeWholesaleCashBalance >= 0 ? "text-emerald-300" : "text-rose-400"}>
                {formatBRLWholesale(kpis.freeWholesaleCashBalance)}
              </strong>
              .
            </p>
          </div>
        </div>

        {/* Card 2: Fundo de Compra (Fornecedores) */}
        <div className="bg-[#0e0e10] border border-amber-500/30 hover:border-amber-500/50 rounded-3xl p-5 sm:p-6 space-y-3 relative overflow-hidden shadow-xl transition-all">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <span className="text-xs font-black uppercase tracking-wider flex items-center gap-2 text-amber-400">
              <Package className="size-5" />
              <span>Fundo Fornecedores</span>
            </span>
            <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full border bg-amber-500/10 text-amber-300 border-amber-500/30">
              {reservedPct > 0 ? `${reservedPct}% retido` : "Lotus Pod / Lotes"}
            </span>
          </div>

          <div className="pt-1">
            <div className="text-2xl sm:text-3xl lg:text-4xl font-black tracking-tight text-amber-300">
              {formatBRLWholesale(kpis.cashReservedForSupplierPurchases)}
            </div>
            <p className="text-[11px] text-white/50 mt-1.5 leading-snug">
              Reservado para compras pendentes no fornecedor. Total já pago em lotes:{" "}
              <strong className="text-white/80">{formatBRLWholesale(kpis.cashSupplierPaidOutflow)}</strong>.
            </p>
          </div>
        </div>

        {/* Card 3: Lucro Líquido Real (Atacado) */}
        <div className="bg-[#0e0e10] border border-emerald-500/30 hover:border-emerald-500/50 rounded-3xl p-5 sm:p-6 space-y-3 relative overflow-hidden shadow-xl transition-all">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <span className="text-xs font-black uppercase tracking-wider flex items-center gap-2 text-emerald-400">
              <TrendingUp className="size-5" />
              <span>Lucro Líquido (Atacado)</span>
            </span>
            <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full border bg-emerald-500/10 text-emerald-300 border-emerald-500/30">
              Margem {marginPct}%
            </span>
          </div>

          <div className="pt-1">
            <div
              className={`text-2xl sm:text-3xl lg:text-4xl font-black tracking-tight ${
                kpis.netProfitTotal < 0 ? "text-rose-400" : "text-emerald-300"
              }`}
            >
              {formatBRLWholesale(kpis.netProfitTotal)}
            </div>
            <p className="text-[11px] text-white/50 mt-1.5 leading-snug">
              Lucro líquido real das encomendas B2B • Média de{" "}
              <strong className="text-emerald-300">{formatBRLWholesale(kpis.avgProfitPerPiece)}/peça</strong>.
            </p>
          </div>
        </div>
      </div>

      {/* ━━━ BLOCO RESUMIDO DE PERFORMANCE (4 KPIs TRADICIONAIS) ━━━ */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-white/60 uppercase tracking-wider">
            Desempenho Comercial & Logística B2B
          </span>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-lg shadow-emerald-500/15 transition-all"
          >
            <Plus className="size-3.5 stroke-[3]" />
            <span>Nova Movimentação</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
          <div className="bg-[#0e0e10] border border-white/10 rounded-2xl p-4 sm:p-5 space-y-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-white/50">
              Faturamento Pix Atacado
            </span>
            <div className="text-2xl sm:text-3xl font-extrabold text-white">
              {formatBRLWholesale(kpis.revenuePixTotal)}
            </div>
            <p className="text-[11px] text-white/45">
              {kpis.totalOrdersCount} {kpis.totalOrdersCount === 1 ? "pedido" : "pedidos"} • Ticket médio {formatBRLWholesale(kpis.avgTicket)}
            </p>
          </div>

          <div className="bg-[#0e0e10] border border-white/10 rounded-2xl p-4 sm:p-5 space-y-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-white/50">
              Custo Fornecedores (Total)
            </span>
            <div className="text-2xl sm:text-3xl font-extrabold text-orange-400">
              {formatBRLWholesale(kpis.supplierCostTotal)}
            </div>
            <p className="text-[11px] text-white/45">
              Mercadoria: {formatBRLWholesale(kpis.merchandiseRevenueTotal)} (bruto)
            </p>
          </div>

          <div className="bg-[#0e0e10] border border-white/10 rounded-2xl p-4 sm:p-5 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-white/50 flex items-center gap-1.5">
                <Truck className="size-3.5 text-amber-400" />
                Frete vs Retirada
              </span>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  kpis.shippingNetResult >= 0
                    ? "bg-emerald-500/15 text-emerald-300"
                    : "bg-rose-500/15 text-rose-300"
                }`}
              >
                {kpis.shippingNetResult >= 0 ? "+" : ""}
                {formatBRLWholesale(kpis.shippingNetResult)}
              </span>
            </div>
            <div className="text-2xl sm:text-3xl font-extrabold text-white">
              {formatBRLWholesale(kpis.shippingChargedTotal)}
            </div>
            <p className="text-[11px] text-white/45">
              Cobrado (R$ 30/ped) vs Retirada real:{" "}
              <strong className="text-rose-300">{formatBRLWholesale(kpis.pickupRealCostTotal)}</strong>
            </p>
          </div>

          <div className="bg-[#0e0e10] border border-white/10 rounded-2xl p-4 sm:p-5 space-y-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-white/50">
              Peças Vendidas & Média
            </span>
            <div className="text-2xl sm:text-3xl font-black text-emerald-300">
              {kpis.totalPiecesSold} <span className="text-sm font-bold text-white/40">un</span>
            </div>
            <p className="text-[11px] text-white/45">
              Lucro médio:{" "}
              <strong className="text-emerald-300">{formatBRLWholesale(kpis.avgProfitPerPiece)}/un</strong> • {kpis.deliveredCount} entregues
            </p>
          </div>
        </div>
      </div>

      {/* Alerta de reserva p/ fornecedor */}
      {kpis.cashReservedForSupplierPurchases > 0 && (
        <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-4 flex items-center gap-3 text-xs text-amber-200">
          <AlertTriangle className="size-5 text-amber-400 shrink-0" />
          <div>
            <strong>Atenção ao Fundo de Compra:</strong>{" "}
            <strong className="font-mono text-amber-300">
              {formatBRLWholesale(kpis.cashReservedForSupplierPurchases)}
            </strong>{" "}
            do caixa atual pertencem a encomendas com Pix confirmado que ainda precisam ser compradas no fornecedor.
          </div>
        </div>
      )}

      {/* ━━━ 🎯 EFICIÊNCIA COMERCIAL DO ATACADO (ANÁLISE DESCRITIVA COMPLETA) ━━━ */}
      <div className="bg-[#0e0e10] border border-white/15 rounded-3xl p-4 sm:p-6 space-y-4 sm:space-y-5 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-white/10 pb-3.5">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Target className="size-5 text-emerald-400 shrink-0" />
              <span>Eficiência Comercial do Atacado (Descritiva)</span>
            </h3>
            <p className="text-xs text-white/50 mt-0.5">
              Rentabilidade detalhada por encomenda, faixa de volume (10–29 vs 30+ peças) e retorno líquido logístico ({kpis.totalOrdersCount} encomendas).
            </p>
          </div>
          <span className="text-[11px] font-bold text-emerald-300 bg-emerald-500/10 px-3 py-1 rounded-xl border border-emerald-500/25 self-start sm:self-auto">
            Análise B2B Completa
          </span>
        </div>

        {/* 4 Cards Principais de Eficiência Comercial */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
          <div className="bg-black/40 border border-white/15 rounded-2xl p-4 sm:p-5 space-y-2">
            <span className="text-[10px] sm:text-[11px] text-white/70 uppercase font-bold tracking-wider flex items-center gap-1.5">
              <ReceiptText className="size-3.5 sm:size-4 text-white/70 shrink-0" />
              <span className="truncate">Ticket Médio B2B</span>
            </span>
            <div className="text-xl sm:text-3xl font-extrabold text-white">
              {formatBRLWholesale(kpis.avgTicket)}
            </div>
            <p className="text-[11px] sm:text-xs text-white/50">Valor médio por encomenda</p>
            <div className="pt-2 border-t border-white/10 text-[10px] text-white/45 font-mono">
              {formatBRLWholesale(kpis.revenuePixTotal)} ÷ {kpis.totalOrdersCount} ped
            </div>
          </div>

          <div className="bg-black/40 border border-white/15 rounded-2xl p-4 sm:p-5 space-y-2">
            <span className="text-[10px] sm:text-[11px] text-emerald-400 uppercase font-bold tracking-wider flex items-center gap-1.5">
              <Percent className="size-3.5 sm:size-4 text-emerald-400 shrink-0" />
              <span className="truncate">Margem Líquida</span>
            </span>
            <div className="text-xl sm:text-3xl font-extrabold text-emerald-400">
              {kpis.marginPct.toFixed(1)}%
            </div>
            <p className="text-[11px] sm:text-xs text-white/50">Retorno real sobre o Pix</p>
            <div className="pt-2 border-t border-white/10 text-[10px] text-emerald-400/75 font-mono">
              Lucro {formatBRLWholesale(kpis.netProfitTotal)} ÷ Faturamento
            </div>
          </div>

          <div className="bg-black/40 border border-white/15 rounded-2xl p-4 sm:p-5 space-y-2">
            <span className="text-[10px] sm:text-[11px] text-emerald-400 uppercase font-bold tracking-wider flex items-center gap-1.5">
              <TrendingUp className="size-3.5 sm:size-4 text-emerald-400 shrink-0" />
              <span className="truncate">Lucro / Pedido</span>
            </span>
            <div className="text-xl sm:text-3xl font-extrabold text-emerald-300">
              {formatBRLWholesale(kpis.avgProfitPerOrder)}
            </div>
            <p className="text-[11px] sm:text-xs text-white/50">
              Ganho médio por peça: <strong className="text-emerald-300">{formatBRLWholesale(kpis.avgProfitPerPiece)}</strong>
            </p>
            <div className="pt-2 border-t border-white/10 text-[10px] text-emerald-400/75 font-mono">
              {formatBRLWholesale(kpis.netProfitTotal)} ÷ {kpis.totalOrdersCount} ped
            </div>
          </div>

          <div className="bg-black/40 border border-white/15 rounded-2xl p-4 sm:p-5 space-y-2">
            <span className="text-[10px] sm:text-[11px] text-white/70 uppercase font-bold tracking-wider flex items-center gap-1.5">
              <Box className="size-3.5 sm:size-4 text-white/70 shrink-0" />
              <span className="truncate">Preço / Peça</span>
            </span>
            <div className="text-xl sm:text-3xl font-extrabold text-white">
              {formatBRLWholesale(kpis.avgPricePerPiece)}
            </div>
            <p className="text-[11px] sm:text-xs text-white/50">
              Média de <strong className="text-white/80">{kpis.avgPiecesPerOrder.toFixed(1)} peças</strong>/encomenda
            </p>
            <div className="pt-2 border-t border-white/10 text-[10px] text-white/45 font-mono">
              {formatBRLWholesale(kpis.merchandiseRevenueTotal)} ÷ {kpis.totalPiecesSold} un
            </div>
          </div>
        </div>

        {/* Detalhamento Descritivo: Faixas 10-29 vs 30+, Logística e Entregas */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-3.5 space-y-1">
            <span className="text-[10px] uppercase font-bold text-white/50 tracking-wider">
              Faixa 10–29 peças (-R$ 10)
            </span>
            <div className="flex items-baseline justify-between">
              <span className="text-lg font-black text-white font-mono">{kpis.tier10Pieces} un</span>
              <span className="text-xs font-mono font-bold text-emerald-400">
                +{formatBRLWholesale(kpis.tier10AvgProfitPerPiece)}/un
              </span>
            </div>
            <p className="text-[10px] text-white/45">
              Volume e lucro unitário médio nos pedidos de 10 a 29 peças.
            </p>
          </div>

          <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-3.5 space-y-1">
            <span className="text-[10px] uppercase font-bold text-amber-300/80 tracking-wider">
              Faixa 30+ peças (-R$ 15)
            </span>
            <div className="flex items-baseline justify-between">
              <span className="text-lg font-black text-amber-300 font-mono">{kpis.tier30Pieces} un</span>
              <span className="text-xs font-mono font-bold text-emerald-400">
                +{formatBRLWholesale(kpis.tier30AvgProfitPerPiece)}/un
              </span>
            </div>
            <p className="text-[10px] text-white/45">
              Volume de alto giro com trava mínima de +R$ 5,00/peça.
            </p>
          </div>

          <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-3.5 space-y-1">
            <span className="text-[10px] uppercase font-bold text-white/50 tracking-wider">
              Balanço Logístico B2B
            </span>
            <div className="flex items-baseline justify-between">
              <span
                className={`text-lg font-black font-mono ${
                  kpis.shippingNetResult >= 0 ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                {kpis.shippingNetResult >= 0 ? "+" : ""}
                {formatBRLWholesale(kpis.shippingNetResult)}
              </span>
              <span className="text-[10px] font-mono text-white/55">
                {formatBRLWholesale(kpis.shippingChargedTotal)} vs {formatBRLWholesale(kpis.pickupRealCostTotal)}
              </span>
            </div>
            <p className="text-[10px] text-white/45">
              Saldo entre taxa R$ 30 cobrada e gasto real de retirada.
            </p>
          </div>

          <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-3.5 space-y-1">
            <span className="text-[10px] uppercase font-bold text-white/50 tracking-wider flex items-center gap-1">
              <CheckCircle2 className="size-3 text-emerald-400" />
              Taxa de Entrega
            </span>
            <div className="flex items-baseline justify-between">
              <span className="text-lg font-black text-white font-mono">
                {kpis.deliveryCompletionPct.toFixed(0)}%
              </span>
              <span className="text-[10px] font-mono text-white/55">
                {kpis.deliveredCount}/{kpis.totalOrdersCount} entregues
              </span>
            </div>
            <p className="text-[10px] text-white/45">
              {kpis.activePipelineCount} {kpis.activePipelineCount === 1 ? "encomenda ativa" : "encomendas ativas"} no funil de 5 dias.
            </p>
          </div>
        </div>

        {/* Resumo Prático de Política de Preços (Leve, sem tabela acoplada) */}
        <div className="rounded-2xl bg-black/50 border border-white/10 p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/70">
          <span className="font-bold text-white/90 uppercase tracking-wider text-[10px]">
            Política de Preços Atacado:
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10">
              10–29 un: <strong className="text-white">Varejo - R$ 10</strong>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10">
              30+ un: <strong className="text-amber-300">Varejo - R$ 15</strong>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 font-bold">
              Trava mínima: +R$ 5/peça
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10">
              Mín. 10 un • Sortidos • 100% Pix • 5 dias • Frete R$ 30
            </span>
          </div>
        </div>
      </div>

      {/* ━━━ EXTRATO & DESTINAÇÃO DO CAIXA ATACADO (RESUMIDO) ━━━ */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Card Lateral: Resumo das Movimentações Manuais */}
        <div className="bg-[#0e0e10] border border-white/10 rounded-2xl p-5 space-y-3 h-fit">
          <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
            <span className="text-xs font-bold uppercase tracking-wider text-white/80 flex items-center gap-2">
              <PiggyBank className="size-4 text-emerald-400" />
              Resumo de Movimentações
            </span>
          </div>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between py-1.5 border-b border-white/5">
              <span className="text-white/55">Entradas / Aportes</span>
              <span className="font-mono font-bold text-emerald-400">+{formatBRLWholesale(kpis.manualEntradas)}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-white/5">
              <span className="text-white/55">Despesas / Saídas</span>
              <span className="font-mono font-bold text-rose-400">-{formatBRLWholesale(kpis.manualSaidas)}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-white/5">
              <span className="text-white/55">Reinvestimentos</span>
              <span className="font-mono font-bold text-sky-400">-{formatBRLWholesale(kpis.reinvestimentos)}</span>
            </div>
            <div className="flex justify-between py-1.5">
              <span className="text-white/55">Retiradas de Lucro</span>
              <span className="font-mono font-bold text-amber-300">-{formatBRLWholesale(kpis.retiradasLucro)}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="w-full py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer transition-all"
          >
            <Plus className="size-3.5" />
            <span>Lançar no Caixa Atacado</span>
          </button>
        </div>

        {/* Tabela Extrato */}
        <div className="lg:col-span-2 bg-[#0e0e10] border border-white/10 rounded-2xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-white/10 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Receipt className="size-4 text-white/70" />
                Extrato do Caixa de Atacado
              </h3>
              <p className="text-[11px] text-white/45 mt-0.5">
                {cashflowEntries.length} lançamentos manuais • {orders.filter((o) => o.status !== "cancelado").length} encomendas contabilizadas automaticamente
              </p>
            </div>
          </div>

          {cashflowEntries.length === 0 ? (
            <div className="p-10 text-center text-xs text-white/45 space-y-2">
              <Wallet className="size-8 text-white/20 mx-auto" />
              <p className="font-semibold text-white/70">Nenhum lançamento manual registrado.</p>
              <p>Use "Nova Movimentação" para lançar retiradas de lucro, reinvestimentos ou despesas exclusivas do atacado.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-black/50 text-[10px] uppercase tracking-wider text-white/45 border-b border-white/10">
                  <tr>
                    <th className="px-4 py-3">Data</th>
                    <th className="px-4 py-3">Tipo</th>
                    <th className="px-4 py-3">Descrição</th>
                    <th className="px-4 py-3 text-right">Valor</th>
                    <th className="px-4 py-3 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {cashflowEntries.map((entry) => {
                    const meta = ENTRY_TYPE_META[entry.entry_type] || ENTRY_TYPE_META.entrada;
                    return (
                      <tr key={entry.id} className="hover:bg-white/[0.02]">
                        <td className="px-4 py-3 font-mono text-white/70 whitespace-nowrap">
                          {formatSPDateBR(`${entry.entry_date}T12:00:00-03:00`)}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${meta.badge}`}>
                            {meta.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-white font-medium">{entry.description}</td>
                        <td
                          className={`px-4 py-3 text-right font-mono font-bold whitespace-nowrap ${
                            meta.sign === "+" ? "text-emerald-400" : "text-rose-400"
                          }`}
                        >
                          {meta.sign} {formatBRLWholesale(entry.amount)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(`Excluir movimentação "${entry.description}"?`)) {
                                void onDeleteCashflowEntry(entry.id);
                              }
                            }}
                            className="p-1.5 rounded-lg text-white/40 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Modal Nova Movimentação */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#0e0e11] border border-white/10 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="p-5 border-b border-white/10 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-white">Nova Movimentação — Caixa Atacado</h3>
                <p className="text-xs text-white/50">100% isolado do financeiro de varejo</p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-white/50 hover:text-white hover:bg-white/5 cursor-pointer"
              >
                <X className="size-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
              <div className="space-y-1.5">
                <label className="text-white/70 font-bold uppercase text-[10px]">Tipo de Movimentação</label>
                <div className="grid grid-cols-2 gap-2">
                  {(Object.keys(ENTRY_TYPE_META) as WholesaleCashflowEntryType[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        setEntryType(t);
                        setCategory(t);
                      }}
                      className={`p-2.5 rounded-xl border text-left font-bold transition-all cursor-pointer ${
                        entryType === t
                          ? "bg-emerald-500/15 border-emerald-500/50 text-emerald-300"
                          : "bg-[#141416] border-white/10 text-white/60 hover:text-white"
                      }`}
                    >
                      {ENTRY_TYPE_META[t].label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-white/70 font-bold uppercase text-[10px]">Valor (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0,00"
                    className="w-full bg-[#141416] border border-white/10 rounded-xl px-3 py-2.5 text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-white/70 font-bold uppercase text-[10px]">Data</label>
                  <input
                    type="date"
                    required
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                    className="w-full bg-[#141416] border border-white/10 rounded-xl px-3 py-2.5 text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-white/70 font-bold uppercase text-[10px]">Descrição</label>
                <input
                  type="text"
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ex: Retirada lucro semana 1 / Combustível retirada Lotus Pod"
                  className="w-full bg-[#141416] border border-white/10 rounded-xl px-3 py-2.5 text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-white/70 font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black cursor-pointer disabled:opacity-50"
                >
                  {saving ? "Salvando..." : "Salvar Movimentação"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
