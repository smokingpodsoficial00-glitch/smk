-- ============================================================================
-- 013_activation_invites.sql
-- Convites de ativação de uso único com token criptográfico e expiração
-- ============================================================================
-- Execução: Console Supabase -> SQL Editor -> Nova Query -> Run
-- ============================================================================

-- 1. Tabela de convites únicos de ativação
CREATE TABLE IF NOT EXISTS public.activation_invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token TEXT NOT NULL UNIQUE,
  plan TEXT NOT NULL DEFAULT 'combo' CHECK (plan IN ('gestao', 'combo', 'fundador')),
  store_name TEXT,
  manager_name TEXT,
  phone TEXT,
  email TEXT,
  created_by_email TEXT,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '72 hours'),
  used_at TIMESTAMPTZ,
  used_company_id UUID REFERENCES public.companies(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_activation_invites_token
  ON public.activation_invites (token);

CREATE INDEX IF NOT EXISTS idx_activation_invites_created_at
  ON public.activation_invites (created_at DESC);

-- 2. Função auxiliar de verificação Master Admin (anti-recursão)
CREATE OR REPLACE FUNCTION public.is_smk_master_admin()
RETURNS BOOLEAN AS $$
  SELECT COALESCE(
    lower(auth.jwt() ->> 'email') = 'smokingpodsoficial00@gmail.com',
    false
  ) OR EXISTS (
    SELECT 1 FROM public.company_users cu
    WHERE cu.auth_user_id = auth.uid()::text
      AND cu.is_active = true
      AND (
        cu.is_super_admin = true
        OR cu.company_id = 'd7e1c479-32b4-40b8-b2d7-42fe4db1f8b5'::uuid
      )
  );
$$ LANGUAGE sql SECURITY DEFINER STABLE SET search_path = public;

-- 3. RLS estrita (anon e tenants comuns nunca listam ou leem a tabela diretamente)
ALTER TABLE public.activation_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activation_invites FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.activation_invites FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.activation_invites TO authenticated, service_role;

DROP POLICY IF EXISTS "Master admin manages activation invites" ON public.activation_invites;
CREATE POLICY "Master admin manages activation invites" ON public.activation_invites
  FOR ALL TO authenticated
  USING (public.is_smk_master_admin())
  WITH CHECK (public.is_smk_master_admin());

-- 4. RPC pública segura para validar 1 token específico (sem expor outros convites)
CREATE OR REPLACE FUNCTION public.validate_activation_invite(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_invite public.activation_invites%ROWTYPE;
  v_clean TEXT := btrim(COALESCE(p_token, ''));
BEGIN
  IF v_clean = '' THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'missing');
  END IF;

  SELECT *
    INTO v_invite
    FROM public.activation_invites
   WHERE token = v_clean
   LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'not_found');
  END IF;

  IF v_invite.used_at IS NOT NULL THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'used');
  END IF;

  IF v_invite.expires_at <= now() THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'expired');
  END IF;

  RETURN jsonb_build_object(
    'valid', true,
    'reason', 'ok',
    'plan', v_invite.plan,
    'store_name', COALESCE(v_invite.store_name, ''),
    'manager_name', COALESCE(v_invite.manager_name, ''),
    'phone', COALESCE(v_invite.phone, ''),
    'email', COALESCE(v_invite.email, ''),
    'expires_at', v_invite.expires_at
  );
END;
$$;

-- 5. RPC atômica para queimar o token após criação da conta
CREATE OR REPLACE FUNCTION public.consume_activation_invite(
  p_token TEXT,
  p_company_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean TEXT := btrim(COALESCE(p_token, ''));
  v_updated public.activation_invites%ROWTYPE;
BEGIN
  IF v_clean = '' THEN
    RETURN jsonb_build_object('consumed', false, 'reason', 'missing');
  END IF;

  UPDATE public.activation_invites
     SET used_at = now(),
         used_company_id = COALESCE(p_company_id, used_company_id)
   WHERE token = v_clean
     AND used_at IS NULL
     AND expires_at > now()
  RETURNING * INTO v_updated;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('consumed', false, 'reason', 'invalid_or_used');
  END IF;

  RETURN jsonb_build_object(
    'consumed', true,
    'reason', 'ok',
    'plan', v_updated.plan
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.validate_activation_invite(TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.consume_activation_invite(TEXT, UUID) TO anon, authenticated, service_role;
