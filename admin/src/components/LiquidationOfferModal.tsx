import React, { useState, useEffect } from "react";
import { X, Tag, DollarSign, TrendingUp, AlertTriangle, Check, Sparkles, Crown } from "lucide-react";
import { updateProductPromotion } from "../lib/productPromotions";
import { VipGroupOfferModal } from "./VipGroupOfferModal";
import { usePermissions } from "../hooks/usePermissions";
import { PlanUpgradeGate } from "./auth/PlanUpgradeGate";

interface LiquidationOfferModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: any;
  companyId?: string;
  onOfferSaved?: () => void;
}

export const LiquidationOfferModal: React.FC<LiquidationOfferModalProps> = ({
  isOpen,
  onClose,
  product,
  companyId,
  onOfferSaved,
}) => {
  const { canAccessPromotions } = usePermissions();
  const [selectedDiscount, setSelectedDiscount] = useState<number | null>(15);
  const [customPrice, setCustomPrice] = useState<string>("");
  const [isSaving, setIsSaving] = useState(false);
  const [isVipModalOpen, setIsVipModalOpen] = useState(false);

  useEffect(() => {
    if (product) {
      const currentPrice = parseFloat(product.price) || 0;
      if (product.promoData && product.promoData.isPromotional && product.promoData.promoPrice > 0) {
        setCustomPrice(product.promoData.promoPrice.toFixed(2));
        setSelectedDiscount(product.promoData.discountPct || null);
      } else {
        setSelectedDiscount(15);
        const defaultPromoPrice = (currentPrice * 0.85).toFixed(2);
        setCustomPrice(defaultPromoPrice);
      }
    }
  }, [product]);

  if (!isOpen || !product) return null;

  if (!canAccessPromotions) {
    return (
      <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="bg-[#0e0e0e] border border-white/15 rounded-3xl max-w-md w-full p-5 space-y-4 shadow-2xl">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-white flex items-center gap-2">
              <Tag className="size-4 text-amber-400" />
              Promoções de Vitrine (PRO)
            </span>
            <button
              type="button"
              onClick={onClose}
              className="text-white/50 hover:text-white p-1 rounded-lg cursor-pointer"
            >
              <X className="size-4" />
            </button>
          </div>
          <PlanUpgradeGate
            compact
            featureName="Promoções e Descontos de Vitrine"
            description="Destaque preços promocionais e etiquetas de desconto no Catálogo Digital assinando o plano SMK Pro."
          />
        </div>
      </div>
    );
  }

  const currentPrice = parseFloat(product.price) || 0;
  const costPrice = parseFloat(product.cost_price) || 0;
  const stock = parseInt(product.stock) || 0;

  let promoPrice = parseFloat(customPrice) || 0;

  const handleSelectDiscount = (pct: number) => {
    setSelectedDiscount(pct);
    const newP = currentPrice * (1 - pct / 100);
    setCustomPrice(newP.toFixed(2));
  };

  const handleCustomPriceChange = (val: string) => {
    setSelectedDiscount(null);
    setCustomPrice(val);
  };

  const unitProfit = promoPrice - costPrice;
  const totalProfit = unitProfit * stock;
  const newMarginPct = promoPrice > 0 ? ((promoPrice - costPrice) / promoPrice) * 100 : 0;
  const isBelowCost = promoPrice > 0 && promoPrice < costPrice;
  const currentMarginPct = currentPrice > 0 ? ((currentPrice - costPrice) / currentPrice) * 100 : 0;

  const saveOfferInternal = async (): Promise<boolean> => {
    if (promoPrice <= 0) {
      alert("Por favor, informe um preço promocional válido.");
      return false;
    }

    if (isBelowCost) {
      const confirmBelowCost = window.confirm(
        `ATENÇÃO: O preço promocional (R$ ${promoPrice.toFixed(2)}) está ABAIXO do custo unitário (R$ ${costPrice.toFixed(2)}).\n\nVocê terá um prejuízo estimado de R$ ${Math.abs(totalProfit).toFixed(2)} se vender todo o estoque.\n\nDeseja confirmar assim mesmo?`
      );
      if (!confirmBelowCost) return false;
    }

    setIsSaving(true);
    try {
      const discountPctCalculated = currentPrice > 0 ? Math.round(((currentPrice - promoPrice) / currentPrice) * 100) : 0;

      await updateProductPromotion({
        productId: product.id,
        isPromotional: true,
        promoPrice,
        discountPct: Math.max(0, discountPctCalculated),
        companyId,
      });

      if (onOfferSaved) onOfferSaved();
      return true;
    } catch (e) {
      console.error(e);
      alert("Erro ao salvar oferta.");
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveOffer = async () => {
    const success = await saveOfferInternal();
    if (success) {
      alert(`Oferta de Queima salva com sucesso para ${product.brand} ${product.name} (${product.flavor})!`);
      onClose();
    }
  };

  const handleSaveAndOpenVip = async () => {
    const success = await saveOfferInternal();
    if (success) {
      setIsVipModalOpen(true);
    }
  };

  const discountPctFinal = currentPrice > 0 ? Math.round(((currentPrice - promoPrice) / currentPrice) * 100) : 0;

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-150">
        <div className="bg-[#111111] border border-white/15 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col">
          
          {/* Header */}
          <div className="px-5 py-4 border-b border-white/10 bg-[#161616] flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="size-9 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                <Tag className="size-4" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-bold text-white tracking-tight flex items-center gap-2">
                  Oferta de Queima de Estoque
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Liquidação e promoção de rápida saída de capital
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="size-7 rounded-lg bg-white/5 hover:bg-white/10 text-muted-foreground hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="size-4" />
            </button>
          </div>

          {/* Body */}
          <div className="p-5 space-y-4 overflow-y-auto max-h-[80vh] custom-scrollbar">
            
            {/* Card do Produto Selecionado */}
            <div className="flex items-center gap-3 p-3 rounded-xl bg-black/40 border border-white/10">
              {product.image_url ? (
                <img src={product.image_url} alt={product.name} className="size-12 rounded-lg object-contain bg-black/60 p-1 border border-white/10 shrink-0" />
              ) : (
                <div className="size-12 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center shrink-0 text-muted-foreground font-bold text-xs">
                  {product.brand?.substring(0, 2) || "PR"}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-white truncate">{product.brand} {product.name}</span>
                  <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-white/10 text-white border border-white/15">
                    {product.flavor}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-muted-foreground mt-1">
                  <span>Estoque: <strong className="text-white">{stock} un.</strong></span>
                  <span>Custo: <strong className="text-white">{costPrice > 0 ? `R$ ${costPrice.toFixed(2)}` : "—"}</strong></span>
                  <span>Atual: <strong className="text-emerald-400">R$ {currentPrice.toFixed(2)}</strong></span>
                </div>
              </div>
            </div>

            {/* Botões Rápidos de Desconto */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground">Escolha o Desconto Rápido:</label>
              <div className="grid grid-cols-4 gap-2">
                {[10, 15, 20, 25].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => handleSelectDiscount(pct)}
                    className={`py-2 px-1 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      selectedDiscount === pct
                        ? "bg-emerald-500 text-black border-emerald-400 shadow-md shadow-emerald-500/20 scale-[1.02]"
                        : "bg-white/5 text-white border-white/10 hover:bg-white/10"
                    }`}
                  >
                    -{pct}%
                  </button>
                ))}
              </div>
            </div>

            {/* Preço Promocional Personalizado */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-muted-foreground">Ou digite o Preço Promocional (R$):</label>
              <div className="relative">
                <DollarSign className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="number"
                  step="0.01"
                  value={customPrice}
                  onChange={(e) => handleCustomPriceChange(e.target.value)}
                  placeholder="Ex: 69.90"
                  className="w-full bg-black/60 border border-white/10 rounded-xl pl-9 pr-3 py-2 text-sm font-bold text-emerald-400 focus:outline-none focus:border-emerald-500/50 transition-colors"
                />
              </div>
            </div>

            {/* Alerta se Preço Abaixo do Custo */}
            {isBelowCost && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 flex items-start gap-2.5 text-xs text-red-400">
                <AlertTriangle className="size-4 shrink-0 mt-0.5" />
                <div>
                  <strong className="font-bold block">Atenção: Preço abaixo do custo unitário!</strong>
                  <span>O custo unitário é R$ {costPrice.toFixed(2)}. Esta oferta resultará em margem negativa.</span>
                </div>
              </div>
            )}

            {/* Resumo da Oferta */}
            <div className="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-2 text-xs">
              <div className="flex justify-between items-center pb-2 border-b border-white/10">
                <span className="text-muted-foreground">Novo Preço de Venda:</span>
                <strong className="text-base text-emerald-400">R$ {promoPrice.toFixed(2)}</strong>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">Lucro por Unidade:</span>
                <strong className={unitProfit >= 0 ? "text-emerald-400" : "text-red-400"}>
                  R$ {unitProfit.toFixed(2)}
                </strong>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">Lucro Total Se Vender Todo o Estoque:</span>
                <strong className={totalProfit >= 0 ? "text-emerald-400 font-bold" : "text-red-400 font-bold"}>
                  R$ {totalProfit.toFixed(2)}
                </strong>
              </div>

              <div className="flex justify-between items-center pt-1 border-t border-white/5">
                <span className="text-muted-foreground">Nova Margem de Lucro:</span>
                <strong className={newMarginPct >= 0 ? "text-white" : "text-red-400"}>
                  {newMarginPct.toFixed(1)}% (antes: {currentMarginPct.toFixed(1)}%)
                </strong>
              </div>
            </div>

          </div>

          {/* Footer */}
          <div className="px-5 py-3.5 border-t border-white/10 bg-[#141414] flex items-center justify-between gap-2 flex-wrap">
            {product.isPromotional ? (
              <button
                type="button"
                onClick={async () => {
                  if (window.confirm(`Deseja realmente encerrar a promoção de ${product.brand} ${product.name} (${product.flavor}) e restaurar o preço normal de R$ ${currentPrice.toFixed(2)}?`)) {
                    setIsSaving(true);
                    try {
                      await updateProductPromotion({
                        productId: product.id,
                        isPromotional: false,
                        companyId,
                      });
                      alert("Promoção encerrada com sucesso! O preço normal foi restaurado no catálogo.");
                      if (onOfferSaved) onOfferSaved();
                      onClose();
                    } catch (e) {
                      console.error(e);
                      alert("Erro ao encerrar promoção.");
                    } finally {
                      setIsSaving(false);
                    }
                  }
                }}
                disabled={isSaving}
                className="px-3 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 text-xs font-semibold transition-colors cursor-pointer"
              >
                Encerrar Promoção
              </button>
            ) : <div />}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-muted-foreground hover:text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancelar
              </button>

              <button
                type="button"
                onClick={handleSaveAndOpenVip}
                disabled={isSaving || stock <= 0}
                className="px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 active:scale-95"
                title="Salvar promoção e abrir painel de divulgação para o Grupo VIP"
              >
                <Crown className="size-3.5 text-emerald-400" />
                <span>Enviar para Grupo VIP</span>
              </button>

              <button
                type="button"
                onClick={handleSaveOffer}
                disabled={isSaving}
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 active:scale-95 shadow-lg shadow-emerald-500/20"
              >
                <Sparkles className="size-3.5 text-black" />
                <span>{isSaving ? "Salvando..." : "Salvar Oferta"}</span>
              </button>
            </div>
          </div>

        </div>
      </div>

      {/* Modal de Divulgação para o Grupo VIP */}
      {isVipModalOpen && (
        <VipGroupOfferModal
          isOpen={isVipModalOpen}
          onClose={() => {
            setIsVipModalOpen(false);
            onClose();
          }}
          product={product}
          promoPrice={promoPrice}
          discountPct={discountPctFinal}
          companyId={companyId}
        />
      )}
    </>
  );
};
