import assert from "node:assert/strict";
import {
  WHOLESALE_DEFAULT_SHIPPING_FEE,
  buildWholesaleResellerProfiles,
  calculateWholesaleOrderTotals,
  computeSuggestedWholesaleTierPrices,
  computeWholesaleFinanceKPIs,
  getWholesaleDeadlineStatus,
  normalizeWholesaleOrderStatus,
  resolveOrderItemUnitPrice,
  type WholesaleCashflowEntry,
  type WholesaleClient,
  type WholesaleOrder,
} from "./wholesale.ts";

function runWholesaleValidationSuite() {
  console.log("🧪 Iniciando Bateria de Testes do Módulo Atacado (Leve & Desacoplado)...\n");

  // 1. Regras de Precificação Referencial (-R$10 em 10-29 / -R$15 em 30+) com trava mínima embutida (+R$5)
  const lumaPrices = computeSuggestedWholesaleTierPrices({ retailPrice: 87.9, supplierCost: 60 });
  assert.equal(lumaPrices.price10, 77.9);
  assert.equal(lumaPrices.price30, 72.9);

  // Caso real Elfbar Sweet King: varejo 89.90 / custo 70.00 -> -15 daria 74.90 (+4.90), trava eleva para 75.00 (+5.00)!
  const sweetKingProtected = computeSuggestedWholesaleTierPrices({ retailPrice: 89.9, supplierCost: 70 });
  assert.equal(sweetKingProtected.price10, 79.9);
  assert.equal(sweetKingProtected.price30, 75);
  console.log("✅ Cenário 1 passou: Regras referenciais (-R$10 / -R$15) e trava automática (+R$5/peça) validadas.");

  // 2. Faixa Automática de Pedido (10-29 vs 30+) + Cálculo de Lucro Líquido com Frete R$ 30 vs Retirada + Bloqueio Sub-Margem
  const tier15 = resolveOrderItemUnitPrice({ ref_price_10: 77.9, ref_price_30: 72.9 }, 15);
  assert.equal(tier15.tier, "10-29");
  assert.equal(tier15.unitPrice, 77.9);

  const tier30 = resolveOrderItemUnitPrice({ ref_price_10: 77.9, ref_price_30: 72.9 }, 30);
  assert.equal(tier30.tier, "30+");
  assert.equal(tier30.unitPrice, 72.9);

  const totalsSafe = calculateWholesaleOrderTotals({
    items: [
      {
        model_key: "dinner lady__luma 20k",
        model_name: "DINNER LADY LUMA 20K",
        supplier_name: "Lotus Pod",
        qty: 30,
        unit_cost: 60,
        unit_price: 72.9,
        applied_tier: "30+",
      },
    ],
    shippingCharged: WHOLESALE_DEFAULT_SHIPPING_FEE,
    pickupRealCost: 10,
  });
  assert.equal(totalsSafe.totalQty, 30);
  assert.equal(totalsSafe.subtotalRevenue, 2187);
  assert.equal(totalsSafe.supplierCostTotal, 1800);
  assert.equal(totalsSafe.netProfit, 407);
  assert.equal(totalsSafe.hasUnderMarginItem, false);

  const totalsBlocked = calculateWholesaleOrderTotals({
    items: [
      {
        model_key: "elfbar__sweet king",
        model_name: "ELFBAR SWEET KING",
        supplier_name: "Lotus Pod",
        qty: 30,
        unit_cost: 70,
        unit_price: 74.9,
        applied_tier: "30+",
      },
    ],
    shippingCharged: 30,
    pickupRealCost: 0,
  });
  assert.equal(totalsBlocked.hasUnderMarginItem, true, "Pedido com item abaixo de +R$ 5,00/un deve ser bloqueado");
  console.log("✅ Cenário 2 passou: Auto-faixa 10+/30+, lucro líquido com frete vs retirada e trava no pedido validados.");

  // 3. Contagem Regressiva pelo Prazo Máximo de Entrega + Normalização de Status 2-Estágios
  const refNow = new Date("2026-12-07T14:00:00-03:00");
  assert.equal(getWholesaleDeadlineStatus("2026-12-12T12:00:00-03:00", "em_andamento", refNow).label, "Faltam 5 dias");
  assert.equal(getWholesaleDeadlineStatus("2026-12-08T12:00:00-03:00", "em_andamento", refNow).label, "Falta 1 dia");
  assert.equal(getWholesaleDeadlineStatus("2026-12-07T12:00:00-03:00", "em_andamento", refNow).label, "Vence hoje");
  assert.equal(getWholesaleDeadlineStatus("2026-12-05T12:00:00-03:00", "em_andamento", refNow).label, "Atrasado 2 dias");
  assert.equal(getWholesaleDeadlineStatus("2026-12-05T12:00:00-03:00", "concluido", refNow).severity, "delivered");
  assert.equal(normalizeWholesaleOrderStatus("pix_confirmado"), "em_andamento");
  assert.equal(normalizeWholesaleOrderStatus("entregue"), "concluido");
  console.log("✅ Cenário 3 passou: Contagem regressiva pelo prazo máximo de entrega e Kanban 2-estágios validados.");

  // 4. Financeiro & Caixa Real Exclusivo + Eficiência Comercial B2B
  const ordersMock: WholesaleOrder[] = [
    {
      id: "ord-1",
      company_id: "comp-1",
      client_id: "cli-1",
      client_name: "João Adega",
      client_whatsapp: "5511999990001",
      client_address: "Rua Marechal Deodoro, 450 - Centro, SBC",
      client_business_city: "Adega Central - SBC",
      items: [
        {
          model_key: "dinner lady__luma 20k",
          model_name: "DINNER LADY LUMA 20K",
          supplier_name: "Lotus Pod",
          qty: 20,
          unit_cost: 60,
          unit_price: 77.9,
          applied_tier: "10-29",
        },
      ],
      total_qty: 20,
      assorted_flavors: true,
      pix_confirmed: true,
      pix_confirmed_at: "2026-12-01T12:00:00-03:00",
      delivery_deadline_at: "2026-12-06T12:00:00-03:00",
      status: "concluido",
      subtotal_revenue: 1558,
      shipping_charged: 30,
      supplier_cost_total: 1200,
      pickup_real_cost: 0,
      net_profit: 388,
      notes: "",
      delivered_at: "2026-12-03T15:00:00-03:00",
      created_at: "2026-12-01T12:00:00-03:00",
      updated_at: "2026-12-03T15:00:00-03:00",
    },
    {
      id: "ord-2",
      company_id: "comp-1",
      client_id: "cli-1",
      client_name: "João Adega",
      client_whatsapp: "5511999990001",
      client_address: "Rua Marechal Deodoro, 450 - Centro, SBC",
      client_business_city: "Adega Central - SBC",
      items: [
        {
          model_key: "dojo__40k",
          model_name: "DOJO 40K",
          supplier_name: "Lotus Pod",
          qty: 10,
          unit_cost: 50,
          unit_price: 61.99,
          applied_tier: "10-29",
        },
      ],
      total_qty: 10,
      assorted_flavors: true,
      pix_confirmed: true,
      pix_confirmed_at: "2026-12-02T12:00:00-03:00",
      delivery_deadline_at: "2026-12-07T12:00:00-03:00",
      status: "em_andamento",
      subtotal_revenue: 619.9,
      shipping_charged: 30,
      supplier_cost_total: 500,
      pickup_real_cost: 0,
      net_profit: 149.9,
      notes: "",
      created_at: "2026-12-02T12:00:00-03:00",
      updated_at: "2026-12-02T12:00:00-03:00",
    },
  ];

  const cashflowMock: WholesaleCashflowEntry[] = [
    {
      id: "cf-1",
      company_id: "comp-1",
      entry_type: "retirada_lucro",
      category: "retirada_lucro",
      description: "Retirada de lucro parcial",
      amount: 100,
      entry_date: "2026-12-02",
      created_at: "2026-12-02T13:00:00-03:00",
    },
  ];

  const kpis = computeWholesaleFinanceKPIs(ordersMock, cashflowMock);
  assert.equal(kpis.totalPiecesSold, 30);
  assert.equal(kpis.revenuePixTotal, 2237.9);
  assert.equal(kpis.netProfitTotal, 537.9);
  assert.equal(kpis.cashReservedForSupplierPurchases, 500);
  assert.equal(kpis.realWholesaleCashBalance, 937.9);
  assert.equal(kpis.freeWholesaleCashBalance, 437.9);
  assert.equal(kpis.marginPct, 24.04);
  assert.equal(kpis.avgProfitPerOrder, 268.95);
  assert.equal(kpis.deliveryCompletionPct, 50);
  console.log("✅ Cenário 4 passou: Financeiro isolado, caixa real e eficiência comercial B2B validados.");

  // 5. CRM B2B / Carteira de Revendedores
  const clientsMock: WholesaleClient[] = [
    {
      id: "cli-1",
      company_id: "comp-1",
      name: "João Adega",
      whatsapp: "5511999990001",
      business_city: "Adega Central - SBC",
      notes: "",
      created_at: "",
      updated_at: "",
    },
  ];
  const resellers = buildWholesaleResellerProfiles(clientsMock, ordersMock, "Smoking Pods");
  assert.equal(resellers.length, 1);
  assert.equal(resellers[0].totalPieces, 30);
  assert.equal(resellers[0].totalSpent, 2237.9);
  assert.ok(resellers[0].whatsappBatchUrl.startsWith("https://wa.me/5511999990001?text="));
  console.log("✅ Cenário 5 passou: Carteira de Revendedores (CRM B2B) e link de lote no WhatsApp validados.");

  console.log("\n🎉 TODOS OS 5 CENÁRIOS DO MÓDULO ATACADO DESACOPLADO PASSARAM 100%!");
}

runWholesaleValidationSuite();
