import { useState, useEffect, useRef, useMemo } from "react";
import { 
  PackageSearch, Plus, Minus, Eye, EyeOff, Loader2, ImagePlus, Upload, 
  Trash2, Search, Filter, ArrowUpDown, MoreVertical, Copy, Edit3, DollarSign, 
  CheckCircle2, X, TrendingUp, PieChart, ChevronRight, ChevronDown, ChevronUp, 
  Tag, Box, Boxes, Zap, Camera, Download, FileText, BarChart3, Check, Share2, Smartphone, 
  Monitor, Store, ExternalLink, ListOrdered, Save, Star, ShoppingCart, Flame, PackagePlus, Lock, Sparkles
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { formatBRL } from "@/lib/cart";
import { useAuth } from "../contexts/AuthContext";
import { usePermissions } from "../hooks/usePermissions";
import { getUpgradeToProWhatsAppUrl } from "@/lib/plans";
import { PlanUpgradeGate } from "./auth/PlanUpgradeGate";
import { fetchCategories, fetchProductCategoryMappings, updateModelCategories, broadcastLiveCatalogSync, DEFAULT_CATEGORIES, type Category } from "../lib/categories";
import { fetchProductCostsMap, updateProductCost } from "../lib/productCosts";
import { ManualSaleModal, invalidateSaleCatalogCache } from "./ManualSaleModal";
import { invalidateFinanceCache } from "@/lib/financeCache";
import { ReplenishmentPlannerModal, loadSavedGoals, type FinancialGoals } from "./ReplenishmentPlannerModal";
import { StagnantStockSection } from "./StagnantStockSection";
import { MobileSupplyChainView } from "./stock/MobileSupplyChainView";
import { RegisterStockModal } from "./stock/RegisterStockModal";
import { SmartAutocomplete, normalizeForMatch, type SmartOption } from "./ui/SmartAutocomplete";

// ─── Donut chart colors ───────────────────────────────────
const DONUT_COLORS = ["#34d399", "#60a5fa", "#a78bfa", "#fbbf24", "#f87171", "#f472b6", "#38bdf8"];
const MEDAL_STYLES = [
  { emoji: "🥇", barFrom: "from-amber-400", barTo: "to-yellow-300", text: "text-amber-300" },
  { emoji: "🥈", barFrom: "from-slate-400", barTo: "to-slate-300", text: "text-slate-300" },
  { emoji: "🥉", barFrom: "from-orange-500", barTo: "to-orange-300", text: "text-orange-300" },
];

// ─── Cache de Imagens em Sessão ─────────────────────────────
const STOCK_MODEL_IMAGES_CACHE_KEY = 'smk_stock_model_images_v1';

export default function SupplyChainDashboard() {
  const { company } = useAuth();
  const { maxCatalogItems, canAccessStagnantRadar, canAccessReplenishment } = usePermissions();
  const targetCompanyId = company?.id || '';
  const [products, setProducts] = useState<any[]>([]);
  const [topSelling, setTopSelling] = useState<any[]>([]);
  const [rawOrdersList, setRawOrdersList] = useState<any[]>([]);
  const [activeMainView, setActiveMainView] = useState<"ESTOQUE" | "PARADOS">("ESTOQUE");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [proUpgradeModal, setProUpgradeModal] = useState<{ title: string; description: string; highlights?: string[] } | null>(null);

  const catalogVariationsCount = useMemo(
    () => products.filter((p) => !String(p?.brand || "").startsWith("__")).length,
    [products]
  );

  const checkCatalogLimitOrOpenUpgrade = (newRowsToAdd: number): boolean => {
    if (maxCatalogItems === null) return true;
    if (catalogVariationsCount + newRowsToAdd > maxCatalogItems) {
      setProUpgradeModal({
        title: `Limite de ${maxCatalogItems} variações atingido (Plano Gestão)`,
        description: `Você já possui ${catalogVariationsCount} de ${maxCatalogItems} variações cadastradas no seu catálogo. Você pode continuar editando e repondo estoque das variações atuais normalmente, ou fazer upgrade para o SMK Pro para cadastrar variações ilimitadas.`,
        highlights: [
          "Catálogo Digital na Bio ILIMITADO (sem trava de 25 variações)",
          "Promoções e descontos de vitrine no catálogo",
          "CRM 21d, Sócios, Radar de Estoque Parado, Reposição e Marketing",
        ],
      });
      return false;
    }
    return true;
  };

  // ─── Mapa Reativo de Imagens de Modelos (Lazy / Background) ───────
  const [modelImagesMap, setModelImagesMap] = useState<Record<string, string>>(() => {
    try {
      const saved = sessionStorage.getItem(STOCK_MODEL_IMAGES_CACHE_KEY);
      if (saved) return JSON.parse(saved);
    } catch (e) {}
    return {};
  });

  // ─── Visibilidade Automática no Catálogo por Estoque (Dois Controles Independentes) ──
  const [hideOutOfStockProducts, setHideOutOfStockProducts] = useState<boolean>(false);
  const [hideOutOfStockVariants, setHideOutOfStockVariants] = useState<boolean>(false);
  const [isSavingProductsVisibility, setIsSavingProductsVisibility] = useState<boolean>(false);
  const [isSavingVariantsVisibility, setIsSavingVariantsVisibility] = useState<boolean>(false);
  const [saveProductsFeedback, setSaveProductsFeedback] = useState<boolean>(false);
  const [saveVariantsFeedback, setSaveVariantsFeedback] = useState<boolean>(false);

  // ─── Modal de Planejador de Reposição & Metas de Escala ──
  const [showReplenishmentModal, setShowReplenishmentModal] = useState(false);
  const [showRegisterStockModal, setShowRegisterStockModal] = useState(false);
  const [costsMap, setCostsMap] = useState<Record<string, number>>({});
  const [financialGoals, setFinancialGoals] = useState<FinancialGoals>(loadSavedGoals);
  const [copiedStockFeedback, setCopiedStockFeedback] = useState(false);

  // ─── Modal Flutuante Centralizado de Novo Produto ──────
  const [showNewProductModal, setShowNewProductModal] = useState(false);

  // ─── Modal de Registro de Vendas Manuais ──────────────
  const [isManualSaleModalOpen, setIsManualSaleModalOpen] = useState(false);
  const [preSelectedFlavorIdForSale, setPreSelectedFlavorIdForSale] = useState<string | null>(null);
  const [preSelectedGroupForSale, setPreSelectedGroupForSale] = useState<any | null>(null);

  // ─── Estados de Categorias e Destaques (⭐) ─────────────
  const [categoriesList, setCategoriesList] = useState<Category[]>(DEFAULT_CATEGORIES);
  const [categoryMappings, setCategoryMappings] = useState<Record<string, { category_ids: string[]; display_order: number }>>({});
  const [editingCategoryGroup, setEditingCategoryGroup] = useState<any | null>(null);
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [selectedDisplayOrder, setSelectedDisplayOrder] = useState<string>("1");
  const [isSavingCategory, setIsSavingCategory] = useState(false);

  // Form states (Cadastro de Modelo)
  const [name, setName] = useState("");
  const [brand, setBrand] = useState("");
  const [price, setPrice] = useState("");
  const [costPrice, setCostPrice] = useState("");
  const [puffs, setPuffs] = useState("");

  // Sabores / Variantes do Novo Modelo
  const [newModelVariants, setNewModelVariants] = useState<{ id: string; name: string; stock: string }[]>([
    { id: '1', name: '', stock: '' }
  ]);

  // ─── Pesquisa inteligente do cadastro: derivada do catálogo JÁ carregado (sem consultas extras) ──
  // Restrita estritamente ao company_id da empresa atual (multi-tenant).
  const catalogForSuggestions = useMemo(
    () => (company?.id ? products.filter((p: any) => p.company_id === company.id) : []),
    [products, company?.id]
  );

  const brandSuggestionOptions = useMemo<SmartOption[]>(() => {
    const counts = new Map<string, { value: string; count: number }>();
    for (const p of catalogForSuggestions) {
      const b = (p.brand || "").trim();
      if (!b) continue;
      const k = normalizeForMatch(b);
      const cur = counts.get(k);
      if (cur) cur.count++; else counts.set(k, { value: b, count: 1 });
    }
    return Array.from(counts.values()).map(c => ({ value: c.value, priority: c.count }));
  }, [catalogForSuggestions]);

  const productSuggestionOptions = useMemo<SmartOption[]>(() => {
    const selBrand = normalizeForMatch(brand);
    const map = new Map<string, SmartOption & { count: number; sameBrand: boolean }>();
    for (const p of catalogForSuggestions) {
      const n = (p.name || "").trim();
      if (!n) continue;
      const k = normalizeForMatch(n);
      const sameBrand = !!selBrand && normalizeForMatch(p.brand || "") === selBrand;
      const cur = map.get(k);
      if (cur) {
        cur.count++;
        if (sameBrand) cur.sameBrand = true;
      } else {
        map.set(k, { value: n, hint: (p.brand || "").trim() || undefined, count: 1, sameBrand });
      }
    }
    return Array.from(map.values()).map(o => ({
      value: o.value,
      hint: o.hint,
      priority: (o.sameBrand ? 100000 : 0) + o.count,
    }));
  }, [catalogForSuggestions, brand]);

  const puffsSuggestionOptions = useMemo<SmartOption[]>(() => {
    const selBrand = normalizeForMatch(brand);
    const selName = normalizeForMatch(name);
    const map = new Map<number, { count: number; ctx: number }>();
    for (const p of catalogForSuggestions) {
      const v = Number(p.puffs);
      if (!v || v <= 0) continue;
      const ctx = (selName && normalizeForMatch(p.name || "") === selName ? 2 : 0) +
                  (selBrand && normalizeForMatch(p.brand || "") === selBrand ? 1 : 0);
      const cur = map.get(v);
      if (cur) { cur.count++; cur.ctx = Math.max(cur.ctx, ctx); } else map.set(v, { count: 1, ctx });
    }
    return Array.from(map.entries()).map(([v, m]) => ({
      value: String(v),
      label: v.toLocaleString("pt-BR"),
      priority: m.ctx * 100000,
    }));
  }, [catalogForSuggestions, brand, name]);

  const variantSuggestionOptions = useMemo<SmartOption[]>(() => {
    const selBrand = normalizeForMatch(brand);
    const selName = normalizeForMatch(name);
    const map = new Map<string, { value: string; count: number; ctx: number }>();
    for (const p of catalogForSuggestions) {
      const f = (p.flavor || "").trim();
      if (!f) continue;
      const sameName = !!selName && normalizeForMatch(p.name || "") === selName;
      const sameBrand = !!selBrand && normalizeForMatch(p.brand || "") === selBrand;
      const ctx = sameName && sameBrand ? 2 : sameName || sameBrand ? 1 : 0;
      const k = normalizeForMatch(f);
      const cur = map.get(k);
      if (cur) { cur.count++; cur.ctx = Math.max(cur.ctx, ctx); } else map.set(k, { value: f, count: 1, ctx });
    }
    return Array.from(map.values()).map(o => ({
      value: o.value,
      hint: o.ctx === 2 ? "neste produto" : o.ctx === 1 ? "relacionada" : undefined,
      priority: o.ctx * 100000 + o.count,
    }));
  }, [catalogForSuggestions, brand, name]);

  const handleAddVariantRow = () => {
    setNewModelVariants(prev => [
      ...prev,
      { id: `${Date.now()}_${Math.random().toString(36).substring(2, 7)}`, name: '', stock: '' }
    ]);
  };

  const handleRemoveVariantRow = (index: number) => {
    setNewModelVariants(prev => prev.filter((_, i) => i !== index));
  };

  const handleUpdateVariantRow = (index: number, field: 'name' | 'stock', value: string) => {
    setNewModelVariants(prev => prev.map((item, i) => i === index ? { ...item, [field]: value } : item));
  };

  const handleCloseNewProductModal = () => {
    if (submitting) return;
    setShowNewProductModal(false);
    setName(""); setBrand(""); setPrice(""); setCostPrice(""); setPuffs("");
    setImageFile(null); setImagePreview("");
    setNewModelVariants([{ id: '1', name: '', stock: '' }]);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // Upload state
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string>("");
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Estado para upload de imagem no Hover do Modelo
  const [uploadingGroupKey, setUploadingGroupKey] = useState<string | null>(null);

  // Modal para Adicionar Sabor a um Modelo Existente
  const [addingFlavorGroup, setAddingFlavorGroup] = useState<any | null>(null);
  const [newFlavorName, setNewFlavorName] = useState("");
  const [newFlavorStock, setNewFlavorStock] = useState("");
  const [submittingFlavor, setSubmittingFlavor] = useState(false);

  // Filtros ERP Limpos (Marca + Status de Estoque por Sabor)
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedBrand, setSelectedBrand] = useState<string | null>(null);
  const [filterTab, setFilterTab] = useState<"TODOS" | "EM_ESTOQUE" | "BAIXO_ESTOQUE" | "SEM_ESTOQUE">("TODOS");

  // Estado para grupos expandidos no Accordion
  const [expandedGroupKeys, setExpandedGroupKeys] = useState<Record<string, boolean>>({});

  // Função de validação e conversão monetária (suporta '35', '35.00', '35,00', '89,90')
  const parseMonetaryInput = (val: string): number | null => {
    if (val === null || val === undefined) return null;
    const trimmed = val.toString().trim().replace(/\s/g, '').replace(',', '.');
    if (!trimmed) return null;
    const num = parseFloat(trimmed);
    if (isNaN(num) || !isFinite(num) || num < 0) return null;
    return Math.round(num * 100) / 100;
  };

  // Estado para o menu de 3 pontos do grupo/modelo
  const [activeGroupMenuKey, setActiveGroupMenuKey] = useState<string | null>(null);

  // Estado para Modal de Edição de Preço/Custo em Lote por Grupo
  const [editingGroup, setEditingGroup] = useState<any | null>(null);
  const [batchPrice, setBatchPrice] = useState<string>("");
  const [batchCostPrice, setBatchCostPrice] = useState<string>("");
  const [isSavingBatchPrice, setIsSavingBatchPrice] = useState(false);

  // Estado para Modal de Edição Completa do Produto (Marca, Modelo, Puffs, Preço, Custo, Imagem)
  const [editingFullProduct, setEditingFullProduct] = useState<any | null>(null);
  const [editBrand, setEditBrand] = useState("");
  const [editName, setEditName] = useState("");
  const [editPuffs, setEditPuffs] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [editCostPrice, setEditCostPrice] = useState("");
  const [editImageFile, setEditImageFile] = useState<File | null>(null);
  const [editImagePreview, setEditImagePreview] = useState("");
  const [isSavingFullProduct, setIsSavingFullProduct] = useState(false);
  const editFileInputRef = useRef<HTMLInputElement>(null);

  // Estado para Edição de Preço/Custo de Sabor / Variação Individual
  const [isEditingSingleSkuPrice, setIsEditingSingleSkuPrice] = useState(false);
  const [singleSkuPriceInput, setSingleSkuPriceInput] = useState("");
  const [singleSkuCostInput, setSingleSkuCostInput] = useState("");
  const [isSavingSingleSkuPrice, setIsSavingSingleSkuPrice] = useState(false);

  // Estado para Pop-up de Edição de Estoque por Sabor
  const [editingStockSku, setEditingStockSku] = useState<any | null>(null);
  const [newStockValue, setNewStockValue] = useState<string>("");

  // Estado para Gaveta Lateral (Drawer) de Detalhes do SKU
  const [selectedDrawerSKU, setSelectedDrawerSKU] = useState<any | null>(null);

  // Estado para Modal Card dedicado de Gestão de Sabores por Modelo
  const [viewingFlavorsGroup, setViewingFlavorsGroup] = useState<any | null>(null);

  // Estado para modelo expandido no Ranking de Vendas por Modelo
  const [expandedRankingModelKey, setExpandedRankingModelKey] = useState<string | null>(null);

  // Estado para Alterações Pendentes de Estoque (Botão Salvar no Canto Inferior Direito)
  const [pendingStockChanges, setPendingStockChanges] = useState<Record<string, number>>({});
  const pendingStockChangesRef = useRef<Record<string, number>>({});
  const originalDbStockRef = useRef<Record<string, number>>({});
  const [isSavingStock, setIsSavingStock] = useState(false);

  useEffect(() => {
    pendingStockChangesRef.current = pendingStockChanges;
  }, [pendingStockChanges]);

  // Estado para Modal de Ranking Completo de Vendas
  const [showFullRankingModal, setShowFullRankingModal] = useState(false);
  const [rankingSearchQuery, setRankingSearchQuery] = useState("");

  // Estado para Modal de Pré-visualização do Catálogo Público (Front do Cliente)
  const [showCatalogPreviewModal, setShowCatalogPreviewModal] = useState(false);
  const [previewDevice, setPreviewDevice] = useState<'mobile' | 'desktop'>('mobile');
  const [copiedCatalogLink, setCopiedCatalogLink] = useState(false);

  const catalogUrl = window.location.port === '5174' ? `${window.location.protocol}//${window.location.hostname}:5175` : `${window.location.origin}/catalogo`;

  const handleCopyCatalogLink = () => {
    try {
      navigator.clipboard.writeText(catalogUrl);
      setCopiedCatalogLink(true);
      setTimeout(() => setCopiedCatalogLink(false), 2500);
    } catch (e) {
      console.warn('Erro ao copiar link:', e);
    }
  };

  const handleShareWhatsAppCatalog = () => {
    const text = `Confira nosso catálogo oficial de produtos atualizado e faça seu pedido online:\n${catalogUrl}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  };

  // ─── Helpers ────────────────────────────────────────────
  const getGroupDisplayName = (brand: string, name: string) => {
    const b = (brand || '').trim();
    const n = (name || '').trim();
    if (!b) return n;
    if (!n) return b;
    if (n.toLowerCase().startsWith(b.toLowerCase())) return n;
    return `${b} ${n}`;
  };

  // ─── Copiar Tabela de Estoque Formatada para WhatsApp (Modelo + Preço + Sabores) ───
  const generateAvailableStockText = (): string => {
    const groupsMap = new Map<string, {
      brand: string;
      name: string;
      modelTitle: string;
      price: number;
      flavors: Set<string>;
    }>();

    (products || []).forEach((p: any) => {
      // 1. Somente produtos ativos
      if (p.is_active === false) return;

      // 2. Somente estoque real >= 1
      const stockQty = typeof p.stock === "number" ? p.stock : parseInt(p.stock, 10);
      if (isNaN(stockQty) || stockQty < 1) return;

      // 3. Somente sabores válidos e reais (sem placeholders artificiais)
      const rawFlavor = (p.flavor || "").trim();
      if (!rawFlavor) return;
      const lowerFlavor = rawFlavor.toLowerCase();
      if (lowerFlavor === "padrão" || lowerFlavor === "padrao" || lowerFlavor === "sem sabor") return;

      // 4. Marca e modelo válidos
      const brand = (p.brand || "").trim();
      if (brand === "__STORE_CONFIG__") return;
      const name = (p.name || "").trim();
      if (!name && !brand) return;

      const groupKey = `${brand.toLowerCase()}__${name.toLowerCase()}`;
      const modelTitle = getGroupDisplayName(brand, name).toUpperCase();
      const productPrice = typeof p.price === "number" ? p.price : parseFloat(String(p.price || 0));

      if (!groupsMap.has(groupKey)) {
        groupsMap.set(groupKey, {
          brand,
          name,
          modelTitle,
          price: productPrice > 0 ? productPrice : 0,
          flavors: new Set<string>()
        });
      } else {
        const existingGroup = groupsMap.get(groupKey)!;
        if (existingGroup.price <= 0 && productPrice > 0) {
          existingGroup.price = productPrice;
        }
      }

      groupsMap.get(groupKey)!.flavors.add(rawFlavor);
    });

    if (groupsMap.size === 0) {
      return "Nenhum produto disponível no momento.";
    }

    // Ordenação alfabética dos modelos (marca e nome)
    const sortedGroups = Array.from(groupsMap.values()).sort((a, b) =>
      a.brand.localeCompare(b.brand, "pt-BR") || a.name.localeCompare(b.name, "pt-BR")
    );

    const sections: string[] = [];

    sortedGroups.forEach((group) => {
      // Ordenação alfabética dos sabores
      const sortedFlavors = Array.from(group.flavors).sort((a, b) =>
        a.localeCompare(b, "pt-BR")
      );

      if (sortedFlavors.length === 0) return;

      const formattedPrice = group.price > 0
        ? `R$ ${group.price.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
        : "";

      const header = formattedPrice
        ? `*${group.modelTitle} — ${formattedPrice}*`
        : `*${group.modelTitle}*`;

      const lines: string[] = [header];
      sortedFlavors.forEach((flavor) => {
        lines.push(`• ${flavor}`);
      });

      sections.push(lines.join("\n"));
    });

    return sections.join("\n\n");
  };

  const handleCopyAvailableStock = async () => {
    const text = generateAvailableStockText();
    let copied = false;

    if (typeof navigator !== "undefined" && navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch (e) {
        console.warn("navigator.clipboard falhou, tentando fallback textarea:", e);
      }
    }

    if (!copied) {
      try {
        const textArea = document.createElement("textarea");
        textArea.value = text;
        textArea.style.position = "fixed";
        textArea.style.left = "-999999px";
        textArea.style.top = "-999999px";
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        copied = document.execCommand("copy");
        document.body.removeChild(textArea);
      } catch (err) {
        console.error("Erro no fallback de cópia:", err);
      }
    }

    setCopiedStockFeedback(true);
    setTimeout(() => {
      setCopiedStockFeedback(false);
    }, 2500);
  };

  const compressImage = (file: File, maxWidth = 500, quality = 0.75): Promise<string> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          let width = img.width;
          let height = img.height;
          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx?.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL("image/jpeg", quality));
        };
        img.src = event.target?.result as string;
      };
      reader.readAsDataURL(file);
    });
  };

  const uploadProductImage = async (file: File): Promise<string> => {
    try {
      const compressedBase64 = await compressImage(file);
      const blob = await (await fetch(compressedBase64)).blob();
      const fileExt = "jpg";
      const fileName = `${Date.now()}_${Math.random().toString(36).substring(7)}.${fileExt}`;
      const filePath = `product_images/${fileName}`;

      const { error: uploadErr } = await supabase.storage
        .from("products")
        .upload(filePath, blob, { contentType: "image/jpeg", upsert: true });

      if (uploadErr) return compressedBase64;
      const { data: publicUrlData } = supabase.storage.from("products").getPublicUrl(filePath);
      return publicUrlData?.publicUrl || compressedBase64;
    } catch (e) {
      return await compressImage(file);
    }
  };

  const processSelectedFile = (file: File) => {
    setImageFile(file);
    const reader = new FileReader();
    reader.onloadend = () => setImagePreview(reader.result as string);
    reader.readAsDataURL(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processSelectedFile(file);
  };
  const handleImageChange = handleFileChange;

  const handleDragOver = (e: React.DragEvent) => { e.preventDefault(); setIsDragging(true); };
  const handleDragLeave = (e: React.DragEvent) => { e.preventDefault(); setIsDragging(false); };
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault(); setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith("image/")) processSelectedFile(file);
  };

  // ─── Otimização de Performance, Cache de Imagens e Debounce ─────────────
  const productImageCacheRef = useRef<Record<string, string>>({});
  const isFetchingRef = useRef(false);
  const hasPendingFetchRef = useRef(false);
  const realtimeDebounceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const lastCategoryUpdateAtRef = useRef<number>(0);

  // Reidrata o cache em memória a partir do sessionStorage na montagem
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(STOCK_MODEL_IMAGES_CACHE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        productImageCacheRef.current = { ...parsed, ...productImageCacheRef.current };
      }
    } catch (e) {}
  }, []);

  // ─── Carregamento Assíncrono Não-Bloqueante de Imagens em Background ─────
  // Busca apenas 1 imagem por modelo único (24 modelos em vez de 98 sabores repetidos),
  // sem travar o boot e reduzindo a consulta principal de 3.75MB para 34KB (-99.1%).
  const fetchImagesInBackground = async (items: any[]) => {
    if (!items || items.length === 0) return;

    const modelToIdsMap: Record<string, string[]> = {};
    items.forEach((p: any) => {
      const brandName = (p.brand || "Genérico").trim();
      const modelName = (p.name || "Pod").trim();
      const groupKey = `${brandName.toLowerCase()}__${modelName.toLowerCase()}`;
      if (!productImageCacheRef.current[groupKey]) {
        if (!modelToIdsMap[groupKey]) modelToIdsMap[groupKey] = [];
        modelToIdsMap[groupKey].push(p.id);
      }
    });

    const groupKeys = Object.keys(modelToIdsMap);
    const repIds = groupKeys.map(k => modelToIdsMap[k][0]).filter(Boolean);
    if (repIds.length === 0) return;

    try {
      const newImages: Record<string, string> = {};
      const foundKeys = new Set<string>();

      const processRecords = (records: any[] | null) => {
        if (!records || records.length === 0) return;
        records.forEach((rec: any) => {
          if (rec.image_url) {
            const brandName = (rec.brand || "Genérico").trim();
            const modelName = (rec.name || "Pod").trim();
            const gKey = `${brandName.toLowerCase()}__${modelName.toLowerCase()}`;
            productImageCacheRef.current[gKey] = rec.image_url;
            productImageCacheRef.current[rec.id] = rec.image_url;
            newImages[gKey] = rec.image_url;
            foundKeys.add(gKey);
          }
        });
      };

      const { data: imgRecords, error: imgError } = await supabase
        .from("smoking_products")
        .select("id, brand, name, image_url")
        .in("id", repIds)
        .not("image_url", "is", null)
        .neq("image_url", "");

      if (imgError) {
        console.warn("[SupplyChain] Aviso ao carregar imagens em background:", imgError.message);
        return;
      }

      processRecords(imgRecords);

      // Fallback para variantes irmãs caso o 1º sabor do modelo estivesse sem foto
      const fallbackIds: string[] = [];
      groupKeys.forEach(gKey => {
        if (!foundKeys.has(gKey) && modelToIdsMap[gKey].length > 1) {
          fallbackIds.push(...modelToIdsMap[gKey].slice(1));
        }
      });

      if (fallbackIds.length > 0) {
        const { data: siblingRecords } = await supabase
          .from("smoking_products")
          .select("id, brand, name, image_url")
          .in("id", fallbackIds)
          .not("image_url", "is", null)
          .neq("image_url", "");
        processRecords(siblingRecords);
      }

      if (Object.keys(newImages).length > 0) {
        setModelImagesMap(prev => {
          const updated = { ...prev, ...newImages };
          try {
            sessionStorage.setItem(STOCK_MODEL_IMAGES_CACHE_KEY, JSON.stringify(updated));
          } catch (e) {}
          return updated;
        });
      }
    } catch (imgErr) {
      console.warn("[SupplyChain] Erro não-bloqueante no background de imagens:", imgErr);
    }
  };

  // ─── Data Fetching ──────────────────────────────────────
  const fetchData = async (forceRefreshImages = false) => {
    // Evita chamadas concorrentes duplicadas que sobrecarregam o pool do Supabase
    if (isFetchingRef.current) {
      hasPendingFetchRef.current = true;
      return;
    }
    isFetchingRef.current = true;

    const targetCompanyId = company?.id || '';
    if (!targetCompanyId) {
      isFetchingRef.current = false;
      setLoading(false);
      return;
    }
    try {
      // A consulta principal de produtos SEMPRE seleciona colunas essenciais leves,
      // eliminando ~3.7 MB de Base64 duplicados que travavam o carregamento inicial (redução de 99.1%)
      const productsSelectCols = "id, name, brand, flavor, price, cost_price, stock, puffs, is_active, created_at, company_id";

      const isOfficialStore = targetCompanyId === 'd7e1c479-32b4-40b8-b2d7-42fe4db1f8b5';

      let productsQuery = supabase
        .from("smoking_products")
        .select(productsSelectCols)
        .neq("brand", "__STORE_CONFIG__")
        .order("created_at", { ascending: false })
        .order("id", { ascending: true });

      if (isOfficialStore) {
        productsQuery = productsQuery.or(`company_id.eq.${targetCompanyId},company_id.is.null`);
      } else {
        productsQuery = productsQuery.eq("company_id", targetCompanyId);
      }

      let ordersQuery = supabase
        .from("smoking_orders")
        .select("items, delivery_status, client_phone, client_name, created_at")
        .neq("delivery_status", "CANCELADO");

      if (isOfficialStore) {
        ordersQuery = ordersQuery.or(`company_id.eq.${targetCompanyId},company_id.is.null`);
      } else {
        ordersQuery = ordersQuery.eq("company_id", targetCompanyId);
      }

      // Executa todas as consultas ao Supabase em paralelo para carregamento ultrarrápido
      const [prodRes, ordersRes, costsMap, cats, catMapRes, compRes] = await Promise.all([
        productsQuery,
        ordersQuery,
        fetchProductCostsMap(targetCompanyId),
        fetchCategories(targetCompanyId),
        fetchProductCategoryMappings(targetCompanyId),
        supabase
          .from("companies")
          .select("payment_gateway")
          .eq("id", targetCompanyId)
          .maybeSingle()
      ]);

      const prodData = prodRes.data;
      const realOrders = ordersRes.data;
      const compData = compRes?.data;
      if (costsMap) setCostsMap(costsMap);

      if (compData?.payment_gateway && typeof compData.payment_gateway === "object") {
        const gw = compData.payment_gateway;
        const legacyAutoHide = Boolean(gw.auto_hide_out_of_stock);
        setHideOutOfStockProducts(gw.hide_out_of_stock_products !== undefined ? Boolean(gw.hide_out_of_stock_products) : legacyAutoHide);
        setHideOutOfStockVariants(gw.hide_out_of_stock_variants !== undefined ? Boolean(gw.hide_out_of_stock_variants) : legacyAutoHide);
      }

      if (realOrders) {
        setRawOrdersList(realOrders);
      }

      let realSalesList: any[] = [];
      if (realOrders && realOrders.length > 0) {
        const flavorSalesMap: Record<string, { product_name: string; flavor: string; total_sold: number }> = {};
        realOrders.forEach((ord: any) => {
          const phone = (ord.client_phone || "").trim();
          const name = (ord.client_name || "").trim().toLowerCase();
          // Ignorar estritamente dados de configuracao interna de sistema (Best Sellers, Product Costs, etc.)
          if (
            phone.startsWith("__SYSTEM_") ||
            name.includes("system config") ||
            name.includes("system_config")
          ) {
            return;
          }

          if (ord.items && Array.isArray(ord.items)) {
            ord.items.forEach((it: any) => {
              const pName = it.name || it.product_name || 'Pod';
              const fName = it.flavor || '';
              const qty = parseInt(it.quantity) || 1;
              const key = `${pName.toLowerCase()}__${fName.toLowerCase()}`;
              if (!flavorSalesMap[key]) {
                flavorSalesMap[key] = { product_name: pName, flavor: fName, total_sold: 0 };
              }
              flavorSalesMap[key].total_sold += qty;
            });
          }
        });
        realSalesList = Object.values(flavorSalesMap);
      }

      if (prodData) {
        const mergedProducts = prodData.map((p: any) => {
          const brandName = (p.brand || "Genérico").trim();
          const modelName = (p.name || "Pod").trim();
          const groupKey = `${brandName.toLowerCase()}__${modelName.toLowerCase()}`;
          const cleanKey = `${brandName.toLowerCase().replace(/\s+/g, '')}__${modelName.toLowerCase().replace(/\s+/g, '')}`;

          let costVal: number | null = null;
          if (p.cost_price !== null && p.cost_price !== undefined && parseFloat(p.cost_price) > 0) {
            costVal = parseFloat(p.cost_price);
          } else if (costsMap[p.id] && costsMap[p.id] > 0) {
            costVal = costsMap[p.id];
          } else if (costsMap[groupKey] && costsMap[groupKey] > 0) {
            costVal = costsMap[groupKey];
          } else if (costsMap[cleanKey] && costsMap[cleanKey] > 0) {
            costVal = costsMap[cleanKey];
          }

          const dbStockVal = typeof p.stock === "number" ? p.stock : parseInt(p.stock) || 0;
          originalDbStockRef.current[p.id] = dbStockVal;
          const stagedStock = pendingStockChangesRef.current[p.id];
          const cachedImg = modelImagesMap[groupKey] || productImageCacheRef.current[groupKey] || productImageCacheRef.current[p.id] || "";
          const finalImageUrl = p.image_url || cachedImg;

          return {
            ...p,
            image_url: finalImageUrl,
            cost_price: costVal,
            stock: stagedStock !== undefined ? stagedStock : dbStockVal
          };
        });
        setProducts(mergedProducts);
        // Carrega as imagens em background sem bloquear o boot
        fetchImagesInBackground(prodData);
      }
      setTopSelling(realSalesList);

      setCategoriesList(cats || []);
      if (Date.now() - lastCategoryUpdateAtRef.current > 2500) {
        setCategoryMappings(catMapRes?.productMap || {});
      }
    } catch (err) {
      console.error("Erro ao carregar dados do Supabase:", err);
    } finally {
      setLoading(false);
      isFetchingRef.current = false;
      // Se houve requisição enfileirada durante a execução, executa uma última vez de forma limpa
      if (hasPendingFetchRef.current) {
        hasPendingFetchRef.current = false;
        fetchData(false);
      }
    }
  };

  useEffect(() => {
    fetchData(true); // Carga inicial completa com imagens

    const debouncedRealtimeFetch = () => {
      if (realtimeDebounceTimerRef.current) {
        clearTimeout(realtimeDebounceTimerRef.current);
      }
      realtimeDebounceTimerRef.current = setTimeout(() => {
        fetchData(false); // Refetch leve sem rebaixar os 3.5MB de imagens
      }, 500);
    };

    // Inscrição Realtime no Supabase para atualização com Debounce protetor
    const targetCompanyId = company?.id || '';
    if (!targetCompanyId) return;
    const channel = supabase
      .channel(`supply_chain_realtime_${targetCompanyId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "smoking_products" }, () => {
        debouncedRealtimeFetch();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "smoking_orders" }, () => {
        debouncedRealtimeFetch();
      })
      .subscribe();

    return () => {
      if (realtimeDebounceTimerRef.current) {
        clearTimeout(realtimeDebounceTimerRef.current);
      }
      supabase.removeChannel(channel);
    };
  }, [company?.id]);

  // ─── Handlers ───────────────────────────────────────────
  const handleAddProduct = async (e: React.FormEvent) => {
    e.preventDefault();

    const parsedPrice = parseMonetaryInput(price);
    if (parsedPrice === null || parsedPrice <= 0) {
      alert("Por favor, informe um Preço de Venda válido e maior que zero (ex: 104,90).");
      return;
    }

    let parsedCost: number | null = null;
    if (costPrice.trim() !== "") {
      parsedCost = parseMonetaryInput(costPrice);
      if (parsedCost === null) {
        alert("Por favor, informe um Custo de Reposição numérico válido (ex: 35,00).");
        return;
      }
      if (parsedCost < 0) {
        alert("O Custo de Reposição não pode ser um número negativo.");
        return;
      }
    }
    const finalCostVal = parsedCost !== null ? parsedCost : 0;

    if (!name.trim()) {
      alert("Por favor, informe o Modelo do produto.");
      return;
    }

    const newBrandName = brand.trim() || "Genérico";
    const newModelName = name.trim();
    const newPuffsVal = parseInt(puffs) || 5000;
    const targetCompanyId = company?.id || '';
    if (!targetCompanyId) {
      alert("Sessão da empresa não identificada. Recarregue a página.");
      return;
    }
    const groupKey = `${newBrandName.toLowerCase()}__${newModelName.toLowerCase()}`;

    // Validar duplicidade de modelo existente
    if (groupedMap[groupKey]) {
      alert(`Já existe um modelo cadastrado com a marca "${newBrandName}" e modelo "${newModelName}".\nPara adicionar mais sabores a este produto, localize-o no Estoque e utilize a opção "Adicionar Sabor".`);
      return;
    }

    // Processar e validar lista de sabores / variantes
    const validVariants = newModelVariants
      .map(v => ({ name: v.name.trim(), stock: parseInt(v.stock) || 0 }))
      .filter(v => v.name.length > 0);

    // REGRA ESTRUTURAL: Bloquear cadastro se nenhum sabor válido for informado
    if (validVariants.length === 0) {
      alert("Adicione pelo menos um sabor para cadastrar este modelo.");
      return;
    }

    // Validar duplicidade de sabores na lista informada
    const flavorNamesSeen = new Set<string>();
    for (const v of validVariants) {
      const lower = v.name.toLowerCase();
      if (flavorNamesSeen.has(lower)) {
        alert(`O sabor "${v.name}" foi informado mais de uma vez. Por favor, remova ou altere o sabor duplicado.`);
        return;
      }
      flavorNamesSeen.add(lower);
    }

    const flavorsToCreate = validVariants;

    setSubmitting(true);
    try {
      let imageUrl = "";
      if (imageFile) {
        imageUrl = await uploadProductImage(imageFile);
      }

      // Persiste o custo no localStorage sob a chave do grupo/modelo
      try {
        localStorage.setItem(`smk_cost_${groupKey}`, finalCostVal.toString());
      } catch (e) {
        console.warn("Erro ao salvar custo localmente:", e);
      }

      // Preparar payload de inserção para todas as variantes
      const rowsToInsert = flavorsToCreate.map(f => ({
        name: newModelName,
        brand: newBrandName,
        flavor: f.name,
        price: parsedPrice,
        cost_price: finalCostVal,
        stock: f.stock,
        puffs: newPuffsVal,
        image_url: imageUrl,
        is_active: true,
        company_id: targetCompanyId,
      }));

      // Garante que o vínculo company_users existe no Supabase antes de inserir
      if (company?.id) {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          try {
            await supabase.from("companies").upsert({
              id: company.id, name: company.name || 'Minha Loja', email: session.user.email || '', onboarding_done: true
            }, { onConflict: 'id' });
          } catch (e) {}

          try {
            await supabase.from("company_users").upsert({
              company_id: company.id, auth_user_id: session.user.id, name: 'Administrador', email: session.user.email || '', role: 'admin'
            }, { onConflict: 'company_id,auth_user_id' });
          } catch (e) {}
        }
      }

      if (!checkCatalogLimitOrOpenUpgrade(rowsToInsert.length)) {
        setSubmitting(false);
        return;
      }

      let { data, error } = await supabase.from("smoking_products").insert(rowsToInsert).select();

      if (error && (error.message?.includes("cost_price") || error.code === "PGRST204")) {
        const fallbackRows = rowsToInsert.map(({ cost_price, ...rest }) => rest);
        const fallbackRes = await supabase.from("smoking_products").insert(fallbackRows).select();
        data = fallbackRes.data; error = fallbackRes.error;
      }

      if (error) {
        console.error("Erro do Supabase ao cadastrar produto:", error);
        if (String(error.message || "").includes("LIMIT_GESTAO_25_EXCEEDED")) {
          checkCatalogLimitOrOpenUpgrade(maxCatalogItems ? maxCatalogItems + 1 : 1);
          return;
        }
        alert("Não foi possível cadastrar o produto no banco de dados. Tente novamente.");
        return;
      }

      const insertedProducts = (data && Array.isArray(data)) ? data : [];
      const insertedIds = insertedProducts.map((p: any) => p.id);

      // CRÍTICO: Registrar imagem no cache local imediatamente para todos os IDs criados
      if (imageUrl) {
        insertedIds.forEach((id: string) => {
          productImageCacheRef.current[id] = imageUrl;
        });
        productImageCacheRef.current[groupKey] = imageUrl;
        setModelImagesMap(prev => {
          const updated = { ...prev, [groupKey]: imageUrl };
          try { sessionStorage.setItem(STOCK_MODEL_IMAGES_CACHE_KEY, JSON.stringify(updated)); } catch (e) {}
          return updated;
        });
      }

      // Persistir custo no sistema de custos
      if (finalCostVal > 0 && insertedIds.length > 0) {
        try {
          await updateProductCost({
            modelKey: groupKey,
            productIds: insertedIds,
            costPrice: finalCostVal,
            companyId: targetCompanyId
          });
        } catch (e) {
          console.warn("Aviso ao salvar custo do produto:", e);
        }
      }

      // Atualização otimista no estado local
      const createdItems = insertedProducts.length > 0
        ? insertedProducts.map((p: any) => ({
            ...p,
            cost_price: finalCostVal,
            image_url: imageUrl || p.image_url || ""
          }))
        : rowsToInsert.map((r, i) => ({
            id: `prod-${Date.now()}-${i}`,
            ...r,
            created_at: new Date().toISOString()
          }));

      setProducts(prev => [...createdItems, ...prev]);

      // Limpar formulário e fechar modal
      setName(""); setBrand(""); setPrice(""); setCostPrice(""); setPuffs("");
      setImageFile(null); setImagePreview("");
      setNewModelVariants([{ id: '1', name: '', stock: '' }]);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setShowNewProductModal(false);

      alert(`Modelo "${getGroupDisplayName(newBrandName, newModelName)}" cadastrado com sucesso com ${flavorsToCreate.length} sabor(es)!`);

      broadcastLiveCatalogSync({ type: "IMAGES_UPDATED", company_id: targetCompanyId });

      // Forçar recarregamento completo dos dados incluindo imagens
      await fetchData(true);
    } catch (err: any) {
      console.error("Erro inesperado ao cadastrar produto:", err);
      alert("Não foi possível cadastrar o produto. Tente novamente.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateGroupImage = async (group: any, file: File) => {
    setUploadingGroupKey(group.groupKey);
    try {
      const newImageUrl = await uploadProductImage(file);
      const ids = group.flavors.map((f: any) => f.id);
      ids.forEach((id: string) => {
        productImageCacheRef.current[id] = newImageUrl;
      });
      productImageCacheRef.current[group.groupKey] = newImageUrl;
      setModelImagesMap(prev => {
        const updated = { ...prev, [group.groupKey]: newImageUrl };
        try { sessionStorage.setItem(STOCK_MODEL_IMAGES_CACHE_KEY, JSON.stringify(updated)); } catch (e) {}
        return updated;
      });
      setProducts(prev => prev.map(p => ids.includes(p.id) ? { ...p, image_url: newImageUrl } : p));
      const { error: imgUpdateErr } = await supabase
        .from("smoking_products")
        .update({ image_url: newImageUrl })
        .in("id", ids)
        .eq("company_id", targetCompanyId);
      if (imgUpdateErr) {
        console.error("Erro ao persistir imagem do modelo no Supabase:", imgUpdateErr);
        alert("Não foi possível salvar a foto no banco de dados. Tente novamente.");
        fetchData(false);
        return;
      }
      broadcastLiveCatalogSync({ type: "IMAGES_UPDATED", company_id: targetCompanyId });
    } catch (err) {
      console.error("Erro ao atualizar imagem do modelo:", err);
      fetchData(false);
    } finally {
      setUploadingGroupKey(null);
    }
  };

  const handleAddFlavorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addingFlavorGroup || !newFlavorName.trim()) {
      alert("Por favor, informe o nome do sabor.");
      return;
    }

    const addedName = newFlavorName.trim();
    const modelName = getGroupDisplayName(addingFlavorGroup.brand, addingFlavorGroup.name);
    const initialStock = parseInt(newFlavorStock) || 0;

    const confirmSave = window.confirm(
      `Deseja salvar o sabor "${addedName}" (${initialStock} un. em estoque) no modelo ${modelName} e atualizar o cardápio digital agora?\n\nClique em [OK] para salvar ou [Cancelar] para descartar.`
    );

    if (!confirmSave) {
      setAddingFlavorGroup(null);
      setNewFlavorName("");
      setNewFlavorStock("");
      return;
    }

    if (!checkCatalogLimitOrOpenUpgrade(1)) {
      return;
    }

    setSubmittingFlavor(true);
    try {
      let insertPayload: any = {
        name: addingFlavorGroup.name, brand: addingFlavorGroup.brand,
        flavor: addedName, price: addingFlavorGroup.price,
        cost_price: addingFlavorGroup.cost_price || 0,
        stock: initialStock, puffs: addingFlavorGroup.puffs || 5000,
        image_url: addingFlavorGroup.image_url || "", is_active: true,
        company_id: company?.id || null,
      };
      let { data, error } = await supabase.from("smoking_products").insert(insertPayload).select();
      if (error && (error.message?.includes("cost_price") || error.code === "PGRST204")) {
        delete insertPayload.cost_price;
        const fallbackRes = await supabase.from("smoking_products").insert(insertPayload).select();
        data = fallbackRes.data; error = fallbackRes.error;
      }
      if (error) {
        if (String(error.message || "").includes("LIMIT_GESTAO_25_EXCEEDED")) {
          checkCatalogLimitOrOpenUpgrade(maxCatalogItems ? maxCatalogItems + 1 : 1);
          return;
        }
        throw error;
      }

      const createdFlavor = (data && data[0]) ? data[0] : {
        id: `flavor-${Date.now()}`,
        name: addingFlavorGroup.name,
        brand: addingFlavorGroup.brand,
        flavor: addedName,
        price: addingFlavorGroup.price,
        cost_price: addingFlavorGroup.cost_price || 0,
        stock: initialStock,
        puffs: addingFlavorGroup.puffs || 5000,
        image_url: addingFlavorGroup.image_url || "",
        is_active: true,
        company_id: company?.id || null,
        created_at: new Date().toISOString()
      };

      if (createdFlavor.id && addingFlavorGroup.image_url) {
        productImageCacheRef.current[createdFlavor.id] = addingFlavorGroup.image_url;
      }

      setProducts(prev => [createdFlavor, ...prev]);
      setAddingFlavorGroup(null); 
      setNewFlavorName(""); 
      setNewFlavorStock("");
      alert(`Sabor "${addedName}" salvo com sucesso e atualizado no cardápio digital!`);
      await fetchData(true);
    } catch (err: any) {
      console.error(err);
      alert("Erro ao adicionar sabor: " + err.message);
    } finally {
      setSubmittingFlavor(false);
    }
  };

  const handleAddFlavorDirect = async (group: any, flavorName: string, initialStock: number): Promise<boolean> => {
    if (!group || !flavorName.trim()) {
      alert("Por favor, informe o nome do sabor.");
      return false;
    }
    if (!checkCatalogLimitOrOpenUpgrade(1)) {
      return false;
    }
    const addedName = flavorName.trim();
    try {
      let insertPayload: any = {
        name: group.name,
        brand: group.brand,
        flavor: addedName,
        price: group.price,
        cost_price: group.cost_price || 0,
        stock: initialStock,
        puffs: group.puffs || 5000,
        image_url: group.image_url || "",
        is_active: true,
        company_id: company?.id || null,
      };
      let { data, error } = await supabase.from("smoking_products").insert(insertPayload).select();
      if (error && (error.message?.includes("cost_price") || error.code === "PGRST204")) {
        delete insertPayload.cost_price;
        const fallbackRes = await supabase.from("smoking_products").insert(insertPayload).select();
        data = fallbackRes.data;
        error = fallbackRes.error;
      }
      if (error) {
        if (String(error.message || "").includes("LIMIT_GESTAO_25_EXCEEDED")) {
          checkCatalogLimitOrOpenUpgrade(maxCatalogItems ? maxCatalogItems + 1 : 1);
          return false;
        }
        throw error;
      }

      const createdFlavor = (data && data[0]) ? data[0] : {
        id: `flavor-${Date.now()}`,
        name: group.name,
        brand: group.brand,
        flavor: addedName,
        price: group.price,
        cost_price: group.cost_price || 0,
        stock: initialStock,
        puffs: group.puffs || 5000,
        image_url: group.image_url || "",
        is_active: true,
        company_id: company?.id || null,
        created_at: new Date().toISOString()
      };

      if (createdFlavor.id && group.image_url) {
        productImageCacheRef.current[createdFlavor.id] = group.image_url;
      }

      setProducts(prev => [createdFlavor, ...prev]);
      broadcastLiveCatalogSync({ type: "IMAGES_UPDATED", company_id: targetCompanyId });
      await fetchData(true);
      return true;
    } catch (err: any) {
      console.error(err);
      alert("Erro ao adicionar sabor: " + err.message);
      return false;
    }
  };

  const handleUpdateStock = (id: string, newStock: number) => {
    if (newStock < 0) return;
    const origStock = originalDbStockRef.current[id];
    const updated = { ...pendingStockChangesRef.current };
    if (origStock !== undefined && origStock === newStock) {
      delete updated[id];
    } else {
      updated[id] = newStock;
    }
    pendingStockChangesRef.current = updated;
    setPendingStockChanges(updated);
    setProducts(prev => prev.map(p => p.id === id ? { ...p, stock: newStock } : p));
    if (selectedDrawerSKU?.id === id) {
      setSelectedDrawerSKU((prev: any) => prev ? { ...prev, stock: newStock } : null);
    }
  };

  const handleSaveAllStockChanges = async (): Promise<boolean> => {
    const entries = Object.entries(pendingStockChangesRef.current);
    if (entries.length === 0) return true;
    setIsSavingStock(true);
    try {
      for (const [id, stock] of entries) {
        const prevDbStock = originalDbStockRef.current[id] !== undefined
          ? originalDbStockRef.current[id]
          : (parseInt(products.find((p: any) => p.id === id)?.stock) || 0);
        const updatePayload: any = stock > prevDbStock ? { stock, created_at: new Date().toISOString() } : { stock };
        let query = supabase.from("smoking_products").update(updatePayload).eq("id", id);
        if (company?.id) query = query.eq("company_id", company.id);
        const { data, error } = await query.select();
        if (error || !data || data.length === 0) {
          const fallbackRes = await supabase.from("smoking_products").update(updatePayload).eq("id", id).select();
          if (fallbackRes.error) {
            throw fallbackRes.error;
          }
        }
        originalDbStockRef.current[id] = stock;
      }
      pendingStockChangesRef.current = {};
      setPendingStockChanges({});
      invalidateSaleCatalogCache(targetCompanyId);
      invalidateFinanceCache();
      broadcastLiveCatalogSync({ type: "STOCK_UPDATED", company_id: targetCompanyId });
      await fetchData();
      return true;
    } catch (err: any) {
      console.error("Erro ao salvar alterações de estoque:", err);
      alert("Ocorreu um erro ao salvar as alterações de estoque: " + (err.message || "Falha na comunicação com o banco."));
      return false;
    } finally {
      setIsSavingStock(false);
    }
  };

  const handleDiscardStockChanges = async () => {
    pendingStockChangesRef.current = {};
    setPendingStockChanges({});
    await fetchData();
  };

  const handleSaveModalStock = async () => {
    if (!editingStockSku) return;
    const parsed = parseInt(newStockValue);
    if (!isNaN(parsed) && parsed >= 0) handleUpdateStock(editingStockSku.id, parsed);
    setEditingStockSku(null);
  };

  const handleToggleGroupActive = async (group: any) => {
    const ids = group.flavors.map((f: any) => f.id);
    const anyActive = group.flavors.some((f: any) => f.is_active);
    const newActiveState = !anyActive;
    try {
      setProducts(prev => prev.map(p => ids.includes(p.id) ? { ...p, is_active: newActiveState } : p));
      await supabase.from("smoking_products").update({ is_active: newActiveState }).in("id", ids).eq("company_id", targetCompanyId);
      broadcastLiveCatalogSync({ type: "STOCK_UPDATED", company_id: targetCompanyId });
    } catch (err) {
      console.error(err); fetchData();
    }
  };

  const handleDeleteGroup = async (group: any) => {
    const groupName = getGroupDisplayName(group.brand, group.name);
    if (!confirm(`ATENÇÃO: Deseja excluir permanentemente o modelo "${groupName}" e todos os seus ${group.flavors.length} sabores cadastrados?`)) return;
    const ids = group.flavors.map((f: any) => f.id);
    try {
      setProducts(prev => prev.filter(p => !ids.includes(p.id)));
      if (selectedDrawerSKU && ids.includes(selectedDrawerSKU.id)) setSelectedDrawerSKU(null);
      await supabase.from("smoking_products").delete().in("id", ids).eq("company_id", targetCompanyId);
    } catch (err) {
      console.error(err); fetchData();
    }
  };

  const handleSaveBatchGroupEdit = async () => {
    if (!editingGroup || isSavingBatchPrice) return;

    const parsedPrice = parseMonetaryInput(batchPrice);
    const parsedCost = parseMonetaryInput(batchCostPrice);

    if (parsedPrice === null && parsedCost === null) {
      alert("Por favor, insira um valor monetário válido e maior ou igual a zero.");
      return;
    }

    const targetCompanyId = company?.id || '';
    const ids = editingGroup.flavors.map((f: any) => f.id);
    if (!ids || ids.length === 0) {
      alert("Não foi possível identificar os produtos deste modelo.");
      return;
    }

    setIsSavingBatchPrice(true);

    let updatePayload: any = {};
    if (parsedPrice !== null) updatePayload.price = parsedPrice;
    if (parsedCost !== null) updatePayload.cost_price = parsedCost;

    if (parsedCost !== null && parsedCost > 0) {
      try {
        await updateProductCost({
          modelKey: editingGroup.groupKey,
          productIds: ids,
          costPrice: parsedCost,
          companyId: targetCompanyId
        });
        localStorage.setItem(`smk_cost_${editingGroup.groupKey}`, parsedCost.toString());
        ids.forEach((id: string) => localStorage.setItem(`smk_cost_${id}`, parsedCost.toString()));
      } catch (e) {
        console.warn("Erro ao salvar custo no Supabase DB / localStorage:", e);
      }
    }

    try {
      // 1. Atualização Otimista no Estado Local
      setProducts(prev => prev.map(p => ids.includes(p.id) ? { 
        ...p, 
        ...(parsedPrice !== null ? { price: parsedPrice } : {}),
        ...(parsedCost !== null ? { cost_price: parsedCost } : {})
      } : p));

      // 2. Persistência no Supabase estritamente por Empresa e IDs
      let query = supabase.from("smoking_products").update(updatePayload).in("id", ids);
      if (company?.id) query = query.eq("company_id", company.id);
      let { error } = await query;

      // Tratamento para caso a coluna cost_price não exista na tabela do Supabase
      if (error && (error.message?.includes("cost_price") || error.code === "PGRST204")) {
        const fallbackPayload = { ...updatePayload };
        delete fallbackPayload.cost_price;
        if (Object.keys(fallbackPayload).length > 0) {
          let retryQuery = supabase.from("smoking_products").update(fallbackPayload).in("id", ids);
          if (company?.id) retryQuery = retryQuery.eq("company_id", company.id);
          const fallbackRes = await retryQuery;
          error = fallbackRes.error;
        } else {
          error = null;
        }
      }

      if (error) {
        console.error("Erro do Supabase ao atualizar preços:", error);
        alert("Não foi possível atualizar o preço. Tente novamente.");
        await fetchData(false);
      } else {
        alert("Preço atualizado com sucesso.");
        await fetchData(false);
        setEditingGroup(null);
      }
    } catch (err: any) {
      console.error("Erro técnico inesperado ao salvar preço:", err);
      alert("Não foi possível atualizar o preço. Tente novamente.");
      await fetchData(false);
    } finally {
      setIsSavingBatchPrice(false);
    }
  };

  const handleSaveFullProductEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingFullProduct || isSavingFullProduct) return;

    const parsedPrice = parseMonetaryInput(editPrice);
    if (parsedPrice === null || parsedPrice <= 0) {
      alert("Por favor, informe um Preço de Venda válido e maior que zero (ex: 79,90).");
      return;
    }

    let parsedCost: number | null = null;
    if (editCostPrice.trim() !== "") {
      parsedCost = parseMonetaryInput(editCostPrice);
      if (parsedCost === null) {
        alert("Por favor, informe um Custo de Reposição numérico válido (ex: 42,00).");
        return;
      }
      if (parsedCost < 0) {
        alert("O Custo de Reposição não pode ser um número negativo.");
        return;
      }
    }
    const finalCostVal = parsedCost !== null ? parsedCost : null;

    if (!editName.trim()) {
      alert("Por favor, informe o Modelo do produto.");
      return;
    }

    const ids = editingFullProduct.flavors.map((f: any) => f.id);
    if (!ids || ids.length === 0) {
      alert("Não foi possível identificar os produtos deste modelo.");
      return;
    }

    setIsSavingFullProduct(true);

    try {
      let finalImageUrl = editingFullProduct.image_url || "";
      if (editImageFile) {
        finalImageUrl = await uploadProductImage(editImageFile);
      }

      const newBrandName = editBrand.trim() || "Genérico";
      const newModelName = editName.trim();
      const newPuffsVal = parseInt(editPuffs) || 5000;

      // 1. Atualização Otimista estrita no estado local (sem tocar em estoque ou campos não editados)
      setProducts(prev => prev.map(p => ids.includes(p.id) ? {
        ...p,
        brand: newBrandName,
        name: newModelName,
        puffs: newPuffsVal,
        ...(parsedPrice !== null ? { price: parsedPrice } : {}),
        ...(parsedCost !== null ? { cost_price: parsedCost } : {}),
        image_url: finalImageUrl
      } : p));

      const targetCompanyId = company?.id || '';
      const newGroupKey = `${newBrandName.toLowerCase()}__${newModelName.toLowerCase()}`;

      if (parsedCost !== null && parsedCost > 0) {
        await updateProductCost({
          modelKey: newGroupKey,
          productIds: ids,
          costPrice: parsedCost,
          companyId: targetCompanyId
        });
      }

      // 2. Atualizar Supabase enviando ESTRITAMENTE APENAS os campos editados (Partial Update Protegido)
      let updatePayload: any = {
        brand: newBrandName,
        name: newModelName,
        puffs: newPuffsVal,
        image_url: finalImageUrl
      };

      if (parsedPrice !== null) {
        updatePayload.price = parsedPrice;
      }
      if (parsedCost !== null) {
        updatePayload.cost_price = parsedCost;
      }

      ids.forEach((id: string) => {
        productImageCacheRef.current[id] = finalImageUrl;
      });

      let query = supabase.from("smoking_products").update(updatePayload).in("id", ids);
      if (company?.id) query = query.eq("company_id", company.id);
      let { error } = await query;

      if (error && (error.message?.includes("cost_price") || error.code === "PGRST204")) {
        const fallbackPayload = { ...updatePayload };
        delete fallbackPayload.cost_price;
        let retryQuery = supabase.from("smoking_products").update(fallbackPayload).in("id", ids);
        if (company?.id) retryQuery = retryQuery.eq("company_id", company.id);
        const fallbackRes = await retryQuery;
        error = fallbackRes.error;
      }

      if (error) {
        console.error("Erro do Supabase ao atualizar produto completo:", error);
        alert("Não foi possível salvar as alterações no banco de dados. Tente novamente.");
        await fetchData(false);
      } else {
        broadcastLiveCatalogSync({ type: "IMAGES_UPDATED", company_id: targetCompanyId });
        alert("Produto atualizado com sucesso.");
        await fetchData(false);
        setEditingFullProduct(null);
      }
    } catch (err: any) {
      console.error("Erro técnico inesperado ao editar produto:", err);
      alert("Não foi possível salvar as alterações do produto. Tente novamente.");
      await fetchData(false);
    } finally {
      setIsSavingFullProduct(false);
    }
  };

  const handleSaveFullProductEditDirect = async (payload: {
    group: any;
    brand: string;
    name: string;
    puffs: number;
    price: number;
    cost_price: number | null;
    imageFile: File | null;
  }): Promise<boolean> => {
    const { group, brand: newBrand, name: newName, puffs: newPuffs, price: newPrice, cost_price: newCost, imageFile } = payload;
    const ids = group.flavors.map((f: any) => f.id);
    if (!ids || ids.length === 0) {
      alert("Não foi possível identificar os produtos deste modelo.");
      return false;
    }

    try {
      let finalImageUrl = group.image_url || "";
      if (imageFile) {
        finalImageUrl = await uploadProductImage(imageFile);
      }

      const newBrandName = newBrand.trim() || "Genérico";
      const newModelName = newName.trim();
      const newPuffsVal = newPuffs || 5000;

      // 1. Atualização Otimista estrita no estado local
      setProducts(prev => prev.map(p => ids.includes(p.id) ? {
        ...p,
        brand: newBrandName,
        name: newModelName,
        puffs: newPuffsVal,
        price: newPrice,
        ...(newCost !== null ? { cost_price: newCost } : {}),
        image_url: finalImageUrl
      } : p));

      const targetCompanyId = company?.id || '';
      const newGroupKey = `${newBrandName.toLowerCase()}__${newModelName.toLowerCase()}`;

      if (newCost !== null && newCost > 0) {
        await updateProductCost({
          modelKey: newGroupKey,
          productIds: ids,
          costPrice: newCost,
          companyId: targetCompanyId
        });
      }

      let updatePayload: any = {
        brand: newBrandName,
        name: newModelName,
        puffs: newPuffsVal,
        price: newPrice,
        image_url: finalImageUrl
      };
      if (newCost !== null) {
        updatePayload.cost_price = newCost;
      }

      ids.forEach((id: string) => {
        productImageCacheRef.current[id] = finalImageUrl;
      });
      if (finalImageUrl) {
        productImageCacheRef.current[newGroupKey] = finalImageUrl;
        setModelImagesMap(prev => {
          const updated = { ...prev, [newGroupKey]: finalImageUrl };
          try { sessionStorage.setItem(STOCK_MODEL_IMAGES_CACHE_KEY, JSON.stringify(updated)); } catch (e) {}
          return updated;
        });
      }

      let query = supabase.from("smoking_products").update(updatePayload).in("id", ids);
      if (company?.id) query = query.eq("company_id", company.id);
      const { error } = await query;
      if (error) {
        console.error("Erro do Supabase ao atualizar produto:", error);
        alert("Não foi possível salvar as alterações no banco de dados. Tente novamente.");
        await fetchData(false);
        return false;
      }

      broadcastLiveCatalogSync({ type: "IMAGES_UPDATED", company_id: targetCompanyId });
      await fetchData(true);
      return true;
    } catch (err: any) {
      console.error("Erro ao salvar produto:", err);
      alert("Não foi possível salvar as alterações do produto: " + (err.message || "Erro desconhecido"));
      return false;
    }
  };

  const handleSaveSingleSkuPrice = async () => {
    if (!selectedDrawerSKU || isSavingSingleSkuPrice) return;

    const parsedPrice = parseMonetaryInput(singleSkuPriceInput);
    const parsedCost = parseMonetaryInput(singleSkuCostInput);

    if (parsedPrice === null && parsedCost === null) {
      alert("Por favor, insira um valor monetário válido e maior ou igual a zero.");
      return;
    }

    const skuId = selectedDrawerSKU.id;
    setIsSavingSingleSkuPrice(true);

    let updatePayload: any = {};
    if (parsedPrice !== null) updatePayload.price = parsedPrice;
    if (parsedCost !== null) updatePayload.cost_price = parsedCost;

    if (parsedCost !== null && parsedCost > 0) {
      try {
        const targetCompanyId = company?.id || '';
        const bName = selectedDrawerSKU.brand || 'Genérico';
        const mName = selectedDrawerSKU.name || 'Pod';
        const mKey = `${bName.trim().toLowerCase()}__${mName.trim().toLowerCase()}`;
        await updateProductCost({
          modelKey: mKey,
          productIds: [skuId],
          costPrice: parsedCost,
          companyId: targetCompanyId
        });
        localStorage.setItem(`smk_cost_${skuId}`, parsedCost.toString());
      } catch (e) {
        console.warn("Erro ao salvar custo individual no Supabase DB / localStorage:", e);
      }
    }

    try {
      // 1. Atualização Otimista no Estado Local (somente o SKU selecionado)
      setProducts(prev => prev.map(p => p.id === skuId ? {
        ...p,
        ...(parsedPrice !== null ? { price: parsedPrice } : {}),
        ...(parsedCost !== null ? { cost_price: parsedCost } : {})
      } : p));

      setSelectedDrawerSKU((prev: any) => prev ? {
        ...prev,
        ...(parsedPrice !== null ? { price: parsedPrice } : {}),
        ...(parsedCost !== null ? { cost_price: parsedCost } : {})
      } : null);

      // 2. Persistência no Supabase estritamente por ID da variação e Empresa
      let query = supabase.from("smoking_products").update(updatePayload).eq("id", skuId);
      if (company?.id) query = query.eq("company_id", company.id);
      let { error } = await query;

      if (error && (error.message?.includes("cost_price") || error.code === "PGRST204")) {
        const fallbackPayload = { ...updatePayload };
        delete fallbackPayload.cost_price;
        if (Object.keys(fallbackPayload).length > 0) {
          let retryQuery = supabase.from("smoking_products").update(fallbackPayload).eq("id", skuId);
          if (company?.id) retryQuery = retryQuery.eq("company_id", company.id);
          const fallbackRes = await retryQuery;
          error = fallbackRes.error;
        } else {
          error = null;
        }
      }

      if (error) {
        console.error("Erro do Supabase ao atualizar variação:", error);
        alert("Não foi possível atualizar o preço. Tente novamente.");
        await fetchData();
      } else {
        alert("Preço atualizado com sucesso.");
        await fetchData();
        setIsEditingSingleSkuPrice(false);
      }
    } catch (err: any) {
      console.error("Erro técnico ao salvar variação:", err);
      alert("Não foi possível atualizar o preço. Tente novamente.");
      await fetchData();
    } finally {
      setIsSavingSingleSkuPrice(false);
    }
  };

  const handleToggleActive = async (id: string, currentStatus: boolean) => {
    try {
      setProducts(prev => prev.map(p => p.id === id ? { ...p, is_active: !currentStatus } : p));
      if (selectedDrawerSKU?.id === id) {
        setSelectedDrawerSKU((prev: any) => prev ? { ...prev, is_active: !currentStatus } : null);
      }
      await supabase.from("smoking_products").update({ is_active: !currentStatus }).eq("id", id).eq("company_id", targetCompanyId);
      broadcastLiveCatalogSync({ type: "STOCK_UPDATED", company_id: targetCompanyId });
    } catch (err) { fetchData(); }
  };

  const handleToggleHideProducts = async () => {
    const nextValue = !hideOutOfStockProducts;
    setHideOutOfStockProducts(nextValue);
    setIsSavingProductsVisibility(true);
    setSaveProductsFeedback(false);

    // Broadcast instantâneo em 0ms para atualizar o catálogo ao vivo
    broadcastLiveCatalogSync({
      type: "CONFIG_UPDATED",
      company_id: targetCompanyId,
      config: {
        hide_out_of_stock_products: nextValue,
        hide_out_of_stock_variants: hideOutOfStockVariants,
        auto_hide_out_of_stock: Boolean(nextValue || hideOutOfStockVariants)
      }
    });

    try {
      const { data: compData } = await supabase
        .from("companies")
        .select("payment_gateway")
        .eq("id", targetCompanyId)
        .maybeSingle();

      const currentGateway = (compData?.payment_gateway && typeof compData.payment_gateway === "object")
        ? compData.payment_gateway
        : {};

      const updatedGateway = {
        ...currentGateway,
        hide_out_of_stock_products: nextValue,
      };

      const { error } = await supabase
        .from("companies")
        .update({ payment_gateway: updatedGateway })
        .eq("id", targetCompanyId);

      if (error) throw error;

      // 1. Atualiza localStorage no escopo do admin e do catálogo digital
      try {
        const storageKeys = [
          `store_config_v5_${targetCompanyId}`,
          `store_config_catalog_v5_${targetCompanyId}`
        ];
        for (const storageKey of storageKeys) {
          const saved = localStorage.getItem(storageKey);
          if (saved) {
            const parsed = JSON.parse(saved);
            parsed.hide_out_of_stock_products = nextValue;
            localStorage.setItem(storageKey, JSON.stringify(parsed));
          } else {
            localStorage.setItem(storageKey, JSON.stringify({
              id: targetCompanyId,
              hide_out_of_stock_products: nextValue,
              hide_out_of_stock_variants: hideOutOfStockVariants,
              auto_hide_out_of_stock: Boolean(nextValue || hideOutOfStockVariants)
            }));
          }
        }
      } catch {}

      // 2. Transmite via BroadcastChannel local
      try {
        if (typeof window !== "undefined" && "BroadcastChannel" in window) {
          const bc = new BroadcastChannel("store_config_channel_v5");
          bc.postMessage({
            id: targetCompanyId,
            hide_out_of_stock_products: nextValue,
            hide_out_of_stock_variants: hideOutOfStockVariants,
            auto_hide_out_of_stock: Boolean(nextValue || hideOutOfStockVariants)
          });
          bc.close();
        }
      } catch {}

      // 3. Persistência de contingência pública legível no Supabase para o catálogo anon
      try {
        const configPayload = {
          hide_out_of_stock_products: nextValue,
          hide_out_of_stock_variants: hideOutOfStockVariants,
          auto_hide_out_of_stock: Boolean(nextValue || hideOutOfStockVariants),
          updated_at: new Date().toISOString()
        };

        const { data: existingConfigRow } = await supabase
          .from("smoking_products")
          .select("id, flavor")
          .eq("brand", "__STORE_CONFIG__")
          .eq("company_id", targetCompanyId)
          .limit(1);

        let existingParsed: any = {};
        if (existingConfigRow && existingConfigRow.length > 0 && existingConfigRow[0].flavor) {
          try { existingParsed = JSON.parse(existingConfigRow[0].flavor) || {}; } catch {}
        }
        const mergedPayload = { ...existingParsed, ...configPayload };

        if (existingConfigRow && existingConfigRow.length > 0) {
          await supabase
            .from("smoking_products")
            .update({
              flavor: JSON.stringify(mergedPayload),
              is_active: false
            })
            .eq("id", existingConfigRow[0].id)
            .eq("company_id", targetCompanyId);
        } else {
          await supabase
            .from("smoking_products")
            .insert({
              company_id: targetCompanyId,
              brand: "__STORE_CONFIG__",
              name: "STORE_CONFIG",
              flavor: JSON.stringify(configPayload),
              price: 0,
              stock: 0,
              puffs: 0,
              is_active: false
            });
        }
      } catch (syncErr) {
        console.warn("Aviso ao sincronizar linha pública __STORE_CONFIG__:", syncErr);
      }

      broadcastLiveCatalogSync({
        type: "CONFIG_UPDATED",
        company_id: targetCompanyId,
        config: {
          hide_out_of_stock_products: nextValue,
          hide_out_of_stock_variants: hideOutOfStockVariants,
          auto_hide_out_of_stock: Boolean(nextValue || hideOutOfStockVariants)
        }
      });
      setSaveProductsFeedback(true);
      setTimeout(() => setSaveProductsFeedback(false), 3000);
    } catch (err: any) {
      console.error("Erro ao salvar visibilidade de produtos esgotados:", err);
      setHideOutOfStockProducts(!nextValue);
    } finally {
      setIsSavingProductsVisibility(false);
    }
  };

  const handleToggleHideVariants = async () => {
    const nextValue = !hideOutOfStockVariants;
    setHideOutOfStockVariants(nextValue);
    setIsSavingVariantsVisibility(true);
    setSaveVariantsFeedback(false);

    // Broadcast instantâneo em 0ms para atualizar o catálogo ao vivo
    broadcastLiveCatalogSync({
      type: "CONFIG_UPDATED",
      company_id: targetCompanyId,
      config: {
        hide_out_of_stock_products: hideOutOfStockProducts,
        hide_out_of_stock_variants: nextValue,
        auto_hide_out_of_stock: Boolean(hideOutOfStockProducts || nextValue)
      }
    });

    try {
      const { data: compData } = await supabase
        .from("companies")
        .select("payment_gateway")
        .eq("id", targetCompanyId)
        .maybeSingle();

      const currentGateway = (compData?.payment_gateway && typeof compData.payment_gateway === "object")
        ? compData.payment_gateway
        : {};

      const updatedGateway = {
        ...currentGateway,
        hide_out_of_stock_variants: nextValue,
      };

      const { error } = await supabase
        .from("companies")
        .update({ payment_gateway: updatedGateway })
        .eq("id", targetCompanyId);

      if (error) throw error;

      // 1. Atualiza localStorage no escopo do admin e do catálogo digital
      try {
        const storageKeys = [
          `store_config_v5_${targetCompanyId}`,
          `store_config_catalog_v5_${targetCompanyId}`
        ];
        for (const storageKey of storageKeys) {
          const saved = localStorage.getItem(storageKey);
          if (saved) {
            const parsed = JSON.parse(saved);
            parsed.hide_out_of_stock_variants = nextValue;
            localStorage.setItem(storageKey, JSON.stringify(parsed));
          } else {
            localStorage.setItem(storageKey, JSON.stringify({
              id: targetCompanyId,
              hide_out_of_stock_products: hideOutOfStockProducts,
              hide_out_of_stock_variants: nextValue,
              auto_hide_out_of_stock: Boolean(hideOutOfStockProducts || nextValue)
            }));
          }
        }
      } catch {}

      // 2. Transmite via BroadcastChannel local
      try {
        if (typeof window !== "undefined" && "BroadcastChannel" in window) {
          const bc = new BroadcastChannel("store_config_channel_v5");
          bc.postMessage({
            id: targetCompanyId,
            hide_out_of_stock_products: hideOutOfStockProducts,
            hide_out_of_stock_variants: nextValue,
            auto_hide_out_of_stock: Boolean(hideOutOfStockProducts || nextValue)
          });
          bc.close();
        }
      } catch {}

      // 3. Persistência de contingência pública legível no Supabase para o catálogo anon
      try {
        const configPayload = {
          hide_out_of_stock_products: hideOutOfStockProducts,
          hide_out_of_stock_variants: nextValue,
          auto_hide_out_of_stock: Boolean(hideOutOfStockProducts || nextValue),
          updated_at: new Date().toISOString()
        };

        const { data: existingConfigRow } = await supabase
          .from("smoking_products")
          .select("id, flavor")
          .eq("brand", "__STORE_CONFIG__")
          .eq("company_id", targetCompanyId)
          .limit(1);

        let existingParsed: any = {};
        if (existingConfigRow && existingConfigRow.length > 0 && existingConfigRow[0].flavor) {
          try { existingParsed = JSON.parse(existingConfigRow[0].flavor) || {}; } catch {}
        }
        const mergedPayload = { ...existingParsed, ...configPayload };

        if (existingConfigRow && existingConfigRow.length > 0) {
          await supabase
            .from("smoking_products")
            .update({
              flavor: JSON.stringify(mergedPayload),
              is_active: false
            })
            .eq("id", existingConfigRow[0].id)
            .eq("company_id", targetCompanyId);
        } else {
          await supabase
            .from("smoking_products")
            .insert({
              company_id: targetCompanyId,
              brand: "__STORE_CONFIG__",
              name: "STORE_CONFIG",
              flavor: JSON.stringify(configPayload),
              price: 0,
              stock: 0,
              puffs: 0,
              is_active: false
            });
        }
      } catch (syncErr) {
        console.warn("Aviso ao sincronizar linha pública __STORE_CONFIG__:", syncErr);
      }

      broadcastLiveCatalogSync({
        type: "CONFIG_UPDATED",
        company_id: targetCompanyId,
        config: {
          hide_out_of_stock_products: hideOutOfStockProducts,
          hide_out_of_stock_variants: nextValue,
          auto_hide_out_of_stock: Boolean(hideOutOfStockProducts || nextValue)
        }
      });
      setSaveVariantsFeedback(true);
      setTimeout(() => setSaveVariantsFeedback(false), 3000);
    } catch (err: any) {
      console.error("Erro ao salvar visibilidade de variantes esgotadas:", err);
      setHideOutOfStockVariants(!nextValue);
    } finally {
      setIsSavingVariantsVisibility(false);
    }
  };

  const handleDeleteProduct = async (id: string, flavorName: string) => {
    if (!confirm(`Tem certeza que deseja excluir o SKU "${flavorName}" permanentemente?`)) return;
    try {
      setProducts(prev => prev.filter(p => p.id !== id));
      if (selectedDrawerSKU?.id === id) setSelectedDrawerSKU(null);
      await supabase.from("smoking_products").delete().eq("id", id).eq("company_id", targetCompanyId);
    } catch (err) { fetchData(); }
  };

  const handleDuplicateSKU = async (sku: any) => {
    if (!checkCatalogLimitOrOpenUpgrade(1)) return;
    try {
      const { data, error } = await supabase.from("smoking_products").insert({
        company_id: targetCompanyId,
        name: `${sku.name} (Cópia)`, brand: sku.brand, flavor: `${sku.flavor} (Cópia)`,
        price: sku.price, cost_price: sku.cost_price || 0, stock: 0,
        puffs: sku.puffs, image_url: sku.image_url, is_active: true,
      }).select();
      if (error && String(error.message || "").includes("LIMIT_GESTAO_25_EXCEEDED")) {
        checkCatalogLimitOrOpenUpgrade(maxCatalogItems ? maxCatalogItems + 1 : 1);
        return;
      }
      if (!error && data) { alert("SKU duplicado com sucesso!"); fetchData(); }
    } catch (err) { console.error(err); }
  };

  const toggleGroup = (key: string) => {
    setExpandedGroupKeys(prev => ({ ...prev, [key]: !prev[key] }));
  };

  // ─── Computed Metrics ───────────────────────────────────
  const uniqueModelsCount = useMemo(() => {
    const set = new Set<string>();
    products.forEach(p => {
      const key = `${(p.brand || '').toLowerCase().trim()}__${(p.name || '').toLowerCase().trim()}`;
      set.add(key);
    });
    return set.size;
  }, [products]);

  const totalProducts = uniqueModelsCount;
  const totalStockUnits = products.reduce((acc, p) => acc + (p.stock || 0), 0);
  const totalStockValue = products.reduce((acc, p) => acc + ((p.stock || 0) * (parseFloat(p.price) || 0)), 0);
  const totalStockCost = products.reduce((acc, p) => acc + ((p.stock || 0) * (parseFloat(p.cost_price || 0))), 0);
  const estimatedProfit = totalStockValue - totalStockCost;
  const profitMarginPct = totalStockValue > 0 ? Math.round((estimatedProfit / totalStockValue) * 100) : 0;
  const outOfStockCount = products.filter(p => (p.stock || 0) === 0).length;
  const lowStockCount = products.filter(p => (p.stock || 0) > 0 && (p.stock || 0) < 5).length;
  const lastEntryTime = products.length > 0 && products[0].created_at 
    ? new Date(products[0].created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : "—";

  // Brand distribution for donut
  const brandDistribution = products.reduce((acc: Record<string, number>, p) => {
    const b = p.brand || "Outros";
    acc[b] = (acc[b] || 0) + (p.stock || 0);
    return acc;
  }, {});

  // Available brands for quick filters
  const availableBrands = useMemo(() => {
    const set = new Set<string>();
    products.forEach(p => { if (p.brand) set.add(p.brand); });
    return Array.from(set).sort();
  }, [products]);

  // Donut chart segments
  const donutSegments = useMemo(() => {
    const entries = Object.entries(brandDistribution).sort((a, b) => b[1] - a[1]);
    let cumulative = 0;
    return entries.map(([brandName, count], idx) => {
      const pct = totalStockUnits > 0 ? (count / totalStockUnits) * 100 : 0;
      const start = cumulative;
      cumulative += pct;
      return { brandName, count, pct: Math.round(pct), start, end: cumulative, color: DONUT_COLORS[idx % DONUT_COLORS.length] };
    });
  }, [brandDistribution, totalStockUnits]);

  const conicGradient = donutSegments.length > 0
    ? `conic-gradient(${donutSegments.map(s => `${s.color} ${s.start}% ${s.end}%`).join(', ')})`
    : 'conic-gradient(#333 0% 100%)';

  // ─── Grouping & Filtering Inteligente por Sabor ───────────────────────
  interface SKUGroup {
    groupKey: string; brand: string; name: string; puffs: number;
    price: number; cost_price: number; image_url: string; totalStock: number; 
    flavors: any[];
    realFlavors: any[];
    outOfStockFlavors: any[];
    lowStockFlavors: any[];
    inStockFlavors: any[];
  }

  // Step 1: Pre-filter products by search query and selected brand only
  const baseFilteredProducts = products.filter(p => {
    if (selectedBrand && p.brand !== selectedBrand) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      return (p.brand || '').toLowerCase().includes(q) ||
             (p.name || '').toLowerCase().includes(q) ||
             (p.flavor || '').toLowerCase().includes(q) ||
             (p.puffs || '').toString().includes(q);
    }
    return true;
  });

  // Step 2: Group all matching products into SKU Groups (Models)
  const groupedMap: Record<string, SKUGroup> = {};
  baseFilteredProducts.forEach(product => {
    const brandName = (product.brand || "Genérico").trim();
    const modelName = (product.name || "Pod").trim();
    const groupKey = `${brandName.toLowerCase()}__${modelName.toLowerCase()}`;
    const cachedImg = modelImagesMap[groupKey] || productImageCacheRef.current[groupKey] || productImageCacheRef.current[product.id] || "";
    const effectiveImg = product.image_url || cachedImg;

    if (!groupedMap[groupKey]) {
      groupedMap[groupKey] = {
        groupKey, brand: brandName, name: modelName, puffs: product.puffs || 5000,
        price: parseFloat(product.price) || 0, cost_price: parseFloat(product.cost_price) || 0,
        image_url: effectiveImg, totalStock: 0, 
        flavors: [], realFlavors: [], outOfStockFlavors: [], lowStockFlavors: [], inStockFlavors: []
      };
    } else {
      if (product.price && parseFloat(product.price) > 0) groupedMap[groupKey].price = parseFloat(product.price);
      if (product.cost_price && parseFloat(product.cost_price) > 0) groupedMap[groupKey].cost_price = parseFloat(product.cost_price);
    }

    groupedMap[groupKey].flavors.push(product);
    if (!groupedMap[groupKey].image_url && effectiveImg) groupedMap[groupKey].image_url = effectiveImg;
  });

  // Step 3: Compute real flavor lists, cost_price & stock counts per model group
  Object.values(groupedMap).forEach(group => {
    const validCostFlavor = group.flavors.find(f => f.cost_price !== null && f.cost_price !== undefined && parseFloat(f.cost_price) > 0);
    if (validCostFlavor) {
      group.cost_price = parseFloat(validCostFlavor.cost_price);
    }

    group.realFlavors = group.flavors;

    group.totalStock = group.realFlavors.reduce((sum, f) => sum + (f.stock || 0), 0);
    group.outOfStockFlavors = group.realFlavors.filter(f => (f.stock || 0) <= 0);
    group.lowStockFlavors = group.realFlavors.filter(f => (f.stock || 0) > 0 && (f.stock || 0) < 5);
    group.inStockFlavors = group.realFlavors.filter(f => (f.stock || 0) > 0);
  });

  // Step 4: Apply filterTab based on stock status
  const skuGroups = Object.values(groupedMap)
    .filter(group => {
      // 1. "Sem estoque": SOMENTE modelos onde todas as variantes estão esgotadas (estoque total zerado)
      if (filterTab === 'SEM_ESTOQUE') {
        return group.totalStock <= 0;
      }
      // 2. "Baixo estoque": SOMENTE modelos com estoque disponível que possuem variantes em baixo estoque (1 a 4 unidades)
      if (filterTab === 'BAIXO_ESTOQUE') {
        return group.totalStock > 0 && group.lowStockFlavors.length > 0;
      }
      // 3. "Em estoque": SOMENTE modelos com estoque disponível (> 0)
      if (filterTab === 'EM_ESTOQUE') {
        return group.totalStock > 0;
      }
      // 4. "Todos": exibe todos os modelos correspondentes aos filtros de busca e marca
      return true;
    })
    .sort((a, b) => a.brand.localeCompare(b.brand) || a.name.localeCompare(b.name));

  // Step 5: Ranking de Vendas Global por Modelo (Não altera ao filtrar marcas no estoque)
  const globalGroupedMap: Record<string, SKUGroup> = {};
  products.forEach(product => {
    const brandName = (product.brand || "Genérico").trim();
    const modelName = (product.name || "Pod").trim();
    const groupKey = `${brandName.toLowerCase()}__${modelName.toLowerCase()}`;
    const cachedImg = modelImagesMap[groupKey] || productImageCacheRef.current[groupKey] || productImageCacheRef.current[product.id] || "";
    const effectiveImg = product.image_url || cachedImg;

    if (!globalGroupedMap[groupKey]) {
      globalGroupedMap[groupKey] = {
        groupKey, brand: brandName, name: modelName, puffs: product.puffs || 5000,
        price: parseFloat(product.price) || 0, cost_price: parseFloat(product.cost_price) || 0,
        image_url: effectiveImg, totalStock: 0, 
        flavors: [], realFlavors: [], outOfStockFlavors: [], lowStockFlavors: [], inStockFlavors: []
      };
    }

    globalGroupedMap[groupKey].flavors.push(product);
    if (!globalGroupedMap[groupKey].image_url && effectiveImg) globalGroupedMap[groupKey].image_url = effectiveImg;
  });

  Object.values(globalGroupedMap).forEach(group => {
    group.realFlavors = group.flavors;
    group.totalStock = group.realFlavors.reduce((sum, f) => sum + (f.stock || 0), 0);
  });

  const modelRankingMap: Record<string, {
    groupKey: string;
    modelDisplayName: string;
    brand: string;
    name: string;
    image_url: string;
    totalSold: number;
    totalStock: number;
    flavors: Array<{
      id: string;
      flavor: string;
      totalSold: number;
      stock: number;
    }>;
  }> = {};

  Object.values(globalGroupedMap).forEach(group => {
    const displayName = getGroupDisplayName(group.brand, group.name);
    const flavorsList = group.realFlavors.map((f: any) => ({
      id: f.id,
      flavor: f.flavor || '',
      totalSold: 0,
      stock: f.stock || 0,
    }));

    modelRankingMap[group.groupKey] = {
      groupKey: group.groupKey,
      modelDisplayName: displayName,
      brand: group.brand,
      name: group.name,
      image_url: group.image_url,
      totalSold: 0,
      totalStock: group.totalStock,
      flavors: flavorsList,
    };
  });

  function isFlavorMatch(f1: string, f2: string): boolean {
    if (!f1 || !f2) return false;
    const s1 = f1.toLowerCase().trim();
    const s2 = f2.toLowerCase().trim();
    if (s1 === s2) return true;

    const isMenthol1 = /menth|menta|mint/i.test(s1);
    const isMenthol2 = /menth|menta|mint/i.test(s2);
    if (isMenthol1 && isMenthol2) return true;

    const isWatermelon1 = /water|melan/i.test(s1);
    const isWatermelon2 = /water|melan/i.test(s2);
    if (isWatermelon1 && isWatermelon2) return true;

    const isApple1 = /apple|maçã|maca/i.test(s1);
    const isApple2 = /apple|maçã|maca/i.test(s2);
    if (isApple1 && isApple2) return true;

    return s1.includes(s2) || s2.includes(s1);
  }

  topSelling.forEach((item: any) => {
    const pName = (item.product_name || item.name || '').toLowerCase().trim();
    const fName = (item.flavor || '').toLowerCase().trim();
    const sold = parseInt(item.total_sold || item.quantity || 0) || 0;

    Object.values(modelRankingMap).forEach(m => {
      const brandLower = m.brand.toLowerCase().trim();
      const nameLower = m.name.toLowerCase().trim();
      const fullDisplayName = m.modelDisplayName.toLowerCase().trim();
      const fullBrandModel = `${brandLower} ${nameLower}`.trim();

      // Corresponde se o nome do item for igual ao nome do modelo (ex: "v50" ou "ignite v50")
      // ou se pName contiver o nome do modelo (ex: "v50") e a marca ("ignite")
      const isModelMatch = pName === fullDisplayName || 
                           pName === fullBrandModel || 
                           (nameLower.length > 1 && pName === nameLower) ||
                           (nameLower.length > 1 && pName.includes(nameLower) && (brandLower.length > 1 ? pName.includes(brandLower) : true));

      if (isModelMatch) {
        m.totalSold += sold;
        const foundFlavor = m.flavors.find(f => isFlavorMatch(f.flavor, fName));
        if (foundFlavor) {
          foundFlavor.totalSold += sold;
        }
      }
    });
  });

  const modelRankingList = Object.values(modelRankingMap)
    .sort((a, b) => b.totalSold - a.totalSold);

  // ─── Loading State ──────────────────────────────────────
  if (loading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-background">
        <Loader2 className="size-8 text-primary animate-spin mb-2" />
        <p className="text-sm text-muted-foreground">Carregando catálogo de estoque...</p>
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════
  //  RENDER — Nova Hierarquia ERP Profissional
  // ═══════════════════════════════════════════════════════
  return (
    <div className="flex-1 overflow-y-auto overflow-x-hidden bg-background custom-scrollbar relative">

      {/* ━━━ DESKTOP VIEW (100% PRESERVADO E INTACTO) ━━━━━━━━━━━━━━━━ */}
      <div className="hidden md:block">
        {/* ━━━ HEADER COM AÇÕES PRINCIPAIS HIERARQUIZADAS (Sticky apenas no PC) ━━━━━━━━━━━━━━ */}
        <div className="md:sticky md:top-0 z-30 bg-background/95 backdrop-blur-md border-b border-white/10">
        <div className="px-4 md:px-6 lg:px-8 py-3 sm:py-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-4 flex-wrap">
              <div>
                <h2 className="text-base sm:text-lg font-bold tracking-tight text-white flex items-center gap-2">
                  <PackageSearch className="size-5 text-white shrink-0" />
                  <span>Central de Gestão de Estoque</span>
                </h2>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Controle unificado de produtos, estoque e reposição
                </p>
              </div>

              {/* Seletor de Visão Principal: Visão Geral Estoque x Produtos Parados */}
              <div className="grid grid-cols-2 sm:flex items-center bg-black/60 border border-white/15 rounded-xl p-1 gap-1 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setActiveMainView("ESTOQUE")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer text-center ${
                    activeMainView === "ESTOQUE"
                      ? "bg-white text-black shadow-[0_0_15px_rgba(255,255,255,0.2)]"
                      : "text-muted-foreground hover:text-white"
                  }`}
                >
                  Visão Geral Estoque
                </button>
                <button
                  type="button"
                  data-tour="tab-produtos-parados"
                  onClick={() => setActiveMainView("PARADOS")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                    activeMainView === "PARADOS"
                      ? "bg-white text-black shadow-[0_0_15px_rgba(255,255,255,0.2)]"
                      : "text-muted-foreground hover:text-white"
                  }`}
                >
                  <Flame className="size-3.5 shrink-0" />
                  <span className="truncate">Produtos Parados</span>
                  {!canAccessStagnantRadar && (
                    <span className="inline-flex items-center gap-0.5 text-[9px] bg-amber-500/20 text-amber-300 border border-amber-500/35 px-1.5 py-0.5 rounded-full font-black">
                      <Lock className="size-2.5" />
                      PRO
                    </span>
                  )}
                </button>
              </div>
            </div>

            {/* Botões Superiores com Hierarquia Clara */}
            <div className="flex items-center gap-2 flex-wrap">
              {/* Botão Registrar Estoque (Destaque Principal ao lado de Copiar Estoque) */}
              <button
                type="button"
                onClick={() => setShowRegisterStockModal(true)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-[11px] sm:text-xs font-black shadow-lg shadow-emerald-500/25 transition-all cursor-pointer active:scale-[0.97] flex-1 sm:flex-initial"
                title="Registrar remessa de compras e entrada de estoque com cálculo de margem e histórico"
              >
                <PackagePlus className="size-3.5 stroke-[2.5] shrink-0" />
                <span className="truncate">Registrar Estoque</span>
              </button>

              {/* Botão Copiar Estoque (Discreto, ao lado de Planejador de Recompra) */}
              <button
                type="button"
                onClick={handleCopyAvailableStock}
                className={`inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl text-[11px] sm:text-xs font-semibold border transition-all cursor-pointer active:scale-[0.97] flex-1 sm:flex-initial ${
                  copiedStockFeedback
                    ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40 shadow-sm shadow-emerald-500/20"
                    : "bg-[#1c1c1c] hover:bg-white/10 text-white border-white/20"
                }`}
                title="Copiar lista de estoque disponível"
              >
                {copiedStockFeedback ? (
                  <>
                    <Check className="size-3.5 text-emerald-400 shrink-0" />
                    <span className="truncate">Tabela copiada!</span>
                  </>
                ) : (
                  <>
                    <Copy className="size-3.5 text-white shrink-0" />
                    <span className="truncate">Copiar Estoque</span>
                  </>
                )}
              </button>

              {/* Botão Neutro Escuro com Borda Clara */}
              <button
                type="button"
                onClick={() => {
                  if (!canAccessReplenishment) {
                    setProUpgradeModal({
                      title: "Planejador de Reposição & Metas",
                      description: "O Planejador Inteligente de Reposição com metas semanais e sugestão de compras por giro é exclusivo do plano SMK Pro.",
                      highlights: [
                        "Sugestão inteligente de recompra baseada no giro real",
                        "Metas semanais sincronizadas com o ciclo financeiro",
                        "Entrada rápida de lotes planejados",
                      ],
                    });
                    return;
                  }
                  setShowReplenishmentModal(true);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl bg-[#1c1c1c] hover:bg-white/10 text-white text-[11px] sm:text-xs font-semibold border border-white/20 transition-all cursor-pointer active:scale-[0.97] flex-1 sm:flex-initial"
              >
                <Boxes className="size-3.5 text-white shrink-0" />
                <span className="truncate">Planejador</span>
                <span className="hidden sm:inline">de Recompra</span>
                {!canAccessReplenishment && (
                  <span className="inline-flex items-center gap-0.5 text-[9px] bg-amber-500/20 text-amber-300 border border-amber-500/35 px-1.5 py-0.5 rounded-full font-black">
                    <Lock className="size-2.5" />
                    PRO
                  </span>
                )}
              </button>

              {/* Botão Novo Produto */}
              <button
                data-tour="btn-novo-produto"
                onClick={() => {
                  if (!checkCatalogLimitOrOpenUpgrade(1)) return;
                  setNewModelVariants([{ id: '1', name: '', stock: '' }]);
                  setShowNewProductModal(true);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-[11px] sm:text-xs font-medium border border-white/15 transition-all cursor-pointer active:scale-[0.97] flex-1 sm:flex-initial"
              >
                <Plus className="size-3.5 shrink-0" />
                <span className="truncate">Novo Produto</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Contador de Limite do Plano Gestão (25 variações) */}
      {maxCatalogItems !== null && (
        <div className="px-4 md:px-6 lg:px-8 pt-4">
          <div
            className={`rounded-2xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs ${
              catalogVariationsCount >= maxCatalogItems
                ? "bg-red-500/10 border-red-500/35 text-red-200"
                : catalogVariationsCount >= maxCatalogItems - 5
                ? "bg-amber-500/10 border-amber-500/35 text-amber-200"
                : "bg-white/[0.03] border-white/10 text-white/80"
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Sparkles className="size-4 text-amber-400 shrink-0" />
              <div className="min-w-0">
                <span className="font-bold">
                  {catalogVariationsCount} / {maxCatalogItems} variações usadas no Catálogo — Plano Gestão
                </span>
                <span className="text-[11px] opacity-70 block sm:inline sm:ml-2">
                  (Unidades em estoque livres por variação · Upgrade para SMK Pro libera catálogo ilimitado)
                </span>
              </div>
            </div>
            <a
              href={getUpgradeToProWhatsAppUrl(company?.name, "Catálogo Ilimitado (+25 variações)")}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-white/90 text-black font-extrabold text-[11px] shrink-0 transition-all active:scale-95"
            >
              <span>Liberar Ilimitado</span>
              <ExternalLink className="size-3" />
            </a>
          </div>
        </div>
      )}

      {/* ━━━ CONTEÚDO PRINCIPAL ━━━━━━━━━━━━━ */}
      {activeMainView === "PARADOS" ? (
        <div className="px-4 md:px-6 lg:px-8 py-5 space-y-5">
          {!canAccessStagnantRadar ? (
            <PlanUpgradeGate
              compact
              featureName="Radar de Estoque Parado & Promoções de Vitrine"
              description="Identifique automaticamente sabores há mais de 15 dias sem saída, veja o capital preso e ative ofertas promocionais no catálogo com 1 clique no plano SMK Pro."
              highlights={[
                "Lista automática de itens encalhados e capital travado",
                "Ofertas promocionais com preço riscado no catálogo digital",
                "Queima cirúrgica sem perder margem nos campeões de venda",
              ]}
            />
          ) : (
            <StagnantStockSection
              products={products}
              orders={rawOrdersList}
              companyId={company?.id}
              onStockUpdated={fetchData}
            />
          )}
        </div>
      ) : null}

      {activeMainView === "ESTOQUE" && (
      <div className="px-4 md:px-6 lg:px-8 py-4 sm:py-5 space-y-4 sm:space-y-5">
        {/* ── KPIs GRUPO PRINCIPAL (4 CARDS COMPACTOS E ENQUADRADOS NO CELULAR) ─────── */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
          {/* 1. Produtos (Neutro) */}
          <div className="bg-[#141414] border border-white/10 rounded-xl p-3 sm:p-4 flex flex-col justify-between space-y-1.5 sm:space-y-2">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider truncate">Produtos Ativos</span>
              <div className="size-6 sm:size-7 rounded bg-white/5 border border-white/10 grid place-items-center shrink-0">
                <Box className="size-3 sm:size-3.5 text-muted-foreground" />
              </div>
            </div>
            <div>
              <div className="text-lg sm:text-2xl font-bold text-white leading-tight">{totalProducts}</div>
              <span className="text-[10px] text-muted-foreground block mt-0.5 truncate">modelos no sistema</span>
            </div>
          </div>

          {/* 2. Valor de Venda do Estoque (Neutro) */}
          <div className="bg-[#141414] border border-white/10 rounded-xl p-3 sm:p-4 flex flex-col justify-between space-y-1.5 sm:space-y-2">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider truncate">Valor de Venda</span>
              <div className="size-6 sm:size-7 rounded bg-white/5 border border-white/10 grid place-items-center shrink-0">
                <DollarSign className="size-3 sm:size-3.5 text-muted-foreground" />
              </div>
            </div>
            <div>
              <div className="text-lg sm:text-2xl font-bold text-white leading-tight">{formatBRL(totalStockValue)}</div>
              <span className="text-[10px] text-muted-foreground block mt-0.5 truncate">bruto ({totalStockUnits} un)</span>
            </div>
          </div>

          {/* 3. Custo dos Produtos em Estoque (Neutro) */}
          <div className="bg-[#141414] border border-white/10 rounded-xl p-3 sm:p-4 flex flex-col justify-between space-y-1.5 sm:space-y-2">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider truncate">Custo do Estoque</span>
              <div className="size-6 sm:size-7 rounded bg-white/5 border border-white/10 grid place-items-center shrink-0">
                <Tag className="size-3 sm:size-3.5 text-muted-foreground" />
              </div>
            </div>
            <div>
              <div className="text-lg sm:text-2xl font-bold text-white leading-tight">{formatBRL(totalStockCost)}</div>
              <span className="text-[10px] text-muted-foreground block mt-0.5 truncate">pago ({totalStockUnits} un)</span>
            </div>
          </div>

          {/* 4. Lucro Potencial do Estoque (ÚNICO COM DESTAQUE VERDE) */}
          <div className="bg-[#141414] border border-emerald-500/30 rounded-xl p-3 sm:p-4 flex flex-col justify-between space-y-1.5 sm:space-y-2">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[10px] uppercase font-bold text-emerald-400 tracking-wider truncate">Lucro Potencial</span>
              <div className="size-6 sm:size-7 rounded bg-emerald-500/10 border border-emerald-500/20 grid place-items-center shrink-0">
                <TrendingUp className="size-3 sm:size-3.5 text-emerald-400" />
              </div>
            </div>
            <div>
              <div className="text-lg sm:text-2xl font-bold text-emerald-400 leading-tight">{formatBRL(estimatedProfit)}</div>
              <span className="text-[10px] text-emerald-400/80 block mt-0.5 truncate">
                {profitMarginPct}% margem ({totalStockUnits} un)
              </span>
            </div>
          </div>
        </div>

        {/* ── LINHA DE INDICADORES SECUNDÁRIOS DISCRETOS (1 linha compacta de 4 colunas no celular) ──── */}
        <div className="grid grid-cols-4 gap-2 sm:gap-3 text-xs">
          <div className="bg-[#101010] border border-white/10 rounded-lg px-2 sm:px-3.5 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-0.5">
            <span className="text-[9px] sm:text-[10px] uppercase font-bold text-muted-foreground tracking-wider truncate">Unidades</span>
            <span className="font-bold text-white text-[11px] sm:text-xs">{totalStockUnits} un</span>
          </div>
          <div className="bg-[#101010] border border-amber-500/20 rounded-lg px-2 sm:px-3.5 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-0.5">
            <span className="text-[9px] sm:text-[10px] uppercase font-bold text-muted-foreground tracking-wider truncate">Est. Baixo</span>
            <span className="font-bold text-amber-400 text-[11px] sm:text-xs">{lowStockCount}</span>
          </div>
          <div className="bg-[#101010] border border-red-500/20 rounded-lg px-2 sm:px-3.5 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-0.5">
            <span className="text-[9px] sm:text-[10px] uppercase font-bold text-muted-foreground tracking-wider truncate">Esgotados</span>
            <span className="font-bold text-red-400 text-[11px] sm:text-xs">{outOfStockCount}</span>
          </div>
          <div className="bg-[#101010] border border-white/10 rounded-lg px-2 sm:px-3.5 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-0.5">
            <span className="text-[9px] sm:text-[10px] uppercase font-bold text-muted-foreground tracking-wider truncate">Últ. Entrada</span>
            <span className="font-medium text-muted-foreground text-[10px] sm:text-xs truncate">{lastEntryTime}</span>
          </div>
        </div>

        {/* ── GRÁFICOS: RANKING DE VENDAS + DONUT CHART ────────────────── */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

          {/* Ranking Top Modelos de Pods (Lista Limpa Sem Emojis) */}
          <div data-tour="ranking-vendas" className="bg-[#141414] border border-white/10 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <TrendingUp className="size-4 text-emerald-400" />
                <span className="text-xs uppercase font-bold text-white tracking-wider">Ranking de Vendas por Modelo</span>
              </div>
              <button
                type="button"
                onClick={() => setShowFullRankingModal(true)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/5 hover:bg-white/10 text-muted-foreground hover:text-white text-[11px] font-medium transition-all cursor-pointer"
              >
                <ListOrdered className="size-3" />
                <span>Ver mais</span>
              </button>
            </div>

            <div className="space-y-2">
              {modelRankingList.slice(0, 5).map((modelItem, idx) => {
                const maxSold = modelRankingList[0]?.totalSold || 1;
                const pct = maxSold > 0 ? Math.round((modelItem.totalSold / maxSold) * 100) : 0;
                const isExpanded = expandedRankingModelKey === modelItem.groupKey;

                return (
                  <div key={modelItem.groupKey} className="border border-white/5 rounded-lg overflow-hidden bg-black/30">
                    <div 
                      onClick={() => setExpandedRankingModelKey(isExpanded ? null : modelItem.groupKey)}
                      className="p-2.5 flex items-center gap-3 cursor-pointer hover:bg-white/5 transition-colors"
                    >
                      <span className="text-xs font-bold w-5 text-center text-muted-foreground shrink-0">
                        #{idx + 1}
                      </span>

                      {modelItem.image_url ? (
                        <img src={modelItem.image_url} alt={modelItem.modelDisplayName} className="size-7 object-cover rounded border border-white/10 shrink-0" />
                      ) : (
                        <div className="size-7 rounded bg-white/5 border border-white/10 flex items-center justify-center shrink-0">
                          <Box className="size-3.5 text-muted-foreground" />
                        </div>
                      )}

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between mb-1 text-xs">
                          <span className="font-bold text-white truncate">
                            {modelItem.modelDisplayName}
                          </span>
                          <div className="flex items-center gap-2 shrink-0 text-[11px]">
                            <span className="font-semibold text-emerald-400">
                              {modelItem.totalSold} un vendidas
                            </span>
                            <span className="text-muted-foreground">
                              ({modelItem.totalStock} em estoque)
                            </span>
                          </div>
                        </div>
                        <div className="h-1.5 w-full bg-white/5 rounded-full overflow-hidden">
                          <div className="h-full bg-emerald-500 rounded-full transition-all duration-500" style={{ width: `${pct || 5}%` }} />
                        </div>
                      </div>

                      <div className="text-muted-foreground hover:text-white shrink-0 ml-1">
                        {isExpanded ? <ChevronUp className="size-3.5 text-emerald-400" /> : <ChevronDown className="size-3.5" />}
                      </div>
                    </div>

                    {/* Detalhamento de Sabores do Modelo Selecionado */}
                    {isExpanded && (
                      <div className="border-t border-white/5 bg-black/50 p-2.5 space-y-1.5 text-xs">
                        <div className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider mb-1 flex items-center justify-between">
                          <span>Sabores — {modelItem.modelDisplayName}</span>
                          <span>Estoque</span>
                        </div>

                        {modelItem.flavors.length > 0 ? (
                          modelItem.flavors.map((fItem) => {
                            const flavorStock = fItem.stock;
                            let stockBadgeClass = "text-emerald-400";
                            let stockLabel = `${flavorStock} un`;

                            if (flavorStock === 0) {
                              stockBadgeClass = "text-red-400 font-bold";
                              stockLabel = "Sem estoque";
                            } else if (flavorStock < 5) {
                              stockBadgeClass = "text-amber-400 font-bold";
                              stockLabel = `${flavorStock} un`;
                            }

                            return (
                              <div key={fItem.id || fItem.flavor} className="flex items-center justify-between py-1 px-2 rounded bg-white/5">
                                <span className="font-medium text-white text-xs">{fItem.flavor}</span>
                                <div className="flex items-center gap-3 text-xs">
                                  <span className="text-muted-foreground text-[11px]">
                                    {fItem.totalSold} vendidas
                                  </span>
                                  <span className={`font-semibold ${stockBadgeClass}`}>
                                    {stockLabel}
                                  </span>
                                </div>
                              </div>
                            );
                          })
                        ) : (
                          <p className="text-[11px] text-muted-foreground py-1 italic">Nenhum sabor cadastrado.</p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {modelRankingList.length === 0 && (
                <p className="text-xs text-muted-foreground py-4 text-center">Nenhum produto cadastrado no modelo.</p>
              )}
            </div>
          </div>

          {/* Donut Chart — Distribuição por Marca */}
          <div className="bg-[#141414] border border-white/10 rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-2">
              <PieChart className="size-4 text-white" />
              <span className="text-xs uppercase font-bold text-white tracking-wider">Distribuição por Marca</span>
            </div>

            <div className="flex items-center gap-6">
              {/* Donut visual */}
              <div className="relative size-28 shrink-0">
                <div className="size-full rounded-full" style={{ background: conicGradient }} />
                <div className="absolute inset-[18%] rounded-full bg-[#141414]" />
                <div className="absolute inset-0 flex items-center justify-center flex-col">
                  <span className="text-sm font-bold text-white">{totalStockUnits}</span>
                  <span className="text-[9px] text-muted-foreground">unidades</span>
                </div>
              </div>

              {/* Legenda */}
              <div className="flex-1 space-y-2">
                {donutSegments.map((seg) => (
                  <div key={seg.brandName} className="flex items-center gap-2">
                    <div className="size-2 rounded-full shrink-0" style={{ backgroundColor: seg.color }} />
                    <div className="flex-1 flex items-center justify-between min-w-0">
                      <span className="text-xs font-medium text-white truncate">{seg.brandName}</span>
                      <span className="text-[11px] text-muted-foreground ml-2 shrink-0">
                        {seg.count} un ({seg.pct}%)
                      </span>
                    </div>
                  </div>
                ))}
                {donutSegments.length === 0 && (
                  <p className="text-xs text-muted-foreground">Nenhum dado disponível.</p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* ── VISIBILIDADE NO CATÁLOGO ── */}
        <div className="bg-[#141414] border border-white/10 rounded-xl px-4 py-3">
          <div className="flex items-center gap-2 mb-2.5">
            <Eye className="size-3.5 text-emerald-400 shrink-0" />
            <h3 className="text-xs font-semibold text-white tracking-tight">Visibilidade no catálogo</h3>
            {(saveProductsFeedback || saveVariantsFeedback) && (
              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-400 animate-in fade-in ml-auto">
                <CheckCircle2 className="size-3" />
                Salvo
              </span>
            )}
          </div>

          <div className="space-y-0 divide-y divide-white/5">
            {/* Toggle 1: Produtos esgotados */}
            <div className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <span className="text-[11px] font-medium text-white/90">Ocultar produtos totalmente esgotados</span>
                <p className="text-[10px] text-white/40 mt-0.5">Esconde o produto quando todas as variantes estiverem sem estoque</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={hideOutOfStockProducts}
                disabled={isSavingProductsVisibility}
                onClick={handleToggleHideProducts}
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                  hideOutOfStockProducts ? 'bg-emerald-500' : 'bg-white/20'
                } ${isSavingProductsVisibility ? 'opacity-60 cursor-not-allowed' : ''}`}
              >
                <span
                  aria-hidden="true"
                  className={`pointer-events-none inline-block size-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                    hideOutOfStockProducts ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Toggle 2: Variantes esgotadas */}
            <div className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <span className="text-[11px] font-medium text-white/90">Ocultar variantes esgotadas</span>
                <p className="text-[10px] text-white/40 mt-0.5">Remove da seleção as variantes com estoque zerado</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={hideOutOfStockVariants}
                disabled={isSavingVariantsVisibility}
                onClick={handleToggleHideVariants}
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                  hideOutOfStockVariants ? 'bg-emerald-500' : 'bg-white/20'
                } ${isSavingVariantsVisibility ? 'opacity-60 cursor-not-allowed' : ''}`}
              >
                <span
                  aria-hidden="true"
                  className={`pointer-events-none inline-block size-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                    hideOutOfStockVariants ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>
        </div>

        {/* ── PESQUISA + FILTROS DE ESTOQUE COMPACTOS SAAS ───────────────────────── */}
        <div className="bg-[#141414] border border-white/10 rounded-xl p-3.5 space-y-3">
          {/* Linha 1: Campo de Busca + Filtros de Disponibilidade (Segmented Control) */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            {/* Campo de Busca */}
            <div className="relative flex-1 min-w-[200px]">
              <Search className="size-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input 
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Pesquisar por marca, modelo ou sabor..."
                className="w-full bg-[#0d0d0d] border border-white/10 rounded-lg pl-10 pr-3 py-2 text-xs text-white placeholder:text-muted-foreground/60 focus:outline-none focus:border-white/30 transition-all"
              />
            </div>

            {/* Segmented Control dos 4 Filtros de Disponibilidade */}
            <div className="flex items-center gap-1 bg-[#0d0d0d] p-1 rounded-xl border border-white/10 shrink-0 overflow-x-auto custom-scrollbar">
              <button
                type="button"
                onClick={() => setFilterTab("TODOS")}
                className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer select-none ${
                  filterTab === "TODOS"
                    ? "bg-white text-black font-bold shadow-sm"
                    : "text-muted-foreground hover:text-white hover:bg-white/5"
                }`}
              >
                Todos
              </button>
              <button
                type="button"
                onClick={() => setFilterTab("EM_ESTOQUE")}
                className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer select-none flex items-center gap-1.5 ${
                  filterTab === "EM_ESTOQUE"
                    ? "bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/30 shadow-[0_0_10px_rgba(16,185,129,0.2)]"
                    : "text-muted-foreground hover:text-white hover:bg-white/5"
                }`}
              >
                <span className="size-1.5 rounded-full bg-emerald-400 shrink-0" />
                Em estoque
              </button>
              <button
                type="button"
                onClick={() => setFilterTab("BAIXO_ESTOQUE")}
                className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer select-none flex items-center gap-1.5 ${
                  filterTab === "BAIXO_ESTOQUE"
                    ? "bg-amber-500/20 text-amber-300 font-bold border border-amber-500/30 shadow-[0_0_10px_rgba(245,158,11,0.2)]"
                    : "text-muted-foreground hover:text-white hover:bg-white/5"
                }`}
              >
                <span className="size-1.5 rounded-full bg-amber-400 shrink-0" />
                Baixo estoque
              </button>
              <button
                type="button"
                onClick={() => setFilterTab("SEM_ESTOQUE")}
                className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap cursor-pointer select-none flex items-center gap-1.5 ${
                  filterTab === "SEM_ESTOQUE"
                    ? "bg-red-500/20 text-red-300 font-bold border border-red-500/30 shadow-[0_0_10px_rgba(239,68,68,0.2)]"
                    : "text-muted-foreground hover:text-white hover:bg-white/5"
                }`}
              >
                <span className="size-1.5 rounded-full bg-red-400 shrink-0" />
                Sem estoque
              </button>
            </div>
          </div>

          {/* Linha 2: Filtros por Marca (Horizontal Scrollable, nunca comprimido) */}
          <div className="w-full min-w-0 border-t border-white/5 pt-2.5">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 custom-scrollbar w-full min-w-0">
              <button
                type="button"
                onClick={() => setSelectedBrand(null)}
                className={`shrink-0 px-2.5 py-1 rounded text-xs font-medium transition-all whitespace-nowrap cursor-pointer ${
                  !selectedBrand
                    ? "bg-white text-black font-bold shadow-sm"
                    : "bg-white/5 text-muted-foreground hover:text-white hover:bg-white/10"
                }`}
              >
                Todas as Marcas
              </button>
              {availableBrands.map(b => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setSelectedBrand(selectedBrand === b ? null : b)}
                  className={`shrink-0 px-2.5 py-1 rounded text-xs font-medium transition-all whitespace-nowrap cursor-pointer ${
                    selectedBrand === b
                      ? "bg-white text-black font-bold shadow-sm"
                      : "bg-white/5 text-muted-foreground hover:text-white hover:bg-white/10"
                  }`}
                >
                  {b}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* ── LISTA DE PRODUTOS (FULL WIDTH, CARDS MINIMALISTAS E ELEGANTES) ─ */}
        <div className="space-y-4">
          {skuGroups.length === 0 ? (
            <div className="bg-card border border-border rounded-2xl p-16 text-center text-sm text-muted-foreground">
              Nenhum produto encontrado para os filtros aplicados.
            </div>
          ) : (
            skuGroups.map((group) => {
              const isSearching = searchQuery.trim().length > 0;
              const isFilterActive = filterTab !== 'TODOS';
              // Auto-expand accordion when search or specific status filter is active
              const isExpanded = expandedGroupKeys[group.groupKey] ?? (isSearching || isFilterActive);

              const profit = group.price - group.cost_price;
              const marginPct = group.price > 0 ? Math.round((profit / group.price) * 100) : 0;
              const displayName = getGroupDisplayName(group.brand, group.name);
              const realFlavors = group.realFlavors;
              const isGroupVisible = group.flavors.some((f: any) => f.is_active);
              const isGroupMenuActive = activeGroupMenuKey === group.groupKey;

              // Stock badge label inteligente por Sabor
              let stockBarColor = "bg-emerald-400";
              let stockBadgeClass = "bg-emerald-500/10 text-emerald-400 border-emerald-500/20";
              let stockLabel = `Em estoque (${group.totalStock} un)`;

              if (group.totalStock <= 0) {
                stockBarColor = "bg-red-400";
                stockBadgeClass = "bg-red-500/10 text-red-400 border-red-500/20";
                stockLabel = "Sem estoque";
              } else if (group.lowStockFlavors.length > 0) {
                stockBarColor = "bg-amber-400";
                stockBadgeClass = "bg-amber-500/10 text-amber-400 border-amber-500/20";
                const numLow = group.lowStockFlavors.length;
                stockLabel = `${numLow} ${numLow === 1 ? 'sabor baixo estoque' : 'sabores baixo estoque'} (${group.totalStock} un)`;
              } else if (group.outOfStockFlavors.length > 0) {
                stockBarColor = "bg-emerald-400";
                stockBadgeClass = "bg-emerald-500/10 text-emerald-400 border-emerald-500/20";
                const numOut = group.outOfStockFlavors.length;
                stockLabel = `Em estoque (${group.totalStock} un) · ${numOut} esgotado`;
              }

              return (
                <div 
                  key={group.groupKey} 
                  className={`bg-card border border-border rounded-2xl shadow-lg transition-all relative ${isGroupMenuActive ? 'z-40' : 'z-10'}`}
                >
                  {/* ── CARD HEADER MINIMALISTA E UNIFORME (SEM EXPANSÃO INLINE) ────────── */}
                  <div className="p-4 sm:p-5 space-y-3 sm:space-y-4">
                    {/* Linha Superior: Foto, Nome, Puffs e Ações */}
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-4">
                      <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                        {/* Foto do Modelo */}
                        <div 
                          className="relative size-14 rounded-xl border border-white/10 bg-black/40 overflow-hidden shrink-0 group/img cursor-pointer"
                          title="Clique para alterar a foto deste modelo"
                        >
                          {group.image_url ? (
                            <img src={group.image_url} alt={displayName} className="size-full object-cover" />
                          ) : (
                            <ImagePlus className="size-5 text-muted-foreground/40 absolute inset-0 m-auto" />
                          )}
                          <label 
                            htmlFor={`group-img-upload-${group.groupKey}`}
                            className="absolute inset-0 bg-black/75 opacity-0 group-hover/img:opacity-100 transition-opacity flex flex-col items-center justify-center text-white cursor-pointer"
                          >
                            {uploadingGroupKey === group.groupKey ? (
                              <Loader2 className="size-4 animate-spin text-emerald-400" />
                            ) : (
                              <>
                                <Camera className="size-4 text-emerald-400" />
                                <span className="text-[8px] font-bold mt-0.5 uppercase tracking-wider">Trocar</span>
                              </>
                            )}
                          </label>
                          <input
                            id={`group-img-upload-${group.groupKey}`}
                            type="file" accept="image/*" className="hidden"
                            onChange={(e) => { const f = e.target.files?.[0]; if (f) handleUpdateGroupImage(group, f); }}
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-bold text-sm sm:text-base text-white tracking-tight truncate">{displayName}</h3>
                            <span className="text-[10px] bg-white/5 border border-white/10 text-muted-foreground px-2 py-0.5 rounded-md font-medium shrink-0">
                              {group.puffs} puffs
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {realFlavors.length} {realFlavors.length === 1 ? 'sabor cadastrado' : 'sabores cadastrados'}
                          </p>
                        </div>
                      </div>

                      {/* Ações do Grupo (Status, Ver Sabores, Olho, 3 Pontos) */}
                      <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:shrink-0 pt-2 sm:pt-0 border-t border-white/5 sm:border-t-0">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold border ${stockBadgeClass}`}>
                          <div className={`size-1.5 rounded-full ${stockBarColor}`} />
                          {stockLabel}
                        </span>

                        <button
                          type="button"
                          data-tour="btn-ver-sabores"
                          onClick={() => setViewingFlavorsGroup(group)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:py-1 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold transition-all shadow-[0_0_12px_rgba(16,185,129,0.25)] cursor-pointer active:scale-95 ml-auto sm:ml-0"
                        >
                          <Eye className="size-3.5" />
                          Ver Sabores ({realFlavors.length})
                        </button>

                        <button
                          type="button"
                          onClick={() => handleToggleGroupActive(group)}
                          className={`p-1.5 rounded-lg border transition-all cursor-pointer ${
                            isGroupVisible 
                              ? "bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border-emerald-500/20" 
                              : "bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border-amber-500/20"
                          }`}
                          title={isGroupVisible ? "Visível no Cardápio (Clique para Ocultar)" : "Oculto do Cardápio (Clique para Exibir)"}
                        >
                          {isGroupVisible ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
                        </button>

                        {/* Botão de Estrela ⭐ para Alternar nos Mais Vendidos (1-Clique Direto na Interface - Sem Janela) */}
                        {(() => {
                          const MAIS_VENDIDOS_ID = "11111111-1111-4111-a111-111111111111";
                          const cleanKey = `${group.brand.toLowerCase().replace(/\s+/g, '')}__${group.name.toLowerCase().replace(/\s+/g, '')}`;

                          // Checagem abrangente da estrela ⭐ para garantir que o acendimento/apagamento seja 100% fiel
                          const isMaisVendido = group.flavors.some((f: any) => {
                            const catIds = categoryMappings[f.id]?.category_ids || [];
                            return catIds.includes(MAIS_VENDIDOS_ID);
                          }) || 
                          (categoryMappings[group.groupKey]?.category_ids?.includes(MAIS_VENDIDOS_ID)) ||
                          (categoryMappings[cleanKey]?.category_ids?.includes(MAIS_VENDIDOS_ID));

                          return (
                            <button
                              type="button"
                              onClick={async () => {
                                lastCategoryUpdateAtRef.current = Date.now();
                                const targetCatIds = isMaisVendido ? [] : [MAIS_VENDIDOS_ID];
                                const currentOrder = 1;
                                const pIds = group.flavors.map((f: any) => f.id);

                                // 1. Atualização Otimista Instantânea no Estado do React (Acende ou Apaga a estrela ⭐ no 1-clique sem bolhas!)
                                setCategoryMappings(prev => {
                                  const next = { ...prev };
                                  if (!isMaisVendido) {
                                    next[group.groupKey] = { category_ids: [MAIS_VENDIDOS_ID], display_order: currentOrder };
                                    next[cleanKey] = { category_ids: [MAIS_VENDIDOS_ID], display_order: currentOrder };
                                    pIds.forEach((id: string) => {
                                      next[id] = { category_ids: [MAIS_VENDIDOS_ID], display_order: currentOrder };
                                    });
                                  } else {
                                    delete next[group.groupKey];
                                    delete next[cleanKey];
                                    pIds.forEach((id: string) => delete next[id]);
                                  }
                                  return next;
                                });

                                // 2. Persistir no Supabase DB e localStorage em segundo plano
                                await updateModelCategories({
                                  productIds: pIds,
                                  modelKey: group.groupKey,
                                  categoryIds: targetCatIds,
                                  displayOrder: currentOrder,
                                  companyId: company?.id
                                });
                              }}
                              className={`p-1.5 rounded-lg border transition-all cursor-pointer flex items-center gap-1 active:scale-95 ${
                                isMaisVendido
                                  ? "bg-amber-500/20 text-amber-400 border-amber-500/40 shadow-[0_0_10px_rgba(251,191,36,0.35)]"
                                  : "bg-elevated hover:bg-white/10 text-slate-400 hover:text-amber-400 border-white/10"
                              }`}
                              title={isMaisVendido ? "Remover dos Mais Vendidos (1-Clique Direto)" : "Adicionar aos Mais Vendidos (1-Clique Direto)"}
                            >
                              <Star className={`size-4 ${isMaisVendido ? "fill-amber-400 text-amber-400" : ""}`} />
                            </button>
                          );
                        })()}

                        {/* Menu 3 Pontos */}
                        <div className="relative">
                          <button
                            type="button"
                            onClick={() => setActiveGroupMenuKey(isGroupMenuActive ? null : group.groupKey)}
                            className="p-1.5 rounded-lg bg-elevated hover:bg-white/10 text-muted-foreground hover:text-white transition-colors cursor-pointer"
                          >
                            <MoreVertical className="size-4" />
                          </button>
                          {isGroupMenuActive && (
                            <div className="absolute right-0 top-9 z-50 bg-[#18181b] border border-white/15 rounded-xl shadow-2xl py-1.5 w-56 text-xs font-medium animate-in fade-in zoom-in-95 duration-150 overflow-hidden">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingFullProduct(group);
                                  setEditBrand(group.brand || "");
                                  setEditName(group.name || "");
                                  setEditPuffs((group.puffs || 5000).toString());
                                  setEditPrice(group.price.toString());
                                  setEditCostPrice(group.cost_price.toString());
                                  setEditImageFile(null);
                                  setEditImagePreview(group.image_url || "");
                                  setActiveGroupMenuKey(null);
                                }}
                                className="w-full text-left px-3.5 py-2.5 hover:bg-white/15 hover:text-white flex items-center gap-2.5 text-silver transition-colors cursor-pointer"
                              >
                                <Edit3 className="size-3.5 text-emerald-400" />
                                Editar Produto
                              </button>
                              <div className="h-px bg-white/10 my-1" />
                              <button
                                type="button"
                                onClick={() => { handleDeleteGroup(group); setActiveGroupMenuKey(null); }}
                                className="w-full text-left px-3.5 py-2.5 hover:bg-red-500/20 text-red-400 hover:text-red-300 flex items-center gap-2.5 transition-colors cursor-pointer"
                              >
                                <Trash2 className="size-3.5" />
                                Excluir Modelo Completo
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Linha Única de Métricas Unificadas e Elegantes (Sem Barra de Progresso Polluted) */}
                    <div className="flex flex-wrap items-center gap-3 sm:gap-5 text-xs font-medium pt-1 border-t border-white/5">
                      <div className="flex items-center gap-1.5">
                        <span className="text-muted-foreground">Estoque Total</span>
                        <span className="font-bold text-white bg-white/5 border border-white/10 px-2 py-0.5 rounded-md">
                          {group.totalStock} un
                        </span>
                      </div>
                      <div className="h-3 w-px bg-white/10" />
                      <div className="flex items-center gap-1.5">
                        <span className="text-muted-foreground">Venda</span>
                        <span className="font-bold text-white">{formatBRL(group.price)}</span>
                      </div>
                      <div className="h-3 w-px bg-white/10" />
                      <div className="flex items-center gap-1.5">
                        <span className="text-muted-foreground">Custo</span>
                        <span className="font-medium text-muted-foreground">{group.cost_price ? formatBRL(group.cost_price) : "—"}</span>
                      </div>
                      <div className="h-3 w-px bg-white/10" />
                      <div className="flex items-center gap-1.5">
                        <span className="text-muted-foreground">Lucro</span>
                        <span className="font-bold text-emerald-400">{group.cost_price ? formatBRL(profit) : "—"}</span>
                        {group.cost_price ? (
                          <span className="text-[10px] text-emerald-400/80 font-semibold">({marginPct}%)</span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
      )}
      </div>

      {/* ━━━ MOBILE VIEW DEDICADO (< 768px) ━━━━━━━━━━━━━━━━━━━━━━━━━ */}
      <div className="block md:hidden">
        <MobileSupplyChainView
          products={products}
          skuGroups={skuGroups}
          categoryMappings={categoryMappings}
          onToggleStar={async (group: any) => {
            lastCategoryUpdateAtRef.current = Date.now();
            const MAIS_VENDIDOS_ID = "11111111-1111-4111-a111-111111111111";
            const cleanKey = `${group.brand.toLowerCase().replace(/\s+/g, '')}__${group.name.toLowerCase().replace(/\s+/g, '')}`;
            const isMaisVendido = group.flavors.some((f: any) => {
              const catIds = categoryMappings[f.id]?.category_ids || [];
              return catIds.includes(MAIS_VENDIDOS_ID);
            }) || 
            (categoryMappings[group.groupKey]?.category_ids?.includes(MAIS_VENDIDOS_ID)) ||
            (categoryMappings[cleanKey]?.category_ids?.includes(MAIS_VENDIDOS_ID));
            const targetCatIds = isMaisVendido ? [] : [MAIS_VENDIDOS_ID];
            const pIds = group.flavors.map((f: any) => f.id);
            setCategoryMappings(prev => {
              const next = { ...prev };
              if (!isMaisVendido) {
                next[group.groupKey] = { category_ids: [MAIS_VENDIDOS_ID], display_order: 1 };
                next[cleanKey] = { category_ids: [MAIS_VENDIDOS_ID], display_order: 1 };
                pIds.forEach((id: string) => {
                  next[id] = { category_ids: [MAIS_VENDIDOS_ID], display_order: 1 };
                });
              } else {
                delete next[group.groupKey];
                delete next[cleanKey];
                pIds.forEach((id: string) => delete next[id]);
              }
              return next;
            });
            await updateModelCategories({
              productIds: pIds,
              modelKey: group.groupKey,
              categoryIds: targetCatIds,
              displayOrder: 1,
              companyId: company?.id
            });
          }}
          totalProducts={totalProducts}
          totalStockUnits={totalStockUnits}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          filterTab={filterTab}
          setFilterTab={setFilterTab}
          activeMainView={activeMainView}
          setActiveMainView={setActiveMainView}
          onOpenReplenishmentPlanner={() => {
            if (!canAccessReplenishment) {
              setProUpgradeModal({
                title: "Planejador de Reposição & Metas",
                description: "O Planejador Inteligente de Reposição com metas semanais é exclusivo do plano SMK Pro.",
              });
              return;
            }
            setShowReplenishmentModal(true);
          }}
          onOpenRegisterStock={() => setShowRegisterStockModal(true)}
          onCopyAvailableStock={handleCopyAvailableStock}
          copiedStockFeedback={copiedStockFeedback}
          onUpdateStock={handleUpdateStock}
          onSaveAllStockChanges={handleSaveAllStockChanges}
          onDiscardStockChanges={handleDiscardStockChanges}
          pendingStockChanges={pendingStockChanges}
          isSavingStock={isSavingStock}
          onAddFlavorSubmit={handleAddFlavorDirect}
          onSaveFullProductEdit={handleSaveFullProductEditDirect}
          onDeleteGroup={handleDeleteGroup}
          onDeleteProduct={handleDeleteProduct}
          onOpenNewProductModal={() => {
            setNewModelVariants([{ id: '1', name: '', stock: '' }]);
            setShowNewProductModal(true);
          }}
          stagnantComponent={
            <StagnantStockSection
              products={products}
              orders={rawOrdersList}
              companyId={company?.id}
              onStockUpdated={fetchData}
            />
          }
        />
      </div>

      {/* ━━━ MODAL CARD DEDICADO DE GESTÃO DE SABORES POR MODELO ━━━━━━━━━━━━━━ */}
      {viewingFlavorsGroup && (() => {
        const currentGroup = skuGroups.find(g => g.groupKey === viewingFlavorsGroup.groupKey) || viewingFlavorsGroup;
        const displayName = getGroupDisplayName(currentGroup.brand, currentGroup.name);
        const realFlavors = currentGroup.realFlavors || [];
        const hasModalPendingChanges = realFlavors.some((f: any) => pendingStockChanges[f.id] !== undefined);

        const handleDiscardAndCloseViewingFlavors = () => {
          if (hasModalPendingChanges) {
            handleDiscardStockChanges();
          }
          setViewingFlavorsGroup(null);
        };

        const handleCloseViewingFlavors = async () => {
          if (hasModalPendingChanges) {
            const ok = await handleSaveAllStockChanges();
            if (!ok) return;
          }
          setViewingFlavorsGroup(null);
        };

        return (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200">
            <div className="bg-[#121212] border border-border rounded-3xl max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
              
              {/* Modal Header */}
              <div className="p-4 sm:p-5 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-black/40">
                <div className="flex items-center gap-3 min-w-0">
                  {currentGroup.image_url ? (
                    <img src={currentGroup.image_url} alt={displayName} className="size-11 sm:size-12 object-cover rounded-xl border border-white/10 shrink-0" />
                  ) : (
                    <div className="size-11 sm:size-12 rounded-xl bg-elevated border border-border flex items-center justify-center shrink-0">
                      <Box className="size-6 text-muted-foreground" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <h3 className="text-base sm:text-lg font-bold text-white flex flex-wrap items-center gap-2">
                      <span className="truncate">{displayName}</span>
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 font-bold border border-emerald-500/20 shrink-0">
                        {currentGroup.totalStock} un em estoque
                      </span>
                    </h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {realFlavors.length} {realFlavors.length === 1 ? 'sabor cadastrado' : 'sabores cadastrados'} • Venda {formatBRL(currentGroup.price)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-2">
                  <button
                    onClick={() => {
                      setAddingFlavorGroup(currentGroup);
                      setNewFlavorName("");
                      setNewFlavorStock("");
                    }}
                    className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold transition-all shadow-[0_0_12px_rgba(16,185,129,0.25)] cursor-pointer active:scale-95"
                  >
                    <Plus className="size-4" />
                    Adicionar Sabor
                  </button>
                  <button
                    onClick={handleCloseViewingFlavors}
                    className="p-2 text-muted-foreground hover:text-white rounded-xl hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                  >
                    <X className="size-5" />
                  </button>
                </div>
              </div>

              {/* Modal Body - Lista Limpa de Sabores */}
              <div className="p-4 sm:p-5 overflow-y-auto space-y-3 custom-scrollbar flex-1">
                {realFlavors.map((f: any) => {
                  let stockBadgeClass = "bg-emerald-500/10 text-emerald-400 border-emerald-500/20";
                  let stockLabel = "Em estoque";
                  if (f.stock === 0) {
                    stockBadgeClass = "bg-red-500/10 text-red-400 border-red-500/20";
                    stockLabel = "Sem estoque";
                  } else if (f.stock < 5) {
                    stockBadgeClass = "bg-amber-500/10 text-amber-400 border-amber-500/20";
                    stockLabel = "Baixo estoque";
                  }

                  return (
                    <div key={f.id} className={`p-3.5 sm:p-4 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 ${
                      f.is_active === false 
                        ? "border-red-500/20 bg-red-950/10 opacity-75" 
                        : "border-white/10 bg-black/30 hover:border-white/20"
                    }`}>
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`size-2.5 rounded-full shrink-0 ${f.is_active === false ? "bg-red-400" : "bg-emerald-400"}`} />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-bold text-white truncate flex flex-wrap items-center gap-2">
                            <span className="truncate">{f.flavor}</span>
                            {f.is_active === false && (
                              <span className="text-[10px] px-2 py-0.2 rounded-md bg-red-500/20 text-red-400 font-normal">
                                Oculto do cardápio
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 mt-1">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${stockBadgeClass}`}>
                              {stockLabel}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Ações e Controles de Estoque */}
                      <div className="flex items-center justify-end gap-2 shrink-0 pt-2 sm:pt-0 border-t border-white/5 sm:border-t-0">
                        {/* Botão Ocultar/Exibir Sabor no Cardápio */}
                        <button
                          type="button"
                          onClick={() => handleToggleActive(f.id, f.is_active ?? true)}
                          className={`p-2 rounded-xl border transition-all cursor-pointer ${
                            f.is_active !== false 
                              ? "bg-white/5 hover:bg-white/10 text-emerald-400 border-emerald-500/20" 
                              : "bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border-amber-500/20"
                          }`}
                          title={f.is_active !== false ? "Visível no Cardápio (Clique para Ocultar)" : "Oculto do Cardápio (Clique para Exibir)"}
                        >
                          {f.is_active !== false ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
                        </button>

                        {/* Botão Excluir Sabor Permanentemente */}
                        <button
                          type="button"
                          onClick={() => handleDeleteProduct(f.id, f.flavor || '')}
                          className="p-2 rounded-xl border border-white/5 bg-white/5 hover:bg-red-500/20 text-muted-foreground hover:text-red-400 hover:border-red-500/20 transition-all cursor-pointer"
                          title="Excluir sabor do sistema"
                        >
                          <Trash2 className="size-4" />
                        </button>

                        <div className="w-[1px] h-6 bg-white/10 mx-1" />

                        {/* Controles de Estoque Estáveis */}
                        <button
                          onClick={() => handleUpdateStock(f.id, Math.max(0, (f.stock || 0) - 1))}
                          className="size-9 rounded-xl bg-elevated border border-white/10 flex items-center justify-center text-white hover:bg-white/15 active:scale-95 transition-all cursor-pointer"
                        >
                          <Minus className="size-4" />
                        </button>
                        <span 
                          onClick={() => { setEditingStockSku(f); setNewStockValue(String(f.stock || 0)); }}
                          className="w-12 text-center font-mono text-sm font-bold text-white hover:text-emerald-400 cursor-pointer"
                          title="Clique para editar valor exato"
                        >
                          {f.stock || 0} un
                        </span>
                        <button
                          onClick={() => handleUpdateStock(f.id, (f.stock || 0) + 1)}
                          className="size-9 rounded-xl bg-elevated border border-white/10 flex items-center justify-center text-white hover:bg-white/15 active:scale-95 transition-all cursor-pointer"
                        >
                          <Plus className="size-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}

                {realFlavors.length === 0 && (
                  <p className="text-xs text-muted-foreground py-6 text-center italic">Nenhum sabor cadastrado para este modelo ainda.</p>
                )}
              </div>

              {/* Modal Footer */}
              <div className="p-4 border-t border-border bg-black/40 flex items-center justify-between">
                <span className="text-xs text-muted-foreground font-medium">
                  {hasModalPendingChanges 
                    ? `${realFlavors.filter((f: any) => pendingStockChanges[f.id] !== undefined).length} alteração(ões) pendente(s)` 
                    : ""}
                </span>
                <div className="flex items-center gap-2">
                  {hasModalPendingChanges && (
                    <button
                      type="button"
                      disabled={isSavingStock}
                      onClick={handleDiscardAndCloseViewingFlavors}
                      className="px-3.5 py-2.5 rounded-xl bg-elevated hover:bg-white/10 text-muted-foreground hover:text-white text-xs font-semibold transition-all cursor-pointer disabled:opacity-50"
                    >
                      Descartar
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isSavingStock}
                    onClick={async () => {
                      if (hasModalPendingChanges) {
                        const ok = await handleSaveAllStockChanges();
                        if (!ok) return;
                      }
                      setViewingFlavorsGroup(null);
                    }}
                    className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 disabled:opacity-50"
                  >
                    {isSavingStock ? (
                      <>
                        <Loader2 className="size-4 animate-spin text-black" />
                        Salvando...
                      </>
                    ) : (
                      <>
                        <Check className="size-4" />
                        Salvar e Concluir
                      </>
                    )}
                  </button>
                </div>
              </div>

            </div>
          </div>
        );
      })()}

      {/* ━━━ MODAL FLUTUANTE CENTRALIZADO ("BOLHA"): NOVO PRODUTO ━━━━━━━━ */}
      {showNewProductModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div 
            className="absolute inset-0" 
            onClick={handleCloseNewProductModal} 
          />
          <div className="relative bg-[#121212] border border-border rounded-t-3xl sm:rounded-3xl w-full max-w-lg shadow-2xl p-4 sm:p-6 overflow-hidden animate-in fade-in slide-in-from-bottom sm:slide-in-from-bottom-0 sm:zoom-in-95 duration-200 max-h-[92vh] flex flex-col pb-safe">
            <div className="w-12 h-1.5 bg-white/20 rounded-full mx-auto mb-3 shrink-0 sm:hidden" />
            <div className="flex items-center justify-between border-b border-border pb-3 sm:pb-4 shrink-0">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                  <Plus className="size-5 text-emerald-400" />
                  Cadastrar Novo Produto
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">Preencha as informações do produto e suas variações</p>
              </div>
              <button 
                type="button"
                onClick={handleCloseNewProductModal}
                disabled={submitting}
                className="p-2 rounded-xl text-muted-foreground hover:text-white hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-50"
              >
                <X className="size-5" />
              </button>
            </div>

            <form onSubmit={handleAddProduct} className="flex flex-col flex-1 overflow-hidden min-h-0 mt-3 sm:mt-4">
              <div className="space-y-4 overflow-y-auto custom-scrollbar pr-1 flex-1 pb-2">
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] uppercase font-semibold text-muted-foreground tracking-wider">Marca</label>
                  <SmartAutocomplete
                    value={brand}
                    onChange={setBrand}
                    options={brandSuggestionOptions}
                    sectionTitle="Marcas encontradas"
                    createLabel={(t) => `Criar nova marca "${t}"`}
                    placeholder="Ex.: Ignite, Elf Bar"
                    ariaLabel="Marca"
                    className="w-full bg-[#0a0a0a] border border-white/10 rounded-xl px-3.5 py-2.5 text-base sm:text-xs text-white placeholder:text-muted-foreground/50 focus:outline-none focus:border-emerald-500/50 focus:ring-1 focus:ring-emerald-500/20 transition-all"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] uppercase font-semibold text-muted-foreground tracking-wider">Produto *</label>
                  <SmartAutocomplete
                    value={name}
                    onChange={setName}
                    options={productSuggestionOptions}
                    sectionTitle="Produtos encontrados"
                    createLabel={(t) => `Criar novo produto "${t}"`}
                    placeholder="Ex.: V50, BC5000"
                    required
                    ariaLabel="Produto"
                    className="w-full bg-[#0a0a0a] border border-white/10 rounded-xl px-3.5 py-2.5 text-base sm:text-xs text-white placeholder:text-muted-foreground/50 focus:outline-none focus:border-emerald-500/50 focus:ring-1 focus:ring-emerald-500/20 transition-all"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] uppercase font-semibold text-muted-foreground tracking-wider">Puffs (se aplicável)</label>
                <SmartAutocomplete
                  value={puffs}
                  onChange={setPuffs}
                  options={puffsSuggestionOptions}
                  sanitize={(raw) => raw.replace(/\D/g, "")}
                  inputMode="numeric"
                  sectionTitle="Valores já usados"
                  createLabel={(t) => `Usar novo valor "${Number(t).toLocaleString("pt-BR")}"`}
                  placeholder="Ex.: 5000"
                  ariaLabel="Puffs"
                  className="w-full bg-[#0a0a0a] border border-white/10 rounded-xl px-3.5 py-2.5 text-base sm:text-xs text-white placeholder:text-muted-foreground/50 focus:outline-none focus:border-emerald-500/50 focus:ring-1 focus:ring-emerald-500/20 transition-all font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] uppercase font-semibold text-muted-foreground tracking-wider">Preço de Venda (R$) *</label>
                  <input 
                    type="text" 
                    inputMode="decimal" 
                    value={price} 
                    onChange={(e) => setPrice(e.target.value)}
                    placeholder="Ex.: 104,90 ou 104.90" 
                    required
                    disabled={submitting}
                    className="bg-[#0a0a0a] border border-white/10 rounded-xl px-3.5 py-2.5 text-base sm:text-xs text-white placeholder:text-muted-foreground/50 focus:outline-none focus:border-emerald-500/50 focus:ring-1 focus:ring-emerald-500/20 transition-all font-medium disabled:opacity-50"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] uppercase font-semibold text-muted-foreground tracking-wider">Custo (R$)</label>
                  <input 
                    type="text" 
                    inputMode="decimal" 
                    value={costPrice} 
                    onChange={(e) => setCostPrice(e.target.value)}
                    placeholder="Ex.: 35,00 ou 35.00"
                    disabled={submitting}
                    className="bg-[#0a0a0a] border border-white/10 rounded-xl px-3.5 py-2.5 text-base sm:text-xs text-white placeholder:text-muted-foreground/50 focus:outline-none focus:border-emerald-500/50 focus:ring-1 focus:ring-emerald-500/20 transition-all font-medium disabled:opacity-50"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] uppercase font-semibold text-muted-foreground tracking-wider">Foto do Produto</label>
                <div 
                  onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  className={`border border-dashed rounded-xl p-3 text-center transition-all ${
                    isDragging ? 'border-emerald-500 bg-emerald-500/10' : 'border-white/10 bg-[#0a0a0a]'
                  }`}
                >
                  {imagePreview ? (
                    <div className="relative size-16 mx-auto rounded-xl overflow-hidden border border-white/10">
                      <img src={imagePreview} alt="Preview" className="size-full object-cover" />
                      <button
                        type="button"
                        onClick={() => { setImageFile(null); setImagePreview(""); }}
                        className="absolute top-1 right-1 bg-black/80 text-red-400 p-0.5 rounded-full"
                      >
                        <X className="size-3" />
                      </button>
                    </div>
                  ) : (
                    <div className="py-1">
                      <input ref={fileInputRef} type="file" accept="image/*" onChange={handleImageChange} className="hidden" id="modal-pod-upload" />
                      <Camera className="size-6 text-muted-foreground/30 mx-auto mb-1" />
                      <label htmlFor="modal-pod-upload" className="text-xs font-medium text-emerald-400 hover:underline cursor-pointer">
                        Selecionar Imagem
                      </label>
                      <span className="text-[10px] text-muted-foreground block mt-0.5">ou arraste o arquivo aqui</span>
                    </div>
                  )}
                </div>
              </div>

                {/* Variações */}
                <div className="flex flex-col gap-2 pt-2 border-t border-white/10">
                  <div className="flex items-center justify-between">
                    <div>
                      <label className="text-[11px] uppercase font-semibold text-muted-foreground tracking-wider">
                        Variações
                      </label>
                      <span className="text-[10px] text-muted-foreground block">
                        {newModelVariants.filter(v => v.name.trim()).length > 0
                          ? `${newModelVariants.filter(v => v.name.trim()).length} variação(ões) preenchida(s)`
                          : "Adicione as variações e o estoque inicial deste produto"}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleAddVariantRow}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/20 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Plus className="size-3.5" />
                      Adicionar Variação
                    </button>
                  </div>

                  <div className="space-y-2 max-h-48 overflow-y-auto custom-scrollbar pr-1">
                    {newModelVariants.map((variant, index) => (
                      <div key={variant.id} className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground/60 w-4 text-right shrink-0">
                          {index + 1}.
                        </span>
                        <SmartAutocomplete
                          value={variant.name}
                          disabled={submitting}
                          onChange={(v) => handleUpdateVariantRow(index, 'name', v)}
                          onEnterWithoutSelection={handleAddVariantRow}
                          options={variantSuggestionOptions}
                          sectionTitle="Variações encontradas"
                          createLabel={(t) => `Criar nova variação "${t}"`}
                          placeholder="Nome da variação (ex.: Watermelon Ice)"
                          ariaLabel={`Variação ${index + 1}`}
                          className="flex-1 min-w-0 bg-[#0a0a0a] border border-white/10 rounded-xl px-3 py-2 text-base sm:text-xs text-white placeholder:text-muted-foreground/50 focus:outline-none focus:border-emerald-500/50 transition-all disabled:opacity-50"
                        />
                        <input
                          type="number"
                          min="0"
                          value={variant.stock}
                          disabled={submitting}
                          onChange={(e) => handleUpdateVariantRow(index, 'stock', e.target.value)}
                          placeholder="Estoque (0)"
                          className="w-24 bg-[#0a0a0a] border border-white/10 rounded-xl px-2.5 py-2 text-base sm:text-xs text-white placeholder:text-muted-foreground/50 focus:outline-none focus:border-emerald-500/50 transition-all font-medium text-center disabled:opacity-50"
                        />
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleRemoveVariantRow(index)}
                          className="p-1.5 text-muted-foreground hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                          title="Remover variação"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    ))}

                    {newModelVariants.length === 0 && (
                      <div className="text-center py-2 text-xs text-amber-400/80">
                        Adicione pelo menos uma variação para cadastrar este produto.
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex gap-2.5 pt-3 border-t border-border shrink-0 mt-auto">
                <button 
                  type="button"
                  onClick={handleCloseNewProductModal}
                  disabled={submitting}
                  className="flex-1 bg-elevated hover:bg-white/10 text-muted-foreground text-xs font-semibold py-2.5 rounded-xl border border-border transition-all cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button 
                  type="submit"
                  disabled={submitting}
                  className="flex-1 bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs py-2.5 rounded-xl transition-all shadow-[0_0_20px_rgba(16,185,129,0.2)] disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin text-black" />
                      Cadastrando...
                    </>
                  ) : (
                    "Cadastrar Produto"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ━━━ MODAL: ADICIONAR SABOR ━━━━━━━━━━━━━━━━━━━━━ */}
      {addingFlavorGroup && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#121212] border border-border rounded-2xl w-full max-w-sm shadow-2xl p-5 relative animate-in fade-in zoom-in-95 duration-150 space-y-4">
            <button onClick={() => setAddingFlavorGroup(null)} className="absolute top-3 right-3 text-muted-foreground hover:text-white"><X className="size-4" /></button>
            <div>
              <h3 className="font-bold text-sm text-silver flex items-center gap-2">
                <Plus className="size-4 text-emerald-400" />
                Adicionar Sabor ao Modelo
              </h3>
              <p className="text-xs text-emerald-400 font-semibold mt-0.5">
                {getGroupDisplayName(addingFlavorGroup.brand, addingFlavorGroup.name)}
              </p>
            </div>
            <form onSubmit={handleAddFlavorSubmit} className="space-y-3">
              <div className="flex flex-col gap-1">
                <label className="text-[10px] uppercase font-semibold text-muted-foreground tracking-wider">Nome do Sabor *</label>
                <input type="text" autoFocus required value={newFlavorName} onChange={(e) => setNewFlavorName(e.target.value)}
                  placeholder="Ex.: Watermelon Ice, Mint, Grape"
                  className="bg-[#0f0f0f] border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder:text-muted-foreground/60 focus:outline-none focus:border-emerald-500/50 transition-all"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[10px] uppercase font-semibold text-muted-foreground tracking-wider">Estoque Inicial (unidades)</label>
                <input type="number" value={newFlavorStock} onChange={(e) => setNewFlavorStock(e.target.value)}
                  placeholder="Ex.: 10"
                  className="bg-[#0f0f0f] border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder:text-muted-foreground/60 focus:outline-none focus:border-emerald-500/50 transition-all font-medium"
                />
              </div>
              <div className="flex gap-2 pt-2">
                <button type="button" onClick={() => setAddingFlavorGroup(null)}
                  className="flex-1 bg-elevated hover:bg-white/10 text-muted-foreground text-xs py-2.5 rounded-xl border border-border">
                  Cancelar
                </button>
                <button type="submit" disabled={submittingFlavor}
                  className="flex-1 bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs py-2.5 rounded-xl disabled:opacity-50 flex items-center justify-center gap-1.5">
                  {submittingFlavor ? <Loader2 className="size-3.5 animate-spin" /> : "Adicionar Sabor"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ━━━ MODAL: EDIÇÃO DE ESTOQUE ━━━━━━━━━━━━━━━━━━━ */}
      {editingStockSku && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#121212] border border-border rounded-2xl w-full max-w-xs shadow-2xl p-5 relative animate-in fade-in zoom-in-95 duration-150 space-y-4">
            <button onClick={() => setEditingStockSku(null)} className="absolute top-3 right-3 text-muted-foreground hover:text-white"><X className="size-4" /></button>
            <h3 className="font-semibold text-sm text-silver">Ajustar Estoque Físico</h3>
            <p className="text-xs text-muted-foreground">{editingStockSku.flavor} ({editingStockSku.brand})</p>
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] uppercase font-semibold text-muted-foreground">Nova Quantidade</label>
              <input type="number" autoFocus value={newStockValue}
                onChange={(e) => setNewStockValue(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSaveModalStock()}
                className="bg-[#0f0f0f] border border-white/10 rounded-xl px-3 py-2 text-sm text-white text-center focus:outline-none focus:border-emerald-500/50 font-medium"
              />
            </div>
            <div className="flex gap-2">
              <button onClick={() => setEditingStockSku(null)} className="flex-1 bg-elevated hover:bg-white/10 text-muted-foreground text-xs py-2 rounded-xl border border-border">Cancelar</button>
              <button onClick={handleSaveModalStock} className="flex-1 bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs py-2 rounded-xl">Salvar</button>
            </div>
          </div>
        </div>
      )}

      {/* ━━━ MODAL: EDIÇÃO COMPLETA DO PRODUTO (MARCA, MODELO, PUFFS, PREÇO, CUSTO, IMAGEM) ━━━━━━━ */}
      {editingFullProduct && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="bg-[#121212] border border-border rounded-3xl w-full max-w-md shadow-2xl p-6 relative space-y-5 overflow-hidden">
            <button 
              type="button" 
              onClick={() => setEditingFullProduct(null)} 
              disabled={isSavingFullProduct} 
              className="absolute top-4 right-4 text-muted-foreground hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <X className="size-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="size-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 grid place-items-center shrink-0">
                <Edit3 className="size-5 text-emerald-400" />
              </div>
              <div>
                <h3 className="font-bold text-base text-white">Editar Produto</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {getGroupDisplayName(editingFullProduct.brand, editingFullProduct.name)} ({editingFullProduct.flavors.length} sabores vinculados)
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveFullProductEdit} className="space-y-4">
              {/* Foto do Produto */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] uppercase font-semibold text-muted-foreground tracking-wider">Foto do Produto</label>
                <div className="flex items-center gap-3">
                  <div className="relative size-16 rounded-xl overflow-hidden border border-white/10 bg-black/40 shrink-0">
                    {editImagePreview ? (
                      <img src={editImagePreview} alt="Preview" className="size-full object-cover" />
                    ) : (
                      <ImagePlus className="size-6 text-muted-foreground/30 absolute inset-0 m-auto" />
                    )}
                  </div>
                  <div className="flex-1 space-y-1.5">
                    <input 
                      ref={editFileInputRef} 
                      type="file" 
                      accept="image/*" 
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          setEditImageFile(file);
                          const reader = new FileReader();
                          reader.onloadend = () => setEditImagePreview(reader.result as string);
                          reader.readAsDataURL(file);
                        }
                      }} 
                      className="hidden" 
                      id="edit-modal-pod-upload" 
                    />
                    <label 
                      htmlFor="edit-modal-pod-upload" 
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-elevated hover:bg-white/10 text-white text-xs font-semibold border border-white/10 cursor-pointer transition-colors"
                    >
                      <Camera className="size-3.5 text-emerald-400" />
                      Alterar Imagem
                    </label>
                    <span className="text-[10px] text-muted-foreground block">
                      {editImageFile ? editImageFile.name : "Manter imagem atual se não selecionar outra"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Marca e Modelo */}
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] uppercase font-semibold text-muted-foreground tracking-wider">Marca</label>
                  <input 
                    type="text" 
                    value={editBrand} 
                    onChange={(e) => setEditBrand(e.target.value)}
                    disabled={isSavingFullProduct}
                    placeholder="Ex.: Ignite, ELF BAR"
                    className="bg-[#0a0a0a] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500/50 transition-all font-medium disabled:opacity-50"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] uppercase font-semibold text-muted-foreground tracking-wider">Modelo *</label>
                  <input 
                    type="text" 
                    value={editName} 
                    onChange={(e) => setEditName(e.target.value)}
                    disabled={isSavingFullProduct}
                    placeholder="Ex.: V50, BC20K"
                    required
                    className="bg-[#0a0a0a] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500/50 transition-all font-medium disabled:opacity-50"
                  />
                </div>
              </div>

              {/* Puffs */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] uppercase font-semibold text-muted-foreground tracking-wider">Puffs (se aplicável)</label>
                <input 
                  type="number" 
                  value={editPuffs} 
                  onChange={(e) => setEditPuffs(e.target.value)}
                  disabled={isSavingFullProduct}
                  placeholder="Ex.: 20000"
                  className="bg-[#0a0a0a] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500/50 transition-all font-medium disabled:opacity-50"
                />
              </div>

              {/* Preço de Venda e Custo */}
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] uppercase font-semibold text-muted-foreground tracking-wider">Preço de Venda (R$) *</label>
                  <input 
                    type="text" 
                    inputMode="decimal"
                    value={editPrice} 
                    onChange={(e) => setEditPrice(e.target.value)}
                    disabled={isSavingFullProduct}
                    placeholder="Ex.: 79,90"
                    required
                    className="bg-[#0a0a0a] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500/50 transition-all font-medium disabled:opacity-50"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] uppercase font-semibold text-muted-foreground tracking-wider">Custo (R$)</label>
                  <input 
                    type="text" 
                    inputMode="decimal"
                    value={editCostPrice} 
                    onChange={(e) => setEditCostPrice(e.target.value)}
                    disabled={isSavingFullProduct}
                    placeholder="Ex.: 42,00"
                    className="bg-[#0a0a0a] border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-emerald-500/50 transition-all font-medium disabled:opacity-50"
                  />
                </div>
              </div>

              {/* Botões */}
              <div className="flex gap-2.5 pt-3 border-t border-border">
                <button 
                  type="button" 
                  onClick={() => setEditingFullProduct(null)} 
                  disabled={isSavingFullProduct}
                  className="flex-1 bg-elevated hover:bg-white/10 text-muted-foreground text-xs font-semibold py-2.5 rounded-xl border border-border transition-all disabled:opacity-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button 
                  type="submit" 
                  disabled={isSavingFullProduct}
                  className="flex-1 bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs py-2.5 rounded-xl disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all shadow-[0_0_20px_rgba(16,185,129,0.2)]"
                >
                  {isSavingFullProduct ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin text-black" />
                      Salvando...
                    </>
                  ) : (
                    "Salvar Alterações"
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ━━━ MODAL: EDIÇÃO EM LOTE (PREÇO/CUSTO) ━━━━━━━ */}
      {editingGroup && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#121212] border border-border rounded-2xl w-full max-w-sm shadow-2xl p-5 relative animate-in fade-in zoom-in-95 duration-150 space-y-4">
            <button onClick={() => setEditingGroup(null)} disabled={isSavingBatchPrice} className="absolute top-3 right-3 text-muted-foreground hover:text-white disabled:opacity-50"><X className="size-4" /></button>
            <h3 className="font-semibold text-sm text-silver">Editar Valores do Modelo</h3>
            <p className="text-xs text-muted-foreground">
              {getGroupDisplayName(editingGroup.brand, editingGroup.name)} ({editingGroup.flavors.length} sabores afetados)
            </p>
            <div className="space-y-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] uppercase font-semibold text-muted-foreground">Preço de Venda (R$)</label>
                <input 
                  type="text" 
                  inputMode="decimal"
                  placeholder="Ex.: 99.90 ou 99,90"
                  value={batchPrice} 
                  onChange={(e) => setBatchPrice(e.target.value)}
                  disabled={isSavingBatchPrice}
                  className="bg-[#0f0f0f] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500/50 font-medium disabled:opacity-50" 
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] uppercase font-semibold text-muted-foreground">Custo de Reposição (R$)</label>
                <input 
                  type="text" 
                  inputMode="decimal"
                  placeholder="Ex.: 40.00 ou 40,00"
                  value={batchCostPrice} 
                  onChange={(e) => setBatchCostPrice(e.target.value)}
                  disabled={isSavingBatchPrice}
                  className="bg-[#0f0f0f] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500/50 font-medium disabled:opacity-50" 
                />
              </div>
            </div>
            <div className="flex gap-2 pt-2">
              <button 
                type="button" 
                onClick={() => setEditingGroup(null)} 
                disabled={isSavingBatchPrice}
                className="flex-1 bg-elevated hover:bg-white/10 text-muted-foreground text-xs py-2.5 rounded-xl border border-border disabled:opacity-50"
              >
                Cancelar
              </button>
              <button 
                type="button" 
                onClick={handleSaveBatchGroupEdit} 
                disabled={isSavingBatchPrice}
                className="flex-1 bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs py-2.5 rounded-xl disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer active:scale-95 transition-all"
              >
                {isSavingBatchPrice ? (
                  <>
                    <Loader2 className="size-3.5 animate-spin text-black" />
                    Salvando...
                  </>
                ) : (
                  "Salvar"
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ━━━ DRAWER: DETALHES DO SKU ━━━━━━━━━━━━━━━━━━━━ */}
      {selectedDrawerSKU && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex justify-end">
          <div className="bg-[#121212] border-l border-border w-full max-w-md h-full p-6 flex flex-col justify-between shadow-2xl animate-in slide-in-from-right duration-250 overflow-y-auto custom-scrollbar space-y-6">
            <div className="space-y-6">
              <div className="flex items-start justify-between border-b border-border pb-4">
                <div className="flex items-center gap-3">
                  <div className="size-14 rounded-xl border border-white/10 bg-black/50 overflow-hidden flex items-center justify-center shrink-0">
                    {selectedDrawerSKU.image_url ? (
                      <img src={selectedDrawerSKU.image_url} alt={selectedDrawerSKU.flavor} className="size-full object-cover" />
                    ) : (
                      <ImagePlus className="size-6 text-muted-foreground/40" />
                    )}
                  </div>
                  <div>
                    <h3 className="font-bold text-lg text-white">{selectedDrawerSKU.flavor}</h3>
                    <p className="text-xs text-muted-foreground">{selectedDrawerSKU.brand} · {selectedDrawerSKU.name}</p>
                  </div>
                </div>
                <button onClick={() => { setSelectedDrawerSKU(null); setIsEditingSingleSkuPrice(false); }} className="p-1.5 rounded-lg text-muted-foreground hover:text-white hover:bg-white/10">
                  <X className="size-5" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="bg-card border border-border rounded-xl p-3">
                  <span className="text-[10px] uppercase font-semibold text-muted-foreground block">Venda</span>
                  <span className="text-sm font-bold text-white mt-1 block">{formatBRL(selectedDrawerSKU.price)}</span>
                </div>
                <div className="bg-card border border-border rounded-xl p-3">
                  <span className="text-[10px] uppercase font-semibold text-muted-foreground block">Custo</span>
                  <span className="text-sm font-bold text-muted-foreground mt-1 block">
                    {selectedDrawerSKU.cost_price && selectedDrawerSKU.cost_price > 0 ? formatBRL(selectedDrawerSKU.cost_price) : "—"}
                  </span>
                </div>
                <div className="bg-card border border-emerald-500/20 rounded-xl p-3">
                  <span className="text-[10px] uppercase font-semibold text-muted-foreground block">Lucro</span>
                  <span className="text-sm font-bold text-emerald-400 mt-1 block">
                    {selectedDrawerSKU.cost_price && selectedDrawerSKU.cost_price > 0 ? formatBRL(selectedDrawerSKU.price - selectedDrawerSKU.cost_price) : "—"}
                  </span>
                </div>
              </div>

              {/* Formulário de Edição Individual de Preço/Custo da Variação */}
              {isEditingSingleSkuPrice ? (
                <div className="bg-card border border-emerald-500/30 rounded-xl p-4 space-y-3 animate-in fade-in duration-150">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white uppercase tracking-wider">Editar Valores Deste Sabor</span>
                    <button onClick={() => setIsEditingSingleSkuPrice(false)} className="text-xs text-muted-foreground hover:text-white"><X className="size-3.5" /></button>
                  </div>
                  <div className="space-y-2">
                    <div>
                      <label className="text-[10px] uppercase font-semibold text-muted-foreground block mb-1">Preço de Venda (R$)</label>
                      <input 
                        type="text" 
                        inputMode="decimal"
                        value={singleSkuPriceInput}
                        onChange={(e) => setSingleSkuPriceInput(e.target.value)}
                        disabled={isSavingSingleSkuPrice}
                        className="w-full bg-[#0f0f0f] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500/50"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] uppercase font-semibold text-muted-foreground block mb-1">Custo de Reposição (R$)</label>
                      <input 
                        type="text" 
                        inputMode="decimal"
                        value={singleSkuCostInput}
                        onChange={(e) => setSingleSkuCostInput(e.target.value)}
                        disabled={isSavingSingleSkuPrice}
                        className="w-full bg-[#0f0f0f] border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500/50"
                      />
                    </div>
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button 
                      onClick={() => setIsEditingSingleSkuPrice(false)}
                      disabled={isSavingSingleSkuPrice}
                      className="flex-1 bg-elevated hover:bg-white/10 text-muted-foreground text-xs py-2 rounded-xl border border-border"
                    >
                      Cancelar
                    </button>
                    <button 
                      onClick={handleSaveSingleSkuPrice}
                      disabled={isSavingSingleSkuPrice}
                      className="flex-1 bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs py-2 rounded-xl disabled:opacity-50 flex items-center justify-center gap-1.5"
                    >
                      {isSavingSingleSkuPrice ? (
                        <>
                          <Loader2 className="size-3.5 animate-spin text-black" />
                          Salvando...
                        </>
                      ) : (
                        "Salvar"
                      )}
                    </button>
                  </div>
                </div>
              ) : (
                <button 
                  onClick={() => {
                    setIsEditingSingleSkuPrice(true);
                    setSingleSkuPriceInput(selectedDrawerSKU.price.toString());
                    setSingleSkuCostInput(selectedDrawerSKU.cost_price && selectedDrawerSKU.cost_price > 0 ? selectedDrawerSKU.cost_price.toString() : "");
                  }}
                  className="w-full bg-elevated hover:bg-white/10 text-white text-xs font-semibold py-2.5 rounded-xl border border-border flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <Edit3 className="size-4 text-blue-400" />
                  Editar Preço / Custo Deste Sabor
                </button>
              )}

              <div className="bg-card border border-border rounded-xl p-4 space-y-2">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-muted-foreground font-medium">Estoque Físico</span>
                  <span className="font-bold text-white text-sm">{selectedDrawerSKU.stock} un</span>
                </div>
                <div className="h-2 w-full bg-elevated rounded-full overflow-hidden">
                  <div 
                    className={`h-full rounded-full transition-all ${
                      selectedDrawerSKU.stock >= 5 ? 'bg-emerald-400' : selectedDrawerSKU.stock > 0 ? 'bg-amber-400' : 'bg-red-500'
                    }`} 
                    style={{ width: `${Math.min(100, (selectedDrawerSKU.stock / 30) * 100)}%` }}
                  />
                </div>
              </div>

              <div className="bg-card border border-border rounded-xl p-4 space-y-3 text-xs">
                <span className="text-[10px] uppercase font-semibold text-muted-foreground tracking-wider block">Inteligência de Vendas</span>
                <div className="flex justify-between border-b border-border/60 pb-2">
                  <span className="text-silver">Vendidos Hoje</span>
                  <span className="text-white font-semibold">2 un</span>
                </div>
                <div className="flex justify-between border-b border-border/60 pb-2">
                  <span className="text-silver">Vendidos nesta Semana</span>
                  <span className="text-emerald-400 font-semibold">14 un</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-silver">Última Venda</span>
                  <span className="text-muted-foreground font-medium">Hoje às 15:40</span>
                </div>
              </div>
            </div>

            <div className="space-y-2 border-t border-border pt-4">
              <button onClick={() => handleToggleActive(selectedDrawerSKU.id, selectedDrawerSKU.is_active)}
                className="w-full bg-elevated hover:bg-white/10 text-white text-xs font-semibold py-2.5 rounded-xl border border-border flex items-center justify-center gap-2 cursor-pointer transition-colors">
                {selectedDrawerSKU.is_active ? <EyeOff className="size-4 text-amber-400" /> : <Eye className="size-4 text-emerald-400" />}
                {selectedDrawerSKU.is_active ? "Ocultar do Cardápio" : "Exibir no Cardápio"}
              </button>
              <button onClick={() => handleDuplicateSKU(selectedDrawerSKU)}
                className="w-full bg-elevated hover:bg-white/10 text-white text-xs font-semibold py-2.5 rounded-xl border border-border flex items-center justify-center gap-2 cursor-pointer transition-colors">
                <Copy className="size-4 text-blue-400" />
                Duplicar SKU
              </button>
              <button onClick={() => handleDeleteProduct(selectedDrawerSKU.id, selectedDrawerSKU.flavor)}
                className="w-full bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs font-semibold py-2.5 rounded-xl border border-red-500/20 flex items-center justify-center gap-2 cursor-pointer transition-colors">
                <Trash2 className="size-4" />
                Excluir SKU
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ━━━ MODAL CARD DEDICADO: RANKING COMPLETO DE VENDAS ━━━━━━━━━━━━━━ */}
      {showFullRankingModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 md:p-6 animate-in fade-in duration-200">
          <div className="bg-[#121212] border border-border rounded-3xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            
            {/* Modal Header */}
            <div className="p-6 border-b border-border flex items-center justify-between bg-black/40 gap-4">
              <div className="flex items-center gap-3">
                <div className="size-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 grid place-items-center shrink-0">
                  <TrendingUp className="size-5 text-emerald-400" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-white flex items-center gap-2">
                    Ranking Completo de Vendas por Modelo
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">Visualização detalhada do desempenho de todos os modelos do catálogo</p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="relative w-64 hidden sm:block">
                  <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="text"
                    value={rankingSearchQuery}
                    onChange={(e) => setRankingSearchQuery(e.target.value)}
                    placeholder="Pesquisar no ranking..."
                    className="w-full bg-[#0a0a0a] border border-white/10 rounded-xl pl-9 pr-3 py-1.5 text-xs text-white placeholder:text-muted-foreground/50 focus:outline-none focus:border-emerald-500/50"
                  />
                </div>
                <button
                  onClick={() => setShowFullRankingModal(false)}
                  className="p-2 text-muted-foreground hover:text-white rounded-xl hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X className="size-5" />
                </button>
              </div>
            </div>

            {/* Modal Body - Lista Completa com Expansão */}
            <div className="p-6 overflow-y-auto space-y-3 custom-scrollbar flex-1">
              {(() => {
                const filteredRanking = modelRankingList.filter(m => {
                  if (!rankingSearchQuery.trim()) return true;
                  const q = rankingSearchQuery.toLowerCase().trim();
                  return m.modelDisplayName.toLowerCase().includes(q) || m.brand.toLowerCase().includes(q);
                });

                if (filteredRanking.length === 0) {
                  return (
                    <div className="py-12 text-center text-xs text-muted-foreground italic">
                      Nenhum modelo encontrado no ranking.
                    </div>
                  );
                }

                return filteredRanking.map((modelItem, idx) => {
                  const maxSold = modelRankingList[0]?.totalSold || 1;
                  const pct = maxSold > 0 ? Math.round((modelItem.totalSold / maxSold) * 100) : 0;
                  const medal = MEDAL_STYLES[idx];
                  const isExpanded = expandedRankingModelKey === modelItem.groupKey;
                  const barColor = medal
                    ? `bg-gradient-to-r ${medal.barFrom} ${medal.barTo}`
                    : "bg-emerald-500/60";

                  return (
                    <div key={modelItem.groupKey} className="border border-white/10 rounded-2xl overflow-hidden bg-black/30 hover:border-white/20 transition-all">
                      <div 
                        onClick={() => setExpandedRankingModelKey(isExpanded ? null : modelItem.groupKey)}
                        className="p-4 flex items-center gap-4 cursor-pointer hover:bg-white/5 transition-colors"
                      >
                        <span className="text-base font-bold w-8 text-center shrink-0">
                          {medal ? medal.emoji : `#${idx + 1}`}
                        </span>

                        {modelItem.image_url ? (
                          <img src={modelItem.image_url} alt={modelItem.modelDisplayName} className="size-10 object-cover rounded-xl border border-white/10 shrink-0" />
                        ) : (
                          <div className="size-10 rounded-xl bg-elevated border border-border flex items-center justify-center shrink-0">
                            <Box className="size-5 text-muted-foreground" />
                          </div>
                        )}

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between mb-1.5">
                            <span className={`text-sm font-bold truncate ${medal ? medal.text : "text-white"}`}>
                              {modelItem.modelDisplayName}
                            </span>
                            <div className="flex items-center gap-3 shrink-0">
                              <span className="text-xs font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-0.5 rounded-full">
                                {modelItem.totalSold} un vendidas
                              </span>
                              <span className="text-xs text-muted-foreground font-medium">
                                {modelItem.totalStock} un em estoque
                              </span>
                            </div>
                          </div>
                          <div className="h-2 w-full bg-elevated rounded-full overflow-hidden">
                            <div className={`h-full rounded-full transition-all duration-700 ${barColor}`} style={{ width: `${pct || 3}%` }} />
                          </div>
                        </div>

                        <div className="text-muted-foreground hover:text-white shrink-0 ml-1">
                          {isExpanded ? <ChevronUp className="size-5 text-emerald-400" /> : <ChevronDown className="size-5" />}
                        </div>
                      </div>

                      {/* Expansão de Sabores no Ranking Completo */}
                      {isExpanded && (
                        <div className="border-t border-white/10 bg-black/50 p-4 space-y-2 text-xs">
                          <div className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider mb-2 flex items-center justify-between">
                            <span>Desempenho de Sabores — {modelItem.modelDisplayName}</span>
                            <span>Estoque Atual</span>
                          </div>

                          {modelItem.flavors.map((fItem: any) => {
                            const flavorStock = fItem.stock;
                            let stockBadgeClass = "bg-emerald-500/10 text-emerald-400 border-emerald-500/20";
                            let stockLabel = `${flavorStock} un em estoque`;

                            if (flavorStock === 0) {
                              stockBadgeClass = "bg-red-500/10 text-red-400 border-red-500/20";
                              stockLabel = "Sem estoque";
                            } else if (flavorStock < 5) {
                              stockBadgeClass = "bg-amber-500/10 text-amber-400 border-amber-500/20";
                              stockLabel = `${flavorStock} un restando`;
                            }

                            return (
                              <div key={fItem.id || fItem.flavor} className="flex items-center justify-between py-2 px-3 rounded-xl bg-white/5 hover:bg-white/10 transition-colors">
                                <div className="flex items-center gap-2.5">
                                  <Tag className="size-3.5 text-emerald-400" />
                                  <span className="font-semibold text-white">{fItem.flavor}</span>
                                </div>

                                <div className="flex items-center gap-3">
                                  <span className="text-muted-foreground font-mono text-xs">
                                    {fItem.totalSold} vendidas
                                  </span>
                                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${stockBadgeClass}`}>
                                    {stockLabel}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                });
              })()}
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-border bg-black/40 flex items-center justify-between">
              <span className="text-xs text-muted-foreground font-medium">
                Total de {modelRankingList.length} modelos ranqueados
              </span>
              <button
                onClick={() => setShowFullRankingModal(false)}
                className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold transition-all cursor-pointer"
              >
                Fechar
              </button>
            </div>

          </div>
        </div>
      )}

      {/* ━━━ MODAL DE GERENCIAMENTO DE CATEGORIAS E DESTAQUES (⭐) ━━━━━━━━━━━━━━ */}
      {editingCategoryGroup && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-[#121212] border border-white/15 rounded-3xl max-w-md w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Star className="size-5 text-amber-400 fill-amber-400" />
                <h3 className="font-bold text-base text-white">Fixar Produto nos Mais Vendidos</h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingCategoryGroup(null)}
                className="text-muted-foreground hover:text-white p-1 rounded-lg hover:bg-white/10"
              >
                <X className="size-5" />
              </button>
            </div>

            <div>
              <p className="text-xs text-muted-foreground mb-1">Modelo selecionado:</p>
              <p className="text-sm font-bold text-emerald-400">
                {getGroupDisplayName(editingCategoryGroup.brand, editingCategoryGroup.name)}
              </p>
            </div>

            <div className="space-y-3">
              <label className="text-xs font-semibold text-silver uppercase tracking-wider block">
                Destaque no Topo do Catálogo
              </label>
              <div className="space-y-2 bg-black/40 border border-white/10 rounded-xl p-3">
                {categoriesList.map((cat) => {
                  const isChecked = selectedCategoryIds.includes(cat.id);
                  return (
                    <label
                      key={cat.id}
                      className={`flex items-center justify-between p-2.5 rounded-lg border transition-all cursor-pointer ${
                        isChecked
                          ? "bg-amber-500/10 border-amber-500/30 text-white font-semibold"
                          : "bg-white/5 border-transparent text-muted-foreground hover:text-white"
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedCategoryIds((prev) => [...prev, cat.id]);
                            } else {
                              setSelectedCategoryIds((prev) => prev.filter((id) => id !== cat.id));
                            }
                          }}
                          className="size-4 accent-amber-400 rounded cursor-pointer"
                        />
                        <span className="text-xs font-bold">Fixar em "{cat.name}"</span>
                      </div>
                      <span className="text-[10px] text-amber-400/80 font-mono">{cat.badge_text}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-silver uppercase tracking-wider block">
                Posição no Topo (1, 2, 3, 4...)
              </label>
              <input
                type="number"
                min="1"
                value={selectedDisplayOrder}
                onChange={(e) => setSelectedDisplayOrder(e.target.value)}
                className="w-full bg-black/40 border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-400/50"
                placeholder="Ex: 1 (menor número = primeiro produto do topo)"
              />
              <p className="text-[10px] text-muted-foreground">
                Produtos fixados com posição 1, 2, 3 e 4 aparecem nos primeiros 4 slots do topo do catálogo.
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setEditingCategoryGroup(null)}
                className="px-4 py-2 rounded-xl text-xs font-medium text-muted-foreground hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSavingCategory}
                onClick={async () => {
                  setIsSavingCategory(true);
                  const orderNum = parseInt(selectedDisplayOrder) || 1;
                  const pIds = editingCategoryGroup.flavors.map((f: any) => f.id);
                  const modelKey = editingCategoryGroup.groupKey;
                  const targetCompanyId = company?.id || '';

                  await updateModelCategories({
                    productIds: pIds,
                    modelKey: modelKey,
                    categoryIds: selectedCategoryIds,
                    displayOrder: orderNum,
                    companyId: targetCompanyId,
                  });

                  setCategoryMappings((prev) => {
                    const updated = { ...prev };
                    updated[modelKey] = { category_ids: selectedCategoryIds, display_order: orderNum };
                    pIds.forEach((pid: string) => {
                      updated[pid] = { category_ids: selectedCategoryIds, display_order: orderNum };
                    });
                    return updated;
                  });

                  setIsSavingCategory(false);
                  setEditingCategoryGroup(null);
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-black text-xs font-bold transition-all shadow-[0_0_15px_rgba(251,191,36,0.3)] cursor-pointer"
              >
                {isSavingCategory ? <Loader2 className="size-4 animate-spin text-black" /> : <Save className="size-4" />}
                <span>Salvar Categorias</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ━━━ MODAL DE REGISTRO DE VENDA MANUAL ━━━━━━━━━━━━━━━━ */}
      <ManualSaleModal
        isOpen={isManualSaleModalOpen}
        onClose={() => {
          setIsManualSaleModalOpen(false);
          setPreSelectedFlavorIdForSale(null);
          setPreSelectedGroupForSale(null);
        }}
        onSaleSuccess={() => {
          fetchData();
        }}
        preSelectedFlavorId={preSelectedFlavorIdForSale}
        preSelectedGroup={preSelectedGroupForSale}
        companyId={company?.id}
      />

      {/* ━━━ MODAL DE PLANEJADOR DE REPOSIÇÃO & METAS ━━━━━━━━━━ */}
      {/* ━━━ MODAL DE REGISTRO DE COMPRAS & ENTRADA DE ESTOQUE ━━━ */}
      <RegisterStockModal
        isOpen={showRegisterStockModal}
        onClose={() => setShowRegisterStockModal(false)}
        companyId={company?.id}
        products={products}
        costsMap={costsMap}
        onSuccess={() => {
          fetchData();
        }}
      />

      <ReplenishmentPlannerModal
        isOpen={showReplenishmentModal && canAccessReplenishment}
        onClose={() => setShowReplenishmentModal(false)}
        currentCash={513}
        stockRetailValue={totalStockValue || 1042.89}
        stockCostValue={totalStockCost || 783}
        totalPodsInStock={totalStockUnits || 12}
        companyId={company?.id}
        onGoalsUpdated={(newGoals) => setFinancialGoals(newGoals)}
        onStockUpdated={fetchData}
      />

      {/* Modal de Upgrade SMK Pro (Limite de 25 variações / Recursos Pro) */}
      {proUpgradeModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="relative max-w-xl w-full">
            <button
              type="button"
              onClick={() => setProUpgradeModal(null)}
              className="absolute top-9 right-4 z-10 p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white/70 hover:text-white cursor-pointer"
              aria-label="Fechar"
            >
              <X className="size-4" />
            </button>
            <PlanUpgradeGate
              compact
              featureName={proUpgradeModal.title}
              description={proUpgradeModal.description}
              highlights={proUpgradeModal.highlights}
            />
          </div>
        </div>
      )}
    </div>
  );
}
