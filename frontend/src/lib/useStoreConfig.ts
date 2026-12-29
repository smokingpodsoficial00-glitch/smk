import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import {
  resolveCatalogCompanyId,
  OFFICIAL_SMOKING_PODS_COMPANY_ID,
  hasExplicitExternalTenantInUrl,
  getRequestedTenantSlugFromUrl,
} from "@/lib/products";

export interface StoreConfig {
  id: string;
  company_id?: string;
  store_name: string;
  store_slug: string;
  logo_url: string | null;
  favicon_url: string | null;
  primary_color: string;
  whatsapp_number: string;
  pix_key: string;
  pix_name: string;
  address: string;
  instagram_url: string;
  description: string;
  hide_out_of_stock_products?: boolean;
  hide_out_of_stock_variants?: boolean;
  auto_hide_out_of_stock?: boolean;
}

const DEFAULT_CONFIG: StoreConfig = {
  id: "local-config-id",
  company_id: "",
  store_name: "Catálogo Digital",
  store_slug: "",
  logo_url: null,
  favicon_url: null,
  primary_color: "#10b981",
  whatsapp_number: "",
  pix_key: "",
  pix_name: "",
  address: "",
  instagram_url: "",
  description: "",
  hide_out_of_stock_products: false,
  hide_out_of_stock_variants: false,
  auto_hide_out_of_stock: false,
};

export function isOfficialSmokingPodsConfig(config?: StoreConfig | null): boolean {
  if (!config) return false;
  if (config.company_id) {
    return config.company_id === OFFICIAL_SMOKING_PODS_COMPANY_ID;
  }
  if (hasExplicitExternalTenantInUrl()) return false;
  return config.store_slug === "smoking-pods";
}

if (typeof window !== "undefined") {
  try {
    localStorage.removeItem("store_config_fallback_v4");
  } catch {}
}

let broadcastChannel: BroadcastChannel | null = null;
try {
  if (typeof window !== "undefined" && "BroadcastChannel" in window) {
    broadcastChannel = new BroadcastChannel("store_config_channel_v5");
  }
} catch (e) {}

const getCatalogStorageKey = (companyId?: string) => `store_config_catalog_v5_${companyId || "default"}`;

function getLocalFallback(companyId?: string): StoreConfig {
  if (!companyId) {
    if (hasExplicitExternalTenantInUrl()) {
      const slug = getRequestedTenantSlugFromUrl();
      const title = slug
        ? slug.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(" ")
        : DEFAULT_CONFIG.store_name;
      return { ...DEFAULT_CONFIG, store_name: title, store_slug: slug };
    }
    // Acesso direto à raiz sem ?loja= externo: carrega cache local da loja oficial se existir
    companyId = OFFICIAL_SMOKING_PODS_COMPANY_ID;
  }

  try {
    const saved = localStorage.getItem(getCatalogStorageKey(companyId));
    if (saved) {
      const parsed = JSON.parse(saved);
      parsed.company_id = companyId;
      if (companyId === OFFICIAL_SMOKING_PODS_COMPANY_ID) {
        parsed.store_name = parsed.store_name || "Smoking Pods";
        parsed.store_slug = "smoking-pods";
      }
      return parsed;
    }
  } catch (e) {
    console.warn("Erro ao ler localStorage no frontend:", e);
  }

  if (companyId === OFFICIAL_SMOKING_PODS_COMPANY_ID) {
    return {
      ...DEFAULT_CONFIG,
      company_id: OFFICIAL_SMOKING_PODS_COMPANY_ID,
      store_name: "Smoking Pods",
      store_slug: "smoking-pods",
    };
  }
  return { ...DEFAULT_CONFIG, company_id: companyId };
}

let cachedConfig: StoreConfig | null = null;
let fetchPromise: Promise<StoreConfig> | null = null;
const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((fn) => fn());
}

/**
 * Aplica atualização parcial imediata (0ms) de configuração recebida via Broadcast WebSocket ou BroadcastChannel.
 */
export function applyInstantConfigPatch(patch: Partial<StoreConfig>) {
  cachedConfig = { ...(cachedConfig || getLocalFallback()), ...patch } as StoreConfig;
  try {
    localStorage.setItem(getCatalogStorageKey(cachedConfig.id), JSON.stringify(cachedConfig));
  } catch {}
  notifyListeners();
}

export async function fetchConfig(): Promise<StoreConfig> {
  let mainConfig: StoreConfig | null = null;
  let fallbackConfig: StoreConfig | null = null;

  const companyId = await resolveCatalogCompanyId();
  const requestedSlug = getRequestedTenantSlugFromUrl();

  // Tenant externo não encontrado pelo slug/subdomínio: nunca vazar config da Smoking Pods!
  if (!companyId) {
    const formattedSlugTitle = requestedSlug
      ? requestedSlug
          .split("-")
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
          .join(" ")
      : DEFAULT_CONFIG.store_name;
    const emptyConfig: StoreConfig = {
      ...DEFAULT_CONFIG,
      company_id: "",
      store_name: formattedSlugTitle,
      store_slug: requestedSlug,
    };
    cachedConfig = emptyConfig;
    notifyListeners();
    return emptyConfig;
  }

  // 1. Tentar ler da view pública `public_store_config` ou fallback para `store_config`
  try {
    let { data, error } = await supabase
      .from("public_store_config")
      .select("*")
      .eq("company_id", companyId)
      .maybeSingle();

    if (error || !data) {
      const fallbackRes = await supabase
        .from("store_config")
        .select("*")
        .eq("company_id", companyId)
        .maybeSingle();
      data = fallbackRes.data;
      error = fallbackRes.error;
    }

    if (!error && data) {
      mainConfig = data as StoreConfig;
    }
  } catch (e) {
    console.warn("Tabela/view store_config não acessível no frontend:", e);
  }

  // 2. Tentar ler da tabela `smoking_products` (__STORE_CONFIG__)
  try {
    const { data, error } = await supabase
      .from("smoking_products")
      .select("name, flavor, image_url")
      .eq("brand", "__STORE_CONFIG__")
      .eq("company_id", companyId)
      .limit(1);

    if (!error && data && data.length > 0) {
      const row = data[0];
      if (row.flavor) {
        try {
          fallbackConfig = JSON.parse(row.flavor);
        } catch {}
      }
      if (!fallbackConfig) {
        fallbackConfig = {
          ...DEFAULT_CONFIG,
          store_name: row.name || DEFAULT_CONFIG.store_name,
          logo_url: row.image_url || null,
        };
      } else if (row.image_url && !fallbackConfig.logo_url) {
        fallbackConfig.logo_url = row.image_url;
      }
    }
  } catch (e) {
    console.warn("Fallback smoking_products não acessível no frontend:", e);
  }

  // 3. Tentar ler da tabela `companies` (ou `public_companies`) para preservar nome com acento, WhatsApp e flags
  let companyHideProducts: boolean | undefined = undefined;
  let companyHideVariants: boolean | undefined = undefined;
  let companyNameFromDb: string | undefined = undefined;
  let companyPhoneFromDb: string | undefined = undefined;
  let companyLogoFromDb: string | null | undefined = undefined;
  try {
    const { data: compData } = await supabase
      .from("companies")
      .select("name, phone, logo_url, payment_gateway")
      .eq("id", companyId)
      .maybeSingle();

    if (compData) {
      if (compData.name) companyNameFromDb = compData.name;
      if (compData.phone) companyPhoneFromDb = compData.phone;
      if (compData.logo_url) companyLogoFromDb = compData.logo_url;
      if (compData.payment_gateway && typeof compData.payment_gateway === "object") {
        const gw = compData.payment_gateway;
        const legacyAutoHide = Boolean(gw.auto_hide_out_of_stock);
        companyHideProducts = gw.hide_out_of_stock_products !== undefined
          ? Boolean(gw.hide_out_of_stock_products)
          : legacyAutoHide;
        companyHideVariants = gw.hide_out_of_stock_variants !== undefined
          ? Boolean(gw.hide_out_of_stock_variants)
          : legacyAutoHide;
      }
    } else {
      const { data: pubComp } = await supabase
        .from("public_companies")
        .select("name, logo_url")
        .eq("id", companyId)
        .maybeSingle();
      if (pubComp?.name) companyNameFromDb = pubComp.name;
      if (pubComp?.logo_url) companyLogoFromDb = pubComp.logo_url;
    }

    if (companyNameFromDb) {
      if (mainConfig) mainConfig.store_name = companyNameFromDb;
      if (fallbackConfig) fallbackConfig.store_name = companyNameFromDb;
    }
  } catch (e) {}

  // Combina as fontes
  let local = getLocalFallback(companyId);
  if (requestedSlug && companyId !== OFFICIAL_SMOKING_PODS_COMPANY_ID) {
    const formattedSlugTitle = requestedSlug
      .split("-")
      .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join(" ");
    local = {
      ...DEFAULT_CONFIG,
      company_id: companyId,
      store_name: companyNameFromDb || formattedSlugTitle,
      store_slug: requestedSlug,
      whatsapp_number: companyPhoneFromDb || "",
      logo_url: companyLogoFromDb || null,
    };
  }

  let finalConfig: StoreConfig = { ...(mainConfig || fallbackConfig || local), company_id: companyId };
  if (companyNameFromDb && companyId !== OFFICIAL_SMOKING_PODS_COMPANY_ID) {
    finalConfig.store_name = companyNameFromDb;
  }
  if (!finalConfig.whatsapp_number && companyPhoneFromDb) {
    finalConfig.whatsapp_number = companyPhoneFromDb;
  }
  if (companyId === OFFICIAL_SMOKING_PODS_COMPANY_ID) {
    finalConfig.store_name = finalConfig.store_name || "Smoking Pods";
    finalConfig.store_slug = "smoking-pods";
  }

  // Flags de visibilidade publicadas pelo admin na linha pública __STORE_CONFIG__
  if (fallbackConfig) {
    if (typeof fallbackConfig.hide_out_of_stock_products === "boolean") {
      finalConfig.hide_out_of_stock_products = fallbackConfig.hide_out_of_stock_products;
    }
    if (typeof fallbackConfig.hide_out_of_stock_variants === "boolean") {
      finalConfig.hide_out_of_stock_variants = fallbackConfig.hide_out_of_stock_variants;
    }
  }
  // companies.payment_gateway (fonte oficial, quando legível) tem prioridade final
  if (companyHideProducts !== undefined) {
    finalConfig.hide_out_of_stock_products = companyHideProducts;
  }
  if (companyHideVariants !== undefined) {
    finalConfig.hide_out_of_stock_variants = companyHideVariants;
  }
  finalConfig.auto_hide_out_of_stock = Boolean(finalConfig.hide_out_of_stock_products || finalConfig.hide_out_of_stock_variants);

  const bestLogo = mainConfig?.logo_url || fallbackConfig?.logo_url || local.logo_url;
  if (bestLogo) {
    finalConfig.logo_url = bestLogo;
  }

  cachedConfig = finalConfig;
  try { localStorage.setItem(getCatalogStorageKey(companyId), JSON.stringify(cachedConfig)); } catch {}
  notifyListeners();
  return cachedConfig;
}

export function useStoreConfig() {
  const [config, setConfig] = useState<StoreConfig>(cachedConfig || getLocalFallback());
  const [loading, setLoading] = useState(!cachedConfig);

  useEffect(() => {
    const onUpdate = () => {
      if (cachedConfig) setConfig({ ...cachedConfig });
    };
    listeners.add(onUpdate);

    if (broadcastChannel) {
      const handleBroadcast = (e: MessageEvent) => {
        if (e.data && typeof e.data === "object") {
          if ((e.data as any).type === "CATEGORIES_UPDATED") return;
          applyInstantConfigPatch(e.data as Partial<StoreConfig>);
        }
      };
      broadcastChannel.addEventListener("message", handleBroadcast);
    }

    let channel: any = null;
    try {
      channel = supabase
        .channel(`front-cfg-${Math.random().toString(36).substring(2, 7)}`)
        .on(
          "postgres_changes" as any,
          { event: "*", schema: "public", table: "store_config" },
          () => { fetchConfig(); }
        )
        .on(
          "postgres_changes" as any,
          { event: "*", schema: "public", table: "companies" },
          () => { fetchConfig(); }
        )
        .on(
          "postgres_changes" as any,
          { event: "*", schema: "public", table: "smoking_products" },
          () => { fetchConfig(); }
        );

      channel.subscribe();
    } catch (e) {
      console.warn("Erro ao registrar Supabase Realtime no frontend:", e);
    }

    if (cachedConfig) {
      setConfig(cachedConfig);
      setLoading(false);
    } else {
      if (!fetchPromise) {
        fetchPromise = fetchConfig().finally(() => {
          fetchPromise = null;
        });
      }
      fetchPromise.then((result) => {
        setConfig(result);
        setLoading(false);
      });
    }

    return () => {
      listeners.delete(onUpdate);
      if (channel) {
        try { supabase.removeChannel(channel); } catch {}
      }
    };
  }, []);

  return { config, loading };
}
