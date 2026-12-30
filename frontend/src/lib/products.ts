import { supabase } from "@/lib/supabase";
import { fetchProductPromotionsMap } from "@/lib/productPromotions";

export interface Product {
  id: string;
  name: string;
  brand: string;
  puffs: number;
  flavor: string;
  price: number;
  original_price?: number;
  promo_price?: number;
  is_promotional?: boolean;
  discount_pct?: number;
  stock: number;
  image_url: string;
  is_active: boolean;
}

export interface PodModel {
  name: string;
  brand: string;
  puffs: number;
  price: number;
  original_price?: number;
  is_promotional?: boolean;
  discount_pct?: number;
  image_url?: string;
  variants: Product[];
  allVariants?: Product[];
  categories?: Array<{ id: string; name: string; slug: string; badge_text: string }>;
  displayOrder?: number;
}

export const BRANDS = ["Ignite", "Elf Bar", "Lost Mary", "Waka", "Oxbar"] as const;

export const fallbackProducts: Product[] = [];

const LEGACY_CATALOG_IMAGE_CACHE_KEY = "smk_catalog_model_images_v1";
const CATALOG_IMAGE_CACHE_KEY = "smk_catalog_model_images_v2";
const EMPTY_IMAGE_RECHECK_TTL_MS = 5000;
const memoryImageCache: Record<string, string> = {};
const emptyImageCheckedAt: Record<string, number> = {};

export function getModelImageKey(brand?: string, name?: string): string {
  return `${(brand || "").trim().toLowerCase()}__${(name || "").trim().toLowerCase()}`;
}

export function getInitialCachedModelImages(): Record<string, string> {
  return { ...memoryImageCache };
}

export function clearModelImageCache(groupKeys?: string[]): void {
  if (groupKeys && groupKeys.length > 0) {
    for (const k of groupKeys) {
      delete memoryImageCache[k];
      delete emptyImageCheckedAt[k];
    }
  } else {
    for (const k of Object.keys(memoryImageCache)) delete memoryImageCache[k];
    for (const k of Object.keys(emptyImageCheckedAt)) delete emptyImageCheckedAt[k];
  }
  try {
    if (typeof window !== "undefined") {
      if (Object.keys(memoryImageCache).length === 0) {
        sessionStorage.removeItem(CATALOG_IMAGE_CACHE_KEY);
      } else {
        sessionStorage.setItem(CATALOG_IMAGE_CACHE_KEY, JSON.stringify(memoryImageCache));
      }
    }
  } catch {}
}

try {
  if (typeof window !== "undefined") {
    // Remove cache legado v1 que podia guardar "" (negative cache) para modelos cadastrados antes da foto
    sessionStorage.removeItem(LEGACY_CATALOG_IMAGE_CACHE_KEY);
    const saved = sessionStorage.getItem(CATALOG_IMAGE_CACHE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === "object") {
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === "string" && v.trim().length > 0) {
            memoryImageCache[k] = v;
          }
        }
      }
    }
  }
} catch {}

export const OFFICIAL_SMOKING_PODS_COMPANY_ID = "d7e1c479-32b4-40b8-b2d7-42fe4db1f8b5";
const OFFICIAL_SMOKING_PODS_SLUGS = ["smoking-pods", "smoking-pods-01", "smokingpods"];

export function slugifyTenantName(raw?: string | null): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "");
}

function getSaoPauloDateKey(date: Date): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function parseDateKeyToDayNumber(dateKey: string): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  return Math.floor(Date.UTC(y, (m || 1) - 1, d || 1) / 86400000);
}

/**
 * Retorna true somente quando `plan_expires_at` está preenchido e vencido há >= 3 dias (D+3 em diante).
 * Contas com `plan_expires_at = null` nunca são bloqueadas retroativamente.
 */
function isPlanExpiredBeyondGrace(planExpiresAt?: string | null): boolean {
  if (!planExpiresAt) return false;
  const parsed = new Date(planExpiresAt);
  if (Number.isNaN(parsed.getTime())) return false;
  const todayNum = parseDateKeyToDayNumber(getSaoPauloDateKey(new Date()));
  const expNum = parseDateKeyToDayNumber(getSaoPauloDateKey(parsed));
  const daysOverdue = todayNum - expNum;
  return daysOverdue >= 3;
}

export type CatalogAccessStatus = "ok" | "suspended" | "not_found";

let _catalogAccessStatus: CatalogAccessStatus = "ok";
let _resolvedCompanyPlan: string = "combo";

export function getCatalogAccessStatus(): CatalogAccessStatus {
  return _catalogAccessStatus;
}

export function isCatalogSuspended(): boolean {
  return _catalogAccessStatus === "suspended";
}

export function isCurrentTenantPromotionsEnabled(): boolean {
  return _resolvedCompanyPlan !== "gestao";
}

function isCompanyRowAllowedForCatalog(row: {
  id?: string | null;
  is_active?: boolean | null;
  plan_expires_at?: string | null;
  template_type?: string | null;
  payment_gateway?: any;
} | null): boolean {
  if (!row?.id) return false;
  // Matriz oficial Smoking Pods nunca sofre bloqueio
  if (row.id === OFFICIAL_SMOKING_PODS_COMPANY_ID) return true;
  if (row.is_active === false) return false;
  if (isPlanExpiredBeyondGrace(row.plan_expires_at)) return false;
  // Plano 'gestao' agora tem acesso ao catálogo (com limite de 25 variações garantido no admin + banco)
  return true;
}

async function verifyCatalogAccessForCompanyId(companyId: string): Promise<boolean> {
  const cid = String(companyId || "").trim();
  if (!cid) return false;
  if (cid === OFFICIAL_SMOKING_PODS_COMPANY_ID) {
    _catalogAccessStatus = "ok";
    _resolvedCompanyPlan = "combo";
    return true;
  }

  try {
    let { data, error } = await supabase
      .from("companies")
      .select("id, is_active, template_type, payment_gateway, plan_expires_at, billing_status")
      .eq("id", cid)
      .maybeSingle();

    // Compatibilidade zero-quebra caso a coluna plan_expires_at ainda não exista no banco
    if (error && (error.code === "42703" || String(error.message || "").includes("plan_expires_at"))) {
      const retry = await supabase
        .from("companies")
        .select("id, is_active, template_type, payment_gateway")
        .eq("id", cid)
        .maybeSingle();
      data = retry.data as any;
      error = retry.error;
    }

    if (!error) {
      // Com RLS ativo em companies (USING is_active = true), empresa bloqueada retorna data = null
      if (!data) {
        _catalogAccessStatus = "suspended";
        return false;
      }
      const plan = String((data as any).payment_gateway?.plan || (data as any).template_type || "combo")
        .trim()
        .toLowerCase();
      _resolvedCompanyPlan = plan || "combo";
      if (!isCompanyRowAllowedForCatalog(data as any)) {
        _catalogAccessStatus = "suspended";
        return false;
      }
      _catalogAccessStatus = "ok";
      return true;
    }
  } catch {}

  // Se `companies` não for legível para anon, confia em `public_store_config` (que filtra is_active + D+3) ou `public_companies`
  try {
    const { data: pubCfg, error: cfgErr } = await supabase
      .from("public_store_config")
      .select("company_id")
      .eq("company_id", cid)
      .maybeSingle();
    if (!cfgErr && pubCfg?.company_id) {
      _catalogAccessStatus = "ok";
      return true;
    }
  } catch {}

  try {
    const { data: pubComp, error: pubErr } = await supabase
      .from("public_companies")
      .select("id")
      .eq("id", cid)
      .maybeSingle();
    if (!pubErr) {
      if (pubComp?.id) {
        _catalogAccessStatus = "ok";
        return true;
      }
      _catalogAccessStatus = "suspended";
      return false;
    }
  } catch {}

  _catalogAccessStatus = "ok";
  return true;
}

export function getRequestedTenantSlugFromUrl(): string {
  if (typeof window === "undefined") return "";
  try {
    const urlParams = new URLSearchParams(window.location.search);
    let slug = urlParams.get("loja") || "";
    if (!slug) {
      const host = window.location.hostname.toLowerCase();
      if (!host.includes("localhost") && !host.includes("127.0.0.1") && !host.endsWith("vercel.app")) {
        const parts = host.split(".");
        if (parts.length >= 3 && !["www", "smoking-pods-catalogo", "admin", "app"].includes(parts[0])) {
          slug = parts[0];
        }
      }
    }
    return slugifyTenantName(slug);
  } catch {
    return "";
  }
}

export function hasExplicitExternalTenantInUrl(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const urlParams = new URLSearchParams(window.location.search);
    const paramCompany = (urlParams.get("company") || urlParams.get("c") || "").trim();
    if (paramCompany && paramCompany !== OFFICIAL_SMOKING_PODS_COMPANY_ID) {
      return true;
    }
    const cleanSlug = getRequestedTenantSlugFromUrl();
    if (cleanSlug && !OFFICIAL_SMOKING_PODS_SLUGS.includes(cleanSlug)) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

let _resolvedCompanyIdPromise: Promise<string> | null = null;

export async function resolveCatalogCompanyId(): Promise<string> {
  if (_resolvedCompanyIdPromise) return _resolvedCompanyIdPromise;

  _resolvedCompanyIdPromise = (async () => {
    try {
      if (typeof window !== "undefined") {
        const urlParams = new URLSearchParams(window.location.search);
        const paramCompany = urlParams.get("company") || urlParams.get("c");
        if (paramCompany && paramCompany.trim().length > 0) {
          const cid = paramCompany.trim();
          const allowed = await verifyCatalogAccessForCompanyId(cid);
          return allowed ? cid : "";
        }

        const cleanSlug = getRequestedTenantSlugFromUrl();
        if (cleanSlug) {
          if (OFFICIAL_SMOKING_PODS_SLUGS.includes(cleanSlug)) {
            return OFFICIAL_SMOKING_PODS_COMPANY_ID;
          }

          try {
            // 1. Busca direta por store_slug na view pública `public_store_config`
            const { data: vStoreData } = await supabase
              .from("public_store_config")
              .select("company_id")
              .eq("store_slug", cleanSlug)
              .maybeSingle();

            if (vStoreData?.company_id) {
              const allowed = await verifyCatalogAccessForCompanyId(vStoreData.company_id);
              return allowed ? vStoreData.company_id : "";
            }

            // 2. Busca direta por store_slug na tabela `store_config`
            const { data: baseStoreData } = await supabase
              .from("store_config")
              .select("company_id")
              .eq("store_slug", cleanSlug)
              .maybeSingle();

            if (baseStoreData?.company_id) {
              const allowed = await verifyCatalogAccessForCompanyId(baseStoreData.company_id);
              return allowed ? baseStoreData.company_id : "";
            }

            // 3. Fallback tolerante a acentos em `public_companies` (normalização NFD em JS: "Império Demo" -> "imperio-demo")
            const { data: vCompList } = await supabase
              .from("public_companies")
              .select("id, name");

            if (Array.isArray(vCompList) && vCompList.length > 0) {
              const matchedPub = vCompList.find(
                (row: any) => slugifyTenantName(row?.name) === cleanSlug
              );
              if (matchedPub?.id) {
                const allowed = await verifyCatalogAccessForCompanyId(matchedPub.id);
                return allowed ? matchedPub.id : "";
              }
            }

            // 4. Fallback tolerante a acentos em `companies` com checagem de status ativo e vencimento D+3+
            let { data: baseCompList, error: compListErr } = await supabase
              .from("companies")
              .select("id, name, is_active, template_type, payment_gateway, plan_expires_at");

            if (compListErr && (compListErr.code === "42703" || String(compListErr.message || "").includes("plan_expires_at"))) {
              const retryList = await supabase
                .from("companies")
                .select("id, name, is_active, template_type, payment_gateway");
              baseCompList = retryList.data as any;
            }

            if (Array.isArray(baseCompList) && baseCompList.length > 0) {
              const matchedComp = baseCompList.find(
                (row: any) => slugifyTenantName(row?.name) === cleanSlug
              );
              if (matchedComp?.id) {
                const plan = String((matchedComp as any).payment_gateway?.plan || (matchedComp as any).template_type || "combo")
                  .trim()
                  .toLowerCase();
                _resolvedCompanyPlan = plan || "combo";
                if (!isCompanyRowAllowedForCatalog(matchedComp as any)) {
                  _catalogAccessStatus = "suspended";
                  return "";
                }
                _catalogAccessStatus = "ok";
                return matchedComp.id;
              }
            }
          } catch (e) {
            console.warn("Erro ao buscar empresa por slug no catálogo:", e);
          }

          // REGRA DE ISOLAMENTO MULTI-TENANT:
          // Se foi solicitado um ?loja=slug ou subdomínio de outro tenant e ele não foi encontrado,
          // NUNCA fazer fallback silencioso para a Smoking Pods!
          _catalogAccessStatus = "not_found";
          return "";
        }
      }

      const envCompanyId = import.meta.env.VITE_COMPANY_ID;
      if (envCompanyId && typeof envCompanyId === "string" && envCompanyId.trim().length > 0) {
        return envCompanyId.trim();
      }
    } catch (e) {
      console.warn("Erro ao resolver empresa no catálogo:", e);
    }
    return OFFICIAL_SMOKING_PODS_COMPANY_ID;
  })();

  return _resolvedCompanyIdPromise;
}

export function getCatalogCompanyId(): string {
  if (typeof window !== "undefined") {
    const urlParams = new URLSearchParams(window.location.search);
    const paramCompany = urlParams.get("company") || urlParams.get("c");
    if (paramCompany && paramCompany.trim().length > 0) {
      return paramCompany.trim();
    }
    if (hasExplicitExternalTenantInUrl()) {
      return "";
    }
  }

  const envCompanyId = import.meta.env.VITE_COMPANY_ID;
  if (!envCompanyId || typeof envCompanyId !== "string" || envCompanyId.trim().length === 0) {
    return OFFICIAL_SMOKING_PODS_COMPANY_ID;
  }
  return envCompanyId.trim();
}

/**
 * Busca imagens de modelos que ainda não estão em cache (1 imagem por modelo único, reduzindo 5.3MB para ~0KB nos refreshes).
 * Nunca grava "" (cache negativo) no sessionStorage, faz fallback em variantes irmãs caso a 1ª variante não tenha foto,
 * e suporta forceRefresh para refletir fotos recém-adicionadas ou substituídas no estoque em tempo real.
 */
export async function hydrateMissingModelImages(
  items: Product[],
  onImagesLoaded?: (newMap: Record<string, string>) => void,
  options?: { forceRefresh?: boolean }
): Promise<Record<string, string>> {
  const forceRefresh = Boolean(options?.forceRefresh);
  const now = Date.now();

  const modelGroups = new Map<string, { repId: string; allIds: string[] }>();

  for (const p of items) {
    const groupKey = getModelImageKey(p.brand, p.name);
    if (p.image_url && p.image_url.trim().length > 0 && !forceRefresh) {
      memoryImageCache[groupKey] = p.image_url;
      delete emptyImageCheckedAt[groupKey];
    }
    const existing = modelGroups.get(groupKey);
    if (!existing) {
      modelGroups.set(groupKey, { repId: p.id, allIds: [p.id] });
    } else {
      existing.allIds.push(p.id);
    }
  }

  const keysToQuery: string[] = [];
  const repIdsToQuery: string[] = [];

  for (const [groupKey, group] of modelGroups.entries()) {
    const hasCachedImage = typeof memoryImageCache[groupKey] === "string" && memoryImageCache[groupKey].trim().length > 0;
    if (!forceRefresh) {
      if (hasCachedImage) continue;
      const lastEmptyCheck = emptyImageCheckedAt[groupKey] || 0;
      if (lastEmptyCheck > 0 && (now - lastEmptyCheck) < EMPTY_IMAGE_RECHECK_TTL_MS) continue;
    }
    keysToQuery.push(groupKey);
    repIdsToQuery.push(group.repId);
  }

  if (repIdsToQuery.length === 0) {
    return memoryImageCache;
  }

  try {
    const foundKeys = new Set<string>();
    let changed = false;

    const applyRows = (rows: Array<{ id: string; brand?: string; name?: string; image_url?: string }> | null) => {
      if (!rows || rows.length === 0) return;
      for (const r of rows) {
        if (r.image_url && r.image_url.trim().length > 0) {
          const gKey = getModelImageKey(r.brand, r.name);
          if (memoryImageCache[gKey] !== r.image_url) {
            changed = true;
          }
          memoryImageCache[gKey] = r.image_url;
          delete emptyImageCheckedAt[gKey];
          foundKeys.add(gKey);
        }
      }
    };

    // Rodada 1 (rápida): consulta 1 ID representativo por modelo
    const { data: imgRows, error: round1Err } = await supabase
      .from("smoking_products")
      .select("id, brand, name, image_url")
      .in("id", repIdsToQuery)
      .not("image_url", "is", null)
      .neq("image_url", "");

    if (!round1Err) {
      applyRows(imgRows as any);
    }

    // Rodada 2 (fallback): se algum modelo não tinha foto na 1ª variante, tenta as demais variantes daquele modelo
    const fallbackSiblingIds: string[] = [];
    for (const gKey of keysToQuery) {
      if (foundKeys.has(gKey)) continue;
      const group = modelGroups.get(gKey);
      if (group && group.allIds.length > 1) {
        for (const siblingId of group.allIds) {
          if (siblingId !== group.repId) {
            fallbackSiblingIds.push(siblingId);
          }
        }
      }
    }

    if (fallbackSiblingIds.length > 0) {
      const { data: siblingImgRows, error: round2Err } = await supabase
        .from("smoking_products")
        .select("id, brand, name, image_url")
        .in("id", fallbackSiblingIds)
        .not("image_url", "is", null)
        .neq("image_url", "");

      if (!round2Err) {
        applyRows(siblingImgRows as any);
      }
    }

    // Para modelos que realmente vieram sem foto nesta consulta:
    // registra apenas timestamp curto em memória (NUNCA persiste "" no sessionStorage!)
    for (const gKey of keysToQuery) {
      if (!foundKeys.has(gKey)) {
        emptyImageCheckedAt[gKey] = Date.now();
        if (forceRefresh && memoryImageCache[gKey]) {
          delete memoryImageCache[gKey];
          changed = true;
        }
      }
    }

    try {
      if (typeof window !== "undefined") {
        // Salva apenas URLs/Base64 válidos indexados por modelo único (sem duplicar por ID)
        const cleanToPersist: Record<string, string> = {};
        for (const [k, v] of Object.entries(memoryImageCache)) {
          if (typeof v === "string" && v.trim().length > 0) {
            cleanToPersist[k] = v;
          }
        }
        sessionStorage.setItem(CATALOG_IMAGE_CACHE_KEY, JSON.stringify(cleanToPersist));
      }
    } catch {}

    if (onImagesLoaded && (changed || forceRefresh || foundKeys.size > 0)) {
      onImagesLoaded({ ...memoryImageCache });
    }
  } catch (e) {
    console.warn("Aviso ao carregar imagens de modelos:", e);
  }

  return memoryImageCache;
}

export async function fetchProductsFromSupabase(
  customCompanyId?: string,
  onImagesHydrated?: (imgMap: Record<string, string>) => void,
  options?: { forceRefreshImages?: boolean }
): Promise<Product[]> {
  try {
    const companyId = customCompanyId !== undefined ? customCompanyId : (await resolveCatalogCompanyId());
    if (!companyId) return [];

    // Seleciona apenas colunas leves (23KB em 90ms em vez de 5.3MB de Base64 repetidos em 1820ms!)
    const lightCols = "id, name, brand, puffs, flavor, price, stock, is_active, promo_price, is_promotional, discount_pct";

    const [productsRes, promosMap] = await Promise.all([
      supabase
        .from("smoking_products")
        .select(lightCols)
        .eq("company_id", companyId)
        .neq("brand", "__STORE_CONFIG__")
        .order("brand", { ascending: true })
        .order("name", { ascending: true }),
      fetchProductPromotionsMap(companyId),
    ]);

    const data = productsRes.data;
    const error = productsRes.error;

    if (!error && data && data.length > 0) {
      const promotionsAllowed =
        companyId === OFFICIAL_SMOKING_PODS_COMPANY_ID || isCurrentTenantPromotionsEnabled();

      const mapped: Product[] = data
        .filter((item: any) => {
          if (item.is_active === false) return false;
          if (String(item.brand || "").startsWith("__")) return false;
          return true;
        })
        .map((item: any) => {
          const originalPrice = parseFloat(item.price) || 0;
          const promoInfo = promotionsAllowed ? promosMap[item.id] : undefined;
          const hasPromo = Boolean(
            promotionsAllowed && (
              (item.is_promotional && item.promo_price && parseFloat(item.promo_price) > 0) ||
              (promoInfo && promoInfo.isPromotional && promoInfo.promoPrice && promoInfo.promoPrice > 0)
            )
          );

          const promoPriceVal = (item.is_promotional && item.promo_price)
            ? parseFloat(item.promo_price)
            : (promoInfo?.promoPrice || 0);

          const finalPrice = hasPromo ? Number(promoPriceVal) : originalPrice;
          const discountPct = hasPromo
            ? (item.discount_pct ? parseFloat(item.discount_pct) : (promoInfo?.discountPct || Math.round(((originalPrice - finalPrice) / originalPrice) * 100)))
            : 0;

          const gKey = getModelImageKey(item.brand, item.name);
          const cachedImg = memoryImageCache[gKey] || "";

          return {
            id: item.id,
            name: item.name,
            brand: item.brand,
            puffs: item.puffs || 5000,
            flavor: item.flavor,
            price: finalPrice,
            original_price: originalPrice,
            promo_price: hasPromo ? finalPrice : undefined,
            is_promotional: hasPromo,
            discount_pct: discountPct,
            stock: parseInt(item.stock) || 0,
            image_url: cachedImg,
            is_active: item.is_active ?? true,
          };
        });

      // Hidrata apenas 1 imagem por modelo único em segundo plano (ou revalida se forceRefreshImages)
      hydrateMissingModelImages(mapped, onImagesHydrated, {
        forceRefresh: Boolean(options?.forceRefreshImages),
      });

      return mapped;
    }
  } catch (err: any) {
    console.error("Erro ao buscar produtos do Supabase no cardápio:", err?.message || err);
    return [];
  }
  return [];
}
