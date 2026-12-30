-- ============================================================================
-- 014_plan_limits_and_billing_expiry.sql
-- TRAVAS POR PLANO (LIMITE 25 VARIAÇÕES NO GESTÃO) + CONTROLE DE VENCIMENTO
-- ============================================================================
-- 100% NÃO-DESTRUTIVO & IDEMPOTENTE:
--   - Sem DROP TABLE, sem TRUNCATE, sem DELETE, sem remoção de colunas.
--   - Preserva 100% a matriz Smoking Pods (d7e1c479-32b4-40b8-b2d7-42fe4db1f8b5)
--     e todas as contas existentes (plan_expires_at nasce NULL = sem bloqueio
--     retroativo, mantendo Império Demo e contas atuais funcionando normalmente).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. COLUNAS DE VENCIMENTO E STATUS DE COBRANÇA EM public.companies
-- ----------------------------------------------------------------------------
ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS plan_expires_at TIMESTAMPTZ DEFAULT NULL;

ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS billing_status TEXT DEFAULT 'active';

-- ----------------------------------------------------------------------------
-- 2. TRIGGER DE LIMITE DE 25 VARIAÇÕES NO CATÁLOGO PARA O PLANO 'gestao'
--    - Executa APENAS em BEFORE INSERT (nunca bloqueia UPDATE de estoque/venda)
--    - Isenta a Smoking Pods oficial e registros internos (brand LIKE '__%')
--    - Só aplica quando o plano da empresa for explicitamente 'gestao'
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_gestao_catalog_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan TEXT;
  v_current_count INTEGER;
BEGIN
  -- Ignora registros sem company_id, matriz oficial Smoking Pods ou registros internos (__STORE_CONFIG__, etc.)
  IF NEW.company_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.company_id::text = 'd7e1c479-32b4-40b8-b2d7-42fe4db1f8b5' THEN
    RETURN NEW;
  END IF;

  IF COALESCE(NEW.brand, '') LIKE '__%' THEN
    RETURN NEW;
  END IF;

  -- Resolve o plano atual da empresa
  SELECT LOWER(COALESCE(c.payment_gateway->>'plan', c.template_type, 'combo'))
    INTO v_plan
  FROM public.companies c
  WHERE c.id = NEW.company_id;

  IF v_plan = 'gestao' THEN
    SELECT COUNT(*)
      INTO v_current_count
    FROM public.smoking_products sp
    WHERE sp.company_id = NEW.company_id
      AND COALESCE(sp.brand, '') NOT LIKE '__%';

    IF v_current_count >= 25 THEN
      RAISE EXCEPTION 'LIMIT_GESTAO_25_EXCEEDED: O plano SMK Gestão permite até 25 variações/sabores ativos no catálogo. Faça upgrade para o SMK Pro para liberar catálogo ilimitado.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_gestao_catalog_limit ON public.smoking_products;

CREATE TRIGGER trg_enforce_gestao_catalog_limit
  BEFORE INSERT ON public.smoking_products
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_gestao_catalog_limit();

-- ----------------------------------------------------------------------------
-- 3. VIEW PÚBLICA public.public_store_config (COMPATÍVEL + RESPEITA D+3+)
--    - Mantém exatamente as 12 colunas e a mesma ordem da view atual
--    - Agora LIBERA lojas no plano 'gestao' (até 25 variações)
--    - Bloqueia apenas lojas com is_active = false ou vencidas há >= 3 dias (D+3+)
--    - Matriz Smoking Pods e contas com plan_expires_at IS NULL seguem livres
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.public_store_config AS
SELECT
  sc.id,
  sc.company_id,
  sc.store_name,
  sc.store_slug,
  sc.logo_url,
  sc.whatsapp_number,
  sc.instagram_url,
  sc.description,
  sc.base_fare,
  sc.included_km,
  sc.extra_km_fee,
  sc.origin_cep
FROM public.store_config sc
INNER JOIN public.companies c
  ON c.id = sc.company_id
WHERE
  c.id::text = 'd7e1c479-32b4-40b8-b2d7-42fe4db1f8b5'
  OR (
    COALESCE(c.is_active, true) = true
    AND (
      c.plan_expires_at IS NULL
      OR (c.plan_expires_at AT TIME ZONE 'America/Sao_Paulo')::date > ((NOW() AT TIME ZONE 'America/Sao_Paulo')::date - 3)
    )
  );

GRANT SELECT ON public.public_store_config TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. HIGIENE DE SEGURANÇA (SEM QUEBRA): REVOGAR anon EM smoking_company_tasks
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.smoking_company_tasks') IS NOT NULL THEN
    EXECUTE 'REVOKE ALL ON TABLE public.smoking_company_tasks FROM anon';
  END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. CONFERÊNCIA RÁPIDA (DEVE LISTAR Smoking Pods E Império Demo ATIVAS)
-- ----------------------------------------------------------------------------
SELECT
  psc.company_id,
  psc.store_name,
  psc.store_slug,
  c.is_active,
  c.plan_expires_at,
  c.billing_status
FROM public.public_store_config psc
JOIN public.companies c ON c.id = psc.company_id
ORDER BY psc.store_name;
