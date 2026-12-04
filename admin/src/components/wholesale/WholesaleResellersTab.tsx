import { useMemo, useState } from "react";
import {
  Users,
  Plus,
  Search,
  MessageCircle,
  Building2,
  Package,
  Calendar,
  Trash2,
  X,
  Phone,
  Crown,
  TrendingUp,
} from "lucide-react";
import {
  formatBRLWholesale,
  formatSPDateBR,
  formatWholesalePhoneDisplay,
  type WholesaleResellerProfile,
} from "@/lib/wholesale";

interface Props {
  resellers: WholesaleResellerProfile[];
  onSaveClient: (payload: {
    id?: string;
    name: string;
    whatsapp: string;
    business_city?: string;
    notes?: string;
  }) => Promise<void>;
  onDeleteReseller: (reseller: WholesaleResellerProfile) => Promise<void>;
}

export function WholesaleResellersTab({ resellers, onSaveClient, onDeleteReseller }: Props) {
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [businessCity, setBusinessCity] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return resellers;
    return resellers.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.whatsapp.includes(q) ||
        r.business_city.toLowerCase().includes(q)
    );
  }, [resellers, search]);

  const summary = useMemo(() => {
    const activeCount = resellers.filter((r) => r.ordersCount > 0).length;
    const totalSpent = resellers.reduce((acc, r) => acc + r.totalSpent, 0);
    const totalPieces = resellers.reduce((acc, r) => acc + r.totalPieces, 0);
    return { activeCount, totalSpent, totalPieces };
  }, [resellers]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !whatsapp.trim()) {
      alert("Informe o nome e o WhatsApp do revendedor.");
      return;
    }
    setSaving(true);
    try {
      await onSaveClient({
        name: name.trim(),
        whatsapp: whatsapp.trim(),
        business_city: businessCity.trim(),
        notes: notes.trim(),
      });
      setName("");
      setWhatsapp("");
      setBusinessCity("");
      setNotes("");
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* KPIs Resumidos do CRM B2B (Estilo Tradicional Smoking Pods) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 sm:gap-4">
        <div className="bg-[#0e0e10] border border-white/10 rounded-2xl p-4 sm:p-5 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-white/50">
              Revendedores na Carteira
            </span>
            <div className="text-2xl sm:text-3xl font-black text-white mt-1">
              {resellers.length}
            </div>
            <p className="text-[11px] text-white/45 mt-0.5">{summary.activeCount} ativos com encomendas</p>
          </div>
          <div className="size-11 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center">
            <Users className="size-5 text-white/70" />
          </div>
        </div>

        <div className="bg-[#0e0e10] border border-emerald-500/25 rounded-2xl p-4 sm:p-5 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
              Volume Comprado (Carteira)
            </span>
            <div className="text-2xl sm:text-3xl font-black text-emerald-300 mt-1">
              {formatBRLWholesale(summary.totalSpent)}
            </div>
            <p className="text-[11px] text-white/45 mt-0.5">Soma de todas as encomendas B2B</p>
          </div>
          <div className="size-11 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center">
            <TrendingUp className="size-5 text-emerald-400" />
          </div>
        </div>

        <div className="bg-[#0e0e10] border border-amber-500/25 rounded-2xl p-4 sm:p-5 flex items-center justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
              Total de Peças Giradas
            </span>
            <div className="text-2xl sm:text-3xl font-black text-amber-300 mt-1">
              {summary.totalPieces} <span className="text-sm font-bold text-white/40">un</span>
            </div>
            <p className="text-[11px] text-white/45 mt-0.5">Lotes sob encomenda</p>
          </div>
          <div className="size-11 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-center">
            <Package className="size-5 text-amber-400" />
          </div>
        </div>
      </div>

      {/* Barra de Busca + Cadastro */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="size-4 text-white/40 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar revendedor por nome, WhatsApp ou adega/cidade..."
            className="w-full bg-[#0e0e10] border border-white/10 rounded-xl pl-9 pr-3 py-2.5 text-xs text-white placeholder:text-white/40 focus:outline-none focus:border-emerald-500"
          />
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-black flex items-center justify-center gap-2 shrink-0 cursor-pointer shadow-lg shadow-emerald-500/15"
        >
          <Plus className="size-4 stroke-[3]" />
          <span>Cadastrar Revendedor</span>
        </button>
      </div>

      {/* Ranking de Revendedores Ativos (Estilo Tabela CRM Tradicional) */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-[#0e0e10] border border-white/10 p-12 text-center space-y-3">
          <Users className="size-10 text-white/20 mx-auto" />
          <p className="text-sm font-bold text-white">Nenhum revendedor cadastrado ainda.</p>
          <p className="text-xs text-white/45 max-w-md mx-auto">
            Cadastre seus contatos B2B aqui ou registre uma encomenda na aba <strong>Pedidos (Kanban)</strong> — todo revendedor entra automaticamente no ranking.
          </p>
        </div>
      ) : (
        <div className="bg-[#0e0e10] border border-white/10 rounded-2xl overflow-hidden shadow-xl">
          <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between">
            <span className="text-xs font-bold text-white flex items-center gap-2">
              <Crown className="size-4 text-amber-400" />
              Ranking de Revendedores Ativos (CRM B2B)
            </span>
            <span className="text-[11px] text-white/45">{filtered.length} contatos</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-black/50 text-[10px] uppercase tracking-wider text-white/45 border-b border-white/10">
                <tr>
                  <th className="px-4 py-3 text-center w-12">#</th>
                  <th className="px-4 py-3">Revendedor & WhatsApp</th>
                  <th className="px-4 py-3">Adega / Cidade</th>
                  <th className="px-4 py-3 text-center">Pedidos</th>
                  <th className="px-4 py-3 text-center">Peças</th>
                  <th className="px-4 py-3 text-right">Total Comprado</th>
                  <th className="px-4 py-3 text-center">Última Encomenda</th>
                  <th className="px-4 py-3 text-right">Ação Lote</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filtered.map((r, idx) => (
                  <tr key={r.id} className="hover:bg-white/[0.02] transition-colors">
                    <td className="px-4 py-3.5 text-center font-mono font-black">
                      {idx === 0 ? (
                        <span className="inline-flex items-center justify-center size-6 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px]">
                          1º
                        </span>
                      ) : idx === 1 ? (
                        <span className="inline-flex items-center justify-center size-6 rounded-full bg-white/15 text-white text-[10px]">
                          2º
                        </span>
                      ) : idx === 2 ? (
                        <span className="inline-flex items-center justify-center size-6 rounded-full bg-orange-500/20 text-orange-300 text-[10px]">
                          3º
                        </span>
                      ) : (
                        <span className="text-white/40">{idx + 1}º</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="font-bold text-white">{r.name}</div>
                      <div className="text-[11px] text-white/50 font-mono flex items-center gap-1 mt-0.5">
                        <Phone className="size-3 text-white/35" />
                        <span>{formatWholesalePhoneDisplay(r.whatsapp)}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      {r.business_city ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/20 px-2.5 py-0.5 rounded-full">
                          <Building2 className="size-3" />
                          {r.business_city}
                        </span>
                      ) : (
                        <span className="text-white/30">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-center font-mono font-bold text-white/80">
                      {r.ordersCount}
                    </td>
                    <td className="px-4 py-3.5 text-center font-mono font-bold text-white">
                      {r.totalPieces} un
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono font-extrabold text-emerald-400 whitespace-nowrap">
                      {formatBRLWholesale(r.totalSpent)}
                    </td>
                    <td className="px-4 py-3.5 text-center font-mono text-white/60 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="size-3 text-white/35" />
                        {formatSPDateBR(r.lastOrderAt)}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <a
                          href={r.whatsappBatchUrl || "#"}
                          onClick={(e) => {
                            if (!r.whatsappBatchUrl) {
                              e.preventDefault();
                              alert("WhatsApp inválido para este revendedor.");
                            }
                          }}
                          target={r.whatsappBatchUrl ? "_blank" : undefined}
                          rel={r.whatsappBatchUrl ? "noopener noreferrer" : undefined}
                          className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/35 text-[11px] font-bold inline-flex items-center gap-1.5 transition-all"
                          title="Chamar no WhatsApp para fechar novo lote no fornecedor"
                        >
                          <MessageCircle className="size-3.5" />
                          <span>Chamar Lote</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            const msg =
                              r.ordersCount > 0
                                ? `Remover "${r.name}" da carteira e excluir também ${r.ordersCount} ${
                                    r.ordersCount === 1 ? "encomenda vinculada" : "encomendas vinculadas"
                                  }?`
                                : `Remover "${r.name}" da carteira de revendedores?`;
                            if (window.confirm(msg)) {
                              void onDeleteReseller(r);
                            }
                          }}
                          className="p-1.5 rounded-lg text-white/30 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                          title="Remover revendedor"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Cadastrar Revendedor */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#0e0e11] border border-white/10 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="p-5 border-b border-white/10 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-white">Novo Revendedor B2B</h3>
                <p className="text-xs text-white/50">Contato para lista de atacado e avisos de lote</p>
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
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase text-white/60">Nome *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Marcos Tabacaria"
                  className="w-full bg-[#141418] border border-white/10 rounded-xl px-3 py-2 text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase text-white/60">WhatsApp *</label>
                <input
                  type="text"
                  required
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  placeholder="11999998888"
                  className="w-full bg-[#141418] border border-white/10 rounded-xl px-3 py-2 text-white font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase text-white/60">Adega / Cidade</label>
                <input
                  type="text"
                  value={businessCity}
                  onChange={(e) => setBusinessCity(e.target.value)}
                  placeholder="Ex: Adega 24h - Santo André"
                  className="w-full bg-[#141418] border border-white/10 rounded-xl px-3 py-2 text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase text-white/60">Observações</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ex: Costuma pegar 30+ peças toda quinzena"
                  className="w-full bg-[#141418] border border-white/10 rounded-xl px-3 py-2 text-white"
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
                  {saving ? "Salvando..." : "Salvar Revendedor"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
