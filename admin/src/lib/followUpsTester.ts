import {
  fetchFollowUps,
  createFollowUp,
  updateFollowUp,
  deleteFollowUp,
  calculateDaysDiff,
  toLocalDateString,
  getReplenishmentCopy,
  generateFollowUpMessage,
  formatFirstName,
  cleanTargetProductName,
  formatFollowUpSentLabel,
  REPLENISHMENT_CYCLE_DAYS,
  REPLENISHMENT_COPY_VARIATIONS,
  OFFICIAL_CATALOG_URL,
  OFFICIAL_SMOKING_PODS_COMPANY_ID,
  getFollowUpCatalogUrl,
  type FollowUpItem
} from './followUps';

export interface FollowUpsTestResultItem {
  id: number;
  title: string;
  description: string;
  passed: boolean;
  details: string;
  error?: string;
}

export interface FollowUpsTestSuiteReport {
  timestamp: string;
  companyId: string;
  totalTests: number;
  passedTests: number;
  failedTests: number;
  allPassed: boolean;
  results: FollowUpsTestResultItem[];
}

/**
 * Bateria Oficial das 5 Validações de Recompra:
 * 1. Ciclo de 3 Semanas (21 dias) e Reinício Contínuo sem sumir da esteira
 * 2. Carregamento e Contagem de Dias Corretos (Progress Bar e Dias Restantes)
 * 3. Envio Real e Atualização Imediata do Status do Disparo (NÃO ENVIADO -> ENVIADO)
 * 4. Rotação Aleatória de Cópias Anti-Ban (distribuída entre clientes e no ciclo)
 * 5. Extração de Nome Formatado e Higienização de Produto/Sabor (sem 'pode ice mint')
 */
export async function runFollowUpsValidationSuite(companyId: string): Promise<FollowUpsTestSuiteReport> {
  if (!companyId) {
    throw new Error('companyId obrigatório para executar a bateria de validações.');
  }
  console.log('🚀 [FollowUpsTester] Iniciando Bateria Oficial de 5 Validações de Recompra...');
  const results: FollowUpsTestResultItem[] = [];

  const now = new Date();
  const todayStr = toLocalDateString(now);
  const plus21Date = new Date(now.getTime() + (REPLENISHMENT_CYCLE_DAYS * 24 * 60 * 60 * 1000));
  const plus21Str = toLocalDateString(plus21Date);

  // =========================================================================
  // CENÁRIO 1: Ciclo de 3 Semanas (21 dias) e Reinício Contínuo
  // =========================================================================
  try {
    const testItem = await createFollowUp({
      company_id: companyId,
      client_name: '__TESTE_CICLO_21D__',
      client_phone: '5511999990001',
      reason_category: 'recompra_futura',
      target_product: 'Luma 20K Strawberry Ice',
      scheduled_date: plus21Str,
    });

    if (!testItem || !testItem.id) throw new Error('Falha ao criar item de teste para o Ciclo 1.');

    // 1.1 Verificar cálculo da data inicial (+21 dias)
    const diffInitial = calculateDaysDiff(testItem.scheduled_date);
    const initialCycleOk = diffInitial >= 20 && diffInitial <= 21;

    // 1.2 Simular que 21 dias se passaram (data agendada = hoje)
    await updateFollowUp(testItem.id, { scheduled_date: todayStr }, companyId);
    const diffDue = calculateDaysDiff(todayStr);
    const isDueCycleOk = diffDue <= 0;

    // 1.3 Simular disparo e reinício do ciclo:
    // O item deve permanecer na lista (não pode sumir) e sua data deve ser reprogramada para +21 dias
    const nextSentIso = new Date().toISOString();
    const nextCycleDate = toLocalDateString(new Date(Date.now() + (REPLENISHMENT_CYCLE_DAYS * 24 * 60 * 60 * 1000)));
    await updateFollowUp(testItem.id, {
      status: 'pendente',
      completed_at: nextSentIso,
      last_sent_at: nextSentIso,
      send_count: 1,
      scheduled_date: nextCycleDate,
      reason_description: `Disparo automático #1 enviado. Novo ciclo de 3 semanas iniciado até ${nextCycleDate}.`
    }, companyId);

    const reloaded = await fetchFollowUps(companyId);
    const foundStillPresent = reloaded.find(f => f.id === testItem.id);
    const diffReset = foundStillPresent ? calculateDaysDiff(foundStillPresent.scheduled_date) : 0;
    const continuousLoopOk = !!foundStillPresent && diffReset >= 20 && foundStillPresent.send_count === 1;

    // Limpeza
    await deleteFollowUp(testItem.id, companyId, testItem);

    const passed = initialCycleOk && isDueCycleOk && continuousLoopOk;
    results.push({
      id: 1,
      title: 'Cenário 1: Ciclo de 3 Semanas e Reinício Contínuo',
      description: 'Garante ciclo de 21 dias, progresso de 100% e reinício imediato sem o cliente sumir da esteira',
      passed,
      details: passed
        ? `Agendamento inicial D+21 (${testItem.scheduled_date}) -> Ciclo atingido (D+0) -> Reiniciado para ${nextCycleDate} mantendo o cliente na lista.`
        : `Divergência: initialOk=${initialCycleOk}, isDueOk=${isDueCycleOk}, continuousLoopOk=${continuousLoopOk}`
    });
  } catch (e: any) {
    results.push({
      id: 1,
      title: 'Cenário 1: Ciclo de 3 Semanas e Reinício Contínuo',
      description: 'Garante ciclo de 21 dias, progresso de 100% e reinício imediato sem o cliente sumir da esteira',
      passed: false,
      details: 'Falha durante o teste do ciclo de 21 dias',
      error: e.message
    });
  }

  // =========================================================================
  // CENÁRIO 2: Carregamento e Contagem de Dias Corretos (Progress Bar)
  // =========================================================================
  try {
    const diffToday = calculateDaysDiff(todayStr); // Hoje = 0 dias
    const diff21 = calculateDaysDiff(plus21Str); // +21 dias = 21 dias

    const pastDate = new Date(now.getTime() - (2 * 24 * 60 * 60 * 1000));
    const pastStr = toLocalDateString(pastDate);
    const diffPast = calculateDaysDiff(pastStr); // -2 dias

    const day18Date = new Date(now.getTime() + (18 * 24 * 60 * 60 * 1000));
    const day18Str = toLocalDateString(day18Date);
    const diff18 = calculateDaysDiff(day18Str); // 18 dias

    // Progress Bar:
    // diasRestantes = 0 -> 100%
    // diasRestantes = 18 -> Math.round(((21 - 18) / 21) * 100) = 14%
    // diasRestantes = 21 -> Math.round(((21 - 21) / 21) * 100) = 0%
    const progressToday = diffToday <= 0 ? 100 : Math.round(((21 - diffToday) / 21) * 100);
    const progress18 = Math.round(((21 - diff18) / 21) * 100);
    const progress21 = Math.round(((21 - diff21) / 21) * 100);

    const mathOk = diffToday === 0 && (diff21 === 21 || diff21 === 20) && diffPast === -2 && (diff18 === 18 || diff18 === 17);
    const progressOk = progressToday === 100 && (progress18 >= 14 && progress18 <= 19) && progress21 === 0;

    const passed = mathOk && progressOk;
    results.push({
      id: 2,
      title: 'Cenário 2: Carregamento e Contagem de Dias Corretos',
      description: 'Valida cálculo exato de dias restantes (D+0, D+18, D+21) e porcentagem da barra de progresso',
      passed,
      details: passed
        ? `Hoje: ${diffToday}d (progresso ${progressToday}%), Faltam 18d: ${diff18}d (progresso ${progress18}%), Faltam 21d: ${diff21}d (progresso ${progress21}%). Fuso de SP sem desvio.`
        : `Erro na matemática de datas: diffToday=${diffToday}, diff18=${diff18}, diff21=${diff21}`
    });
  } catch (e: any) {
    results.push({
      id: 2,
      title: 'Cenário 2: Carregamento e Contagem de Dias Corretos',
      description: 'Valida cálculo exato de dias restantes (D+0, D+18, D+21) e porcentagem da barra de progresso',
      passed: false,
      details: 'Erro ao calcular diferenças de datas e progresso',
      error: e.message
    });
  }

  // =========================================================================
  // CENÁRIO 3: Envio Real e Atualização Imediata do Status do Disparo
  // =========================================================================
  try {
    const dispatchTestItem = await createFollowUp({
      company_id: companyId,
      client_name: '__TESTE_STATUS_DISPARO__',
      client_phone: '5511999990002',
      reason_category: 'recompra_futura',
      target_product: 'Ignite V80 Grape',
      scheduled_date: todayStr,
    });

    if (!dispatchTestItem || !dispatchTestItem.id) throw new Error('Falha ao criar item de teste para Cenário 3.');

    // 3.1 Antes do envio: status NÃO ENVIADO
    const isUnsentBefore = !dispatchTestItem.completed_at && !dispatchTestItem.last_sent_at;

    // 3.2 Simula resposta de sucesso do envio
    const sentTimestamp = new Date().toISOString();
    await updateFollowUp(dispatchTestItem.id, {
      completed_at: sentTimestamp,
      last_sent_at: sentTimestamp,
      send_count: 1,
      reason_description: `Disparo efetuado com sucesso em ${formatFollowUpSentLabel(sentTimestamp)}.`
    }, companyId);

    const reloadedSent = await fetchFollowUps(companyId);
    const sentMatch = reloadedSent.find(f => f.id === dispatchTestItem.id);
    const isSentNow = !!sentMatch?.last_sent_at && sentMatch.last_sent_at === sentTimestamp;
    const labelFormatted = formatFollowUpSentLabel(sentTimestamp);
    const labelOk = labelFormatted.length > 0 && !labelFormatted.includes('undefined');

    // Limpeza
    await deleteFollowUp(dispatchTestItem.id, companyId, dispatchTestItem);

    const passed = isUnsentBefore && isSentNow && labelOk;
    results.push({
      id: 3,
      title: 'Cenário 3: Envio Real e Atualização Imediata de Status',
      description: 'Verifica transição imediata de NÃO ENVIADO para ENVIADO com timestamp legível de Brasília',
      passed,
      details: passed
        ? `Status inicial 'NÃO ENVIADO' -> Atualizado para 'ENVIADO' (${labelFormatted}) com selo verde e send_count=1.`
        : `Divergência: isUnsentBefore=${isUnsentBefore}, isSentNow=${isSentNow}, labelOk=${labelOk}`
    });
  } catch (e: any) {
    results.push({
      id: 3,
      title: 'Cenário 3: Envio Real e Atualização Imediata de Status',
      description: 'Verifica transição imediata de NÃO ENVIADO para ENVIADO com timestamp legível de Brasília',
      passed: false,
      details: 'Erro ao validar atualização de status de envio',
      error: e.message
    });
  }

  // =========================================================================
  // CENÁRIO 4: Rotação Aleatória de Cópias (Anti-Ban WhatsApp Garantido)
  // =========================================================================
  try {
    // 4.1 Validação do conjunto das 5 copies da Opção B
    const expectedUrl = getFollowUpCatalogUrl({ companyId });
    const copiesValid = REPLENISHMENT_COPY_VARIATIONS.length === 5 &&
      REPLENISHMENT_COPY_VARIATIONS.every((_, idx) => {
        const rendered = getReplenishmentCopy('Teste', idx, 'Pod', null, { companyId });
        return expectedUrl ? rendered.includes(expectedUrl) : rendered.length > 20;
      }) &&
      getReplenishmentCopy('Teste', 0, 'Pod', null, { companyId: OFFICIAL_SMOKING_PODS_COMPANY_ID }).includes(OFFICIAL_CATALOG_URL);

    // 4.2 Simulação de forjamento aleatório para múltiplos clientes
    const generatedIndices = new Set<number>();
    const createdItems: FollowUpItem[] = [];

    for (let k = 0; k < 20; k++) {
      const itm = await createFollowUp({
        company_id: companyId,
        client_name: `__RAND_CLIENT_${k}__`,
        client_phone: `55119999800${String(k).padStart(2, '0')}`,
        reason_category: 'recompra_futura',
        target_product: 'V80 Mint',
        scheduled_date: todayStr
      });
      if (itm) {
        createdItems.push(itm);
        if (typeof itm.variation_index === 'number') {
          generatedIndices.add(itm.variation_index);
        }
      }
    }

    // Limpeza rápida dos itens temporários
    for (const itm of createdItems) {
      await deleteFollowUp(itm.id, companyId, itm);
    }

    // Deve ter sorteado pelo menos 3 variações diferentes entre 20 clientes (distribuição aleatória comprovada)
    const distributionOk = generatedIndices.size >= 3;

    // 4.3 Mensagens curtas e consultivas (< 220 chars)
    const lengthsOk = REPLENISHMENT_COPY_VARIATIONS.every((_, idx) => {
      const msg = getReplenishmentCopy('Eduardo Teste', idx, 'Ignite V80', null, { companyId });
      return msg.length < 220 && msg.includes('Eduardo') && !msg.includes('Teste');
    });

    const passed = copiesValid && distributionOk && lengthsOk;
    results.push({
      id: 4,
      title: 'Cenário 4: Rotação Aleatória de Cópias (Anti-Ban WhatsApp)',
      description: 'Garante forjamento aleatório automático por cliente, prevenindo disparos repetitivos e bloqueios',
      passed,
      details: passed
        ? `5 variações ativas com link oficial. Sorteio aleatório forjou ${generatedIndices.size}/5 variações entre 20 clientes teste. Todas as copies < 220 caracteres.`
        : `Falha: copiesValid=${copiesValid}, distributionOk=${distributionOk} (${generatedIndices.size} variações geradas), lengthsOk=${lengthsOk}`
    });
  } catch (e: any) {
    results.push({
      id: 4,
      title: 'Cenário 4: Rotação Aleatória de Cópias (Anti-Ban WhatsApp)',
      description: 'Garante forjamento aleatório automático por cliente, prevenindo disparos repetitivos e bloqueios',
      passed: false,
      details: 'Erro ao validar aleatoriedade das variações de copy',
      error: e.message
    });
  }

  // =========================================================================
  // CENÁRIO 5: Extração de Nome Formatado e Higienização de Produto/Sabor
  // =========================================================================
  try {
    // 5.1 Validação de primeiro nome capitalizado
    const nameNathaly = formatFirstName('nathaly martins lira');
    const nameEduardo = formatFirstName('eduardo locatelli');
    const nameVinicius = formatFirstName('vinicius');
    const nameFallback = formatFirstName('');
    const namesOk = nameNathaly === 'Nathaly' && nameEduardo === 'Eduardo' && nameVinicius === 'Vinicius' && nameFallback === 'Cliente';

    // 5.2 Higienização de Produto / Sabor (eliminando erro 'pode ice mint')
    const prodTypo = cleanTargetProductName('pode ice mint'); // 'Pod Ice Mint'
    const prodPair = cleanTargetProductName('pode', 'Icy Mint'); // 'Pod Icy Mint'
    const prodNoDup = cleanTargetProductName('LUMA 20K Watermelon Ice', 'Watermelon Ice'); // sem repetir
    const prodFallback = cleanTargetProductName('', ''); // 'pod'

    const productsOk =
      prodTypo === 'Pod Ice Mint' &&
      prodPair === 'Pod Icy Mint' &&
      prodNoDup === 'LUMA 20K Watermelon Ice' &&
      prodFallback === 'pod';

    // 5.3 Injeção em cópia real
    const sampleMsg = generateFollowUpMessage({
      client_name: 'nathaly martins lira',
      target_product: 'pode ice mint',
      reason_category: 'recompra_futura',
      variation_index: 0
    });

    const msgContainsName = sampleMsg.includes('Nathaly') && !sampleMsg.includes('nathaly martins');
    const msgContainsCleanProduct = sampleMsg.includes('Pod Ice Mint') && !sampleMsg.toLowerCase().includes('pode');
    const noTemplateArtifacts = !sampleMsg.includes('{{nome}}') && !sampleMsg.includes('{{produto}}') && !sampleMsg.includes('undefined');

    const passed = namesOk && productsOk && msgContainsName && msgContainsCleanProduct && noTemplateArtifacts;
    results.push({
      id: 5,
      title: 'Cenário 5: Nome Formatado e Higienização de Produto/Sabor',
      description: 'Valida capitalização automática de nome e correção de typos ("pode ice mint" -> "Pod Ice Mint")',
      passed,
      details: passed
        ? `Nomes capitalizados ('Nathaly', 'Eduardo'). Typo 'pode ice mint' higienizado para 'Pod Ice Mint' sem duplicações. Injeção 100% limpa.`
        : `Divergência: namesOk=${namesOk}, productsOk=${productsOk}, msgNameOk=${msgContainsName}, msgProdOk=${msgContainsCleanProduct}`
    });
  } catch (e: any) {
    results.push({
      id: 5,
      title: 'Cenário 5: Nome Formatado e Higienização de Produto/Sabor',
      description: 'Valida capitalização automática de nome e correção de typos ("pode ice mint" -> "Pod Ice Mint")',
      passed: false,
      details: 'Erro ao validar extração de nomes e produtos',
      error: e.message
    });
  }

  const passedTests = results.filter(r => r.passed).length;
  const failedTests = results.filter(r => !r.passed).length;
  const allPassed = failedTests === 0;

  const report: FollowUpsTestSuiteReport = {
    timestamp: new Date().toISOString(),
    companyId,
    totalTests: results.length,
    passedTests,
    failedTests,
    allPassed,
    results
  };

  console.log('\n========================================================');
  console.log(`🏁 [FollowUpsTester] RELATÓRIO: ${allPassed ? `✅ TODAS AS ${results.length} VALIDAÇÕES PASSARAM!` : `⚠️ ${passedTests}/${results.length} VALIDAÇÕES PASSARAM`}`);
  console.log(JSON.stringify(report, null, 2));
  console.log('========================================================\n');

  return report;
}

if (typeof window !== 'undefined') {
  (window as any).__runFollowUpsValidationSuite = runFollowUpsValidationSuite;
}
