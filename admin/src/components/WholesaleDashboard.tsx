import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Briefcase,
  CircleDollarSign,
  LayoutDashboard,
  Users,
  Loader2,
  Database,
  ShieldCheck,
  Crown,
  Zap,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useStoreConfig } from "@/lib/useStoreConfig";
import {
  DEFAULT_COMPANY_ID,
  buildWholesaleResellerProfiles,
  computeWholesaleFinanceKPIs,
  createWholesaleCashflowEntry,
  createWholesaleOrder,
  deleteWholesaleCashflowEntry,
  deleteWholesaleOrder,
  deleteWholesaleResellerWithOrders,
  fetchRetailPriceReferences,
  loadWholesaleWorkspace,
  saveWholesaleClient,
  updateWholesaleOrder,
  type RetailPriceReference,
  type WholesaleCashflowEntry,
  type WholesaleClient,
  type WholesaleOrder,
  type WholesaleStorageMode,
} from "@/lib/wholesale";
import { WholesaleFinanceTab } from "@/components/wholesale/WholesaleFinanceTab";
import { WholesaleOrdersTab } from "@/components/wholesale/WholesaleOrdersTab";
import { WholesaleResellersTab } from "@/components/wholesale/WholesaleResellersTab";
import { WholesaleQuickListModal } from "@/components/wholesale/WholesaleQuickListModal";

type WholesaleTabKey = "financeiro" | "pedidos" | "revendedores";

export default function WholesaleDashboard() {
  const { company } = useAuth();
  const { config } = useStoreConfig();
  const companyId = company?.id || DEFAULT_COMPANY_ID;
  const storeName = config?.store_name || company?.name || "Smoking Pods";

  const [activeTab, setActiveTab] = useState<WholesaleTabKey>("financeiro");
  const [quickListOpen, setQuickListOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [storageMode, setStorageMode] = useState<WholesaleStorageMode>("supabase");

  const [clients, setClients] = useState<WholesaleClient[]>([]);
  const [orders, setOrders] = useState<WholesaleOrder[]>([]);
  const [cashflowEntries, setCashflowEntries] = useState<WholesaleCashflowEntry[]>([]);
  const [retailRefs, setRetailRefs] = useState<RetailPriceReference[]>([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ws, refs] = await Promise.all([
        loadWholesaleWorkspace(companyId),
        fetchRetailPriceReferences(companyId),
      ]);
      setStorageMode(ws.storageMode);
      setClients(ws.clients);
      setOrders(ws.orders);
      setCashflowEntries(ws.cashflowEntries);
      setRetailRefs(refs);
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const kpis = useMemo(
    () => computeWholesaleFinanceKPIs(orders, cashflowEntries),
    [orders, cashflowEntries]
  );

  const resellers = useMemo(
    () => buildWholesaleResellerProfiles(clients, orders, storeName),
    [clients, orders, storeName]
  );

  return (
    <div className="flex-1 h-full overflow-y-auto overflow-x-hidden bg-background p-4 sm:p-6 lg:p-8 space-y-6 text-white custom-scrollbar pb-24">
      {/* ━━━ CABEÇALHO EXECUTIVO PADRONIZADO (ESTILO TRADICIONAL SMOKING PODS) ━━━ */}
      <header className="border-b border-white/10 pb-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <Briefcase className="size-6 text-emerald-400 shrink-0" />
            <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              Central de Atacado
            </h1>
            <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
              <Crown className="size-3" />
              Exclusivo Smoking Pods
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            Mini-sistema leve de atacado sob encomenda — Caixa exclusivo, Encomendas B2B (Kanban) e CRM de Revendedores.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-bold px-3 py-1.5 rounded-xl bg-emerald-500/10 text-emerald-300 border border-emerald-500/25">
            <ShieldCheck className="size-3.5" />
            <span>Sub-caixa Exclusivo Atacado</span>
          </span>
          <span
            className={`inline-flex items-center gap-1.5 text-[10px] font-bold px-3 py-1.5 rounded-xl border ${
              storageMode === "supabase"
                ? "bg-white/5 text-white/75 border-white/15"
                : "bg-amber-500/10 text-amber-300 border-amber-500/30"
            }`}
            title={
              storageMode === "supabase"
                ? "Persistência sincronizada nas tabelas wholesale_* do Supabase"
                : "Operando em cache local isolado até a migration 012_wholesale_b2b_module.sql ser aplicada no Supabase"
            }
          >
            <Database className="size-3.5" />
            <span>{storageMode === "supabase" ? "Supabase B2B" : "Local B2B"}</span>
          </span>
        </div>
      </header>

      {/* ━━━ BARRA DE ABAS TRADICIONAL + ESTOQUE RÁPIDO ATACADO ━━━ */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
        <div className="flex items-center gap-2 overflow-x-auto scrollbar-none">
          <button
            type="button"
            onClick={() => setActiveTab("financeiro")}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap ${
              activeTab === "financeiro"
                ? "bg-emerald-500 text-black shadow-lg shadow-emerald-500/20"
                : "bg-white/5 hover:bg-white/10 text-white/70 hover:text-white border border-white/5"
            }`}
          >
            <CircleDollarSign className="size-4" />
            <span>Financeiro & Caixa</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("pedidos")}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap ${
              activeTab === "pedidos"
                ? "bg-emerald-500 text-black shadow-lg shadow-emerald-500/20"
                : "bg-white/5 hover:bg-white/10 text-white/70 hover:text-white border border-white/5"
            }`}
          >
            <LayoutDashboard className="size-4" />
            <span>Pedidos (Kanban)</span>
            {kpis.activePipelineCount > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                  activeTab === "pedidos"
                    ? "bg-black/20 text-black"
                    : "bg-amber-500/20 text-amber-300"
                }`}
              >
                {kpis.activePipelineCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("revendedores")}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap ${
              activeTab === "revendedores"
                ? "bg-emerald-500 text-black shadow-lg shadow-emerald-500/20"
                : "bg-white/5 hover:bg-white/10 text-white/70 hover:text-white border border-white/5"
            }`}
          >
            <Users className="size-4" />
            <span>CRM & Revendedores</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                activeTab === "revendedores"
                  ? "bg-black/20 text-black"
                  : "bg-white/10 text-white/70"
              }`}
            >
              {resellers.length}
            </span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setQuickListOpen(true)}
          className="px-4 py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/35 hover:border-emerald-400/60 text-xs font-extrabold transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap"
          title="Gerar e copiar lista rápida de modelos e preços de atacado para enviar no WhatsApp"
        >
          <Zap className="size-4 text-emerald-400" />
          <span>Estoque Rápido (Lista Zap)</span>
        </button>
      </div>

      {/* ━━━ CONTEÚDO DA ABA ATIVA ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */}
      {loading ? (
        <div className="py-24 flex flex-col items-center justify-center gap-3 text-white/50">
          <Loader2 className="size-8 text-emerald-400 animate-spin" />
          <p className="text-xs font-semibold uppercase tracking-wider">Carregando Central de Atacado...</p>
        </div>
      ) : (
        <div className="space-y-6">
          {activeTab === "financeiro" && (
            <WholesaleFinanceTab
              kpis={kpis}
              orders={orders}
              cashflowEntries={cashflowEntries}
              onAddCashflowEntry={async (payload) => {
                const created = await createWholesaleCashflowEntry(payload, companyId);
                setCashflowEntries((prev) => [created, ...prev]);
              }}
              onDeleteCashflowEntry={async (id) => {
                await deleteWholesaleCashflowEntry(id, companyId);
                setCashflowEntries((prev) => prev.filter((e) => e.id !== id));
              }}
            />
          )}

          {activeTab === "pedidos" && (
            <WholesaleOrdersTab
              orders={orders}
              retailRefs={retailRefs}
              clients={clients}
              onCreateOrder={async (payload) => {
                const { order, client } = await createWholesaleOrder(payload, companyId);
                setOrders((prev) => [order, ...prev]);
                setClients((prev) => {
                  const exists = prev.some((c) => c.id === client.id);
                  return exists ? prev.map((c) => (c.id === client.id ? client : c)) : [client, ...prev];
                });
              }}
              onUpdateOrder={async (id, updates) => {
                const updated = await updateWholesaleOrder(id, updates, companyId);
                if (updated) {
                  setOrders((prev) => prev.map((o) => (o.id === id ? updated : o)));
                }
              }}
              onDeleteOrder={async (id) => {
                await deleteWholesaleOrder(id, companyId);
                setOrders((prev) => prev.filter((o) => o.id !== id));
              }}
            />
          )}

          {activeTab === "revendedores" && (
            <WholesaleResellersTab
              resellers={resellers}
              onSaveClient={async (payload) => {
                const saved = await saveWholesaleClient(payload, companyId);
                setClients((prev) => {
                  const exists = prev.some((c) => c.id === saved.id);
                  return exists ? prev.map((c) => (c.id === saved.id ? saved : c)) : [saved, ...prev];
                });
              }}
              onDeleteReseller={async (reseller) => {
                const { removedClientIds, removedOrderIds } = await deleteWholesaleResellerWithOrders(
                  {
                    clientId: reseller.client_id,
                    whatsapp: reseller.whatsapp,
                    name: reseller.name,
                  },
                  companyId
                );
                if (removedClientIds.length > 0) {
                  setClients((prev) => prev.filter((c) => !removedClientIds.includes(c.id)));
                }
                if (removedOrderIds.length > 0) {
                  setOrders((prev) => prev.filter((o) => !removedOrderIds.includes(o.id)));
                }
              }}
            />
          )}
        </div>
      )}

      {/* Modal Estoque Rápido (Lista de Modelos Atacado p/ WhatsApp) */}
      <WholesaleQuickListModal
        isOpen={quickListOpen}
        onClose={() => setQuickListOpen(false)}
        retailRefs={retailRefs}
        storeName={storeName}
      />
    </div>
  );
}
