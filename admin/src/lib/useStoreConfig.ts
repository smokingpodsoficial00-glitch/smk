import { useState, useEffect, useCallback } from "react";
import { validateAndNormalizeBrazilianPhone } from "@/lib/phoneUtils";
import { useAuth } from "@/contexts/AuthContext";

export const OFFICIAL_SMOKING_PODS_COMPANY_ID = "d7e1c479-32b4-40b8-b2d7-42fe4db1f8b5";

export function slugifyStoreName(value?: string | null): string {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "");
}

/**
 * Grava/atualiza com segurança a linha do tenant em `public.store_config`,
 * enviando ESTRITAMENTE colunas reais da tabela (evita 400 por colunas inexistentes
 * e 42P10 caso falte constraint UNIQUE em company_id).
 */
export async function upsertStoreConfigRow(
  companyId: string,
  fields: Partial<StoreConfig>
): Promise<{ ok: boolean; error?: string }> {
  const cid = String(companyId || "").trim();
  if (!cid) {
    return { ok: false, error: "company_id ausente para salvar store_config." };
  }

  try {
    const supabase = await getSupabase();
    const isOfficial = cid === OFFICIAL_SMOKING_PODS_COMPANY_ID;

    const computedSlug = isOfficial
      ? "smoking-pods"
      : slugifyStoreName(fields.store_slug || fields.store_name || "");

    const payload: Record<string, any> = {
      company_id: cid,
      updated_at: new Date().toISOString(),
    };

    if (fields.store_name !== undefined && fields.store_name.trim() !== "") {
      payload.store_name = isOfficial ? "Smoking Pods" : fields.store_name.trim();
    }
    if (computedSlug) {
      payload.store_slug = computedSlug;
    }
    if (fields.logo_url !== undefined) payload.logo_url = fields.logo_url;
    if (fields.whatsapp_number !== undefined) payload.whatsapp_number = fields.whatsapp_number;
    if (fields.pix_key !== undefined) payload.pix_key = fields.pix_key;
    if (fields.address !== undefined) payload.address = fields.address;
    if (fields.instagram_url !== undefined) payload.instagram_url = fields.instagram_url;
    if (fields.description !== undefined) payload.description = fields.description;
    if (fields.base_fare !== undefined) payload.base_fare = fields.base_fare;
    if (fields.included_km !== undefined) payload.included_km = fields.included_km;
    if (fields.extra_km_fee !== undefined) payload.extra_km_fee = fields.extra_km_fee;
    if (fields.origin_cep !== undefined) payload.origin_cep = fields.origin_cep;

    const { data: existingRows, error: selectErr } = await supabase
      .from("store_config")
      .select("id")
      .eq("company_id", cid)
      .order("updated_at", { ascending: false })
      .limit(1);

    if (selectErr) {
      console.error("[useStoreConfig] Erro ao consultar store_config:", selectErr);
      return { ok: false, error: selectErr.message };
    }

    if (existingRows && existingRows.length > 0) {
      const { error: updateErr } = await supabase
        .from("store_config")
        .update(payload)
        .eq("id", existingRows[0].id);

      if (updateErr) {
        console.error("[useStoreConfig] Erro ao atualizar store_config:", updateErr);
        return { ok: false, error: updateErr.message };
      }
      return { ok: true };
    }

    const insertPayload: Record<string, any> = {
      store_name: isOfficial ? "Smoking Pods" : (payload.store_name || "Minha Loja"),
      store_slug: computedSlug || (isOfficial ? "smoking-pods" : `loja-${cid.slice(0, 8)}`),
      ...payload,
    };

    const { error: insertErr } = await supabase
      .from("store_config")
      .insert(insertPayload);

    if (insertErr) {
      // Corrida simultânea de criação com constraint UNIQUE (23505): tenta update por company_id
      if (insertErr.code === "23505") {
        const { error: retryErr } = await supabase
          .from("store_config")
          .update(payload)
          .eq("company_id", cid);
        if (!retryErr) return { ok: true };
        console.error("[useStoreConfig] Erro no retry update store_config:", retryErr);
        return { ok: false, error: retryErr.message };
      }
      console.error("[useStoreConfig] Erro ao inserir store_config:", insertErr);
      return { ok: false, error: insertErr.message };
    }

    return { ok: true };
  } catch (err: any) {
    console.error("[useStoreConfig] Exceção ao persistir store_config:", err);
    return { ok: false, error: err?.message || "Erro desconhecido ao salvar store_config" };
  }
}

// Supabase é carregado sob demanda para habilitar code-splitting
let _sb: any = null;
async function getSupabase() {
  if (!_sb) {
    const { supabase } = await import("@/lib/supabase");
    _sb = supabase;
  }
  return _sb;
}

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
  origin_cep?: string;
  base_fare?: number;
  included_km?: number;
  extra_km_fee?: number;
  instagram_url: string;
  description: string;
  hide_out_of_stock_products?: boolean;
  hide_out_of_stock_variants?: boolean;
  auto_hide_out_of_stock?: boolean;
  created_at?: string;
  updated_at?: string;
}

const DEFAULT_SMOKING_PODS_CONFIG: StoreConfig = {
  id: "local-config-smoking-pods",
  company_id: OFFICIAL_SMOKING_PODS_COMPANY_ID,
  store_name: "Smoking Pods",
  store_slug: "smoking-pods",
  logo_url: null,
  favicon_url: null,
  primary_color: "#10b981",
  whatsapp_number: "",
  pix_key: "",
  pix_name: "",
  address: "Rua Alexandra Lunardi Fanani, 57 - Assunção, São Bernardo do Campo - SP, 09810-200",
  origin_cep: "09810-200",
  base_fare: 8.50,
  included_km: 3.0,
  extra_km_fee: 1.40,
  instagram_url: "",
  description: "",
  hide_out_of_stock_products: false,
  hide_out_of_stock_variants: false,
  auto_hide_out_of_stock: false,
};

function getDefaultConfigForCompany(companyId: string, companyName?: string): StoreConfig {
  if (companyId === OFFICIAL_SMOKING_PODS_COMPANY_ID) {
    return { ...DEFAULT_SMOKING_PODS_CONFIG };
  }
  const name = companyName || "Minha Loja";
  return {
    ...DEFAULT_SMOKING_PODS_CONFIG,
    id: companyId ? `local-config-${companyId}` : "local-config-unauthenticated",
    company_id: companyId || undefined,
    store_name: name,
    store_slug: companyId
      ? (name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)+/g, "") || "minha-loja")
      : "",
    address: "",
    origin_cep: "",
  };
}

const getStorageKey = (companyId: string) => `store_config_v5_${companyId}`;

// Limpeza de chave legada não escopada que causava contaminação cruzada
if (typeof window !== "undefined") {
  try {
    localStorage.removeItem("store_config_fallback_v4");
  } catch {}
}

// Cache em memória multi-tenant isolado por ID da empresa
const cachedConfigs = new Map<string, StoreConfig>();
const listeners = new Set<(companyId?: string) => void>();

export function resetStoreConfigCache() {
  cachedConfigs.clear();
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem("store_config_fallback_v4");
    } catch {}
  }
}

function notifyListeners(companyId?: string) {
  listeners.forEach((fn) => fn(companyId));
}

function getLocalFallback(companyId: string, companyName?: string): StoreConfig {
  if (!companyId) {
    return getDefaultConfigForCompany("", companyName);
  }
  try {
    const saved = localStorage.getItem(getStorageKey(companyId));
    if (saved) {
      const parsed = JSON.parse(saved);
      // Blindagem absoluta da loja principal Smoking Pods
      if (companyId === OFFICIAL_SMOKING_PODS_COMPANY_ID) {
        parsed.store_name = "Smoking Pods";
        parsed.store_slug = "smoking-pods";
      } else if (companyName) {
        parsed.store_name = companyName;
      }
      return parsed;
    }
  } catch (e) {
    console.warn("Erro ao ler localStorage:", e);
  }
  return getDefaultConfigForCompany(companyId, companyName);
}

function saveLocalFallback(companyId: string, cfg: StoreConfig) {
  try {
    localStorage.setItem(getStorageKey(companyId), JSON.stringify(cfg));
  } catch (e) {
    console.warn("Erro ao salvar localStorage:", e);
  }
}

export async function fetchStoreConfig(targetCompanyId?: string, targetCompanyName?: string): Promise<StoreConfig> {
  const companyId = (targetCompanyId || (typeof window !== 'undefined' ? localStorage.getItem('smk_auth_company_id') : '') || '').trim();
  if (!companyId) {
    return getDefaultConfigForCompany("", targetCompanyName);
  }
  const supabase = await getSupabase();
  
  let mainConfig: StoreConfig | null = null;

  // 1. Tentar ler da tabela dedicada `store_config` no Supabase filtrado estritamente por company_id
  try {
    const { data, error } = await supabase
      .from("store_config")
      .select("*")
      .eq("company_id", companyId)
      .maybeSingle();

    if (!error && data) {
      mainConfig = data as StoreConfig;
    }
  } catch (e) {
    console.warn("Tabela store_config não acessível:", e);
  }

  // 2. Tentar ler da tabela `companies` para garantir nome canônico no banco e configurações adicionais
  let companyCanonicalName = targetCompanyName;
  let companyHideProducts: boolean | undefined = undefined;
  let companyHideVariants: boolean | undefined = undefined;
  try {
    const { data: compData } = await supabase
      .from("companies")
      .select("name, logo_url, phone, payment_gateway")
      .eq("id", companyId)
      .maybeSingle();

    if (compData) {
      if (compData.name) {
        companyCanonicalName = compData.name;
      }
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
    }
  } catch (e) {}

  // 3. Fallback seguro isolado por empresa
  const local = getLocalFallback(companyId, companyCanonicalName);
  let finalConfig: StoreConfig = mainConfig || local;
  if (companyHideProducts !== undefined) {
    finalConfig.hide_out_of_stock_products = companyHideProducts;
  }
  if (companyHideVariants !== undefined) {
    finalConfig.hide_out_of_stock_variants = companyHideVariants;
  }
  finalConfig.auto_hide_out_of_stock = Boolean(finalConfig.hide_out_of_stock_products || finalConfig.hide_out_of_stock_variants);

  // 🛡️ Blindagem estrita de identidade:
  if (companyId === OFFICIAL_SMOKING_PODS_COMPANY_ID) {
    finalConfig.store_name = "Smoking Pods";
    finalConfig.store_slug = "smoking-pods";
  } else if (companyCanonicalName) {
    finalConfig.store_name = companyCanonicalName;
  }

  finalConfig.company_id = companyId;

  // Atualiza cache específico desta empresa
  cachedConfigs.set(companyId, finalConfig);
  saveLocalFallback(companyId, finalConfig);
  notifyListeners(companyId);
  return finalConfig;
}

export function useStoreConfig(companyIdOverride?: string) {
  let authCompanyId: string | undefined;
  let authCompanyName: string | undefined;
  try {
    const auth = useAuth();
    authCompanyId = auth?.company?.id;
    authCompanyName = auth?.company?.name;
  } catch {}

  const activeCompanyId = (companyIdOverride || authCompanyId || (typeof window !== "undefined" ? localStorage.getItem("smk_auth_company_id") : "") || "").trim();

  const [config, setConfig] = useState<StoreConfig>(() => {
    return (activeCompanyId && cachedConfigs.get(activeCompanyId)) || getLocalFallback(activeCompanyId, authCompanyName);
  });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<"idle" | "success" | "error">("idle");

  useEffect(() => {
    let isMounted = true;

    if (!activeCompanyId) {
      setConfig(getLocalFallback("", authCompanyName));
      setLoading(false);
      return () => {
        isMounted = false;
      };
    }

    // Resgata o cache da empresa ativa imediatamente
    const current = cachedConfigs.get(activeCompanyId) || getLocalFallback(activeCompanyId, authCompanyName);
    setConfig(current);

    // Carrega dados frescos do Supabase para esta empresa ativa
    setLoading(true);
    fetchStoreConfig(activeCompanyId, authCompanyName).then((result) => {
      if (isMounted) {
        setConfig(result);
        setLoading(false);
      }
    }).catch(() => {
      if (isMounted) setLoading(false);
    });

    // Listener isolado por companyId
    const onUpdate = (updatedCompanyId?: string) => {
      if (!updatedCompanyId || updatedCompanyId === activeCompanyId) {
        const fresh = cachedConfigs.get(activeCompanyId);
        if (fresh && isMounted) {
          setConfig(fresh);
        }
      }
    };
    listeners.add(onUpdate);

    return () => {
      isMounted = false;
      listeners.delete(onUpdate);
    };
  }, [activeCompanyId, authCompanyName]);

  const updateConfig = useCallback(
    async (updates: Partial<Omit<StoreConfig, "created_at" | "updated_at">>) => {
      if (!activeCompanyId) {
        setSaveStatus("error");
        return false;
      }
      setSaving(true);
      setSaveStatus("idle");

      const newConfig: StoreConfig = {
        ...config,
        ...updates,
        company_id: activeCompanyId,
        updated_at: new Date().toISOString(),
      };

      // 1. Atualiza cache local da empresa específica
      saveLocalFallback(activeCompanyId, newConfig);
      cachedConfigs.set(activeCompanyId, newConfig);
      setConfig(newConfig);
      notifyListeners(activeCompanyId);

      // 2. Salva na tabela dedicada `store_config` (somente colunas reais) e na tabela `companies` no Supabase
      let savedInDb = false;
      try {
        const supabase = await getSupabase();
        const storeSaveRes = await upsertStoreConfigRow(activeCompanyId, {
          store_name: newConfig.store_name,
          store_slug:
            activeCompanyId === OFFICIAL_SMOKING_PODS_COMPANY_ID
              ? "smoking-pods"
              : slugifyStoreName(updates.store_slug || updates.store_name || newConfig.store_slug || newConfig.store_name),
          logo_url: newConfig.logo_url,
          whatsapp_number: newConfig.whatsapp_number,
          pix_key: newConfig.pix_key,
          address: newConfig.address,
          instagram_url: newConfig.instagram_url,
          description: newConfig.description,
          base_fare: newConfig.base_fare,
          included_km: newConfig.included_km,
          extra_km_fee: newConfig.extra_km_fee,
          origin_cep: newConfig.origin_cep,
        });

        savedInDb = storeSaveRes.ok;

        const companyUpdates: any = {};
        if (updates.store_name) companyUpdates.name = updates.store_name;
        if (updates.logo_url !== undefined) companyUpdates.logo_url = updates.logo_url;
        if (updates.whatsapp_number !== undefined) companyUpdates.phone = updates.whatsapp_number;

        if (
          updates.hide_out_of_stock_products !== undefined ||
          updates.hide_out_of_stock_variants !== undefined ||
          updates.auto_hide_out_of_stock !== undefined
        ) {
          const { data: compData } = await supabase
            .from("companies")
            .select("payment_gateway")
            .eq("id", activeCompanyId)
            .maybeSingle();
          const currentGateway = (compData?.payment_gateway && typeof compData.payment_gateway === "object")
            ? compData.payment_gateway
            : {};
          companyUpdates.payment_gateway = {
            ...currentGateway,
            ...(updates.hide_out_of_stock_products !== undefined && { hide_out_of_stock_products: updates.hide_out_of_stock_products }),
            ...(updates.hide_out_of_stock_variants !== undefined && { hide_out_of_stock_variants: updates.hide_out_of_stock_variants }),
            ...(updates.auto_hide_out_of_stock !== undefined && { auto_hide_out_of_stock: updates.auto_hide_out_of_stock }),
          };
        }
        if (Object.keys(companyUpdates).length > 0) {
          const { error: compErr } = await supabase.from("companies").update(companyUpdates).eq("id", activeCompanyId);
          if (compErr) {
            console.error("[useStoreConfig] Erro ao sincronizar companies:", compErr);
          }
        }
      } catch (e) {
        console.error("[useStoreConfig] Erro ao salvar store_config no Supabase:", e);
      }

      setSaveStatus(savedInDb ? "success" : "error");
      setSaving(false);
      setTimeout(() => setSaveStatus("idle"), 3000);
      return savedInDb;
    },
    [config, activeCompanyId]
  );

  const updateStoreWhatsApp = useCallback(
    async (phone: string, targetCompanyId?: string): Promise<{ success: boolean; error?: string; normalized?: string }> => {
      const val = validateAndNormalizeBrazilianPhone(phone);
      if (!val.valid) {
        return { success: false, error: val.error || "Número de WhatsApp inválido" };
      }

      setSaving(true);
      const effectiveCompanyId = (targetCompanyId || activeCompanyId || "").trim();
      if (!effectiveCompanyId) {
        setSaving(false);
        return { success: false, error: "Empresa não identificada na sessão." };
      }

      try {
        const supabase = await getSupabase();

        const effectiveStoreName = config?.store_name || authCompanyName || undefined;
        const effectiveSlug =
          effectiveCompanyId === OFFICIAL_SMOKING_PODS_COMPANY_ID
            ? "smoking-pods"
            : slugifyStoreName(config?.store_slug || effectiveStoreName || "");

        const storeSaveRes = await upsertStoreConfigRow(effectiveCompanyId, {
          store_name: effectiveStoreName,
          store_slug: effectiveSlug || undefined,
          whatsapp_number: val.normalized,
        });

        if (!storeSaveRes.ok) {
          console.error("Erro ao salvar whatsapp_number em store_config:", storeSaveRes.error);
          setSaving(false);
          return { success: false, error: storeSaveRes.error || "Erro ao salvar WhatsApp no banco" };
        }

        const { error: compErr } = await supabase
          .from("companies")
          .update({ phone: val.normalized })
          .eq("id", effectiveCompanyId);
        if (compErr) {
          console.warn("Aviso ao sincronizar phone em companies:", compErr);
        }

        const updatedConfig = {
          ...config,
          whatsapp_number: val.normalized,
          updated_at: new Date().toISOString()
        };
        cachedConfigs.set(effectiveCompanyId, updatedConfig);
        saveLocalFallback(effectiveCompanyId, updatedConfig);
        setConfig(updatedConfig);
        notifyListeners(effectiveCompanyId);

        setSaving(false);
        return { success: true, normalized: val.normalized };
      } catch (err: any) {
        console.error("Exceção ao atualizar whatsapp_number:", err);
        setSaving(false);
        return { success: false, error: err.message || "Erro ao conectar ao banco" };
      }
    },
    [config, activeCompanyId]
  );

  const uploadLogo = useCallback(
    async (file: File): Promise<string | null> => {
      try {
        const supabase = await getSupabase();
        const ext = file.name.split(".").pop() || "png";
        const fileName = `logo_${Date.now()}.${ext}`;

        let bucketName = "store-assets";
        let uploadRes = await supabase.storage.from(bucketName).upload(`logo/${fileName}`, file, { upsert: true });

        if (uploadRes.error) {
          bucketName = "product-images";
          uploadRes = await supabase.storage.from(bucketName).upload(`logo/${fileName}`, file, { upsert: true });
        }

        if (!uploadRes.error) {
          const { data } = supabase.storage.from(bucketName).getPublicUrl(`logo/${fileName}`);
          if (data?.publicUrl) return data.publicUrl;
        }
      } catch (e) {
        console.warn("Supabase Storage indisponível, convertendo para Base64 leve:", e);
      }

      return new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const img = new Image();
          img.onload = () => {
            const canvas = document.createElement("canvas");
            let width = img.width;
            let height = img.height;
            const max = 250;
            if (width > max || height > max) {
              if (width > height) {
                height = Math.round((height * max) / width);
                width = max;
              } else {
                width = Math.round((width * max) / height);
                height = max;
              }
            }
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext("2d");
            ctx?.drawImage(img, 0, 0, width, height);
            resolve(canvas.toDataURL("image/png", 0.8));
          };
          img.src = reader.result as string;
        };
        reader.readAsDataURL(file);
      });
    },
    []
  );

  const refreshConfig = useCallback(async () => {
    setLoading(true);
    const result = await fetchStoreConfig(activeCompanyId, authCompanyName);
    setConfig(result);
    setLoading(false);
  }, [activeCompanyId, authCompanyName]);

  return {
    config,
    loading,
    saving,
    saveStatus,
    updateConfig,
    updateStoreWhatsApp,
    uploadLogo,
    refreshConfig,
  };
}
