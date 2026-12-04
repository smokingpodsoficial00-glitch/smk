import { useMemo, useState } from "react";
import {
  Plus,
  Clock,
  CheckCircle2,
  Trash2,
  X,
  Package,
  Truck,
  Phone,
  Building2,
  ShoppingBag,
  Sparkles,
  LayoutGrid,
  List,
  MapPin,
  Calendar,
  RotateCcw,
  Boxes,
  ChevronRight,
} from "lucide-react";
import {
  WholesalePurchasePlannerModal,
  type PlannerDraftItem,
} from "./WholesalePurchasePlannerModal";
import {
  WHOLESALE_DEADLINE_DAYS,
  WHOLESALE_DEFAULT_SHIPPING_FEE,
  WHOLESALE_DEFAULT_SUPPLIER,
  WHOLESALE_MIN_ORDER_QTY,
  WHOLESALE_MIN_PROFIT_30_PLUS,
  WHOLESALE_ORDER_STATUS_META,
  WHOLESALE_TIER_30_QTY,
  calculateWholesaleOrderTotals,
  formatBRLWholesale,
  formatSPDateBR,
  formatWholesalePhoneDisplay,
  getWholesaleDeadlineStatus,
  normalizeWholesaleOrderStatus,
  normalizeWholesalePhone,
  resolveOrderItemUnitPrice,
  roundMoney,
  toSPDateISO,
  type RetailPriceReference,
  type WholesaleClient,
  type WholesaleOrder,
  type WholesaleOrderItem,
  type WholesaleOrderStatus,
} from "@/lib/wholesale";

interface Props {
  orders: WholesaleOrder[];
  retailRefs: RetailPriceReference[];
  clients: WholesaleClient[];
  onCreateOrder: (payload: {
    client_name: string;
    client_whatsapp: string;
    client_address?: string;
    client_business_city?: string;
    items: WholesaleOrderItem[];
    assorted_flavors: boolean;
    pix_confirmed: boolean;
    pix_confirmed_at: string;
    delivery_deadline_at: string;
    shipping_charged: number;
    pickup_real_cost: number;
    notes?: string;
  }) => Promise<void>;
  onUpdateOrder: (id: string, updates: Partial<WholesaleOrder>) => Promise<void>;
  onDeleteOrder: (id: string) => Promise<void>;
}

const KANBAN_COLUMNS: WholesaleOrderStatus[] = ["em_andamento", "concluido"];

function addDaysToIsoDate(dateStr: string, days: number): string {
  const base = new Date(`${dateStr}T12:00:00-03:00`);
  if (isNaN(base.getTime())) {
    const fallback = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    return toSPDateISO(fallback);
  }
  return toSPDateISO(new Date(base.getTime() + days * 24 * 60 * 60 * 1000));
}

export function WholesaleOrdersTab({
  orders,
  retailRefs,
  clients,
  onCreateOrder,
  onUpdateOrder,
  onDeleteOrder,
}: Props) {
  const [statusFilter, setStatusFilter] = useState<WholesaleOrderStatus | "all">("all");
  const [viewMode, setViewMode] = useState<"kanban" | "list">("kanban");
  const [modalOpen, setModalOpen] = useState(false);
  const [plannerOpen, setPlannerOpen] = useState(false);

  // Form Nova Encomenda (Minimalista)
  const [selectedClientId, setSelectedClientId] = useState("");
  const [clientName, setClientName] = useState("");
  const [clientWhatsapp, setClientWhatsapp] = useState("");
  const [clientAddress, setClientAddress] = useState("");
  const [pixDate, setPixDate] = useState(toSPDateISO(new Date()));
  const [deliveryDeadlineDate, setDeliveryDeadlineDate] = useState(
    addDaysToIsoDate(toSPDateISO(new Date()), WHOLESALE_DEADLINE_DAYS)
  );
  const [deadlineManuallyEdited, setDeadlineManuallyEdited] = useState(false);
  const [shippingCharged, setShippingCharged] = useState(String(WHOLESALE_DEFAULT_SHIPPING_FEE));
  const [showNotesField, setShowNotesField] = useState(false);
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [draftItems, setDraftItems] = useState<PlannerDraftItem[]>([]);

  // Recalcula preços de referência pela faixa total do pedido (10-29 vs 30+)
  const totalDraftQty = useMemo(
    () => draftItems.reduce((sum, it) => sum + Math.max(0, Math.floor(Number(it.qty) || 0)), 0),
    [draftItems]
  );

  const resolvedOrderItems: WholesaleOrderItem[] = useMemo(() => {
    const activeTier: "10-29" | "30+" = totalDraftQty >= WHOLESALE_TIER_30_QTY ? "30+" : "10-29";
    return draftItems.map((d) => {
      const matchedRef = retailRefs.find(
        (r) =>
          r.model_key === d.modelKey ||
          r.display_name.toLowerCase() === d.modelName.trim().toLowerCase()
      );
      let unitPrice = d.unitPrice;
      let appliedTier: "10-29" | "30+" | "manual" = d.manualPriceOverride ? "manual" : activeTier;
      if (matchedRef && !d.manualPriceOverride) {
        const res = resolveOrderItemUnitPrice(matchedRef, totalDraftQty);
        unitPrice = res.unitPrice;
        appliedTier = res.tier;
      }
      return {
        model_key: d.modelKey || matchedRef?.model_key || d.modelName.trim().toLowerCase(),
        model_name: d.modelName.trim() || matchedRef?.display_name || "",
        supplier_name: WHOLESALE_DEFAULT_SUPPLIER,
        qty: Math.max(0, Math.floor(Number(d.qty) || 0)),
        unit_cost: roundMoney(d.unitCost),
        unit_price: roundMoney(unitPrice),
        applied_tier: appliedTier,
      };
    });
  }, [draftItems, retailRefs, totalDraftQty]);

  const draftTotals = useMemo(
    () =>
      calculateWholesaleOrderTotals({
        items: resolvedOrderItems,
        shippingCharged: parseFloat(shippingCharged.replace(",", ".")) || 0,
        pickupRealCost: 0,
      }),
    [resolvedOrderItems, shippingCharged]
  );

  const openNewOrderModal = () => {
    const todayIso = toSPDateISO(new Date());
    setSelectedClientId("");
    setClientName("");
    setClientWhatsapp("");
    setClientAddress("");
    setPixDate(todayIso);
    setDeliveryDeadlineDate(addDaysToIsoDate(todayIso, WHOLESALE_DEADLINE_DAYS));
    setDeadlineManuallyEdited(false);
    setShippingCharged(String(WHOLESALE_DEFAULT_SHIPPING_FEE));
    setShowNotesField(false);
    setNotes("");
    setDraftItems([]);
    setPlannerOpen(false);
    setModalOpen(true);
  };

  const handleSelectExistingClient = (cid: string) => {
    setSelectedClientId(cid);
    const found = clients.find((c) => c.id === cid);
    if (found) {
      setClientName(found.name);
      setClientWhatsapp(found.whatsapp);
      // Pré-preenche endereço da última encomenda do cliente, se houver
      const lastWithAddress = orders.find(
        (o) =>
          (o.client_id === found.id ||
            normalizeWholesalePhone(o.client_whatsapp) === normalizeWholesalePhone(found.whatsapp)) &&
          o.client_address?.trim()
      );
      if (lastWithAddress?.client_address) {
        setClientAddress(lastWithAddress.client_address);
      }
    }
  };

  const handlePixDateChange = (newPixDate: string) => {
    setPixDate(newPixDate);
    if (!deadlineManuallyEdited && newPixDate) {
      setDeliveryDeadlineDate(addDaysToIsoDate(newPixDate, WHOLESALE_DEADLINE_DAYS));
    }
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim() || !clientWhatsapp.trim()) {
      alert("Informe o nome e o WhatsApp do cliente.");
      return;
    }
    if (!clientAddress.trim()) {
      alert("Informe o endereço de entrega do cliente.");
      return;
    }
    if (!deliveryDeadlineDate) {
      alert("Informe o prazo máximo de entrega.");
      return;
    }
    if (draftTotals.totalQty < WHOLESALE_MIN_ORDER_QTY) {
      alert(`Pedido mínimo de atacado é ${WHOLESALE_MIN_ORDER_QTY} peças. Abra o Planejador de Compra para montar a lista.`);
      return;
    }
    if (draftTotals.hasUnderMarginItem) {
      const list = draftTotals.underMarginItems
        .map((u) => `• ${u.model_name}: lucro de ${formatBRLWholesale(u.unitProfit)}/un`)
        .join("\n");
      alert(
        `TRAVA DE MARGEM ATIVADA!\n\nOs itens abaixo estão abaixo do lucro mínimo obrigatório de +${formatBRLWholesale(
          WHOLESALE_MIN_PROFIT_30_PLUS
        )}/peça:\n${list}\n\nAjuste o preço unitário ou custo na lista antes de confirmar.`
      );
      return;
    }

    const validItems = resolvedOrderItems.filter((i) => i.qty > 0 && i.model_name.trim());
    if (validItems.length === 0) {
      alert("Monte a lista de compra antes de confirmar.");
      return;
    }

    setSubmitting(true);
    try {
      await onCreateOrder({
        client_name: clientName.trim(),
        client_whatsapp: clientWhatsapp.trim(),
        client_address: clientAddress.trim(),
        client_business_city: "",
        items: validItems,
        assorted_flavors: true,
        pix_confirmed: true,
        pix_confirmed_at: `${pixDate}T12:00:00-03:00`,
        delivery_deadline_at: `${deliveryDeadlineDate}T12:00:00-03:00`,
        shipping_charged: parseFloat(shippingCharged.replace(",", ".")) || 0,
        pickup_real_cost: 0,
        notes: notes.trim(),
      });
      setModalOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const normalizedOrders = useMemo(
    () => orders.map((o) => ({ ...o, status: normalizeWholesaleOrderStatus(o.status) })),
    [orders]
  );

  const countsByStatus = useMemo(() => {
    const map: Record<string, number> = {
      all: normalizedOrders.filter((o) => o.status !== "cancelado").length,
    };
    for (const s of KANBAN_COLUMNS) {
      map[s] = normalizedOrders.filter((o) => o.status === s).length;
    }
    return map;
  }, [normalizedOrders]);

  const filteredOrders = useMemo(() => {
    if (statusFilter === "all") return normalizedOrders.filter((o) => o.status !== "cancelado");
    return normalizedOrders.filter((o) => o.status === statusFilter);
  }, [normalizedOrders, statusFilter]);

  return (
    <div className="space-y-5">
      {/* Header do Pipeline + Toggle Kanban/Lista + Botão Nova Encomenda */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-white">Pedidos & Encomendas de Atacado</h2>
          <p className="text-xs text-white/50">
            Registre a lista do cliente, endereço e prazo máximo de entrega — custo puxado automaticamente do estoque e conclusão em 1 clique.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex p-1 rounded-xl bg-[#0e0e10] border border-white/10">
            <button
              type="button"
              onClick={() => setViewMode("kanban")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                viewMode === "kanban" ? "bg-emerald-500 text-black" : "text-white/60 hover:text-white"
              }`}
            >
              <LayoutGrid className="size-3.5" />
              <span>Kanban</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                viewMode === "list" ? "bg-emerald-500 text-black" : "text-white/60 hover:text-white"
              }`}
            >
              <List className="size-3.5" />
              <span>Lista</span>
            </button>
          </div>

          <button
            type="button"
            onClick={openNewOrderModal}
            className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-black flex items-center justify-center gap-2 shrink-0 cursor-pointer shadow-lg shadow-emerald-500/20 transition-all"
          >
            <Plus className="size-4 stroke-[3]" />
            <span>Nova Encomenda</span>
          </button>
        </div>
      </div>

      {/* Filtro rápido na visão Lista */}
      {viewMode === "list" && (
        <div className="grid grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={() => setStatusFilter("all")}
            className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
              statusFilter === "all"
                ? "bg-white/10 border-white/30 text-white"
                : "bg-[#0e0e10] border-white/10 text-white/60 hover:border-white/20"
            }`}
          >
            <div className="text-[10px] font-bold uppercase tracking-wider">Todos Ativos</div>
            <div className="text-2xl font-black font-mono mt-1 text-white">{countsByStatus.all || 0}</div>
          </button>

          {KANBAN_COLUMNS.map((st) => {
            const meta = WHOLESALE_ORDER_STATUS_META[st];
            const active = statusFilter === st;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(active ? "all" : st)}
                className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                  active
                    ? "bg-emerald-500/15 border-emerald-500/40 text-white"
                    : "bg-[#0e0e10] border-white/10 text-white/60 hover:border-white/20"
                }`}
              >
                <div className="text-[10px] font-bold uppercase tracking-wider truncate">{meta.shortLabel}</div>
                <div className="text-2xl font-black font-mono mt-1 text-white">{countsByStatus[st] || 0}</div>
              </button>
            );
          })}
        </div>
      )}

      {/* VISÃO KANBAN (2 COLUNAS: PROGRAMADOS / EM ANDAMENTO ➔ CONCLUÍDOS) */}
      {viewMode === "kanban" ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          {KANBAN_COLUMNS.map((colStatus) => {
            const colMeta = WHOLESALE_ORDER_STATUS_META[colStatus];
            const colOrders = normalizedOrders.filter((o) => o.status === colStatus);
            const isDoneCol = colStatus === "concluido";

            return (
              <div
                key={colStatus}
                className="bg-[#0e0e10] border border-white/10 rounded-2xl p-4 flex flex-col gap-3.5 min-h-[340px]"
              >
                {/* Cabeçalho da Coluna */}
                <div className="flex items-center justify-between border-b border-white/10 pb-3 px-1">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`size-2.5 rounded-full shrink-0 ${
                        isDoneCol ? "bg-emerald-400" : "bg-amber-400"
                      }`}
                    />
                    <div>
                      <h3 className="text-xs font-extrabold text-white uppercase tracking-wider truncate">
                        {colMeta.shortLabel}
                      </h3>
                      <p className="text-[10px] text-white/45">
                        {isDoneCol
                          ? "Pedidos já entregues ao revendedor"
                          : "Encomendas registradas e programadas para entrega"}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-mono font-black ${
                      isDoneCol
                        ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                        : "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                    }`}
                  >
                    {colOrders.length}
                  </span>
                </div>

                {/* Cards da Coluna */}
                {colOrders.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-center py-12 px-4 text-xs text-white/35 border border-dashed border-white/10 rounded-xl gap-2">
                    <ShoppingBag className="size-7 text-white/15" />
                    <span>
                      {isDoneCol
                        ? "Nenhum pedido concluído ainda."
                        : "Nenhuma encomenda programada. Clique em Nova Encomenda para registrar."}
                    </span>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {colOrders.map((order) => {
                      const deadline = getWholesaleDeadlineStatus(order.delivery_deadline_at, order.status);
                      const normPhone = normalizeWholesalePhone(order.client_whatsapp);
                      const totalPaid = roundMoney(order.subtotal_revenue + order.shipping_charged);
                      const waMsg = encodeURIComponent(
                        isDoneCol
                          ? `Salve, ${order.client_name.split(" ")[0]}! Sua encomenda de atacado (${order.total_qty} peças) foi concluída e entregue. Tamo junto!`
                          : `Salve, ${order.client_name.split(" ")[0]}! Sua encomenda de atacado (${order.total_qty} peças) está programada com prazo máximo até ${formatSPDateBR(
                              order.delivery_deadline_at
                            )}.`
                      );

                      const deadlineClass =
                        deadline.severity === "overdue"
                          ? "bg-rose-500/20 text-rose-300 border-rose-500/40 animate-pulse"
                          : deadline.severity === "today"
                          ? "bg-amber-500/25 text-amber-200 border-amber-400/50 animate-pulse"
                          : deadline.severity === "warning"
                          ? "bg-amber-500/15 text-amber-300 border-amber-500/35"
                          : deadline.severity === "delivered"
                          ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                          : "bg-white/5 text-white/75 border-white/15";

                      return (
                        <div
                          key={order.id}
                          className="rounded-2xl bg-[#141418] border border-white/10 hover:border-white/25 p-4 space-y-3 transition-all shadow-lg"
                        >
                          {/* Cabeçalho do Card: Cliente + Prazo Máximo */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-extrabold text-white">{order.client_name}</span>
                                {order.client_business_city && (
                                  <span className="inline-flex items-center gap-1 text-[10px] text-white/60 bg-white/5 px-2 py-0.5 rounded-full border border-white/10">
                                    <Building2 className="size-2.5" />
                                    {order.client_business_city}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2.5 text-[11px] text-white/55 flex-wrap">
                                <span className="inline-flex items-center gap-1 font-mono">
                                  <Phone className="size-3 text-emerald-400/80" />
                                  {formatWholesalePhoneDisplay(order.client_whatsapp)}
                                </span>
                                {order.assorted_flavors && (
                                  <span className="inline-flex items-center gap-1 text-[10px] text-purple-300 font-semibold">
                                    <Sparkles className="size-2.5" />
                                    Sortidos
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="text-right shrink-0 space-y-1">
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black border ${deadlineClass}`}
                              >
                                <Clock className="size-3" />
                                {deadline.label}
                              </span>
                              <div className="text-[10px] text-white/45 font-mono">
                                Prazo máx: <strong className="text-white/80">{formatSPDateBR(order.delivery_deadline_at)}</strong>
                              </div>
                            </div>
                          </div>

                          {/* Endereço de Entrega */}
                          {order.client_address && (
                            <div className="flex items-start gap-1.5 text-[11px] text-white/75 bg-white/[0.03] border border-white/10 rounded-xl px-2.5 py-2">
                              <MapPin className="size-3.5 text-emerald-400 shrink-0 mt-0.5" />
                              <span className="leading-snug">{order.client_address}</span>
                            </div>
                          )}

                          {/* Lista de Compra do Cliente */}
                          <div className="space-y-1.5 bg-black/45 rounded-xl p-2.5 border border-white/5 text-[11px]">
                            <div className="flex items-center justify-between text-[9px] uppercase tracking-wider text-white/40 font-bold pb-1 border-b border-white/5">
                              <span>Lista de Compra ({order.total_qty} peças)</span>
                              <span>Custo Estoque / Venda</span>
                            </div>
                            {order.items.map((it, idx) => (
                              <div key={`${order.id}-k-${idx}`} className="flex items-center justify-between gap-2">
                                <span className="text-white/90 truncate">
                                  <strong className="text-emerald-400 font-mono">{it.qty}x</strong> {it.model_name}
                                </span>
                                <span className="font-mono text-[10px] text-white/55 shrink-0">
                                  <span className="text-sky-300/80">{formatBRLWholesale(it.unit_cost)}</span>
                                  {" / "}
                                  <strong className="text-white">{formatBRLWholesale(it.unit_price)}</strong>
                                </span>
                              </div>
                            ))}
                          </div>

                          {order.notes && (
                            <div className="text-[11px] text-white/55 italic px-1">
                              Obs: {order.notes}
                            </div>
                          )}

                          {/* Resumo Financeiro Automático: Pago • Custo • Lucro */}
                          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/10 text-[11px]">
                            <div className="bg-black/30 rounded-lg p-2 border border-white/5">
                              <span className="text-white/40 text-[9px] uppercase block font-bold">Valor Pago</span>
                              <strong className="font-mono text-white text-xs">
                                {formatBRLWholesale(totalPaid)}
                              </strong>
                            </div>
                            <div className="bg-black/30 rounded-lg p-2 border border-white/5">
                              <span className="text-sky-300/70 text-[9px] uppercase block font-bold">Custo Merc.</span>
                              <strong className="font-mono text-sky-300 text-xs">
                                {formatBRLWholesale(order.supplier_cost_total)}
                              </strong>
                            </div>
                            <div className="bg-emerald-500/10 rounded-lg p-2 border border-emerald-500/25">
                              <span className="text-emerald-400/80 text-[9px] uppercase block font-bold">Lucro Líq.</span>
                              <strong className="font-mono text-emerald-400 text-xs">
                                {formatBRLWholesale(order.net_profit)}
                              </strong>
                            </div>
                          </div>

                          {/* Ações do Card */}
                          <div className="flex items-center justify-between gap-2 pt-1">
                            <div className="flex items-center gap-1.5">
                              {normPhone && (
                                <a
                                  href={`https://wa.me/${normPhone}?text=${waMsg}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-2 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/25"
                                  title="Enviar atualização no WhatsApp"
                                >
                                  <Phone className="size-3.5" />
                                </a>
                              )}
                              {!isDoneCol && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const currentIso = toSPDateISO(new Date(order.delivery_deadline_at));
                                    const raw = window.prompt(
                                      `Alterar prazo máximo de entrega para ${order.client_name} (formato AAAA-MM-DD):`,
                                      currentIso
                                    );
                                    if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) return;
                                    void onUpdateOrder(order.id, {
                                      delivery_deadline_at: `${raw.trim()}T12:00:00-03:00`,
                                    });
                                  }}
                                  className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-white/60 hover:text-white border border-white/10 cursor-pointer"
                                  title="Alterar prazo máximo de entrega"
                                >
                                  <Calendar className="size-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  const raw = window.prompt(
                                    `Custo real de retirada/entrega para ${order.client_name} (atual: R$ ${order.pickup_real_cost.toFixed(2)}):`,
                                    String(order.pickup_real_cost || 0)
                                  );
                                  if (raw === null) return;
                                  const val = parseFloat(raw.replace(",", "."));
                                  if (!isNaN(val) && val >= 0) {
                                    void onUpdateOrder(order.id, { pickup_real_cost: val });
                                  }
                                }}
                                className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-white/60 hover:text-white border border-white/10 cursor-pointer"
                                title="Ajustar custo real de retirada/envio"
                              >
                                <Truck className="size-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (window.confirm(`Excluir encomenda de ${order.client_name}?`)) {
                                    void onDeleteOrder(order.id);
                                  }
                                }}
                                className="p-2 rounded-lg text-white/35 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                                title="Excluir encomenda"
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            </div>

                            {!isDoneCol ? (
                              <button
                                type="button"
                                onClick={() => void onUpdateOrder(order.id, { status: "concluido" })}
                                className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-black flex items-center gap-1.5 cursor-pointer shadow-lg shadow-emerald-500/15 transition-all"
                              >
                                <CheckCircle2 className="size-3.5 stroke-[2.5]" />
                                <span>Concluir Entrega</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void onUpdateOrder(order.id, { status: "em_andamento" })}
                                className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-white/65 hover:text-white text-[11px] font-bold border border-white/10 flex items-center gap-1.5 cursor-pointer transition-all"
                              >
                                <RotateCcw className="size-3" />
                                <span>Reabrir</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="rounded-2xl bg-[#0e0e10] border border-white/10 p-12 text-center space-y-3">
          <ShoppingBag className="size-10 text-white/20 mx-auto" />
          <p className="text-sm font-bold text-white">Nenhuma encomenda de atacado neste filtro.</p>
          <p className="text-xs text-white/45 max-w-md mx-auto">
            Clique em <strong>Nova Encomenda</strong> para registrar os dados do cliente, endereço, lista de compra e prazo máximo de entrega.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredOrders.map((order) => {
            const statusMeta = WHOLESALE_ORDER_STATUS_META[order.status];
            const isDone = order.status === "concluido";
            const deadline = getWholesaleDeadlineStatus(order.delivery_deadline_at, order.status);
            const normPhone = normalizeWholesalePhone(order.client_whatsapp);
            const waStatusMsg = encodeURIComponent(
              `Salve, ${order.client_name.split(" ")[0]}! Atualização da sua encomenda de atacado (${order.total_qty} peças): status "${statusMeta.label}".`
            );

            const deadlineBadgeClass =
              deadline.severity === "overdue"
                ? "bg-red-500/20 text-red-300 border-red-500/40 animate-pulse"
                : deadline.severity === "today"
                ? "bg-amber-500/25 text-amber-200 border-amber-400/50 animate-pulse"
                : deadline.severity === "warning"
                ? "bg-amber-500/15 text-amber-300 border-amber-500/35"
                : deadline.severity === "delivered"
                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                : "bg-white/5 text-white/75 border-white/15";

            return (
              <div
                key={order.id}
                className="rounded-2xl bg-[#0c0c0e] border border-white/10 hover:border-white/20 transition-all p-4 sm:p-5 space-y-4"
              >
                {/* Topo do Card */}
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm sm:text-base font-extrabold text-white">{order.client_name}</h3>
                      {order.client_business_city && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-white/60 bg-white/5 px-2 py-0.5 rounded-full border border-white/10">
                          <Building2 className="size-3" />
                          {order.client_business_city}
                        </span>
                      )}
                      {order.assorted_flavors && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-purple-300 bg-purple-500/15 px-2 py-0.5 rounded-full border border-purple-500/30">
                          <Sparkles className="size-3" />
                          Sabores Sortidos
                        </span>
                      )}
                      {order.pix_confirmed && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-emerald-300 bg-emerald-500/15 px-2 py-0.5 rounded-full border border-emerald-500/30">
                          <CheckCircle2 className="size-3" />
                          Pix ({formatSPDateBR(order.pix_confirmed_at)})
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-xs text-white/55 flex-wrap">
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Phone className="size-3 text-emerald-400" />
                        {formatWholesalePhoneDisplay(order.client_whatsapp)}
                      </span>
                      {order.client_address && (
                        <>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1 text-white/75">
                            <MapPin className="size-3 text-emerald-400" />
                            {order.client_address}
                          </span>
                        </>
                      )}
                      <span>•</span>
                      <span>
                        Prazo máximo: <strong className="text-white/90">{formatSPDateBR(order.delivery_deadline_at)}</strong>
                      </span>
                    </div>
                  </div>

                  {/* Badges de Status + Prazo */}
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-extrabold border ${deadlineBadgeClass}`}>
                      <Clock className="size-3.5" />
                      {deadline.label}
                    </span>
                    <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-extrabold border ${statusMeta.badgeClass}`}>
                      {statusMeta.label}
                    </span>
                  </div>
                </div>

                {/* Lista de Compra da Encomenda */}
                <div className="rounded-xl bg-black/40 border border-white/5 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="text-[10px] uppercase text-white/40 border-b border-white/5">
                      <tr>
                        <th className="px-3 py-2">Modelo</th>
                        <th className="px-3 py-2 text-center">Qtd</th>
                        <th className="px-3 py-2 text-right">Custo Estoque Un.</th>
                        <th className="px-3 py-2 text-right">Venda Un.</th>
                        <th className="px-3 py-2 text-right">Lucro Item</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {order.items.map((it, idx) => {
                        const unitProfit = roundMoney(it.unit_price - it.unit_cost);
                        const itemProfit = roundMoney(unitProfit * it.qty);
                        return (
                          <tr key={`${order.id}-${idx}`}>
                            <td className="px-3 py-2 font-bold text-white">{it.model_name}</td>
                            <td className="px-3 py-2 text-center font-mono font-bold text-white">{it.qty} un</td>
                            <td className="px-3 py-2 text-right font-mono text-sky-300/80">{formatBRLWholesale(it.unit_cost)}</td>
                            <td className="px-3 py-2 text-right font-mono text-white">
                              {formatBRLWholesale(it.unit_price)}
                              <span className="ml-1 text-[9px] text-white/40">({it.applied_tier})</span>
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-bold text-emerald-400">
                              +{formatBRLWholesale(itemProfit)}{" "}
                              <span className="text-[10px] text-emerald-300/60">({formatBRLWholesale(unitProfit)}/un)</span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Resumo Financeiro + Ações */}
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1 border-t border-white/5">
                  <div className="flex flex-wrap items-center gap-3 sm:gap-5 text-xs">
                    <div>
                      <span className="text-white/45 block text-[10px] uppercase">Peças</span>
                      <strong className="text-white font-mono">{order.total_qty} un</strong>
                    </div>
                    <div>
                      <span className="text-white/45 block text-[10px] uppercase">Valor Pago (c/ Frete)</span>
                      <strong className="text-white font-mono">
                        {formatBRLWholesale(order.subtotal_revenue + order.shipping_charged)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-white/45 block text-[10px] uppercase">Custo Mercadoria</span>
                      <strong className="text-sky-300 font-mono">{formatBRLWholesale(order.supplier_cost_total)}</strong>
                    </div>
                    <div>
                      <span className="text-white/45 block text-[10px] uppercase">Frete / Retirada</span>
                      <strong className="text-white/80 font-mono">
                        +{formatBRLWholesale(order.shipping_charged)} / -{formatBRLWholesale(order.pickup_real_cost)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-emerald-400/80 block text-[10px] uppercase font-bold">Lucro Líquido</span>
                      <strong className="text-emerald-400 font-mono text-sm">
                        {formatBRLWholesale(order.net_profit)}
                      </strong>
                    </div>
                  </div>

                  {/* Ações */}
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        const raw = window.prompt(
                          `Custo real de retirada/entrega para ${order.client_name} (atual: R$ ${order.pickup_real_cost.toFixed(2)}):`,
                          String(order.pickup_real_cost || 0)
                        );
                        if (raw === null) return;
                        const val = parseFloat(raw.replace(",", "."));
                        if (!isNaN(val) && val >= 0) {
                          void onUpdateOrder(order.id, { pickup_real_cost: val });
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-white/75 text-[11px] font-semibold border border-white/10 flex items-center gap-1 cursor-pointer"
                    >
                      <Truck className="size-3.5" />
                      <span>Custo Retirada</span>
                    </button>

                    {normPhone && (
                      <a
                        href={`https://wa.me/${normPhone}?text=${waStatusMsg}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 text-[11px] font-bold border border-emerald-500/30 flex items-center gap-1"
                      >
                        <Phone className="size-3.5" />
                        <span>WhatsApp</span>
                      </a>
                    )}

                    {!isDone ? (
                      <button
                        type="button"
                        onClick={() => void onUpdateOrder(order.id, { status: "concluido" })}
                        className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-[11px] font-black flex items-center gap-1.5 cursor-pointer transition-all"
                      >
                        <CheckCircle2 className="size-3.5 stroke-[2.5]" />
                        <span>Concluir Entrega</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void onUpdateOrder(order.id, { status: "em_andamento" })}
                        className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-white/70 text-[11px] font-bold border border-white/10 flex items-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="size-3.5" />
                        <span>Reabrir</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`Excluir a encomenda de ${order.client_name}?`)) {
                          void onDeleteOrder(order.id);
                        }
                      }}
                      className="p-1.5 rounded-xl text-white/40 hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                      title="Excluir encomenda"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Minimalista de Nova Encomenda */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-[#0c0c0f] border border-white/10 rounded-2xl w-full max-w-lg max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Header Limpo */}
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="size-8 rounded-lg bg-emerald-500/15 border border-emerald-500/25 text-emerald-400 grid place-items-center">
                  <Package className="size-4" />
                </div>
                <h3 className="text-sm sm:text-base font-bold text-white tracking-tight">
                  Nova Encomenda
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="size-8 rounded-lg text-white/50 hover:text-white hover:bg-white/5 grid place-items-center cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            <form
              onSubmit={handleSubmitOrder}
              autoComplete="off"
              className="p-5 space-y-4 overflow-y-auto custom-scrollbar flex-1 text-xs"
            >
              {/* Cliente */}
              <div className="space-y-2.5">
                {clients.length > 0 && (
                  <div className="flex justify-end">
                    <select
                      value={selectedClientId}
                      onChange={(e) => handleSelectExistingClient(e.target.value)}
                      className="bg-[#141418] border border-white/10 rounded-lg px-2.5 py-1 text-[11px] text-white/80 focus:outline-none focus:border-emerald-500"
                    >
                      <option value="">Cliente cadastrado...</option>
                      {clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase text-white/50">Cliente *</label>
                    <input
                      type="text"
                      required
                      autoComplete="off"
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value)}
                      placeholder="Nome do cliente"
                      className="w-full bg-[#141418] border border-white/10 rounded-xl px-3 py-2 text-white placeholder:text-white/25 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase text-white/50">WhatsApp *</label>
                    <input
                      type="text"
                      required
                      autoComplete="off"
                      value={clientWhatsapp}
                      onChange={(e) => setClientWhatsapp(e.target.value)}
                      placeholder="11999998888"
                      className="w-full bg-[#141418] border border-white/10 rounded-xl px-3 py-2 text-white font-mono placeholder:text-white/25 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase text-white/50">Endereço de Entrega *</label>
                  <input
                    type="text"
                    required
                    autoComplete="off"
                    value={clientAddress}
                    onChange={(e) => setClientAddress(e.target.value)}
                    placeholder="Rua, número, bairro e cidade"
                    className="w-full bg-[#141418] border border-white/10 rounded-xl px-3 py-2 text-white placeholder:text-white/25 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {/* Botão que abre a bolha do Planejador de Compra */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold uppercase text-white/50 block">Lista de Compra *</label>
                <button
                  type="button"
                  onClick={() => setPlannerOpen(true)}
                  className={`w-full rounded-xl border p-3.5 text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                    draftItems.length > 0
                      ? "bg-[#141418] border-emerald-500/35 hover:border-emerald-400/60"
                      : "bg-[#141418] border-dashed border-white/20 hover:border-emerald-500/50"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="size-9 rounded-lg bg-emerald-500/15 border border-emerald-500/25 text-emerald-400 grid place-items-center shrink-0">
                      <Boxes className="size-4" />
                    </div>
                    <div className="min-w-0">
                      {draftItems.length === 0 ? (
                        <>
                          <div className="text-xs font-bold text-white">Planejar Lista de Compra</div>
                          <div className="text-[11px] text-white/45">
                            Abrir planejador de modelos e quantidades (mín. {WHOLESALE_MIN_ORDER_QTY} un)
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="text-xs font-bold text-white flex items-center gap-2">
                            <span>
                              {draftItems.length} {draftItems.length === 1 ? "modelo" : "modelos"} ·{" "}
                              <strong className={totalDraftQty >= WHOLESALE_MIN_ORDER_QTY ? "text-emerald-400" : "text-amber-400"}>
                                {totalDraftQty} un
                              </strong>
                            </span>
                            <span className="text-[10px] font-normal text-white/45">
                              ({totalDraftQty >= WHOLESALE_TIER_30_QTY ? "30+" : "10-29"})
                            </span>
                          </div>
                          <div className="text-[11px] text-white/55 truncate mt-0.5">
                            {resolvedOrderItems.map((it) => `${it.qty}x ${it.model_name}`).join(" · ")}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 text-[11px] font-bold shrink-0">
                    <span>{draftItems.length > 0 ? "Editar" : "Abrir"}</span>
                    <ChevronRight className="size-3.5" />
                  </span>
                </button>
              </div>

              {/* Datas & Taxa de Entrega (1 linha limpa) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase text-white/50">Data Pagamento *</label>
                  <input
                    type="date"
                    required
                    value={pixDate}
                    onChange={(e) => handlePixDateChange(e.target.value)}
                    className="w-full bg-[#141418] border border-white/10 rounded-xl px-2.5 py-2 text-white [color-scheme:dark] focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase text-amber-300/90">Prazo Máx. Entrega *</label>
                  <input
                    type="date"
                    required
                    value={deliveryDeadlineDate}
                    onChange={(e) => {
                      setDeliveryDeadlineDate(e.target.value);
                      setDeadlineManuallyEdited(true);
                    }}
                    className="w-full bg-[#141418] border border-amber-500/35 rounded-xl px-2.5 py-2 text-white [color-scheme:dark] focus:outline-none focus:border-amber-400"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase text-white/50">Taxa Entrega (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={shippingCharged}
                    onChange={(e) => setShippingCharged(e.target.value)}
                    className="w-full bg-[#141418] border border-white/10 rounded-xl px-3 py-2 text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {/* Observação opcional recolhida por padrão */}
              {!showNotesField ? (
                <button
                  type="button"
                  onClick={() => setShowNotesField(true)}
                  className="text-[11px] text-white/40 hover:text-white/75 transition-colors cursor-pointer"
                >
                  + Adicionar observação (opcional)
                </button>
              ) : (
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase text-white/50">Observação</label>
                  <input
                    type="text"
                    autoComplete="off"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ex: Entregar à tarde..."
                    className="w-full bg-[#141418] border border-white/10 rounded-xl px-3 py-2 text-white placeholder:text-white/25 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              )}

              {/* Resumo Minimalista (3 números) */}
              <div className="rounded-xl bg-black/50 border border-white/10 p-3.5 grid grid-cols-3 gap-2">
                <div>
                  <span className="text-[9px] uppercase font-bold text-white/45 block">Total Cliente</span>
                  <strong className="text-sm font-mono text-white">
                    {formatBRLWholesale(draftTotals.subtotalRevenue + draftTotals.shippingCharged)}
                  </strong>
                </div>
                <div>
                  <span className="text-[9px] uppercase font-bold text-sky-300/75 block">Custo Estoque</span>
                  <strong className="text-sm font-mono text-sky-300">
                    {formatBRLWholesale(draftTotals.supplierCostTotal)}
                  </strong>
                </div>
                <div className="text-right">
                  <span className="text-[9px] uppercase font-bold text-emerald-400 block">Lucro Líquido</span>
                  <strong className={`text-sm font-mono ${draftTotals.netProfit >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                    {formatBRLWholesale(draftTotals.netProfit)}
                  </strong>
                </div>
              </div>

              {/* Rodapé */}
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-white/70 font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting || draftTotals.totalQty < WHOLESALE_MIN_ORDER_QTY || draftTotals.hasUnderMarginItem}
                  className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-black cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                >
                  {submitting ? "Programando..." : "Programar Encomenda"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Segunda Bolha: Planejador de Compra do Cliente (estilo Planejador de Recompra) */}
      <WholesalePurchasePlannerModal
        isOpen={plannerOpen}
        onClose={() => setPlannerOpen(false)}
        retailRefs={retailRefs}
        items={draftItems}
        onChangeItems={setDraftItems}
      />
    </div>
  );
}
