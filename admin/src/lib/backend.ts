/**
 * Resolução centralizada e Multitenant da URL do backend Node.js (API & Motor WhatsApp Baileys).
 *
 * Arquitetura SaaS Multi-Contas Simultâneas:
 * - Cada loja autenticada possui seu próprio `companyId`.
 * - A conta oficial Smoking Pods (`OFFICIAL_BACKEND_COMPANY_ID`) conecta prioritariamente ao túnel
 *   onde sua sessão de WhatsApp já está ativa (`OFFICIAL_CLOUDFLARE_TUNNEL`), com fallback automático
 *   para o cluster Multitenant (`MULTITENANT_CLOUDFLARE_TUNNEL`).
 * - Todas as demais contas do SaaS (2, 10, 50+ lojas simultâneas, como King dos Pod) conectam ao
 *   motor Multitenant (`MULTITENANT_CLOUDFLARE_TUNNEL`), onde cada `companyId` mantém simultaneamente
 *   seu próprio socket Baileys (`baileys_auth_<companyId>`) e seu próprio banco de campanhas/listas
 *   (`marketing_config_<companyId>.json`).
 * - Importante para CORS: O `companyId` é enviado exclusivamente via query string (`?companyId=...`),
 *   sem adicionar headers customizados (`x-company-id`) que bloqueariam o preflight CORS nos túneis.
 */
export const OFFICIAL_BACKEND_COMPANY_ID = 'd7e1c479-32b4-40b8-b2d7-42fe4db1f8b5';
export const OFFICIAL_CLOUDFLARE_TUNNEL = 'https://dictionaries-ultram-yourself-providing.trycloudflare.com';

function getDedicatedMultitenantWhatsAppUrl(): string {
  const raw = String((import.meta as any).env?.VITE_MULTITENANT_WHATSAPP_URL || '').trim();
  return /^https?:\/\//i.test(raw) ? raw.replace(/\/+$/, '') : '';
}

export const MULTITENANT_CLOUDFLARE_TUNNEL = getDedicatedMultitenantWhatsAppUrl() || OFFICIAL_CLOUDFLARE_TUNNEL;

let activeBackendCompanyId: string | null = null;

/** Registra a empresa logada. Chamado pelo layout/módulos a cada render. */
export function setActiveBackendCompany(companyId: string | null | undefined): void {
  if (companyId) {
    activeBackendCompanyId = companyId;
  } else if (companyId === null) {
    activeBackendCompanyId = null;
  }
}

/** Resolve o companyId ativo (memória ou sessão persistida do AuthContext). */
export function getActiveBackendCompany(): string | null {
  if (activeBackendCompanyId) return activeBackendCompanyId;

  if (typeof window !== 'undefined') {
    try {
      const fromKey = localStorage.getItem('smk_auth_company_id');
      if (fromKey && fromKey.trim().length > 0) {
        return fromKey.trim();
      }
      const rawSession = localStorage.getItem('saas_auth_session_v2');
      if (rawSession) {
        const parsed = JSON.parse(rawSession);
        if (parsed?.company?.id) {
          return String(parsed.company.id);
        }
      }
    } catch {}
  }

  return OFFICIAL_BACKEND_COMPANY_ID;
}

/** Chave de localStorage isolada por empresa (evita vazamento entre contas no mesmo navegador). */
export function tenantCacheKey(baseKey: string): string {
  const cid = getActiveBackendCompany() || 'anon';
  return `${baseKey}__${cid}`;
}

export function getBackendUrl(companyId?: string | null): string {
  const targetCompanyId = companyId !== undefined && companyId !== null
    ? companyId
    : getActiveBackendCompany();

  if (typeof window !== 'undefined') {
    // 1. Permite customização manual isolada por tenant via localStorage
    const customTenant = localStorage.getItem(tenantCacheKey('SP_CUSTOM_BACKEND_URL'));
    if (customTenant && customTenant.trim().length > 0) {
      return customTenant.trim().replace(/\/+$/, '');
    }

    // 2. Conta oficial Smoking Pods preserva conexão com o túnel onde sua sessão Baileys está ativa
    if (targetCompanyId === OFFICIAL_BACKEND_COMPANY_ID) {
      return OFFICIAL_CLOUDFLARE_TUNNEL;
    }

    // 3. Demais lojas do SaaS: apenas quando houver VPS 24h dedicada configurada em VITE_MULTITENANT_WHATSAPP_URL
    const dedicatedVpsUrl = getDedicatedMultitenantWhatsAppUrl();
    if (dedicatedVpsUrl) {
      return dedicatedVpsUrl;
    }
  }

  // 4. Desenvolvimento local somente quando explicitamente configurado
  const envUrl = import.meta.env.VITE_BACKEND_URL;
  if (envUrl && typeof envUrl === 'string' && envUrl.trim().length > 0 && !envUrl.includes('localhost')) {
    return envUrl.trim().replace(/\/+$/, '');
  }

  return targetCompanyId === OFFICIAL_BACKEND_COMPANY_ID ? OFFICIAL_CLOUDFLARE_TUNNEL : '';
}

/**
 * Motor WhatsApp Baileys / QR Code:
 * - Sempre liberado para a loja oficial Smoking Pods (`OFFICIAL_BACKEND_COMPANY_ID`).
 * - Para tenants externos, só é habilitado quando houver uma VPS 24h dedicada configurada
 *   em `VITE_MULTITENANT_WHATSAPP_URL`, evitando conectar clientes em túnel local temporário.
 */
export function isLegacyBackendAllowed(companyId?: string | null): boolean {
  const id = (companyId !== undefined && companyId !== null ? companyId : getActiveBackendCompany() || '').trim();
  if (!id) return false;
  if (id === OFFICIAL_BACKEND_COMPANY_ID) return true;
  return Boolean(getDedicatedMultitenantWhatsAppUrl());
}

/**
 * Wrapper `fetch` Multitenant para o backend Node.js.
 * Injeta automaticamente `?companyId=...` na URL (sem headers customizados que quebram CORS)
 * para garantir que o servidor isole a sessão do WhatsApp (`baileys_auth_<companyId>`)
 * e os dados de marketing (`marketing_config_<companyId>.json`) de cada loja simultaneamente.
 */
export async function legacyFetch(path: string, init?: RequestInit): Promise<Response> {
  const cid = getActiveBackendCompany();
  if (!cid) {
    return Promise.reject(new Error('[Multitenant] Nenhuma empresa autenticada ativa para acessar o backend.'));
  }

  if (!isLegacyBackendAllowed(cid)) {
    return Promise.reject(new Error('[WhatsApp Engine] Motor Baileys indisponível para este tenant sem servidor dedicado.'));
  }

  const separator = path.includes('?') ? '&' : '?';
  const hasCompanyParam = /[?&]companyId=/.test(path);
  const scopedPath = hasCompanyParam
    ? path
    : `${path}${separator}companyId=${encodeURIComponent(cid)}`;

  const primaryUrl = getBackendUrl(cid);
  if (!primaryUrl) {
    return Promise.reject(new Error('[WhatsApp Engine] URL do servidor não configurada.'));
  }

  return await fetch(`${primaryUrl}${scopedPath}`, init);
}

// Remove caches legados NÃO isolados por empresa (podiam conter dados de outra conta ou URLs antigas de túnel)
if (typeof window !== 'undefined') {
  try {
    ['smoking_broadcast_lists_v1', 'smoking_marketing_campaigns_v1', 'SP_MARKETING_CONTACTS', 'SP_MARKETING_GROUPS', 'SP_CUSTOM_BACKEND_URL']
      .forEach((k) => localStorage.removeItem(k));
    Object.keys(localStorage).forEach((k) => {
      if (k.startsWith('SP_CUSTOM_BACKEND_URL')) {
        localStorage.removeItem(k);
      }
    });
  } catch {}
}
