import React from 'react';
import { Lock, Sparkles, ExternalLink, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { usePermissions } from '../../hooks/usePermissions';
import { getUpgradeToProWhatsAppUrl, SMK_PLANS, formatPlanBRL } from '../../lib/plans';

interface PlanUpgradeGateProps {
  featureName: string;
  description: string;
  highlights?: string[];
  compact?: boolean;
}

export function PlanUpgradeGate({
  featureName,
  description,
  highlights = [],
  compact = false,
}: PlanUpgradeGateProps) {
  const { company } = useAuth();
  const upgradeUrl = getUpgradeToProWhatsAppUrl(company?.name, featureName);

  return (
    <div
      className={
        compact
          ? 'rounded-2xl border border-amber-500/30 bg-gradient-to-br from-amber-500/[0.06] via-[#111113] to-[#0b0b0c] p-6 sm:p-8 text-center space-y-4 max-w-2xl mx-auto my-6'
          : 'flex-1 min-h-full bg-[#050505] text-white flex items-center justify-center p-4 sm:p-8'
      }
    >
      <div
        className={
          compact
            ? 'space-y-4'
            : 'max-w-lg w-full rounded-3xl border border-amber-500/30 bg-gradient-to-br from-amber-500/[0.07] via-[#0e0e10] to-[#0a0a0c] p-7 sm:p-9 text-center space-y-5 shadow-2xl'
        }
      >
        <div className="size-14 mx-auto rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-300 shadow-[0_0_25px_rgba(245,158,11,0.12)]">
          <Lock className="size-6" />
        </div>

        <div className="space-y-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-extrabold uppercase tracking-wider">
            <Sparkles className="size-3" />
            Recurso exclusivo do SMK Pro
          </span>

          <h2 className="text-lg sm:text-xl font-extrabold text-white tracking-tight">
            {featureName}
          </h2>

          <p className="text-xs sm:text-sm text-white/60 leading-relaxed">
            {description}
          </p>
        </div>

        {highlights.length > 0 && (
          <div className="bg-black/40 border border-white/10 rounded-2xl p-4 text-left space-y-2 text-xs text-white/80">
            {highlights.map((item, idx) => (
              <div key={idx} className="flex items-start gap-2">
                <CheckCircle2 className="size-3.5 text-emerald-400 shrink-0 mt-0.5" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        )}

        <div className="space-y-2 pt-1">
          <a
            href={upgradeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl font-extrabold text-xs sm:text-sm bg-white hover:bg-white/90 text-black shadow-[0_0_25px_rgba(255,255,255,0.22)] transition-all active:scale-95 cursor-pointer"
          >
            <Sparkles className="size-4" />
            <span>Fazer Upgrade para o SMK Pro no WhatsApp</span>
            <ExternalLink className="size-3.5" />
          </a>
          <p className="text-[11px] text-white/45">
            SMK Pro: R$ {formatPlanBRL(SMK_PLANS.combo.priceCartao)}/mês no cartão ou R$ {formatPlanBRL(SMK_PLANS.combo.pricePix)}/mês no Pix · Sem fidelidade.
          </p>
        </div>
      </div>
    </div>
  );
}

export type ProFeatureKey = 'crm' | 'marketing' | 'socios';

const PRO_FEATURE_META: Record<ProFeatureKey, { title: string; description: string; highlights: string[] }> = {
  crm: {
    title: 'CRM Preditivo & Follow-up 21 Dias',
    description:
      'Desbloqueie o Ranking RFM de clientes, histórico completo de compras e alertas automáticos de recompra no ciclo de 21 dias.',
    highlights: [
      'Ranking de clientes VIP Champions e LTV por cliente',
      'Histórico detalhado de pedidos e sabores favoritos',
      'Follow-up automático de reposição a cada 21 dias',
    ],
  },
  marketing: {
    title: 'Marketing, Campanhas & Listas de Disparo',
    description:
      'Crie listas segmentadas, templates de oferta e campanhas de reativação para girar o estoque mais rápido.',
    highlights: [
      'Listas de transmissão segmentadas por perfil de compra',
      'Templates prontos para ofertas do dia, VIP e recompra',
      'Gestão centralizada de campanhas promocionais',
    ],
  },
  socios: {
    title: 'Divisão de Sócios, Cap Table & Pró-Labore',
    description:
      'Controle o percentual exato de cada sócio, aportes, retiradas e o lucro líquido disponível sem misturar com o caixa de reposição.',
    highlights: [
      'Cálculo automático de participação societária',
      'Registro de aportes, retiradas e pró-labore',
      'Separação segura entre caixa de reposição e lucro livre',
    ],
  },
};

export function ProFeatureRouteGuard({
  feature,
  children,
}: {
  feature: ProFeatureKey;
  children: React.ReactNode;
}) {
  const { canAccessCRM, canAccessMarketing, canAccessSocios } = usePermissions();

  const allowed =
    feature === 'crm'
      ? canAccessCRM
      : feature === 'marketing'
      ? canAccessMarketing
      : canAccessSocios;

  if (!allowed) {
    const meta = PRO_FEATURE_META[feature];
    return (
      <PlanUpgradeGate
        featureName={meta.title}
        description={meta.description}
        highlights={meta.highlights}
      />
    );
  }

  return <>{children}</>;
}
