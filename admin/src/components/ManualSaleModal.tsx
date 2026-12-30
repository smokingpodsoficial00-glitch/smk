import { useState, useEffect, useMemo, useRef } from "react";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { ensureBuyerInBroadcastList } from "@/lib/marketingLists";
import { ensureSaleCustomer } from "@/lib/crm";
import { BRAZILIAN_STATES } from "@/lib/nationalSales";
import { getFutureDateIso, formatIsoDateBR } from "@/lib/fiadoSales";
import { notifyMobileSale } from "@/lib/saleNotifications";
import { validateCartStockAvailability, executeAtomicSaleWithStockLock } from "@/lib/stockValidation";
import { invalidateFinanceCache } from "@/lib/financeCache";
import { scheduleOrderReplenishmentFollowUp } from "@/lib/followUps";
import { MobileManualSaleFlow } from "./sale/MobileManualSaleFlow";
import {
  ShoppingCart,
  User,
  Package,
  CheckCircle2,
  X,
  Loader2,
  Plus,
  Trash2,
  Megaphone,
  Globe,
  Search,
  ChevronDown,
  Phone,
  Calendar,
} from "lucide-react";

const normalizeText = (str: string) =>
  (str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const formatDisplayPhone = (rawPhone: string) => {
  if (!rawPhone) return "Sem número";
  if (
    rawPhone.startsWith("INSTA_") ||
    rawPhone.startsWith("SEM_WPP_") ||
    rawPhone.toLowerCase().includes("instagram")
  ) {
    return "Instagram / Sem WhatsApp";
  }
  const digits = rawPhone.replace(/\D/g, "");
  const local = digits.length >= 12 && digits.startsWith("55") ? digits.slice(2) : digits;
  if (local.length === 11) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`;
  }
  if (local.length === 10) {
    return `(${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
  }
  return rawPhone;
};

interface ManualSaleModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaleSuccess: () => void;
  companyId?: string;
  preSelectedFlavorId?: string | null;
  preSelectedGroup?: any;
  defaultIsNational?: boolean;
}

export const SALE_PRODUCTS_SELECT = "id, brand, name, flavor, price, cost_price, stock, puffs, is_active, company_id";

interface SaleCatalogCacheItem {
  products: any[];
  clients: any[];
  timestamp: number;
}
const saleCatalogCache: Record<string, SaleCatalogCacheItem> = {};
const CACHE_TTL_MS = 5 * 60 * 1000;

export const invalidateSaleCatalogCache = (companyId?: string) => {
  if (companyId) {
    delete saleCatalogCache[companyId];
  } else {
    Object.keys(saleCatalogCache).forEach((k) => delete saleCatalogCache[k]);
  }
};

export function ManualSaleModal({
  isOpen,
  onClose,
  onSaleSuccess,
  companyId: propCompanyId,
  preSelectedFlavorId,
  preSelectedGroup,
  defaultIsNational = false,
}: ManualSaleModalProps) {
  const { company } = useAuth();
  const companyId = propCompanyId || company?.id || "";
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [productsList, setProductsList] = useState<any[]>([]);
  const [clientsList, setClientsList] = useState<any[]>([]);

  // Estados do Cliente e Autocomplete Inteligente no Campo de Nome
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [clientName, setClientName] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [isClientDropdownOpen, setIsClientDropdownOpen] = useState(false);
  const [highlightedClientIdx, setHighlightedClientIdx] = useState(0);
  const clientPickerRef = useRef<HTMLDivElement>(null);
  const clientInputRef = useRef<HTMLInputElement>(null);
  const [shippingAddress, setShippingAddress] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("PIX");
  const [fiadoDueDate, setFiadoDueDate] = useState<string>(() => getFutureDateIso(7));
  const [fiadoIncludesShipping, setFiadoIncludesShipping] = useState<boolean>(true);
  const [fiadoPaidUpfront, setFiadoPaidUpfront] = useState<string>("");
  const [fiadoUpfrontMethod, setFiadoUpfrontMethod] = useState<"PIX" | "DINHEIRO" | "CARTAO">("PIX");
  const [shippingFee, setShippingFee] = useState<string>("0"); // Cobrado do cliente
  const [shippingCost, setShippingCost] = useState<string>("0"); // Custo real pago ao motoboy/Uber
  const [autoAddToMarketingList, setAutoAddToMarketingList] = useState(true);
  const [isNoWhatsApp, setIsNoWhatsApp] = useState(false);

  // Venda Nacional (Fora de SP / Correios)
  const [isNationalSale, setIsNationalSale] = useState(defaultIsNational);
  const [nationalState, setNationalState] = useState("RJ");
  const [nationalCity, setNationalCity] = useState("");
  const [nationalStreetAddress, setNationalStreetAddress] = useState("");
  const [nationalTrackingCode, setNationalTrackingCode] = useState("");

  // Lista de Itens no Pedido
  const [items, setItems] = useState<
    Array<{
      productId: string;
      brand: string;
      modelName: string;
      flavor: string;
      quantity: number;
      price: number;
      costPrice: number;
      maxStock: number;
      image_url?: string;
    }>
  >([]);

  // Seletores do formulário de adição de item (Modelo -> Sabor) com Pesquisa Inteligente
  const [selectedModelKey, setSelectedModelKey] = useState("");
  const [modelQuery, setModelQuery] = useState("");
  const [isModelDropdownOpen, setIsModelDropdownOpen] = useState(false);
  const modelPickerRef = useRef<HTMLDivElement>(null);
  const modelInputRef = useRef<HTMLInputElement>(null);

  const [selectedFlavorId, setSelectedFlavorId] = useState("");
  const [flavorQuery, setFlavorQuery] = useState("");
  const [isFlavorDropdownOpen, setIsFlavorDropdownOpen] = useState(false);
  const flavorPickerRef = useRef<HTMLDivElement>(null);
  const flavorInputRef = useRef<HTMLInputElement>(null);

  const [itemQuantity, setItemQuantity] = useState(1);
  const [customPrice, setCustomPrice] = useState<string>("");

  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  // Fechar dropdowns flutuantes ao clicar fora
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (clientPickerRef.current && !clientPickerRef.current.contains(event.target as Node)) {
        setIsClientDropdownOpen(false);
      }
      if (modelPickerRef.current && !modelPickerRef.current.contains(event.target as Node)) {
        setIsModelDropdownOpen(false);
      }
      if (flavorPickerRef.current && !flavorPickerRef.current.contains(event.target as Node)) {
        setIsFlavorDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Carregar produtos e clientes limpos do Supabase com cache em memória e colunas leves
  useEffect(() => {
    if (!isOpen) return;

    const loadInitialData = async () => {
      if (!companyId) {
        setLoadingProducts(false);
        return;
      }
      const isOfficialStore = companyId === "d7e1c479-32b4-40b8-b2d7-42fe4db1f8b5";
      const cacheKey = companyId || "default";
      const cached = saleCatalogCache[cacheKey];

      // Se temos cache em memória recente, reidratamos imediatamente (0ms de espera visual)
      if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
        setProductsList(cached.products);
        setClientsList(cached.clients);
        setLoadingProducts(false);
      } else {
        setLoadingProducts(true);
      }

      setErrorMessage("");
      setSuccessMessage("");
      try {
        // 1. Buscar Produtos Ativos (apenas colunas necessárias, eliminando payload de Base64)
        let prodsQuery = supabase
          .from("smoking_products")
          .select(SALE_PRODUCTS_SELECT)
          .eq("is_active", true)
          .order("brand", { ascending: true });

        if (isOfficialStore) {
          prodsQuery = prodsQuery.or(`company_id.eq.${companyId},company_id.is.null`);
        } else {
          prodsQuery = prodsQuery.eq("company_id", companyId);
        }

        // 2. Buscar EXCLUSIVAMENTE Clientes Oficiais de smoking_clients (Fonte Única da Verdade)
        let clientsQuery = supabase
          .from("smoking_clients")
          .select("id, name, phone, address, company_id")
          .or(`company_id.eq.${companyId},company_id.is.null`)
          .order("name", { ascending: true })
          .limit(5000);

        const [{ data: prods, error: pErr }, { data: dbClients, error: cErr }] = await Promise.all([
          prodsQuery,
          clientsQuery,
        ]);

        let validProds = prods || [];
        let validClients: any[] = [];

        if (!pErr && prods) {
          setProductsList(prods);
        }

        if (!cErr && dbClients) {
          // Filtrar registros de sistema e manter clientes reais com ID
          validClients = dbClients.filter((c: any) => {
            if (!c || !c.id || !c.name) return false;
            const p = (c.phone || "").trim();
            const n = (c.name || "").trim().toLowerCase();
            return !p.startsWith("__SYSTEM_") && !n.includes("system") && !n.includes("config");
          });
          setClientsList(validClients);
        }

        // Armazenar no cache em memória
        if (!pErr && !cErr) {
          saleCatalogCache[cacheKey] = {
            products: validProds,
            clients: validClients,
            timestamp: Date.now(),
          };
        }
      } catch (err) {
        console.error("Erro ao carregar catálogo para venda manual:", err);
      } finally {
        setLoadingProducts(false);
      }
    };

    loadInitialData();
  }, [isOpen, companyId]);

  // Lista Simplificada de Todos os Modelos com contagem de estoque
  const availableModels = useMemo(() => {
    const map = new Map<string, { label: string; key: string; totalStock: number; inStockFlavorsCount: number }>();
    productsList.forEach((p) => {
      const key = `${p.brand}__${p.name}`.toLowerCase();
      const label = `${p.brand} ${p.name}`.trim();
      const stockNum = Number(p.stock) || 0;
      if (!map.has(key)) {
        map.set(key, {
          label,
          key,
          totalStock: stockNum,
          inStockFlavorsCount: stockNum > 0 ? 1 : 0,
        });
      } else {
        const item = map.get(key)!;
        item.totalStock += stockNum;
        if (stockNum > 0) item.inStockFlavorsCount += 1;
      }
    });
    return Array.from(map.values()).sort((a, b) => {
      if (a.totalStock > 0 && b.totalStock <= 0) return -1;
      if (a.totalStock <= 0 && b.totalStock > 0) return 1;
      return a.label.localeCompare(b.label);
    });
  }, [productsList]);

  // Modelos filtrados pela busca
  const filteredModels = useMemo(() => {
    const q = normalizeText(modelQuery);
    const currentModel = availableModels.find((m) => m.key === selectedModelKey);
    if (!q || (currentModel && normalizeText(currentModel.label) === q)) {
      return availableModels;
    }
    return availableModels.filter((m) => normalizeText(m.label).includes(q));
  }, [availableModels, modelQuery, selectedModelKey]);

  // Sabores filtrados por Modelo selecionado
  const availableFlavors = useMemo(() => {
    if (!selectedModelKey) return [];
    return productsList.filter((p) => {
      const key = `${p.brand}__${p.name}`.toLowerCase();
      const stockNum = Number(p.stock) || 0;
      return key === selectedModelKey && stockNum > 0;
    });
  }, [productsList, selectedModelKey]);

  // Sabores filtrados pela busca de sabor
  const filteredFlavors = useMemo(() => {
    if (!selectedModelKey) return [];
    const q = normalizeText(flavorQuery);
    const currentFlavor = availableFlavors.find((f) => f.id === selectedFlavorId);
    if (!q || (currentFlavor && normalizeText(currentFlavor.flavor || "") === q)) {
      return availableFlavors;
    }
    return availableFlavors.filter((f) => normalizeText(f.flavor || "").includes(q));
  }, [availableFlavors, flavorQuery, selectedFlavorId, selectedModelKey]);

  // Preencher valor do produto e sincronizar query ao selecionar o sabor
  useEffect(() => {
    if (selectedFlavorId) {
      const prod = productsList.find((p) => p.id === selectedFlavorId);
      if (prod) {
        setCustomPrice(prod.price ? String(prod.price) : "");
        setFlavorQuery(prod.flavor || "");
      }
    }
  }, [selectedFlavorId, productsList]);

  // Sincronizar nome do modelo selecionado
  useEffect(() => {
    if (selectedModelKey) {
      const found = availableModels.find((m) => m.key === selectedModelKey);
      if (found) {
        setModelQuery(found.label);
      }
    }
  }, [selectedModelKey, availableModels]);

  const handleSelectModel = (m: { label: string; key: string }) => {
    setSelectedModelKey(m.key);
    setModelQuery(m.label);
    setIsModelDropdownOpen(false);
    setSelectedFlavorId("");
    setFlavorQuery("");
    setTimeout(() => {
      setIsFlavorDropdownOpen(true);
      flavorInputRef.current?.focus();
    }, 50);
  };

  const handleClearModel = () => {
    setSelectedModelKey("");
    setModelQuery("");
    setSelectedFlavorId("");
    setFlavorQuery("");
    setIsModelDropdownOpen(true);
    setTimeout(() => modelInputRef.current?.focus(), 50);
  };

  const handleSelectFlavor = (f: any) => {
    const stockNum = Number(f.stock) || 0;
    if (stockNum <= 0) {
      setErrorMessage(`Produto esgotado: ${f.name || ""} (${f.flavor || ""}). Não é possível registrar esta venda.`);
      return;
    }
    setSelectedFlavorId(f.id);
    setFlavorQuery(f.flavor || "");
    setIsFlavorDropdownOpen(false);
    setCustomPrice(f.price ? String(f.price) : "");
    setErrorMessage("");
  };

  const handleClearFlavor = () => {
    setSelectedFlavorId("");
    setFlavorQuery("");
    setIsFlavorDropdownOpen(true);
    setTimeout(() => flavorInputRef.current?.focus(), 50);
  };

  // Item ativo no formulário (caso o usuário tenha selecionado nos dropdowns mas não tenha clicado no botão adicional)
  const activeFormItem = useMemo(() => {
    if (!selectedFlavorId) return null;
    const prod = productsList.find((p) => p.id === selectedFlavorId);
    if (!prod) return null;

    const unitPrice = parseFloat(customPrice.replace(",", ".")) || Number(prod.price) || 0;
    return {
      productId: prod.id,
      brand: prod.brand,
      modelName: prod.name,
      flavor: prod.flavor || "",
      quantity: itemQuantity,
      price: unitPrice,
      costPrice: Number(prod.cost_price) || 0,
      maxStock: Number(prod.stock) || 0,
      image_url: prod.image_url,
    };
  }, [selectedFlavorId, itemQuantity, customPrice, productsList]);

  // Lista Efetiva de Itens no Pedido (soma os itens confirmados + o pod selecionado no formulário sem duplicar SKU)
  const effectiveItems = useMemo(() => {
    if (activeFormItem) {
      const existingIdx = items.findIndex((i) => i.productId === activeFormItem.productId);
      if (existingIdx >= 0) {
        return items.map((item, idx) =>
          idx === existingIdx
            ? { ...item, quantity: item.quantity + activeFormItem.quantity, price: activeFormItem.price }
            : item
        );
      }
      return [...items, activeFormItem];
    }
    return items;
  }, [items, activeFormItem]);

  // Confirmar e Adicionar Pod à Lista
  const handleAddAnotherItem = () => {
    if (!activeFormItem) {
      setErrorMessage("Por favor, selecione um sabor disponível antes de confirmar.");
      return;
    }

    if (activeFormItem.maxStock <= 0) {
      setErrorMessage(`Produto esgotado: ${activeFormItem.modelName} (${activeFormItem.flavor}). Não é possível registrar esta venda.`);
      return;
    }

    const existingIdx = items.findIndex((i) => i.productId === activeFormItem.productId);
    if (existingIdx >= 0) {
      const updated = [...items];
      const newQty = updated[existingIdx].quantity + activeFormItem.quantity;
      if (newQty > activeFormItem.maxStock) {
        setErrorMessage(`Estoque insuficiente! Disponível: ${activeFormItem.maxStock} un.`);
        return;
      }
      updated[existingIdx].quantity = newQty;
      updated[existingIdx].price = activeFormItem.price;
      setItems(updated);
    } else {
      if (activeFormItem.quantity > activeFormItem.maxStock) {
        setErrorMessage(`Estoque insuficiente! Disponível: ${activeFormItem.maxStock} un.`);
        return;
      }
      setItems([...items, activeFormItem]);
    }

    // Resetar campos de seleção para permitir novo pod
    setSelectedModelKey("");
    setModelQuery("");
    setSelectedFlavorId("");
    setFlavorQuery("");
    setItemQuantity(1);
    setCustomPrice("");
    setErrorMessage("");
  };

  const handleRemoveItem = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  // Cálculos do Pedido
  const subtotal = useMemo(() => {
    return effectiveItems.reduce((acc, item) => acc + item.price * item.quantity, 0);
  }, [effectiveItems]);

  const totalCost = useMemo(() => {
    return effectiveItems.reduce((acc, item) => acc + item.costPrice * item.quantity, 0);
  }, [effectiveItems]);

  const numericShippingFee = parseFloat(shippingFee.replace(",", ".")) || 0;
  const numericShippingCost = parseFloat(shippingCost.replace(",", ".")) || 0;
  const grandTotal = subtotal + numericShippingFee;
  
  // Lucro nos Produtos (Preço de Venda - Custo do Pod)
  const productProfit = subtotal - totalCost;
  // Lucro no Frete (Taxa cobrada do cliente - Custo real pago ao motoboy)
  const shippingProfit = numericShippingFee - numericShippingCost;
  // Lucro Total Líquido
  const estimatedProfit = productProfit + shippingProfit;

  // Entrada paga agora no fiado
  const numericUpfrontPaid = useMemo(() => {
    const raw = parseFloat(fiadoPaidUpfront.replace(",", ".")) || 0;
    return Math.max(0, raw);
  }, [fiadoPaidUpfront]);

  // Base a cobrar no fiado antes de descontar a entrada (com ou sem frete)
  const fiadoBaseTotal = useMemo(() => {
    return fiadoIncludesShipping ? grandTotal : subtotal;
  }, [fiadoIncludesShipping, grandTotal, subtotal]);

  // Valor devido restante no fiado após abater a entrada
  const fiadoAmountOwedCalc = useMemo(() => {
    return Math.max(0, Number((fiadoBaseTotal - numericUpfrontPaid).toFixed(2)));
  }, [fiadoBaseTotal, numericUpfrontPaid]);

  // Cliente Selecionado a partir de smoking_clients
  const selectedClient = useMemo(() => {
    if (!selectedCustomerId) return null;
    return clientsList.find((c) => c.id === selectedCustomerId) || null;
  }, [clientsList, selectedCustomerId]);

  // Busca Inteligente Dinâmica enquanto o Operador digita no Campo de Nome
  const filteredAndRankedClients = useMemo(() => {
    const rawQuery = clientName.trim();
    if (!rawQuery || selectedCustomerId) return [];

    const qText = normalizeText(rawQuery);
    const qDigits = rawQuery.replace(/\D/g, "");

    const scored: Array<{ client: any; score: number }> = [];

    for (const c of clientsList) {
      const cName = normalizeText(c.name || "");
      const cPhoneRaw = (c.phone || "").toLowerCase();
      const cDigits = (c.phone || "").replace(/\D/g, "");
      const cLocalDigits = cDigits.length >= 12 && cDigits.startsWith("55") ? cDigits.slice(2) : cDigits;
      const cNumberWithoutDdd = cLocalDigits.length >= 10 ? cLocalDigits.slice(2) : cLocalDigits;

      let score = 0;

      // 1. Match por Nome (tolerante para sugestões, mas seleção é sempre explícita)
      if (qText) {
        if (cName === qText) {
          score = Math.max(score, 100);
        } else if (cName.startsWith(qText)) {
          score = Math.max(score, 85);
        } else if (cName.split(/\s+/).some((word: string) => word.startsWith(qText))) {
          score = Math.max(score, 70);
        } else if (cName.includes(qText)) {
          score = Math.max(score, 45);
        }
      }

      // 2. Match por Telefone / Dígitos
      if (qDigits) {
        if (cLocalDigits === qDigits || cDigits === qDigits || cNumberWithoutDdd === qDigits) {
          score = Math.max(score, 100);
        } else if (
          cLocalDigits.startsWith(qDigits) ||
          cNumberWithoutDdd.startsWith(qDigits) ||
          cDigits.startsWith(qDigits)
        ) {
          score = Math.max(score, 80);
        } else if (cDigits.includes(qDigits) || cLocalDigits.includes(qDigits)) {
          score = Math.max(score, 55);
        }
      } else if (qText && cPhoneRaw.includes(qText)) {
        score = Math.max(score, 35);
      }

      if (score > 0) {
        scored.push({ client: c, score });
      }
    }

    scored.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return (a.client.name || "").localeCompare(b.client.name || "", "pt-BR", {
        sensitivity: "base",
      });
    });

    return scored.map((item) => item.client);
  }, [clientsList, clientName, selectedCustomerId]);

  // Preencher dados ao selecionar cliente existente explicitamente
  const handleSelectExistingClient = (c: any) => {
    if (!c || !c.id) return;

    setSelectedCustomerId(c.id);
    setClientName(c.name || "");
    setIsClientDropdownOpen(false);
    setHighlightedClientIdx(0);

    const rawPhone = (c.phone || "").trim();
    if (
      rawPhone.startsWith("INSTA_") ||
      rawPhone.startsWith("SEM_WPP_") ||
      rawPhone.toLowerCase().includes("instagram")
    ) {
      setIsNoWhatsApp(true);
      setClientPhone("");
      setAutoAddToMarketingList(false);
    } else {
      setIsNoWhatsApp(false);
      setClientPhone(rawPhone);
    }

    const rawAddr = c.address || "";
    const match = rawAddr.match(/\[(?:ENVIO )?NACIONAL:\s*([A-Za-z]{2})(?:\s*-\s*([^\]]+))?\]/i);
    if (match) {
      setIsNationalSale(true);
      if (match[1]) setNationalState(match[1].toUpperCase());
      if (match[2]) setNationalCity(match[2].trim());
      const clean = rawAddr
        .replace(/\[(?:ENVIO )?NACIONAL:[^\]]+\]\s*/gi, "")
        .replace(/\|\s*Rastreio:[^|]+$/gi, "")
        .trim();
      setNationalStreetAddress(clean);
      setShippingAddress(clean);
    } else {
      setShippingAddress(rawAddr);
    }
  };

  // Limpar seleção explícita e voltar ao estado de pesquisa limpo
  const handleClearSelectedClient = () => {
    setSelectedCustomerId(null);
    setClientName("");
    setClientPhone("");
    setIsNoWhatsApp(false);
    setShippingAddress("");
    setIsClientDropdownOpen(false);
    setHighlightedClientIdx(0);
    setTimeout(() => clientInputRef.current?.focus(), 50);
  };

  // Finalizar e Registrar Venda
  const handleSubmitSale = async () => {
    if (submittingRef.current || submitting) return;
    setErrorMessage("");
    setSuccessMessage("");

    if (effectiveItems.length === 0) {
      setErrorMessage("Por favor, selecione pelo menos um produto para a venda.");
      return;
    }

    if (!clientName.trim()) {
      setErrorMessage("Por favor, preencha o nome do cliente.");
      return;
    }

    const isFiadoSale = paymentMethod === "FIADO";
    const numericFiadoOwed = isFiadoSale ? fiadoAmountOwedCalc : grandTotal;

    if (isFiadoSale && !fiadoDueDate) {
      setErrorMessage("Por favor, informe a data em que o cliente vai pagar.");
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);

    try {
      const finalAddress = isNationalSale
        ? `[ENVIO NACIONAL: ${nationalState} - ${nationalCity.trim() || "Destino"}] ${nationalStreetAddress.trim() || shippingAddress.trim() || "Envio Correios"}${nationalTrackingCode.trim() ? ` | Rastreio: ${nationalTrackingCode.trim().toUpperCase()}` : ""}`
        : (shippingAddress.trim() || "Atendimento Balcão / WhatsApp");

      const clientAddressToSave = isNationalSale
        ? `${nationalCity.trim() || "Nacional"} - ${nationalState}`
        : (shippingAddress.trim() || "Atendimento Balcão / WhatsApp");

      // 1. Identificar ou Cadastrar Cliente Oficialmente em smoking_clients (OBRIGATÓRIO / SEM VENDAS ÓRFÃS)
      // Se não for possível encontrar ou salvar o cliente no tenant, a venda é sumariamente abortada!
      const { customerId: finalCustomerId, formattedPhone } = await ensureSaleCustomer({
        companyId,
        selectedCustomerId,
        clientName,
        clientPhone,
        isNoWhatsApp,
        clientAddressToSave,
      });

      if (!finalCustomerId) {
        throw new Error("Não foi possível confirmar a identidade do cliente no CRM. A venda não foi registrada.");
      }

      const cleanPhone = clientPhone.trim().replace(/\D/g, "");

      // 2. Formatar Itens do Pedido no padrão smoking_orders
      const orderItems = effectiveItems.map((item) => {
        const modelKey = `${item.brand}__${item.modelName}`.toLowerCase();
        return {
          id: item.productId,
          product_id: item.productId,
          name: item.modelName,
          brand: item.brand,
          flavor: item.flavor,
          quantity: item.quantity,
          price: item.price,
          unit_price: item.price,
          modelKey: modelKey,
          real_payment_method: paymentMethod,
          ...(isFiadoSale && {
            is_fiado: true,
            fiado_status: "PENDENTE",
            fiado_due_date: fiadoDueDate,
            fiado_amount_owed: Number(numericFiadoOwed.toFixed(2)),
            fiado_upfront_paid: Number(numericUpfrontPaid.toFixed(2)),
            fiado_upfront_method: numericUpfrontPaid > 0 ? fiadoUpfrontMethod : undefined,
            fiado_includes_shipping: Boolean(fiadoIncludesShipping),
          }),
          ...(isNationalSale && {
            is_national: true,
            national_state: nationalState,
            national_city: nationalCity.trim() || undefined,
            tracking_code: nationalTrackingCode.trim().toUpperCase() || undefined,
            shipping_cost_real: numericShippingCost || undefined,
          }),
        };
      });

      // Mapear método de pagamento para a constraint do Supabase ('PIX' | 'CREDITO_LINK')
      const safePaymentMethod = paymentMethod === "CARTAO" ? "CREDITO_LINK" : "PIX";

      const payload: any = {
        customer_id: finalCustomerId,
        client_name: clientName.trim(),
        client_phone: formattedPhone,
        shipping_address: finalAddress,
        items: orderItems,
        total_amount: grandTotal,
        shipping_fee: numericShippingFee,
        payment_status: isFiadoSale ? "PENDENTE" : "PAGO",
        delivery_status: isFiadoSale ? "FIADO" : "PREPARANDO",
        payment_method: safePaymentMethod,
        company_id: companyId,
      };

      // 3. Executar venda com trava atômica de estoque e concorrência
      const atomicResult = await executeAtomicSaleWithStockLock({
        companyId,
        orderPayload: payload,
        items: effectiveItems.map((item) => ({
          productId: item.productId,
          brand: item.brand,
          modelName: item.modelName,
          flavor: item.flavor,
          quantity: item.quantity,
          price: item.price,
          costPrice: item.costPrice,
        })),
      });

      if (!atomicResult.success) {
        throw new Error(atomicResult.errorMessage || "Falha ao registrar venda devido a restrição de estoque.");
      }

      const insertedOrderId = atomicResult.orderId || null;

      // 4. Atualizar imediatamente o estado local de estoque e invalidar caches de catálogo e financeiro
      const soldByProduct = new Map<string, number>();
      effectiveItems.forEach((it) => {
        soldByProduct.set(it.productId, (soldByProduct.get(it.productId) || 0) + (Number(it.quantity) || 0));
      });
      setProductsList((prev) =>
        prev.map((p) => {
          const soldQty = soldByProduct.get(p.id) || 0;
          if (soldQty <= 0) return p;
          return { ...p, stock: Math.max(0, (Number(p.stock) || 0) - soldQty) };
        })
      );
      invalidateSaleCatalogCache(companyId);
      invalidateFinanceCache();

      // 5. Inserir automaticamente na Lista de Transmissão de Compradores do Marketing
      let marketingListNote = "";
      if (autoAddToMarketingList && !isFiadoSale && cleanPhone && !isNoWhatsApp && !formattedPhone.startsWith("INSTA_")) {
        try {
          const mktRes = await ensureBuyerInBroadcastList({
            companyId,
            clientName: clientName.trim(),
            clientPhone: formattedPhone,
          });
          if (mktRes.success) {
            marketingListNote = ` e ${mktRes.listName}`;
          }
        } catch (mktErr) {
          console.warn("Aviso ao incluir cliente na lista de marketing:", mktErr);
        }
      }

      // 6. Disparar Notificação Push no Celular dos Sócios (100% isolado e não-bloqueante)
      void notifyMobileSale({
        companyId,
        clientName: clientName.trim(),
        items: effectiveItems,
        totalAmount: grandTotal,
        estimatedProfit,
        paymentMethod,
        isNationalSale,
        nationalState: isNationalSale ? nationalState : undefined,
      });

      // 7. Esteira Oficial de Follow-Up Automático (3 Semanas / 21 Dias):
      // Agenda imediatamente a contagem regressiva para recompra com loading
      if (!isFiadoSale && cleanPhone && !isNoWhatsApp && !formattedPhone.startsWith("INSTA_")) {
        scheduleOrderReplenishmentFollowUp({
          id: insertedOrderId || null,
          client_name: clientName.trim(),
          client_phone: formattedPhone,
          items: effectiveItems,
          company_id: companyId
        }, companyId).catch(err => console.warn('[FollowUp] Erro ao agendar recompra automática 21d:', err));
      }

      setSuccessMessage(
        isFiadoSale
          ? `Venda a Fiado registrada para ${formatIsoDateBR(fiadoDueDate)}.`
          : `Venda registrada com sucesso! Estoque abatido, ranking, CRM${marketingListNote} atualizados.`
      );

      setTimeout(() => {
        invalidateSaleCatalogCache(companyId);
        invalidateFinanceCache();
        onSaleSuccess();
        onClose();
        // Limpar formulário
        setItems([]);
        setClientName("");
        setClientPhone("");
        setSelectedCustomerId(null);
        setIsClientDropdownOpen(false);
        setHighlightedClientIdx(0);
        setIsNoWhatsApp(false);
        setShippingAddress("");
        setSelectedModelKey("");
        setModelQuery("");
        setSelectedFlavorId("");
        setFlavorQuery("");
        setIsModelDropdownOpen(false);
        setIsFlavorDropdownOpen(false);
        setPaymentMethod("PIX");
        setFiadoDueDate(getFutureDateIso(7));
        setFiadoIncludesShipping(true);
        setFiadoPaidUpfront("");
        setFiadoUpfrontMethod("PIX");
        setSuccessMessage("");
      }, 1000);
    } catch (err: any) {
      console.error("Erro ao registrar venda manual:", err);
      setErrorMessage(err.message || "Ocorreu um erro ao registrar a venda.");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <>
      {/* Visualização Mobile Dedicada (< 768px) */}
      <div className="block md:hidden">
        <MobileManualSaleFlow
          isOpen={isOpen}
          onClose={onClose}
          onSaleSuccess={() => {
            invalidateSaleCatalogCache(companyId);
            invalidateFinanceCache();
            onSaleSuccess();
          }}
          companyId={companyId}
          preSelectedFlavorId={preSelectedFlavorId}
          preSelectedGroup={preSelectedGroup}
          defaultIsNational={defaultIsNational}
          initialProducts={productsList}
          initialClients={clientsList}
          isLoadingData={loadingProducts}
        />
      </div>

      {/* Modal Desktop Intacto (>= 768px) */}
      <div className="hidden md:flex fixed inset-0 z-[60] bg-black/85 backdrop-blur-md items-center justify-center p-3 sm:p-5 animate-in fade-in duration-200 overflow-y-auto">
        <div className="bg-[#111113] border border-white/15 rounded-3xl max-w-xl w-full p-5 sm:p-6 space-y-5 shadow-2xl my-auto text-white">
        {/* Cabeçalho do Modal */}
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-2xl bg-white/10 border border-white/15 flex items-center justify-center text-white">
              <ShoppingCart className="size-5" />
            </div>
            <div>
              <h3 className="font-bold text-base text-white">
                Registrar Venda
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-muted-foreground hover:text-white p-1.5 rounded-xl hover:bg-white/10 transition-colors"
          >
            <X className="size-5" />
          </button>
        </div>

        {loadingProducts ? (
          <div className="py-12 text-center space-y-3">
            <Loader2 className="size-8 animate-spin text-emerald-400 mx-auto" />
            <p className="text-xs text-muted-foreground">Carregando catálogo de produtos...</p>
          </div>
        ) : (
          <div className="space-y-5 max-h-[70vh] overflow-y-auto pr-1 custom-scrollbar">
            {/* Feedback Messages */}
            {errorMessage && (
              <div className="bg-red-500/15 border border-red-500/30 text-red-400 p-3.5 rounded-2xl text-xs font-semibold">
                ⚠️ {errorMessage}
              </div>
            )}
            {successMessage && (
              <div className="bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 p-3.5 rounded-2xl text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="size-4 shrink-0" />
                <span>{successMessage}</span>
              </div>
            )}

            {/* DADOS DO CLIENTE */}
            <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs uppercase font-bold text-white tracking-wider">
                  Dados do Cliente
                </span>
              </div>

              {/* CARD DE CLIENTE SELECIONADO OU BUSCA INTEGRADA DIRETO NO CAMPO DE NOME */}
              {selectedCustomerId && selectedClient ? (
                <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-3 animate-in fade-in duration-150">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="size-9 rounded-xl bg-emerald-500/20 text-emerald-400 font-bold flex items-center justify-center text-sm shrink-0 border border-emerald-500/40">
                      <CheckCircle2 className="size-5 text-emerald-400" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white flex items-center gap-2">
                        <span className="truncate">{selectedClient.name}</span>
                        <span className="text-[9px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-1.5 py-0.5 rounded font-bold uppercase shrink-0">
                          Cliente CRM
                        </span>
                      </div>
                      <div className="text-[11px] text-white/60 font-mono truncate">
                        {isNoWhatsApp ? "Sem WhatsApp / Instagram" : formatDisplayPhone(clientPhone || selectedClient.phone)}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearSelectedClient}
                    className="text-xs text-zinc-300 hover:text-white font-semibold px-3 py-1.5 rounded-xl border border-white/20 hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                  >
                    Alterar cliente
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Campo Inteligente de Nome com Dropdown Flutuante */}
                  <div ref={clientPickerRef} className="relative">
                    <div className="flex items-center justify-between h-5 mb-1.5">
                      <label className="text-[11px] text-silver font-medium">
                        Nome do Cliente *
                      </label>
                    </div>
                    <div className="relative">
                      <input
                        ref={clientInputRef}
                        type="text"
                        value={clientName}
                        onFocus={() => {
                          if (filteredAndRankedClients.length > 0) setIsClientDropdownOpen(true);
                        }}
                        onChange={(e) => {
                          setClientName(e.target.value);
                          setIsClientDropdownOpen(true);
                          setHighlightedClientIdx(0);
                        }}
                        onKeyDown={(e) => {
                          if (!isClientDropdownOpen && (e.key === "ArrowDown" || e.key === "Enter")) {
                            if (filteredAndRankedClients.length > 0) {
                              setIsClientDropdownOpen(true);
                              return;
                            }
                          }
                          if (isClientDropdownOpen) {
                            if (e.key === "ArrowDown") {
                              e.preventDefault();
                              setHighlightedClientIdx((prev) =>
                                Math.min(prev + 1, Math.max(0, filteredAndRankedClients.length - 1))
                              );
                            } else if (e.key === "ArrowUp") {
                              e.preventDefault();
                              setHighlightedClientIdx((prev) => Math.max(0, prev - 1));
                            } else if (e.key === "Enter") {
                              e.preventDefault();
                              const target =
                                filteredAndRankedClients[highlightedClientIdx] || filteredAndRankedClients[0];
                              if (target) {
                                handleSelectExistingClient(target);
                              }
                            } else if (e.key === "Escape") {
                              setIsClientDropdownOpen(false);
                            }
                          }
                        }}
                        placeholder="Digite o nome do cliente..."
                        className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder:text-muted-foreground/60 focus:outline-none focus:border-white/40 font-semibold"
                      />
                      {clientName && (
                        <button
                          type="button"
                          onClick={() => {
                            setClientName("");
                            setIsClientDropdownOpen(false);
                            clientInputRef.current?.focus();
                          }}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/40 hover:text-white p-1 transition-colors"
                          title="Limpar nome"
                        >
                          <X className="size-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Dropdown Flutuante de Sugestões de Clientes do CRM */}
                    {isClientDropdownOpen && filteredAndRankedClients.length > 0 && (
                      <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-[#16161a] border border-white/15 rounded-2xl shadow-[0_16px_40px_rgba(0,0,0,0.85)] overflow-hidden animate-in fade-in zoom-in-95 duration-150">
                        <div className="px-3 py-2 bg-black/50 border-b border-white/10 flex items-center justify-between text-[10px] text-white/50">
                          <span>
                            {filteredAndRankedClients.length} cliente(s) no CRM
                          </span>
                          <span className="text-zinc-400 font-semibold hidden sm:inline">
                            Clique ou Enter ↵
                          </span>
                        </div>

                        <div className="max-h-60 overflow-y-auto divide-y divide-white/5 custom-scrollbar">
                          {filteredAndRankedClients.map((c, idx) => {
                            const isHighlighted = idx === highlightedClientIdx;
                            const displayPhone = formatDisplayPhone(c.phone);
                            const initials = (c.name || "CL")
                              .trim()
                              .split(/\s+/)
                              .slice(0, 2)
                              .map((part: string) => part[0]?.toUpperCase() || "")
                              .join("");

                            return (
                              <button
                                key={c.id}
                                type="button"
                                onMouseEnter={() => setHighlightedClientIdx(idx)}
                                onClick={() => handleSelectExistingClient(c)}
                                className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                                  isHighlighted
                                    ? "bg-white/10 text-white"
                                    : "hover:bg-white/5 text-white/85"
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div
                                    className={`size-8 rounded-xl flex items-center justify-center text-[11px] font-extrabold shrink-0 border ${
                                      idx === 0
                                        ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/40"
                                        : "bg-white/5 text-white/70 border-white/10"
                                    }`}
                                  >
                                    {initials || "CL"}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                      <span className="text-xs font-bold text-white whitespace-normal break-words">
                                        {c.name}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-1.5 text-[11px] text-white/50 font-mono truncate">
                                      <Phone className="size-2.5 text-emerald-400 shrink-0" />
                                      <span>{displayPhone}</span>
                                    </div>
                                  </div>
                                </div>

                                <span
                                  className={`text-[10px] font-bold px-2 py-1 rounded-lg border shrink-0 transition-all ${
                                    isHighlighted
                                      ? "bg-white text-black border-white font-extrabold"
                                      : "bg-white/5 text-white/50 border-white/10"
                                  }`}
                                >
                                  Selecionar
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Campo WhatsApp */}
                  <div>
                    <div className="flex items-center justify-between h-5 mb-1.5">
                      <label className="text-[11px] text-silver font-medium">WhatsApp</label>
                      <button
                        type="button"
                        onClick={() => {
                          const nextState = !isNoWhatsApp;
                          setIsNoWhatsApp(nextState);
                          if (nextState) {
                            setClientPhone("");
                            setAutoAddToMarketingList(false);
                          }
                        }}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-all border flex items-center gap-1 cursor-pointer leading-none ${
                          isNoWhatsApp
                            ? "bg-zinc-800 text-emerald-400 border-emerald-500/40 shadow-sm"
                            : "bg-white/5 text-zinc-400 border-white/10 hover:border-white/20 hover:text-white"
                        }`}
                      >
                        <span className={`size-1.5 rounded-full ${isNoWhatsApp ? "bg-emerald-400" : "bg-zinc-500"}`} />
                        <span>Sem número</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      disabled={isNoWhatsApp}
                      value={isNoWhatsApp ? "(Venda Instagram / Sem WhatsApp)" : clientPhone}
                      onChange={(e) => setClientPhone(e.target.value)}
                      placeholder="Número do WhatsApp..."
                      className={`w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder:text-muted-foreground/60 focus:outline-none focus:border-white/40 font-semibold ${
                        isNoWhatsApp ? "opacity-50 cursor-not-allowed italic text-white/60 bg-white/5" : ""
                      }`}
                    />
                  </div>
                </div>
              )}

              {/* Checkbox: Adicionar automaticamente à Lista de Compradores */}
              <div className="pt-1">
                <label className="flex items-center gap-2.5 text-xs font-semibold text-white/90 cursor-pointer select-none bg-black/40 border border-white/10 hover:border-emerald-500/40 p-2.5 rounded-xl transition-all">
                  <input
                    type="checkbox"
                    checked={autoAddToMarketingList}
                    onChange={(e) => setAutoAddToMarketingList(e.target.checked)}
                    className="size-4 rounded accent-emerald-500 cursor-pointer"
                  />
                  <span className="flex items-center gap-1.5 text-emerald-400 font-bold">
                    <Megaphone className="size-3.5 text-emerald-400" />
                    Incluir automaticamente na Lista de Compradores (Marketing)
                  </span>
                </label>
              </div>
            </div>

            {/* CARD: VENDA NACIONAL */}
            <div
              className={`border rounded-2xl p-4 transition-all space-y-3 ${
                isNationalSale
                  ? "bg-emerald-500/[0.06] border-emerald-500/30 shadow-[0_0_15px_rgba(16,185,129,0.08)]"
                  : "bg-white/5 border-white/10 hover:border-white/20"
              }`}
            >
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isNationalSale}
                    onChange={(e) => setIsNationalSale(e.target.checked)}
                    className="size-4 rounded accent-emerald-500 cursor-pointer"
                  />
                  <div className="flex items-center gap-2">
                    <Globe className={`size-4 ${isNationalSale ? "text-emerald-400" : "text-white/60"}`} />
                    <span className={`text-xs font-bold ${isNationalSale ? "text-white" : "text-white/90"}`}>
                      Venda Nacional
                    </span>
                  </div>
                </label>
                {isNationalSale && (
                  <span className="text-[10px] font-bold uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2.5 py-0.5 rounded-full shrink-0">
                    Correios / BR
                  </span>
                )}
              </div>

              {/* Card de Região e Destino */}
              {isNationalSale && (
                <div className="pt-3 border-t border-white/10 space-y-3 animate-in fade-in duration-200">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] text-silver font-medium block mb-1">
                        Estado de Destino (UF) *
                      </label>
                      <select
                        value={nationalState}
                        onChange={(e) => setNationalState(e.target.value)}
                        className="w-full bg-black/60 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-400 font-semibold cursor-pointer"
                      >
                        {BRAZILIAN_STATES.map((st) => (
                          <option key={st.uf} value={st.uf}>
                            {st.uf} - {st.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="text-[11px] text-silver font-medium block mb-1">
                        Cidade de Destino *
                      </label>
                      <input
                        type="text"
                        value={nationalCity}
                        onChange={(e) => setNationalCity(e.target.value)}
                        placeholder="Ex: Rio de Janeiro, Curitiba..."
                        className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder:text-muted-foreground/60 focus:outline-none focus:border-emerald-400 font-semibold"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] text-silver font-medium block mb-1">
                      Endereço Completo & CEP (Destino dos Correios)
                    </label>
                    <input
                      type="text"
                      value={nationalStreetAddress}
                      onChange={(e) => setNationalStreetAddress(e.target.value)}
                      placeholder="Ex: Av. Atlântica, 1500, Apto 402 - Copacabana, CEP 22021-001"
                      className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder:text-muted-foreground/60 focus:outline-none focus:border-emerald-400/50"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] text-silver font-medium block mb-1">
                      Código de Rastreio dos Correios (Opcional)
                    </label>
                    <input
                      type="text"
                      value={nationalTrackingCode}
                      onChange={(e) => setNationalTrackingCode(e.target.value.toUpperCase())}
                      placeholder="Ex: QC123456789BR"
                      className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono placeholder:text-muted-foreground/40 focus:outline-none focus:border-emerald-400 font-bold"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* SELEÇÃO DE PODS (MODELO -> SABOR) */}
            <div className="space-y-3 bg-white/5 border border-white/10 rounded-2xl p-4">
              <span className="text-xs uppercase font-bold text-white tracking-wider">
                Selecionar Modelo & Sabor
              </span>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Combobox Inteligente: Produto / Modelo */}
                <div ref={modelPickerRef} className="relative">
                  <div className="flex items-center justify-between h-5 mb-1.5">
                    <label className="text-[11px] text-silver font-medium">Produto / Modelo *</label>
                  </div>
                  <div className="relative">
                    <input
                      ref={modelInputRef}
                      type="text"
                      value={modelQuery}
                      onFocus={() => setIsModelDropdownOpen(true)}
                      onChange={(e) => {
                        setModelQuery(e.target.value);
                        setIsModelDropdownOpen(true);
                      }}
                      placeholder="Digite ou selecione o modelo..."
                      className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder:text-muted-foreground/50 focus:outline-none focus:border-white/30 font-semibold pr-16 hover:border-white/20 transition-all cursor-pointer"
                    />
                    <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                      {modelQuery && (
                        <button
                          type="button"
                          onClick={handleClearModel}
                          className="text-white/40 hover:text-white p-1 transition-colors cursor-pointer"
                          title="Limpar modelo"
                        >
                          <X className="size-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setIsModelDropdownOpen((prev) => !prev);
                          modelInputRef.current?.focus();
                        }}
                        className="text-white/40 hover:text-white p-1 transition-colors cursor-pointer"
                      >
                        <ChevronDown className={`size-3.5 transition-transform duration-150 ${isModelDropdownOpen ? "rotate-180" : ""}`} />
                      </button>
                    </div>
                  </div>

                  {/* Dropdown Flutuante de Modelos */}
                  {isModelDropdownOpen && (
                    <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-[#16161a] border border-white/15 rounded-2xl shadow-[0_16px_40px_rgba(0,0,0,0.85)] overflow-hidden animate-in fade-in zoom-in-95 duration-150">
                      <div className="px-3 py-1.5 bg-black/60 border-b border-white/10 flex items-center justify-between text-[10px] text-white/50">
                        <span>{filteredModels.length} modelo(s)</span>
                        <span className="text-zinc-400">Clique para selecionar</span>
                      </div>
                      <div className="max-h-60 overflow-y-auto divide-y divide-white/5 custom-scrollbar">
                        {filteredModels.length === 0 ? (
                          <div className="p-3 text-center text-xs text-white/40">
                            Nenhum modelo encontrado
                          </div>
                        ) : (
                          filteredModels.map((m) => {
                            const isSelected = selectedModelKey === m.key;
                            return (
                              <button
                                key={m.key}
                                type="button"
                                onClick={() => handleSelectModel(m)}
                                className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer text-xs ${
                                  isSelected
                                    ? "bg-emerald-500/15 text-emerald-300 font-bold"
                                    : m.totalStock <= 0
                                    ? "hover:bg-white/5 text-white/40"
                                    : "hover:bg-white/10 text-white/85"
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="truncate">{m.label}</span>
                                  {m.totalStock <= 0 ? (
                                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-red-500/10 text-red-400 border border-red-500/20 shrink-0">
                                      Sem estoque
                                    </span>
                                  ) : (
                                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0">
                                      {m.totalStock} un
                                    </span>
                                  )}
                                </div>
                                {isSelected && <CheckCircle2 className="size-3.5 text-emerald-400 shrink-0" />}
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Combobox Inteligente: Sabor Disponível */}
                <div ref={flavorPickerRef} className="relative">
                  <div className="flex items-center justify-between h-5 mb-1.5">
                    <label className="text-[11px] text-silver font-medium">Sabor Disponível *</label>
                  </div>
                  <div className="relative">
                    <input
                      ref={flavorInputRef}
                      type="text"
                      disabled={!selectedModelKey}
                      value={flavorQuery}
                      onFocus={() => {
                        if (selectedModelKey) setIsFlavorDropdownOpen(true);
                      }}
                      onChange={(e) => {
                        setFlavorQuery(e.target.value);
                        setIsFlavorDropdownOpen(true);
                      }}
                      placeholder={selectedModelKey ? "Digite ou selecione o sabor..." : "Selecione o modelo primeiro..."}
                      className={`w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder:text-muted-foreground/50 focus:outline-none focus:border-white/30 font-semibold pr-16 hover:border-white/20 transition-all ${
                        !selectedModelKey ? "opacity-40 cursor-not-allowed" : "cursor-pointer"
                      }`}
                    />
                    <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                      {flavorQuery && selectedModelKey && (
                        <button
                          type="button"
                          onClick={handleClearFlavor}
                          className="text-white/40 hover:text-white p-1 transition-colors cursor-pointer"
                          title="Limpar sabor"
                        >
                          <X className="size-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={!selectedModelKey}
                        onClick={() => {
                          if (selectedModelKey) {
                            setIsFlavorDropdownOpen((prev) => !prev);
                            flavorInputRef.current?.focus();
                          }
                        }}
                        className="text-white/40 hover:text-white p-1 transition-colors cursor-pointer disabled:opacity-30"
                      >
                        <ChevronDown className={`size-3.5 transition-transform duration-150 ${isFlavorDropdownOpen ? "rotate-180" : ""}`} />
                      </button>
                    </div>
                  </div>

                  {/* Dropdown Flutuante de Sabores */}
                  {isFlavorDropdownOpen && selectedModelKey && (
                    <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-[#16161a] border border-white/15 rounded-2xl shadow-[0_16px_40px_rgba(0,0,0,0.85)] overflow-hidden animate-in fade-in zoom-in-95 duration-150">
                      <div className="px-3 py-1.5 bg-black/60 border-b border-white/10 flex items-center justify-between text-[10px] text-white/50">
                        <span>{filteredFlavors.length} sabor(es) disponível(is)</span>
                        <span className="text-zinc-400">Clique para selecionar</span>
                      </div>
                      <div className="max-h-60 overflow-y-auto divide-y divide-white/5 custom-scrollbar">
                        {filteredFlavors.length === 0 ? (
                          <div className="p-4 text-center text-xs space-y-1">
                            <div className="font-bold text-red-400">Todos os sabores deste modelo estão esgotados</div>
                            <div className="text-[10px] text-white/40">Adicione estoque deste produto em "Registrar Compra" para vender</div>
                          </div>
                        ) : (
                          filteredFlavors.map((f) => {
                            const isSelected = selectedFlavorId === f.id;
                            const stockNum = Number(f.stock) || 0;
                            const isOutOfStock = stockNum <= 0;
                            return (
                              <button
                                key={f.id}
                                type="button"
                                disabled={false}
                                onClick={() => handleSelectFlavor(f)}
                                className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors text-xs ${
                                  isOutOfStock
                                    ? "opacity-40 cursor-not-allowed bg-red-950/10 hover:bg-red-950/10"
                                    : isSelected
                                    ? "bg-emerald-500/15 text-emerald-300 font-bold cursor-pointer"
                                    : "hover:bg-white/10 text-white/85 cursor-pointer"
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="font-bold truncate text-white">{f.flavor}</div>
                                  <div className="flex items-center gap-2 text-[10px] text-white/50">
                                    <span className={stockNum > 0 ? "text-emerald-400 font-medium" : "text-red-400 font-bold"}>
                                      {stockNum} un em estoque
                                    </span>
                                    {f.price && (
                                      <span>• R$ {Number(f.price).toFixed(2).replace(".", ",")}</span>
                                    )}
                                  </div>
                                </div>
                                {isSelected && <CheckCircle2 className="size-4 text-emerald-400 shrink-0" />}
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Quantidade e Preço Unitário */}
              {selectedFlavorId && (
                <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/10 animate-in fade-in duration-150">
                  <div className="flex items-center gap-3">
                    <div>
                      <label className="text-[10px] text-silver font-medium block mb-1">Qtd Vendida</label>
                      <input
                        type="number"
                        min="1"
                        value={itemQuantity}
                        onChange={(e) => setItemQuantity(Math.max(1, parseInt(e.target.value) || 1))}
                        className="w-20 bg-black/40 border border-white/10 rounded-xl px-2.5 py-1.5 text-xs text-center text-white focus:outline-none focus:border-white/30 font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-silver font-medium block mb-1">Preço Unit. (R$)</label>
                      <input
                        type="text"
                        value={customPrice}
                        onChange={(e) => setCustomPrice(e.target.value)}
                        placeholder="89,90"
                        className="w-28 bg-black/40 border border-white/10 rounded-xl px-2.5 py-1.5 text-xs font-bold text-emerald-400 focus:outline-none focus:border-emerald-400/50"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleAddAnotherItem}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 hover:text-white text-xs font-bold transition-all border border-emerald-500/30 hover:border-emerald-500/50 cursor-pointer shadow-sm self-end mb-0.5"
                  >
                    <CheckCircle2 className="size-3.5 text-emerald-400" />
                    <span>Adicionar ao Pedido</span>
                  </button>
                </div>
              )}

              {/* Lista de Itens no Pedido (para pedidos com múltiplos produtos) */}
              {items.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-white/10">
                  <span className="text-[11px] text-muted-foreground font-semibold uppercase tracking-wider block">
                    Produtos Adicionados no Pedido ({items.length}):
                  </span>
                  <div className="space-y-1.5">
                    {items.map((item, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-black/40 border border-white/10 text-xs"
                      >
                        <div>
                          <p className="font-bold text-white">
                            {item.brand} {item.modelName}
                          </p>
                          <p className="text-[10px] text-emerald-400 font-medium">
                            Sabor: {item.flavor}
                          </p>
                        </div>

                        <div className="flex items-center gap-4 shrink-0">
                          <span className="font-bold text-white">
                            {item.quantity}x R$ {item.price.toFixed(2).replace(".", ",")}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(idx)}
                            className="text-red-400 hover:text-red-300 p-1 rounded-lg hover:bg-red-500/10 transition-colors"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* 3. PAGAMENTO, FRETE E MARGEM */}
            <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-3.5">
              {/* Seletor de Forma de Pagamento */}
              <div>
                <label className="text-[11px] text-silver font-semibold block mb-1.5">
                  Forma de Pagamento
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { id: "PIX", label: "Pix" },
                    { id: "DINHEIRO", label: "Dinheiro" },
                    { id: "CARTAO", label: "Cartão" },
                    { id: "FIADO", label: "Fiado" },
                  ].map((method) => {
                    const isSelected = paymentMethod === method.id;
                    return (
                      <button
                        key={method.id}
                        type="button"
                        onClick={() => setPaymentMethod(method.id)}
                        className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer text-center flex items-center justify-center ${
                          isSelected
                            ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/50 shadow-[0_0_12px_rgba(16,185,129,0.25)]"
                            : "bg-black/40 border-white/10 text-white/60 hover:text-white hover:border-white/20"
                        }`}
                      >
                        {method.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Painel de Venda a Fiado */}
              {paymentMethod === "FIADO" && (
                <div className="p-3.5 rounded-2xl bg-black/40 border border-white/10 space-y-3 animate-in fade-in duration-150">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] text-silver font-medium block mb-1">
                        Dia em que vai pagar *
                      </label>
                      <input
                        type="date"
                        value={fiadoDueDate}
                        onChange={(e) => setFiadoDueDate(e.target.value)}
                        className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-400 font-semibold cursor-pointer"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] text-silver font-medium block mb-1">
                        Cobrança do Frete
                      </label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setFiadoIncludesShipping(true)}
                          className={`py-2 px-2.5 rounded-xl text-[11px] font-bold border transition-all text-center cursor-pointer ${
                            fiadoIncludesShipping
                              ? "bg-white/15 text-white border-white/30"
                              : "bg-black/30 text-white/50 border-white/10 hover:text-white"
                          }`}
                        >
                          Cobrar no Fiado
                        </button>
                        <button
                          type="button"
                          onClick={() => setFiadoIncludesShipping(false)}
                          className={`py-2 px-2.5 rounded-xl text-[11px] font-bold border transition-all text-center cursor-pointer ${
                            !fiadoIncludesShipping
                              ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                              : "bg-black/30 text-white/50 border-white/10 hover:text-white"
                          }`}
                        >
                          Frete Adiantado
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Campo de Entrada / Pagamento Parcial no Ato */}
                  <div className="pt-2 border-t border-white/5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] text-silver font-medium">
                          Quanto foi pago agora? (Entrada)
                        </label>
                        {numericUpfrontPaid > 0 && (
                          <button
                            type="button"
                            onClick={() => setFiadoPaidUpfront("")}
                            className="text-[10px] text-white/40 hover:text-white transition-colors cursor-pointer"
                          >
                            Zerar entrada
                          </button>
                        )}
                      </div>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-white/40">
                          R$
                        </span>
                        <input
                          type="text"
                          value={fiadoPaidUpfront}
                          onChange={(e) => setFiadoPaidUpfront(e.target.value.replace(/[^0-9.,]/g, ""))}
                          placeholder="0,00 (Ex: 50,00)"
                          className="w-full bg-black/50 border border-white/10 rounded-xl pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-400 font-bold placeholder:text-white/20"
                        />
                      </div>
                      {/* Atalhos rápidos de entrada */}
                      <div className="flex items-center gap-1.5 mt-1.5">
                        <span className="text-[10px] text-white/30">Atalhos:</span>
                        <button
                          type="button"
                          onClick={() => setFiadoPaidUpfront((fiadoBaseTotal * 0.3).toFixed(2).replace(".", ","))}
                          className="text-[10px] px-2 py-0.5 rounded-md bg-white/5 hover:bg-white/10 text-white/60 hover:text-white border border-white/10 transition-colors cursor-pointer"
                        >
                          30% (R$ {(fiadoBaseTotal * 0.3).toFixed(2).replace(".", ",")})
                        </button>
                        <button
                          type="button"
                          onClick={() => setFiadoPaidUpfront((fiadoBaseTotal * 0.5).toFixed(2).replace(".", ","))}
                          className="text-[10px] px-2 py-0.5 rounded-md bg-white/5 hover:bg-white/10 text-white/60 hover:text-white border border-white/10 transition-colors cursor-pointer"
                        >
                          50% (R$ {(fiadoBaseTotal * 0.5).toFixed(2).replace(".", ",")})
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="text-[11px] text-silver font-medium block mb-1">
                        Forma da Entrada {numericUpfrontPaid > 0 ? "(Recebida no Caixa)" : "(se houver)"}
                      </label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(["PIX", "DINHEIRO", "CARTAO"] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setFiadoUpfrontMethod(m)}
                            disabled={numericUpfrontPaid <= 0}
                            className={`py-2 px-2 rounded-xl text-[11px] font-bold border transition-all text-center cursor-pointer ${
                              numericUpfrontPaid <= 0
                                ? "opacity-40 cursor-not-allowed bg-black/20 text-white/30 border-white/5"
                                : fiadoUpfrontMethod === m
                                ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40 shadow-sm"
                                : "bg-black/30 text-white/50 border-white/10 hover:text-white"
                            }`}
                          >
                            {m === "CARTAO" ? "Cartão" : m === "DINHEIRO" ? "Dinheiro" : "Pix"}
                          </button>
                        ))}
                      </div>
                      <p className="text-[10px] text-white/40 mt-1.5">
                        {numericUpfrontPaid > 0
                          ? `R$ ${numericUpfrontPaid.toFixed(2).replace(".", ",")} entra no Caixa Real via ${fiadoUpfrontMethod}.`
                          : "Digite o valor pago agora para definir a forma da entrada."}
                      </p>
                    </div>
                  </div>

                  {/* Resumo da Divisão: Pago Agora vs Restante no Fiado */}
                  <div className="pt-2.5 border-t border-white/10 space-y-1.5 text-xs">
                    {numericUpfrontPaid > 0 ? (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-white/60">
                          <span>Total da Venda:</span>
                          <span className="font-semibold text-white">
                            R$ {grandTotal.toFixed(2).replace(".", ",")}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-emerald-400 font-medium">
                          <span className="flex items-center gap-1.5">
                            <span className="size-1.5 rounded-full bg-emerald-400 inline-block animate-pulse" />
                            Pago agora no ato ({fiadoUpfrontMethod}):
                          </span>
                          <span className="font-bold">
                            R$ {numericUpfrontPaid.toFixed(2).replace(".", ",")}
                            <span className="text-[10px] text-emerald-300/80 font-normal ml-1">
                              (Entra no Caixa Real)
                            </span>
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-amber-300 font-bold bg-amber-500/10 border border-amber-500/25 px-3 py-2 rounded-xl">
                          <span className="flex items-center gap-1.5 text-xs">
                            <Calendar className="size-3.5 text-amber-400" />
                            Restante a receber no fiado ({formatIsoDateBR(fiadoDueDate)}):
                          </span>
                          <span className="text-sm font-black text-amber-300">
                            R$ {fiadoAmountOwedCalc.toFixed(2).replace(".", ",")}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">
                          Valor total a receber no fiado ({formatIsoDateBR(fiadoDueDate)}):
                        </span>
                        <span className="font-bold text-white text-sm">
                          R$ {fiadoAmountOwedCalc.toFixed(2).replace(".", ",")}
                          {!fiadoIncludesShipping && numericShippingFee > 0 && (
                            <span className="text-[10px] text-emerald-400 ml-1.5 font-normal">
                              (+ R$ {numericShippingFee.toFixed(2).replace(".", ",")} frete pago agora)
                            </span>
                          )}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Inputs de Frete Cobrado vs Custo Real do Motoboy */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-white/5">
                <div>
                  <label className="text-[11px] text-silver font-medium block mb-1">
                    Frete Cobrado do Cliente (R$)
                  </label>
                  <input
                    type="text"
                    value={shippingFee}
                    onChange={(e) => setShippingFee(e.target.value)}
                    placeholder="0,00"
                    className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-emerald-400 focus:outline-none focus:border-emerald-400/50 font-bold"
                  />
                  <span className="text-[9px] text-white/40 block mt-1">
                    Taxa paga pelo comprador
                  </span>
                </div>

                <div>
                  <label className="text-[11px] text-silver font-medium block mb-1">
                    {isNationalSale ? "Custo Real Envio Correios (R$)" : "Custo Real do Motoboy/Uber (R$)"}
                  </label>
                  <input
                    type="text"
                    value={shippingCost}
                    onChange={(e) => setShippingCost(e.target.value)}
                    placeholder="0,00"
                    className="w-full bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-white/30 font-bold"
                  />
                  <span className="text-[9px] text-white/40 block mt-1">
                    {isNationalSale ? "Gasto real com postagem/PAC/Sedex" : "Gasto que você terá na entrega"}
                  </span>
                </div>
              </div>
            </div>

            {/* RESUMO DO PEDIDO E MARGEM DE LUCRO */}
            <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-silver">Subtotal dos Produtos:</span>
                <span className="font-bold text-white">R$ {subtotal.toFixed(2).replace(".", ",")}</span>
              </div>
              {numericShippingFee > 0 && (
                <div className="flex items-center justify-between text-xs">
                  <span className="text-silver">Taxa de Frete (Cliente):</span>
                  <span className="font-bold text-white">R$ {numericShippingFee.toFixed(2).replace(".", ",")}</span>
                </div>
              )}
              <div className="flex items-center justify-between text-sm pt-2 border-t border-white/10">
                <span className="font-bold text-white uppercase tracking-wider text-xs">TOTAL DO PEDIDO:</span>
                <span className="font-extrabold text-xl text-emerald-400">
                  R$ {grandTotal.toFixed(2).replace(".", ",")}
                </span>
              </div>

              {/* Detalhamento de Lucro Real */}
              <div className="pt-2 border-t border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-1 text-[11px]">
                <div className="flex items-center gap-2 text-white/60">
                  {numericShippingCost > 0 && (
                    <span>
                      Margem no Frete:{" "}
                      <strong className={shippingProfit >= 0 ? "text-emerald-400" : "text-red-400"}>
                        {shippingProfit >= 0 ? "+" : ""}R$ {shippingProfit.toFixed(2).replace(".", ",")}
                      </strong>
                    </span>
                  )}
                </div>
                <div className="text-right w-full sm:w-auto font-medium">
                  Lucro Líquido Estimado:{" "}
                  <span className={`font-extrabold text-xs ${estimatedProfit >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                    R$ {estimatedProfit.toFixed(2).replace(".", ",")}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Rodapé do Modal */}
        <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-xs font-medium text-muted-foreground hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={submitting || effectiveItems.length === 0}
            onClick={handleSubmitSale}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-emerald-400 hover:from-emerald-400 hover:to-emerald-300 text-black text-xs font-extrabold transition-all shadow-[0_0_20px_rgba(16,185,129,0.4)] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? (
              <Loader2 className="size-4 animate-spin text-black" />
            ) : (
              <CheckCircle2 className="size-4" />
            )}
            <span>Concluir Venda & Dar Baixa no Estoque</span>
          </button>
        </div>
      </div>
    </div>
    </>
  );
}
