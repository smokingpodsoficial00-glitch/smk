import { useEffect, useMemo, useState } from "react";
import {
  X,
  Zap,
  Copy,
  Check,
  Search,
  CheckSquare,
  Square,
  Package,
  MessageCircle,
} from "lucide-react";
import {
  WHOLESALE_DEFAULT_SHIPPING_FEE,
  WHOLESALE_MIN_ORDER_QTY,
  roundMoney,
  type RetailPriceReference,
} from "@/lib/wholesale";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  retailRefs: RetailPriceReference[];
  storeName?: string;
}

const PREFS_KEY = "smk_wholesale_quick_list_prefs_v2";

function loadPrefs(): { minPieces: number; markup: number } {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      return {
        minPieces: typeof p.minPieces === "number" && p.minPieces >= 1 ? Math.floor(p.minPieces) : WHOLESALE_MIN_ORDER_QTY,
        markup: typeof p.markup === "number" && p.markup >= 0 ? p.markup : 10,
      };
    }
  } catch {}
  return { minPieces: WHOLESALE_MIN_ORDER_QTY, markup: 10 };
}

function formatCompactBRL(value: number): string {
  const n = roundMoney(value);
  const isInt = Math.abs(n - Math.round(n)) < 0.001;
  return isInt
    ? `R$ ${Math.round(n).toLocaleString("pt-BR")}`
    : `R$ ${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function WholesaleQuickListModal({
  isOpen,
  onClose,
  retailRefs,
  storeName = "Smoking Pods",
}: Props) {
  const initial = useMemo(loadPrefs, []);
  const [minPieces, setMinPieces] = useState<number>(initial.minPieces);
  const [markup, setMarkup] = useState<number>(initial.markup);
  const [search, setSearch] = useState("");
  const [excludedKeys, setExcludedKeys] = useState<Set<string>>(new Set());
  const [customCosts, setCustomCosts] = useState<Record<string, number>>({});
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ minPieces, markup }));
    } catch {}
  }, [minPieces, markup]);

  const rows = useMemo(() => {
    return retailRefs.map((ref) => {
      const effectiveCost =
        customCosts[ref.model_key] !== undefined ? customCosts[ref.model_key] : ref.cost_price;
      const salePrice = effectiveCost > 0 ? roundMoney(effectiveCost + markup) : 0;
      const included = !excludedKeys.has(ref.model_key) && effectiveCost > 0;
      return {
        ...ref,
        effectiveCost,
        salePrice,
        included,
      };
    });
  }, [retailRefs, customCosts, markup, excludedKeys]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.display_name.toLowerCase().includes(q) ||
        r.brand.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q)
    );
  }, [rows, search]);

  const selectedRows = useMemo(() => rows.filter((r) => r.included), [rows]);

  // Mensagem WhatsApp limpa e direta (1 preço por modelo + quantidade mínima editável)
  const whatsappText = useMemo(() => {
    if (selectedRows.length === 0) {
      return "Nenhum modelo selecionado.";
    }

    const byBrand = new Map<string, typeof selectedRows>();
    for (const item of selectedRows) {
      const b = (item.brand || "MODELOS").trim().toUpperCase();
      if (!byBrand.has(b)) byBrand.set(b, []);
      byBrand.get(b)!.push(item);
    }

    const sortedBrands = Array.from(byBrand.keys()).sort((a, b) => a.localeCompare(b, "pt-BR"));
    const qtyLabel = Math.max(1, Math.floor(minPieces || 1));

    const header = [
      `*TABELA ATACADO — ${storeName.toUpperCase()}*`,
      `A partir de ${qtyLabel} ${qtyLabel === 1 ? "peça" : "peças"} · Sortidos · Pix · Envio ${formatCompactBRL(
        WHOLESALE_DEFAULT_SHIPPING_FEE
      )} · Até 5 dias`,
    ].join("\n");

    const sections: string[] = [];
    for (const brand of sortedBrands) {
      const items = byBrand.get(brand)!;
      const lines = items.map((it) => {
        const cleanName = it.name.trim() || it.display_name;
        return `• ${cleanName} — *${formatCompactBRL(it.salePrice)}*`;
      });
      sections.push(`*${brand}*\n${lines.join("\n")}`);
    }

    return `${header}\n\n${sections.join("\n\n")}\n\n_Me manda os modelos e quantidades para programar seu pedido!_`;
  }, [selectedRows, storeName, minPieces]);

  if (!isOpen) return null;

  const toggleItem = (key: string) => {
    setExcludedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleAll = () => {
    const withCostKeys = rows.filter((r) => r.effectiveCost > 0).map((r) => r.model_key);
    const allIncluded = withCostKeys.every((k) => !excludedKeys.has(k));
    setExcludedKeys(allIncluded ? new Set(withCostKeys) : new Set());
  };

  const handleCopy = async () => {
    if (selectedRows.length === 0) return;
    try {
      await navigator.clipboard.writeText(whatsappText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = whatsappText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-150">
      <div className="bg-[#09090b] border border-white/15 rounded-t-2xl sm:rounded-2xl w-full max-w-5xl h-[92vh] sm:h-[85vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header Minimalista */}
        <div className="px-5 py-3 border-b border-white/10 bg-[#111114] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="size-8 rounded-lg bg-emerald-500/15 border border-emerald-500/25 grid place-items-center shrink-0">
              <Zap className="size-4 text-emerald-400" />
            </div>
            <h3 className="text-sm sm:text-base font-bold text-white tracking-tight truncate">
              Estoque Rápido Atacado
            </h3>
            <span className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-white/65 text-[10px] font-bold shrink-0">
              {selectedRows.length} modelos
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="size-8 rounded-lg bg-white/5 hover:bg-white/10 text-white/60 hover:text-white grid place-items-center cursor-pointer shrink-0"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Barra Única Ultra-Simples: A partir de X peças + Quanto ganhar em cima do custo */}
        <div className="px-5 py-3 border-b border-white/10 bg-[#0d0d10] flex flex-wrap items-center justify-between gap-4 shrink-0">
          <label className="flex items-center gap-2 text-xs">
            <span className="text-white/60 font-bold">A partir de:</span>
            <div className="flex items-center bg-black/60 border border-white/15 focus-within:border-emerald-400 rounded-lg px-2.5 py-1.5">
              <input
                type="number"
                min={1}
                step={1}
                value={minPieces}
                onChange={(e) => setMinPieces(Math.max(1, parseInt(e.target.value, 10) || 1))}
                className="w-12 bg-transparent text-xs font-black font-mono text-white text-center focus:outline-none"
              />
              <span className="text-[11px] font-semibold text-white/45 ml-1">peças</span>
            </div>
          </label>

          <label className="flex items-center gap-2 text-xs">
            <span className="text-white/60 font-bold">Ganho sobre custo:</span>
            <div className="flex items-center bg-black/60 border border-emerald-500/40 focus-within:border-emerald-400 rounded-lg px-2.5 py-1.5">
              <span className="text-[11px] font-bold text-emerald-400 mr-1">+R$</span>
              <input
                type="number"
                min={0}
                step="1"
                value={markup}
                onChange={(e) => setMarkup(Math.max(0, parseFloat(e.target.value) || 0))}
                className="w-14 bg-transparent text-xs font-black font-mono text-white text-center focus:outline-none"
              />
            </div>
          </label>
        </div>

        {/* Corpo: Modelos (Esquerda) + Prévia Zap (Direita) */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* Esquerda: Lista Compacta de Modelos */}
          <div className="lg:col-span-7 flex flex-col min-h-0 border-b lg:border-b-0 lg:border-r border-white/10">
            <div className="px-4 py-2 border-b border-white/5 flex items-center gap-2 bg-[#0b0b0d] shrink-0">
              <div className="relative flex-1">
                <Search className="size-3.5 text-white/35 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar modelo..."
                  className="w-full bg-black/50 border border-white/10 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <button
                type="button"
                onClick={toggleAll}
                className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] font-semibold text-white/65 hover:text-white border border-white/10 cursor-pointer shrink-0"
              >
                {selectedRows.length > 0 ? "Desmarcar" : "Todos"}
              </button>
            </div>

            {/* Cabeçalho fino */}
            <div className="px-4 py-1.5 border-b border-white/5 bg-black/30 flex items-center justify-between text-[10px] uppercase font-bold text-white/40 shrink-0">
              <span>Modelo</span>
              <div className="flex items-center gap-4 font-mono">
                <span className="w-14 text-right text-sky-300/70">Custo</span>
                <span className="w-16 text-right text-emerald-400/85">Atacado</span>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar divide-y divide-white/[0.04]">
              {filteredRows.length === 0 ? (
                <div className="p-10 text-center text-xs text-white/45 space-y-2">
                  <Package className="size-7 mx-auto text-white/20" />
                  <p>Nenhum modelo encontrado.</p>
                </div>
              ) : (
                filteredRows.map((row) => {
                  const hasStock = (row.total_stock || 0) > 0;
                  return (
                    <div
                      key={row.model_key}
                      className={`px-4 py-2 flex items-center justify-between gap-3 text-xs transition-colors ${
                        row.included ? "hover:bg-white/[0.025]" : "opacity-40"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleItem(row.model_key)}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer focus:outline-none"
                      >
                        {row.included ? (
                          <CheckSquare className="size-3.5 text-emerald-400 shrink-0" />
                        ) : (
                          <Square className="size-3.5 text-white/30 shrink-0" />
                        )}
                        <span
                          className={`size-1.5 rounded-full shrink-0 ${
                            hasStock ? "bg-emerald-400" : "bg-white/20"
                          }`}
                          title={hasStock ? `${row.total_stock} un em estoque` : "Sob encomenda"}
                        />
                        <span className="font-semibold text-white truncate">{row.display_name}</span>
                      </button>

                      <div className="flex items-center gap-4 shrink-0 font-mono">
                        <input
                          type="number"
                          step="0.5"
                          min={0}
                          value={row.effectiveCost || ""}
                          placeholder="0"
                          onChange={(e) =>
                            setCustomCosts((prev) => ({
                              ...prev,
                              [row.model_key]: Math.max(0, parseFloat(e.target.value) || 0),
                            }))
                          }
                          className="w-14 bg-black/40 border border-white/10 focus:border-sky-400 rounded px-1.5 py-0.5 text-[11px] text-sky-300 text-right focus:outline-none"
                        />

                        <strong className="w-16 text-right text-emerald-300 text-xs">
                          {row.salePrice > 0 ? formatCompactBRL(row.salePrice) : "—"}
                        </strong>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Direita: Prévia WhatsApp + Copiar */}
          <div className="lg:col-span-5 flex flex-col min-h-0 bg-[#0b0b0e]">
            <div className="px-4 py-2 border-b border-white/5 flex items-center justify-between shrink-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                <MessageCircle className="size-3.5" />
                <span>Prévia WhatsApp</span>
              </span>
              <span className="text-[10px] text-white/40 font-mono">{selectedRows.length} itens</span>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 custom-scrollbar">
              <pre className="whitespace-pre-wrap font-sans text-xs text-white/85 leading-relaxed bg-[#131418] border border-white/10 rounded-xl p-3.5 select-all">
                {whatsappText}
              </pre>
            </div>

            <div className="p-3.5 border-t border-white/10 bg-[#111114] shrink-0">
              <button
                type="button"
                onClick={handleCopy}
                disabled={selectedRows.length === 0}
                className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-black flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 shadow-lg shadow-emerald-500/15 transition-all active:scale-[0.99]"
              >
                {copied ? (
                  <>
                    <Check className="size-4 stroke-[3]" />
                    <span>Copiado! Só colar no WhatsApp</span>
                  </>
                ) : (
                  <>
                    <Copy className="size-4" />
                    <span>Copiar para WhatsApp</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
