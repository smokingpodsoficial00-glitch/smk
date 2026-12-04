import { useMemo, useState } from "react";
import {
  X,
  Boxes,
  Plus,
  Minus,
  Trash2,
  Check,
  AlertTriangle,
  Package,
  Search,
  Copy,
  Zap,
} from "lucide-react";
import {
  WHOLESALE_MIN_ORDER_QTY,
  WHOLESALE_MIN_PROFIT_30_PLUS,
  WHOLESALE_TIER_30_QTY,
  calculateWholesaleOrderTotals,
  formatBRLWholesale,
  resolveOrderItemUnitPrice,
  roundMoney,
  type RetailPriceReference,
  type WholesaleOrderItem,
} from "@/lib/wholesale";

export interface PlannerDraftItem {
  key: string;
  modelName: string;
  modelKey: string;
  qty: number;
  unitCost: number;
  unitPrice: number;
  manualPriceOverride: boolean;
  costFromStock: boolean;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  retailRefs: RetailPriceReference[];
  items: PlannerDraftItem[];
  onChangeItems: (next: PlannerDraftItem[]) => void;
}

const MARKUP_PRESETS = [5, 10, 15, 20];

export function WholesalePurchasePlannerModal({
  isOpen,
  onClose,
  retailRefs,
  items,
  onChangeItems,
}: Props) {
  const [showAddForm, setShowAddForm] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [showDropdown, setShowDropdown] = useState(false);
  const [selectedRef, setSelectedRef] = useState<RetailPriceReference | null>(null);
  const [newQty, setNewQty] = useState("10");
  const [newCost, setNewCost] = useState("");
  const [newPrice, setNewPrice] = useState("");
  const [copied, setCopied] = useState(false);

  // Margem rápida padrão sobre o custo (+R$ 10 por padrão, totalmente editável)
  const [activeMarkup, setActiveMarkup] = useState<number>(10);
  const [customMarkupInput, setCustomMarkupInput] = useState<string>("10");

  const totalQty = useMemo(
    () => items.reduce((sum, it) => sum + Math.max(0, Math.floor(Number(it.qty) || 0)), 0),
    [items]
  );

  const resolvedItems: WholesaleOrderItem[] = useMemo(() => {
    const activeTier: "10-29" | "30+" = totalQty >= WHOLESALE_TIER_30_QTY ? "30+" : "10-29";
    return items.map((d) => {
      const matchedRef = retailRefs.find(
        (r) =>
          r.model_key === d.modelKey ||
          r.display_name.toLowerCase() === d.modelName.trim().toLowerCase()
      );
      let unitPrice = d.unitPrice;
      let appliedTier: "10-29" | "30+" | "manual" = d.manualPriceOverride ? "manual" : activeTier;
      if (matchedRef && !d.manualPriceOverride) {
        const res = resolveOrderItemUnitPrice(matchedRef, totalQty);
        unitPrice = res.unitPrice;
        appliedTier = res.tier;
      }
      return {
        model_key: d.modelKey || matchedRef?.model_key || d.modelName.trim().toLowerCase(),
        model_name: d.modelName.trim() || matchedRef?.display_name || "",
        supplier_name: "Lotus Pod",
        qty: Math.max(0, Math.floor(Number(d.qty) || 0)),
        unit_cost: roundMoney(d.unitCost),
        unit_price: roundMoney(unitPrice),
        applied_tier: appliedTier,
      };
    });
  }, [items, retailRefs, totalQty]);

  const totals = useMemo(
    () =>
      calculateWholesaleOrderTotals({
        items: resolvedItems,
        shippingCharged: 0,
        pickupRealCost: 0,
      }),
    [resolvedItems]
  );

  const filteredSuggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return retailRefs;
    return retailRefs.filter(
      (r) =>
        r.display_name.toLowerCase().includes(q) ||
        r.brand.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q)
    );
  }, [retailRefs, searchQuery]);

  if (!isOpen) return null;

  // Aplica +R$ X sobre o custo em TODOS os itens da lista + formulário atual
  const applyMarkupToAll = (markupValue: number) => {
    const cleanMarkup = roundMoney(Math.max(0, markupValue));
    setActiveMarkup(cleanMarkup);
    setCustomMarkupInput(String(cleanMarkup));

    if (items.length > 0) {
      onChangeItems(
        items.map((it) => ({
          ...it,
          unitPrice: it.unitCost > 0 ? roundMoney(it.unitCost + cleanMarkup) : it.unitPrice,
          manualPriceOverride: true,
        }))
      );
    }

    const parsedCost = parseFloat(newCost.replace(",", "."));
    if (!isNaN(parsedCost) && parsedCost > 0) {
      setNewPrice(String(roundMoney(parsedCost + cleanMarkup)));
    }
  };

  const handleSelectStockModel = (ref: RetailPriceReference) => {
    setSelectedRef(ref);
    setSearchQuery(ref.display_name);
    const cost = ref.cost_price > 0 ? ref.cost_price : 0;
    setNewCost(cost > 0 ? String(cost) : "");
    const suggestedSell =
      cost > 0
        ? roundMoney(cost + activeMarkup)
        : resolveOrderItemUnitPrice(ref, totalQty + (parseInt(newQty) || 10)).unitPrice;
    setNewPrice(String(suggestedSell));
    setShowDropdown(false);
  };

  const handleNewCostChange = (val: string) => {
    setNewCost(val);
    const parsed = parseFloat(val.replace(",", "."));
    if (!isNaN(parsed) && parsed > 0) {
      setNewPrice(String(roundMoney(parsed + activeMarkup)));
    }
  };

  const handleAddItem = () => {
    const name = searchQuery.trim();
    if (!name) return;

    const qty = Math.max(1, parseInt(newQty) || 1);
    const matchedRef =
      selectedRef ||
      retailRefs.find((r) => r.display_name.toLowerCase() === name.toLowerCase()) ||
      null;

    const costVal = parseFloat(newCost.replace(",", ".")) || matchedRef?.cost_price || 0;
    const priceVal =
      parseFloat(newPrice.replace(",", ".")) ||
      (costVal > 0
        ? roundMoney(costVal + activeMarkup)
        : matchedRef
        ? resolveOrderItemUnitPrice(matchedRef, totalQty + qty).unitPrice
        : 0);

    const existingIdx = items.findIndex(
      (it) =>
        (matchedRef && it.modelKey === matchedRef.model_key) ||
        it.modelName.toLowerCase() === name.toLowerCase()
    );

    if (existingIdx >= 0) {
      const updated = items.map((it, idx) =>
        idx === existingIdx
          ? {
              ...it,
              qty: it.qty + qty,
              unitCost: roundMoney(costVal || it.unitCost),
              unitPrice: roundMoney(priceVal || it.unitPrice),
              manualPriceOverride: true,
            }
          : it
      );
      onChangeItems(updated);
    } else {
      const nextItem: PlannerDraftItem = {
        key: `plan-${Date.now()}-${items.length}`,
        modelName: matchedRef ? matchedRef.display_name : name,
        modelKey: matchedRef ? matchedRef.model_key : name.toLowerCase(),
        qty,
        unitCost: roundMoney(costVal),
        unitPrice: roundMoney(priceVal),
        manualPriceOverride: true,
        costFromStock: Boolean(matchedRef && matchedRef.cost_price > 0),
      };
      onChangeItems([...items, nextItem]);
    }

    setSearchQuery("");
    setSelectedRef(null);
    setNewQty("10");
    setNewCost("");
    setNewPrice("");
    setShowDropdown(false);
  };

  const handleUpdateQty = (key: string, delta: number) => {
    onChangeItems(
      items.map((it) => (it.key === key ? { ...it, qty: Math.max(1, it.qty + delta) } : it))
    );
  };

  const handleUpdateField = (key: string, patch: Partial<PlannerDraftItem>) => {
    onChangeItems(items.map((it) => (it.key === key ? { ...it, ...patch } : it)));
  };

  const handleRemove = (key: string) => {
    onChangeItems(items.filter((it) => it.key !== key));
  };

  const handleCopyList = () => {
    if (resolvedItems.length === 0) return;
    const lines = resolvedItems.map(
      (it) => `• ${it.qty}x ${it.model_name} — ${formatBRLWholesale(it.unit_price)}/un`
    );
    const text = `*LISTA ATACADO (${totalQty} peças)*\n${lines.join("\n")}\n\nTotal mercadoria: ${formatBRLWholesale(
      totals.subtotalRevenue
    )}`;
    try {
      navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-150">
      <div className="bg-[#09090b] border border-white/15 rounded-t-2xl sm:rounded-2xl w-full max-w-5xl h-[94vh] sm:h-[86vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header Minimalista (estilo Planejador de Recompra) */}
        <div className="px-5 py-3.5 border-b border-white/10 bg-[#121214] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="size-9 rounded-lg bg-emerald-500/15 border border-emerald-500/25 flex items-center justify-center shrink-0">
              <Boxes className="size-4 text-emerald-400" />
            </div>
            <div className="flex items-center gap-2.5 min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-white tracking-tight truncate">
                Planejador de Compra
              </h3>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[10px] font-bold uppercase tracking-wider shrink-0">
                {totalQty} un
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="size-8 rounded-lg bg-white/5 hover:bg-white/10 text-white/60 hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Barra de Topo Fixa: Resumo + Margem Rápida (+R$ 5, +10, +15, +20 ou editável) + Botão Adicionar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between border-b border-white/10 px-5 py-2.5 bg-[#0d0d0f] gap-2.5 shrink-0">
          <div className="flex items-center gap-2 text-xs text-zinc-300 font-medium min-w-0">
            <span className="text-white font-bold">{items.length} mod.</span>
            <span className="text-white/30">·</span>
            <span className={totalQty >= WHOLESALE_MIN_ORDER_QTY ? "text-emerald-400 font-bold" : "text-amber-400 font-bold"}>
              {totalQty} un.
            </span>
            <span className="text-white/30">·</span>
            <span className="truncate">
              Custo: <strong className="text-sky-300">{formatBRLWholesale(totals.supplierCostTotal)}</strong>
            </span>
          </div>

          {/* Controle Rápido de Margem em 1 Clique sobre o Custo */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] font-bold uppercase text-white/45 flex items-center gap-1 mr-0.5">
              <Zap className="size-3 text-emerald-400" />
              <span>Sobre custo:</span>
            </span>

            {MARKUP_PRESETS.map((val) => {
              const active = activeMarkup === val;
              return (
                <button
                  key={val}
                  type="button"
                  onClick={() => applyMarkupToAll(val)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold font-mono transition-all cursor-pointer border ${
                    active
                      ? "bg-emerald-500 text-black border-emerald-400 shadow-sm shadow-emerald-500/20"
                      : "bg-white/5 hover:bg-white/10 text-white/75 hover:text-white border-white/10"
                  }`}
                  title={`Aplicar +R$ ${val},00 sobre o custo em todos os produtos`}
                >
                  +R$ {val}
                </button>
              );
            })}

            {/* Input livre para editar quanto mais caro quer colocar */}
            <div className="flex items-center bg-black/60 border border-white/15 focus-within:border-emerald-400 rounded-lg overflow-hidden ml-0.5">
              <span className="pl-2 text-[10px] font-bold text-emerald-400">+R$</span>
              <input
                type="number"
                step="1"
                min={0}
                value={customMarkupInput}
                onChange={(e) => setCustomMarkupInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    const v = parseFloat(customMarkupInput.replace(",", "."));
                    if (!isNaN(v) && v >= 0) applyMarkupToAll(v);
                  }
                }}
                className="w-12 bg-transparent px-1.5 py-1 text-[11px] font-bold font-mono text-white text-center focus:outline-none"
                title="Digite o valor de acréscimo sobre o custo"
              />
              <button
                type="button"
                onClick={() => {
                  const v = parseFloat(customMarkupInput.replace(",", "."));
                  if (!isNaN(v) && v >= 0) applyMarkupToAll(v);
                }}
                className="px-2 py-1 bg-white/10 hover:bg-emerald-500 hover:text-black text-[10px] font-bold text-white/80 transition-colors cursor-pointer"
                title="Aplicar este acréscimo em todos os itens"
              >
                Aplicar
              </button>
            </div>

            <div className="flex items-center gap-1.5 ml-auto lg:ml-2">
              {items.length > 0 && (
                <button
                  type="button"
                  onClick={handleCopyList}
                  className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-white/70 hover:text-white border border-white/10 cursor-pointer transition-colors"
                  title="Copiar lista formatada"
                >
                  {copied ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowAddForm(!showAddForm)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold transition-all cursor-pointer active:scale-95"
              >
                <Plus className="size-3.5 text-black stroke-[2.5]" />
                <span>{showAddForm ? "Ocultar" : "Adicionar"}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Conteúdo Scrollável */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 custom-scrollbar">
          {/* Formulário Retrátil de Adição Rápida (estilo Planejador de Recompra) */}
          {showAddForm && (
            <div className="bg-[#141416] border border-emerald-500/30 rounded-xl p-4 space-y-3 shadow-xl">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                {/* Produto do Estoque com Dropdown Inteligente */}
                <div className="sm:col-span-6 space-y-1 relative">
                  <label className="text-[10px] font-semibold uppercase text-white/55 flex items-center justify-between">
                    <span>Modelo do Estoque</span>
                    {selectedRef && (
                      <span className="text-emerald-400 text-[9px] flex items-center gap-0.5">
                        <Check className="size-2.5" /> Custo do estoque (+R$ {activeMarkup})
                      </span>
                    )}
                  </label>
                  <div className="relative">
                    <Search className="size-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
                    <input
                      type="text"
                      autoComplete="off"
                      placeholder="Buscar no estoque ou digitar modelo..."
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setSelectedRef(null);
                        setShowDropdown(true);
                      }}
                      onFocus={() => setShowDropdown(true)}
                      onBlur={() => setTimeout(() => setShowDropdown(false), 200)}
                      className="w-full bg-black/60 border border-emerald-500/40 rounded-lg pl-9 pr-3 py-2 text-xs font-semibold text-white focus:outline-none focus:border-emerald-400"
                    />
                  </div>

                  {showDropdown && filteredSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1 bg-[#18181b] border border-emerald-500/40 rounded-xl shadow-2xl z-50 max-h-72 overflow-y-auto divide-y divide-white/5 custom-scrollbar">
                      <div className="px-3.5 py-2 bg-black/85 text-[10px] text-emerald-400 uppercase font-bold sticky top-0 flex items-center justify-between">
                        <span>Produtos do Estoque ({filteredSuggestions.length})</span>
                        <span>Venda (+R$ {activeMarkup}) / Custo</span>
                      </div>
                      {filteredSuggestions.map((ref) => {
                        const previewSell =
                          ref.cost_price > 0 ? roundMoney(ref.cost_price + activeMarkup) : ref.ref_price_10;
                        return (
                          <div
                            key={ref.model_key}
                            onMouseDown={() => handleSelectStockModel(ref)}
                            className="px-3.5 py-2.5 hover:bg-emerald-500/15 cursor-pointer transition-colors flex items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate">{ref.display_name}</div>
                              <div className="text-[10px] text-white/45">
                                Varejo catálogo: {formatBRLWholesale(ref.retail_price)}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="text-xs font-bold text-emerald-400 font-mono">
                                {formatBRLWholesale(previewSell)}
                              </div>
                              <div className="text-[10px] text-sky-300/80 font-mono">
                                Custo: {formatBRLWholesale(ref.cost_price)}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Quantidade */}
                <div className="sm:col-span-2 space-y-1">
                  <label className="text-[10px] font-semibold uppercase text-white/55">Qtd</label>
                  <input
                    type="number"
                    min={1}
                    value={newQty}
                    onChange={(e) => setNewQty(e.target.value)}
                    className="w-full bg-black/60 border border-white/10 rounded-lg px-2.5 py-2 text-xs font-bold text-white font-mono text-center focus:outline-none focus:border-emerald-400"
                  />
                </div>

                {/* Custo */}
                <div className="sm:col-span-2 space-y-1">
                  <label className="text-[10px] font-semibold uppercase text-sky-300/80">Custo</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    placeholder="0,00"
                    value={newCost}
                    onChange={(e) => handleNewCostChange(e.target.value)}
                    className="w-full bg-black/60 border border-white/10 rounded-lg px-2.5 py-2 text-xs font-semibold text-sky-300 font-mono focus:outline-none focus:border-emerald-400"
                  />
                </div>

                {/* Venda */}
                <div className="sm:col-span-2 space-y-1">
                  <label className="text-[10px] font-semibold uppercase text-white/55 flex justify-between">
                    <span>Venda</span>
                    <span className="text-emerald-400 font-mono">+R${activeMarkup}</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    placeholder="0,00"
                    value={newPrice}
                    onChange={(e) => setNewPrice(e.target.value)}
                    className="w-full bg-black/60 border border-white/10 rounded-lg px-2.5 py-2 text-xs font-semibold text-white font-mono focus:outline-none focus:border-emerald-400"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-white/5 gap-2">
                <div className="text-[11px] text-white/50">
                  {parseFloat(newPrice) > 0 && parseFloat(newCost) > 0 ? (
                    <span>
                      Lucro unitário:{" "}
                      <strong className="text-emerald-400 font-mono">
                        +{formatBRLWholesale(parseFloat(newPrice) - parseFloat(newCost))}/un
                      </strong>
                    </span>
                  ) : (
                    <span>Escolha um produto para puxar o custo do estoque e aplicar +R$ {activeMarkup}</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleAddItem}
                  disabled={!searchQuery.trim()}
                  className="px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold cursor-pointer disabled:opacity-40 transition-all"
                >
                  Inserir na Lista
                </button>
              </div>
            </div>
          )}

          {/* Lista Minimalista de Produtos */}
          <div className="space-y-2">
            {items.map((item, idx) => {
              const resolved = resolvedItems[idx];
              const unitProfit = roundMoney(resolved.unit_price - resolved.unit_cost);
              const isLowMargin = resolved.unit_cost > 0 && unitProfit < WHOLESALE_MIN_PROFIT_30_PLUS;

              return (
                <div
                  key={item.key}
                  className={`rounded-xl border p-3.5 space-y-2.5 transition-all ${
                    isLowMargin
                      ? "bg-rose-500/10 border-rose-500/40"
                      : "bg-[#121214] border-white/10 hover:border-white/20"
                  }`}
                >
                  {/* Linha 1: Modelo + Stepper [- Qtd +] + Excluir */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="text-xs sm:text-sm font-bold text-white uppercase tracking-wide truncate">
                        {resolved.model_name}
                      </span>
                      <span className="text-xs font-semibold text-emerald-400 whitespace-nowrap">
                        · {item.qty} {item.qty === 1 ? "un" : "un"}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="flex items-center bg-black/60 border border-white/10 rounded-lg p-0.5">
                        <button
                          type="button"
                          onClick={() => handleUpdateQty(item.key, -1)}
                          className="size-6 rounded bg-white/5 hover:bg-white/10 text-white grid place-items-center cursor-pointer"
                        >
                          <Minus className="size-3" />
                        </button>
                        <input
                          type="number"
                          min={1}
                          value={item.qty}
                          onChange={(e) =>
                            handleUpdateField(item.key, { qty: Math.max(1, parseInt(e.target.value) || 1) })
                          }
                          className="w-11 bg-transparent text-center text-xs font-bold text-emerald-400 font-mono focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleUpdateQty(item.key, 1)}
                          className="size-6 rounded bg-white/5 hover:bg-white/10 text-white grid place-items-center cursor-pointer"
                        >
                          <Plus className="size-3" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemove(item.key)}
                        className="size-7 rounded-lg text-white/40 hover:text-rose-400 hover:bg-rose-500/10 grid place-items-center cursor-pointer"
                        title="Remover item"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Linha 2: CUSTO / VENDA / LUCRO / TOTAL */}
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-2 border-t border-white/5 text-xs">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-semibold text-white/45 uppercase">Custo:</span>
                      <span className="text-[11px] text-white/40">R$</span>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        value={item.unitCost}
                        onChange={(e) => {
                          const c = parseFloat(e.target.value) || 0;
                          handleUpdateField(item.key, {
                            unitCost: c,
                            unitPrice: c > 0 ? roundMoney(c + activeMarkup) : item.unitPrice,
                            manualPriceOverride: true,
                            costFromStock: false,
                          });
                        }}
                        className="w-16 bg-black/50 border border-white/10 focus:border-emerald-400 rounded px-1.5 py-0.5 text-xs font-semibold text-sky-300 font-mono text-right focus:outline-none"
                      />
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-semibold text-white/45 uppercase">Venda:</span>
                      <span className="text-[11px] text-white/40">R$</span>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        value={resolved.unit_price}
                        onChange={(e) =>
                          handleUpdateField(item.key, {
                            unitPrice: parseFloat(e.target.value) || 0,
                            manualPriceOverride: true,
                          })
                        }
                        className="w-16 bg-black/50 border border-white/10 focus:border-emerald-400 rounded px-1.5 py-0.5 text-xs font-semibold text-white font-mono text-right focus:outline-none"
                      />
                    </div>

                    <div className="flex items-center gap-2.5 sm:ml-auto">
                      {isLowMargin ? (
                        <span className="text-[11px] font-bold text-rose-300 flex items-center gap-1">
                          <AlertTriangle className="size-3.5" />
                          Mín. +{formatBRLWholesale(WHOLESALE_MIN_PROFIT_30_PLUS)}/un
                        </span>
                      ) : (
                        <span className="text-xs font-mono text-emerald-400">
                          +{formatBRLWholesale(unitProfit)}/un
                        </span>
                      )}
                      <span className="text-white/25">·</span>
                      <span className="font-mono font-bold text-white text-sm">
                        {formatBRLWholesale(resolved.qty * resolved.unit_price)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}

            {items.length === 0 && (
              <div className="p-10 text-center text-white/45 space-y-2 bg-[#121214] border border-dashed border-white/10 rounded-xl">
                <Package className="size-8 mx-auto text-white/20" />
                <p className="text-xs font-medium">Nenhum modelo adicionado à lista ainda.</p>
                <p className="text-[11px] text-white/35">
                  Escolha os modelos do estoque acima — o custo já vem preenchido e a venda aplica automaticamente{" "}
                  <strong className="text-emerald-400">+R$ {activeMarkup}</strong>.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Footer Compacto com 4 Métricas + Confirmar Lista */}
        <div className="p-4 sm:px-5 border-t border-white/10 bg-[#121214] space-y-3 shrink-0">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-2.5 rounded-xl bg-black/40 border border-white/5">
              <span className="text-[10px] uppercase font-bold text-white/45 block">Peças</span>
              <span className={`text-base font-black font-mono ${totalQty >= WHOLESALE_MIN_ORDER_QTY ? "text-white" : "text-amber-400"}`}>
                {totalQty} un
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-black/40 border border-white/5">
              <span className="text-[10px] uppercase font-bold text-sky-300/75 block">Custo Total</span>
              <span className="text-base font-black font-mono text-sky-300">
                {formatBRLWholesale(totals.supplierCostTotal)}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-black/40 border border-white/5">
              <span className="text-[10px] uppercase font-bold text-white/45 block">Total Mercadoria</span>
              <span className="text-base font-black font-mono text-white">
                {formatBRLWholesale(totals.subtotalRevenue)}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
              <span className="text-[10px] uppercase font-bold text-emerald-400 block">Lucro Líquido</span>
              <span className={`text-base font-black font-mono ${totals.netProfit >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                {formatBRLWholesale(totals.netProfit)}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] text-white/50">
              {totalQty < WHOLESALE_MIN_ORDER_QTY
                ? `Faltam ${WHOLESALE_MIN_ORDER_QTY - totalQty} peças para o mínimo de ${WHOLESALE_MIN_ORDER_QTY} un`
                : totals.hasUnderMarginItem
                ? "Ajuste os itens abaixo da margem mínima (+R$ 5/un)"
                : `Margem rápida ativa: +R$ ${activeMarkup} sobre o custo`}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-black cursor-pointer transition-all shrink-0 shadow-lg shadow-emerald-500/15"
            >
              Confirmar Lista ({totalQty} un)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
