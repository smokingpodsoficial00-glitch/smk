import { useState, useMemo } from "react";
import {
  ClipboardCheck,
  History,
  CheckCircle2,
  AlertTriangle,
  TrendingUp,
  Trash2,
  Loader2,
  ChevronRight,
  ArrowLeft,
  Box,
  Plus,
} from "lucide-react";
import { formatBRL } from "@/lib/cart";
import {
  deleteCashClosingRecord,
  getSalesForClosingRecord,
  type CashClosingRecord,
} from "@/lib/cashClosing";

interface CashClosingHistoryTabProps {
  companyId?: string;
  closings: CashClosingRecord[];
  loading: boolean;
  orders: any[];
  onClosingsChanged: (records: CashClosingRecord[]) => void;
  onOpenNewClosing: () => void;
}

export function CashClosingHistoryTab({
  companyId,
  closings,
  loading,
  orders,
  onClosingsChanged,
  onOpenNewClosing,
}: CashClosingHistoryTabProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const selectedRecord = useMemo(
    () => closings.find((c) => c.id === selectedId) || null,
    [closings, selectedId]
  );

  const selectedSales = useMemo(() => {
    if (!selectedRecord) return [];
    return getSalesForClosingRecord(selectedRecord, orders);
  }, [selectedRecord, orders]);

  const stats = useMemo(() => {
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

  const handleDelete = async (id: string) => {
    try {
      setDeletingId(id);
      const res = await deleteCashClosingRecord(id, companyId);
      onClosingsChanged(res.records);
      if (selectedId === id) setSelectedId(null);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  // ── VISÃO DETALHADA DE UM FECHAMENTO CLICADO ──
  if (selectedRecord) {
    return (
      <div className="space-y-5">
        {/* Topo de navegação */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#0e0e10] hover:bg-white/10 text-white border border-white/10 transition-colors cursor-pointer"
            >
              <ArrowLeft className="size-3.5" />
              <span>Voltar ao Histórico</span>
            </button>
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2 flex-wrap">
                <span>{selectedRecord.periodLabel || selectedRecord.dateLabel}</span>
                {selectedRecord.status === "BATIDO" && (
                  <span className="text-xs font-bold text-emerald-400">· Batido (R$ 0,00)</span>
                )}
                {selectedRecord.status === "QUEBRA" && (
                  <span className="text-xs font-bold text-rose-400">
                    · Quebra -{formatBRL(Math.abs(selectedRecord.difference))}
                  </span>
                )}
                {selectedRecord.status === "SOBRA" && (
                  <span className="text-xs font-bold text-amber-300">
                    · Sobra +{formatBRL(Math.abs(selectedRecord.difference))}
                  </span>
                )}
              </h3>
              <p className="text-xs text-white/45">
                Esperado {formatBRL(selectedRecord.referenceExpected)} → Conferido{" "}
                <strong className="text-white">{formatBRL(selectedRecord.countedCashTotal)}</strong>
                {" · "}
                {selectedRecord.compareMode === "CAIXA_TOTAL"
                  ? "Base: Caixa Real Oficial"
                  : "Base: Vendas do Período"}
              </p>
            </div>
          </div>

          <div>
            {confirmDeleteId === selectedRecord.id ? (
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  disabled={deletingId === selectedRecord.id}
                  onClick={() => handleDelete(selectedRecord.id)}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-500 text-white cursor-pointer"
                >
                  {deletingId === selectedRecord.id ? "Excluindo..." : "Confirmar exclusão"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(null)}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white/10 text-white/75 cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteId(selectedRecord.id)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-white/50 hover:text-rose-400 bg-[#0e0e10] border border-white/10 hover:border-rose-500/30 transition-colors cursor-pointer"
              >
                <Trash2 className="size-3.5" />
                <span>Excluir</span>
              </button>
            )}
          </div>
        </div>

        {/* Dias incluídos nesse fechamento */}
        {selectedRecord.dayBreakdown && selectedRecord.dayBreakdown.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-white/60">
            {selectedRecord.dayBreakdown.map((d) => (
              <span
                key={d.dateKey}
                className="px-3 py-1.5 rounded-xl bg-[#0e0e10] border border-white/10"
              >
                <strong className="text-white">
                  {d.dateLabel}
                  {d.subtitle ? ` (${d.subtitle})` : ""}
                </strong>
                {" · "}
                {d.ordersCount} {d.ordersCount === 1 ? "venda" : "vendas"} ({d.podsSold} un) ·{" "}
                <strong className="text-emerald-400">{formatBRL(d.cashTotal)}</strong>
              </span>
            ))}
          </div>
        )}

        {/* 4 KPIs daquele fechamento */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
          <div className="bg-[#0e0e10] border border-white/10 rounded-2xl p-3.5 sm:p-5 min-w-0">
            <span className="text-[10px] sm:text-[11px] font-bold text-white/50 uppercase tracking-wider block">
              Pix
            </span>
            <div className="text-lg sm:text-2xl font-extrabold text-white mt-0.5 sm:mt-1 truncate">
              {formatBRL(selectedRecord.pixTotal)}
            </div>
          </div>

          <div className="bg-[#0e0e10] border border-white/10 rounded-2xl p-3.5 sm:p-5 min-w-0">
            <span className="text-[10px] sm:text-[11px] font-bold text-white/50 uppercase tracking-wider block">
              Dinheiro
            </span>
            <div className="text-lg sm:text-2xl font-extrabold text-white mt-0.5 sm:mt-1 truncate">
              {formatBRL(selectedRecord.dinheiroTotal)}
            </div>
          </div>

          <div className="bg-[#0e0e10] border border-white/10 rounded-2xl p-3.5 sm:p-5 min-w-0">
            <span className="text-[10px] sm:text-[11px] font-bold text-white/50 uppercase tracking-wider block">
              Cartão
            </span>
            <div className="text-lg sm:text-2xl font-extrabold text-white mt-0.5 sm:mt-1 truncate">
              {formatBRL(selectedRecord.cartaoTotal)}
            </div>
          </div>

          <div className="bg-[#0e0e10] border border-emerald-500/30 rounded-2xl p-3.5 sm:p-5 min-w-0">
            <span className="text-[10px] sm:text-[11px] font-bold text-emerald-400 uppercase tracking-wider block truncate">
              Entrou no Período
            </span>
            <div className="text-lg sm:text-2xl font-black text-emerald-400 mt-0.5 sm:mt-1 truncate">
              {formatBRL(selectedRecord.expectedDayCash)}
            </div>
            <span className="text-[11px] text-white/45 mt-0.5 block">
              {selectedRecord.ordersCount}{" "}
              {selectedRecord.ordersCount === 1 ? "venda" : "vendas"} · {selectedRecord.podsSold} un
              {selectedRecord.fiadoPendingTotal > 0
                ? ` · Fiado ${formatBRL(selectedRecord.fiadoPendingTotal)}`
                : ""}
              {selectedRecord.localShippingTotal > 0
                ? ` · Motoboy ${formatBRL(selectedRecord.localShippingTotal)}`
                : ""}
            </span>
          </div>
        </div>

        {/* Observação (se houver) */}
        {selectedRecord.notes && (
          <div className="bg-[#0e0e10] border border-white/15 rounded-2xl p-4 space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-white/45 block">
              Observação do Fechamento
            </span>
            <p className="text-sm text-white/90">{selectedRecord.notes}</p>
          </div>
        )}

        {/* 2 Colunas: Vendas daquele Fechamento + Estoque daquele Fechamento */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Todas as vendas do fechamento */}
          <div className="bg-[#0e0e10] border border-white/10 rounded-2xl overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-white/75">
                Vendas deste Fechamento ({selectedSales.length})
              </span>
              <span className="text-xs font-bold text-emerald-400">
                {formatBRL(selectedRecord.expectedDayCash)}
              </span>
            </div>

            {selectedSales.length === 0 ? (
              <div className="p-8 text-center text-xs text-white/40">
                Nenhuma venda registrada neste fechamento.
              </div>
            ) : (
              <div className="divide-y divide-white/5 max-h-96 overflow-y-auto custom-scrollbar">
                {selectedSales.map((sale) => (
                  <div
                    key={sale.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-mono text-white/35">
                          {sale.dateShort} {sale.timeStr}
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
            )}
          </div>

          {/* Estoque daquele fechamento */}
          <div className="bg-[#0e0e10] border border-white/10 rounded-2xl overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-white/75 flex items-center gap-2">
                <Box className="size-4 text-emerald-400" />
                Estoque no Fechamento
              </span>
              <span className="text-xs text-white/45">
                Caixa Real na hora:{" "}
                <strong className="text-white">
                  {formatBRL(selectedRecord.officialRealCashAtClose)}
                </strong>
              </span>
            </div>

            <div className="grid grid-cols-3 divide-x divide-white/10 border-b border-white/10">
              <div className="p-3.5 text-center">
                <span className="text-[10px] font-bold uppercase text-white/45 block">Tinha</span>
                <span className="text-xl font-extrabold text-white">
                  {selectedRecord.stockHadBefore ?? "—"}
                </span>
              </div>
              <div className="p-3.5 text-center">
                <span className="text-[10px] font-bold uppercase text-white/45 block">Saíram</span>
                <span className="text-xl font-extrabold text-rose-400">
                  -{selectedRecord.stockSoldCount ?? selectedRecord.podsSold}
                </span>
              </div>
              <div className="p-3.5 text-center">
                <span className="text-[10px] font-bold uppercase text-emerald-400 block">
                  Sobraram
                </span>
                <span className="text-xl font-black text-emerald-400">
                  {selectedRecord.stockRemainingCount ?? "—"}
                </span>
              </div>
            </div>

            {selectedRecord.soldFlavorsSummary && selectedRecord.soldFlavorsSummary.length > 0 ? (
              <div className="divide-y divide-white/5 max-h-72 overflow-y-auto custom-scrollbar">
                {selectedRecord.soldFlavorsSummary.map((line, idx) => (
                  <div key={idx} className="px-5 py-2.5 text-xs text-white/80">
                    {line}
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-8 text-center text-xs text-white/40">
                Nenhum sabor saiu neste fechamento.
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ── LISTA PRINCIPAL DO HISTÓRICO DE FECHAMENTOS ──
  return (
    <div className="space-y-5">
      {/* Cabeçalho + Botão Novo Fechamento */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
            <History className="size-5 text-emerald-400" />
            <span>Histórico de Fechamentos de Caixa</span>
          </h3>
          <p className="text-xs text-white/50 mt-0.5">
            Clique em qualquer fechamento para ver todas as vendas, pagamentos, estoque e observações daquele dia.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenNewClosing}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-extrabold bg-emerald-500 hover:bg-emerald-400 text-black transition-all active:scale-95 cursor-pointer self-start sm:self-auto"
        >
          <Plus className="size-4 stroke-[2.5]" />
          <span>Fazer Fechamento</span>
        </button>
      </div>

      {/* 4 KPIs Consolidados */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
        <div className="bg-[#0e0e10] border border-white/10 rounded-2xl p-3.5 sm:p-5 min-w-0">
          <span className="text-[10px] sm:text-[11px] font-bold text-white/50 uppercase tracking-wider block">
            Fechamentos
          </span>
          <div className="text-lg sm:text-2xl font-black text-white mt-0.5 sm:mt-1">{stats.total}</div>
          <span className="text-[10px] sm:text-[11px] text-white/40 mt-0.5 block">Registros salvos</span>
        </div>

        <div className="bg-[#0e0e10] border border-white/10 rounded-2xl p-3.5 sm:p-5 min-w-0">
          <span className="text-[10px] sm:text-[11px] font-bold text-emerald-400 uppercase tracking-wider block">
            Dias Batidos
          </span>
          <div className="text-lg sm:text-2xl font-black text-emerald-400 mt-0.5 sm:mt-1">{stats.batidos}</div>
          <span className="text-[10px] sm:text-[11px] text-white/40 mt-0.5 block">Caixa 100% em ordem</span>
        </div>

        <div className="bg-[#0e0e10] border border-white/10 rounded-2xl p-3.5 sm:p-5 min-w-0">
          <span className="text-[10px] sm:text-[11px] font-bold text-rose-400 uppercase tracking-wider block truncate">
            Quebra Acumulada
          </span>
          <div className="text-lg sm:text-2xl font-black text-rose-400 mt-0.5 sm:mt-1 truncate">
            -{formatBRL(stats.totalQuebra)}
          </div>
          <span className="text-[10px] sm:text-[11px] text-white/40 mt-0.5 block">Faltas registradas</span>
        </div>

        <div className="bg-[#0e0e10] border border-white/10 rounded-2xl p-3.5 sm:p-5 min-w-0">
          <span className="text-[10px] sm:text-[11px] font-bold text-amber-300 uppercase tracking-wider block truncate">
            Sobra Acumulada
          </span>
          <div className="text-lg sm:text-2xl font-black text-amber-300 mt-0.5 sm:mt-1 truncate">
            +{formatBRL(stats.totalSobra)}
          </div>
          <span className="text-[10px] sm:text-[11px] text-white/40 mt-0.5 block">Valores a mais</span>
        </div>
      </div>

      {/* Lista de Fechamentos */}
      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-xs text-white/45">
          <Loader2 className="size-4 animate-spin text-emerald-400" />
          <span>Carregando histórico de fechamentos...</span>
        </div>
      ) : closings.length === 0 ? (
        <div className="bg-[#0e0e10] border border-white/10 rounded-2xl p-12 text-center space-y-3">
          <ClipboardCheck className="size-8 text-white/25 mx-auto" />
          <div className="space-y-1">
            <p className="text-sm font-bold text-white/80">Nenhum fechamento registrado ainda</p>
            <p className="text-xs text-white/45">
              Clique em &quot;Fazer Fechamento&quot; para registrar sua primeira conferência de caixa e estoque.
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {closings.map((rec) => (
            <div
              key={rec.id}
              onClick={() => setSelectedId(rec.id)}
              className="bg-[#0e0e10] border border-white/10 hover:border-white/25 rounded-2xl p-4 sm:p-5 transition-all cursor-pointer group"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="text-sm font-bold text-white">
                      {rec.periodLabel || rec.dateLabel}
                    </span>

                    {rec.status === "BATIDO" && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-0.5 rounded-full">
                        <CheckCircle2 className="size-3" />
                        Batido
                      </span>
                    )}
                    {rec.status === "QUEBRA" && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-400 bg-rose-500/10 border border-rose-500/25 px-2.5 py-0.5 rounded-full">
                        <AlertTriangle className="size-3" />
                        Quebra -{formatBRL(Math.abs(rec.difference))}
                      </span>
                    )}
                    {rec.status === "SOBRA" && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300 bg-amber-500/10 border border-amber-500/25 px-2.5 py-0.5 rounded-full">
                        <TrendingUp className="size-3" />
                        Sobra +{formatBRL(Math.abs(rec.difference))}
                      </span>
                    )}

                    <span className="text-xs text-white/45">
                      Esperado {formatBRL(rec.referenceExpected)} → Conferido{" "}
                      <strong className="text-white">{formatBRL(rec.countedCashTotal)}</strong>
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/55">
                    <span>
                      Entrou <strong className="text-white">{formatBRL(rec.expectedDayCash)}</strong>{" "}
                      ({rec.ordersCount} {rec.ordersCount === 1 ? "venda" : "vendas"})
                    </span>
                    <span>Pix {formatBRL(rec.pixTotal)}</span>
                    <span>Dinheiro {formatBRL(rec.dinheiroTotal)}</span>
                    {rec.cartaoTotal > 0 && <span>Cartão {formatBRL(rec.cartaoTotal)}</span>}
                    {rec.stockRemainingCount !== undefined && (
                      <span className="text-emerald-400">
                        Estoque: {rec.stockHadBefore ?? "—"} → -{rec.stockSoldCount ?? rec.podsSold} → Sobraram {rec.stockRemainingCount} un
                      </span>
                    )}
                  </div>

                  {rec.notes && (
                    <p className="text-xs text-white/65 truncate max-w-2xl">
                      Obs: {rec.notes}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0 text-xs text-white/40 group-hover:text-white transition-colors">
                  <span className="hidden sm:inline font-semibold">Ver detalhes</span>
                  <ChevronRight className="size-4" />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
