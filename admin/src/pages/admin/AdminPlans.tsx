import React from 'react';
import { CreditCard, Check, Sparkles, Clock } from 'lucide-react';
import { SMK_PLANS, formatPlanBRL } from '../../lib/plans';

export function AdminPlans() {
  const plans = [
    {
      id: 'gestao',
      name: SMK_PLANS.gestao.name,
      price: `R$ ${formatPlanBRL(SMK_PLANS.gestao.priceCartao)}`,
      period: '/mês cartão',
      subtitle: `ou R$ ${formatPlanBRL(SMK_PLANS.gestao.pricePix)}/mês no Pix · Catálogo na Bio até 25 variações`,
      features: SMK_PLANS.gestao.features,
      popular: false,
      comingSoon: false,
    },
    {
      id: 'combo',
      name: SMK_PLANS.combo.name,
      price: `R$ ${formatPlanBRL(SMK_PLANS.combo.priceCartao)}`,
      period: '/mês cartão',
      subtitle: `ou R$ ${formatPlanBRL(SMK_PLANS.combo.pricePix)}/mês no Pix · Fundador: R$ 137 / R$ 147 (12 meses)`,
      features: SMK_PLANS.combo.features,
      popular: true,
      comingSoon: false,
    },
    {
      id: 'atacado',
      name: 'SMK Atacado',
      price: 'Em Breve',
      period: '',
      subtitle: 'Módulo B2B / Revenda sob encomenda para distribuidores',
      features: [
        'Tudo incluso no plano SMK Pro',
        'Caixa exclusivo de atacado separado do varejo',
        'Pipeline de encomendas B2B com prazo de entrega',
        'Gerador rápido de tabela de atacado para WhatsApp',
        'CRM dedicado de revendedores e histórico de lotes',
      ],
      popular: false,
      comingSoon: true,
    },
  ];

  return (
    <div className="space-y-6 font-sans">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <CreditCard className="size-6 text-emerald-400" />
            <span>Planos Oficiais SMK System</span>
          </h1>
          <p className="text-xs text-white/50 mt-1">
            Política comercial oficial — sem fidelidade, garantia de 7 dias e condição fundador (12 meses travados) no checkout dedicado.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4">
        {plans.map((p) => (
          <div
            key={p.id}
            className={`bg-[#0b0b0c] border p-6 rounded-3xl flex flex-col justify-between relative transition-all ${
              p.popular
                ? 'border-emerald-500/60 shadow-[0_0_30px_rgba(16,185,129,0.12)]'
                : p.comingSoon
                ? 'border-amber-500/25 opacity-90'
                : 'border-white/10 hover:border-white/25'
            }`}
          >
            {p.popular && (
              <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-white text-black text-[10px] font-extrabold uppercase px-3 py-1 rounded-full flex items-center gap-1 shadow-md whitespace-nowrap">
                <Sparkles className="size-3" /> Carro-Chefe • Recomendado
              </div>
            )}

            {p.comingSoon && (
              <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] font-extrabold uppercase px-3 py-1 rounded-full flex items-center gap-1 whitespace-nowrap">
                <Clock className="size-3" /> Em Breve
              </div>
            )}

            <div>
              <h3 className="font-bold text-lg text-white">{p.name}</h3>
              <div className="flex items-baseline gap-1.5 mt-4">
                <span className="text-3xl font-extrabold text-white font-mono">{p.price}</span>
                {p.period && <span className="text-xs text-white/45">{p.period}</span>}
              </div>
              <p className="text-[11px] text-white/50 mt-1.5 leading-relaxed">{p.subtitle}</p>

              <ul className="space-y-2.5 my-6 pt-4 border-t border-white/10">
                {p.features.map((f, i) => (
                  <li key={i} className="flex items-start gap-2 text-xs text-white/75">
                    <Check className="size-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="w-full py-2.5 px-3 rounded-xl text-center text-[11px] font-bold border border-white/10 bg-white/[0.03] text-white/60">
              {p.comingSoon ? 'Disponível na próxima fase do SaaS' : 'Ativo no Checkout & Painel Master'}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
