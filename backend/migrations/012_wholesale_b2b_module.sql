-- ============================================================================
-- MÓDULO ATACADO (B2B / REVENDA) — EXCLUSIVO SMOKING PODS
-- 100% ISOLADO DO VAREJO (não altera smoking_orders, estoque nem caixa varejo)
-- Tabelas leves:
--   1. public.wholesale_clients
--   2. public.wholesale_orders
--   3. public.wholesale_cashflow_entries
-- ============================================================================

-- 1. CARTEIRA DE REVENDEDORES (CRM B2B)
CREATE TABLE IF NOT EXISTS public.wholesale_clients (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    whatsapp TEXT NOT NULL,
    business_city TEXT DEFAULT '',
    notes TEXT DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wholesale_clients_company ON public.wholesale_clients(company_id);
CREATE INDEX IF NOT EXISTS idx_wholesale_clients_whatsapp ON public.wholesale_clients(company_id, whatsapp);

-- 2. PEDIDOS / ENCOMENDAS DE ATACADO (PIPELINE B2B)
CREATE TABLE IF NOT EXISTS public.wholesale_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    client_id UUID REFERENCES public.wholesale_clients(id) ON DELETE SET NULL,
    client_name TEXT NOT NULL,
    client_whatsapp TEXT NOT NULL,
    client_address TEXT DEFAULT '',
    client_business_city TEXT DEFAULT '',
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    total_qty INTEGER NOT NULL DEFAULT 0 CHECK (total_qty >= 0),
    assorted_flavors BOOLEAN NOT NULL DEFAULT TRUE,
    pix_confirmed BOOLEAN NOT NULL DEFAULT TRUE,
    pix_confirmed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    delivery_deadline_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '5 days'),
    status TEXT NOT NULL DEFAULT 'em_andamento'
        CHECK (status IN (
            'em_andamento',
            'concluido',
            'cancelado'
        )),
    subtotal_revenue NUMERIC(12, 2) NOT NULL DEFAULT 0,
    shipping_charged NUMERIC(10, 2) NOT NULL DEFAULT 30.00,
    supplier_cost_total NUMERIC(12, 2) NOT NULL DEFAULT 0,
    pickup_real_cost NUMERIC(10, 2) NOT NULL DEFAULT 0,
    net_profit NUMERIC(12, 2) NOT NULL DEFAULT 0,
    notes TEXT DEFAULT '',
    delivered_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wholesale_orders_company ON public.wholesale_orders(company_id);
CREATE INDEX IF NOT EXISTS idx_wholesale_orders_status ON public.wholesale_orders(company_id, status);
CREATE INDEX IF NOT EXISTS idx_wholesale_orders_client ON public.wholesale_orders(client_id);

-- 3. CAIXA & FINANCEIRO EXCLUSIVO DE ATACADO (100% ISOLADO DO VAREJO)
CREATE TABLE IF NOT EXISTS public.wholesale_cashflow_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_id UUID NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
    order_id UUID REFERENCES public.wholesale_orders(id) ON DELETE SET NULL,
    entry_type TEXT NOT NULL
        CHECK (entry_type IN ('entrada', 'saida', 'reinvestimento', 'retirada_lucro')),
    category TEXT NOT NULL DEFAULT 'manual',
    description TEXT NOT NULL,
    amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
    entry_date DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_wholesale_cashflow_company ON public.wholesale_cashflow_entries(company_id);
CREATE INDEX IF NOT EXISTS idx_wholesale_cashflow_date ON public.wholesale_cashflow_entries(company_id, entry_date DESC);

-- 4. SEGURANÇA E ROW LEVEL SECURITY (RLS MULTI-TENANT ESTRITO)
DO $$
DECLARE
    tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'wholesale_clients',
        'wholesale_orders',
        'wholesale_cashflow_entries'
    ]
    LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
        EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon, public;', tbl);
        EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated;', tbl);
        EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role;', tbl);

        EXECUTE format('DROP POLICY IF EXISTS "Tenant isolation select %s" ON public.%I;', tbl, tbl);
        EXECUTE format(
            'CREATE POLICY "Tenant isolation select %s" ON public.%I FOR SELECT TO authenticated USING (
                EXISTS (
                    SELECT 1 FROM public.company_users cu
                    WHERE cu.company_id = %I.company_id AND cu.user_id = auth.uid()
                )
            );',
            tbl, tbl, tbl
        );

        EXECUTE format('DROP POLICY IF EXISTS "Tenant isolation insert %s" ON public.%I;', tbl, tbl);
        EXECUTE format(
            'CREATE POLICY "Tenant isolation insert %s" ON public.%I FOR INSERT TO authenticated WITH CHECK (
                EXISTS (
                    SELECT 1 FROM public.company_users cu
                    WHERE cu.company_id = %I.company_id AND cu.user_id = auth.uid()
                )
            );',
            tbl, tbl, tbl
        );

        EXECUTE format('DROP POLICY IF EXISTS "Tenant isolation update %s" ON public.%I;', tbl, tbl);
        EXECUTE format(
            'CREATE POLICY "Tenant isolation update %s" ON public.%I FOR UPDATE TO authenticated USING (
                EXISTS (
                    SELECT 1 FROM public.company_users cu
                    WHERE cu.company_id = %I.company_id AND cu.user_id = auth.uid()
                )
            ) WITH CHECK (
                EXISTS (
                    SELECT 1 FROM public.company_users cu
                    WHERE cu.company_id = %I.company_id AND cu.user_id = auth.uid()
                )
            );',
            tbl, tbl, tbl, tbl
        );

        EXECUTE format('DROP POLICY IF EXISTS "Tenant isolation delete %s" ON public.%I;', tbl, tbl);
        EXECUTE format(
            'CREATE POLICY "Tenant isolation delete %s" ON public.%I FOR DELETE TO authenticated USING (
                EXISTS (
                    SELECT 1 FROM public.company_users cu
                    WHERE cu.company_id = %I.company_id AND cu.user_id = auth.uid()
                )
            );',
            tbl, tbl, tbl
        );
    END LOOP;
END $$;
