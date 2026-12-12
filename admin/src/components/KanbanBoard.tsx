import { useState, useEffect, useRef } from "react";
import { formatBRL } from"@/lib/cart"; 
import { 
 Clock, MapPin, ReceiptText, CheckCircle2, Truck, Bike, X, Loader2, 
 Search, Filter, MoreVertical, ChevronDown, ChevronUp, Copy, Printer, 
 Trash2, RotateCcw, Package, DollarSign, Eye, EyeOff, Plus, Bell, Calendar, Phone, Edit3, Check, AlertTriangle, MessageCircle, BookOpen, AlertCircle
} from"lucide-react";
import { supabase } from"@/lib/supabase";
import { useAuth } from"../contexts/AuthContext";
import { legacyFetch, setActiveBackendCompany } from "@/lib/backend";
import { ManualSaleModal, invalidateSaleCatalogCache } from"./ManualSaleModal";
import { MobilePushSetupModal } from"./MobilePushSetupModal";
import { MobileOrdersLogisticsView } from "./orders/MobileOrdersLogisticsView";
import { deleteOrderWithStockRestoration } from"@/lib/orders";
import { invalidateFinanceCache } from "@/lib/financeCache";
import { invalidateLiveClientsCache } from "@/lib/crm";
import { invalidateSalesHistoryCache } from "@/lib/salesHistory";
import { scheduleOrderReplenishmentFollowUp } from "@/lib/followUps";
import {
  extractFiadoInfo,
  getOrderDisplayPaymentMethod,
  markFiadoOrderAsPaid,
  reopenFiadoOrder,
  updateFiadoDetails,
  formatIsoDateBR,
  getTodaySaoPauloIso,
} from "@/lib/fiadoSales";
// stockSync: centralizada em deleteOrderWithStockRestoration

export interface AdminOrder {
 id: string;
 realId: string;
 clientName: string;
 phone: string;
 address: string;
 items: { model: string; flavor: string; quantity: number; price: number }[];
 totalAmount: number;
 shippingFee: number;
 paymentMethod: string;
 receiptUrl: string | null;
 paymentStatus: string;
 status: 'AGUARDANDO_PAGAMENTO' | 'PREPARANDO' | 'EM_ROTA' | 'ENTREGUE' | 'CONCLUIDO' | 'CANCELADO' | 'FIADO';
 time: string;
 createdAt: string;
 requestedDiscount?: boolean;
 isFiado?: boolean;
 fiadoStatus?: 'PENDENTE' | 'PAGO';
 fiadoDueDate?: string;
 fiadoDueDateFormatted?: string;
 fiadoAmountOwed?: number;
 fiadoUpfrontPaid?: number;
 fiadoUpfrontMethod?: string | null;
 fiadoPaidAt?: string | null;
 fiadoPaidMethod?: string | null;
 fiadoDaysUntilDue?: number;
 fiadoIsOverdue?: boolean;
 fiadoIsDueToday?: boolean;
}

const getCompletedIds = (): string[] => {
 try {
 const raw = localStorage.getItem('smoking_completed_order_ids');
 return raw ? JSON.parse(raw) : [];
 } catch {
 return [];
 }
};

const saveCompletedIds = (ids: string[]) => {
 try {
 localStorage.setItem('smoking_completed_order_ids', JSON.stringify(ids));
 } catch {}
};

const ORDERS_CACHE_KEY = 'smoking_orders_cache_v2';
const getCachedOrders = (): AdminOrder[] => {
  try {
    const raw = localStorage.getItem(ORDERS_CACHE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

const saveCachedOrders = (orders: AdminOrder[]) => {
  try {
    localStorage.setItem(ORDERS_CACHE_KEY, JSON.stringify(orders.slice(0, 100)));
  } catch {}
};

export default function KanbanBoard() {
 const { company } = useAuth();
 setActiveBackendCompany(company?.id);
 const cachedInit = useRef(getCachedOrders()).current;
 const [orders, setOrders] = useState<AdminOrder[]>(cachedInit);
 const [loading, setLoading] = useState(cachedInit.length === 0);
 const [selectedOrderForDispatch, setSelectedOrderForDispatch] = useState<string | null>(null);
 const [notifyCustomerOnDispatch, setNotifyCustomerOnDispatch] = useState(false);
 const [isDispatching, setIsDispatching] = useState(false);
 const [isManualSaleOpen, setIsManualSaleOpen] = useState(false);
 const [isPushModalOpen, setIsPushModalOpen] = useState(false);

 // Estados para o histórico ERP de Concluídos
 const [searchQuery, setSearchQuery] = useState("");
 const [paymentFilter, setPaymentFilter] = useState("TODOS");
 const [timeFilter, setTimeFilter] = useState("24H");
 const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
 const [activeActionMenuId, setActiveActionMenuId] = useState<string | null>(null);

 // Controle de concorrência e debounce para evitar queries simultâneas e rajadas Realtime
 const isFetchingRef = useRef(false);
 const hasPendingFetchRef = useRef(false);
 const realtimeDebounceTimerRef = useRef<NodeJS.Timeout | null>(null);

 const fetchOrders = async (_silent?: boolean) => {
 if (isFetchingRef.current) {
 hasPendingFetchRef.current = true;
 return;
 }
 isFetchingRef.current = true;

 const safetyTimer = setTimeout(() => {
 setLoading(false);
 }, 4000);

 try {
 let query = supabase
 .from('smoking_orders')
 .select('*')
 .neq('client_phone', '__SYSTEM_SMK_BEST_SELLERS__')
 .order('created_at', { ascending: false });

 const isOfficialStore = !company?.id || company.id === 'd7e1c479-32b4-40b8-b2d7-42fe4db1f8b5';

 if (company?.id) {
 if (isOfficialStore) {
 query = query.or(`company_id.eq.${company.id},company_id.is.null`);
 } else {
 query = query.eq('company_id', company.id);
 }
 }

 const { data, error } = await query;
 if (error) {
 console.error("Erro na busca de pedidos no Kanban:", error);
 }

 if (data) {
 const completedIds = getCompletedIds();
 const mapped: AdminOrder[] = data
 .filter(o => o.client_phone !== '__SYSTEM_SMK_BEST_SELLERS__' && (!o.client_phone || !o.client_phone.startsWith('__SYSTEM_')))
 .map(o => {
 const fiadoInfo = extractFiadoInfo(o);
 const isPendingFiado = fiadoInfo.isFiado && fiadoInfo.status === 'PENDENTE';
 const isCompleted = !isPendingFiado && (completedIds.includes(o.id) || o.delivery_status === 'CONCLUIDO' || o.receipt_url === 'CONCLUIDO');
 const displayPaymentMethod = getOrderDisplayPaymentMethod(o);
 return {
 id: o.id.substring(0, 8).toUpperCase(),
 realId: o.id,
 clientName: o.client_name || 'Cliente Sem Nome',
 phone: o.client_phone,
 address: o.shipping_address,
 items: Array.isArray(o.items) ? o.items.map((i: any) => ({
 model: i.name || i.model || '',
 flavor: i.flavor || '',
 quantity: i.quantity || 1,
 price: i.price ? parseFloat(i.price) : (i.unit_price ? parseFloat(i.unit_price) : 0)
 })) : [],
 totalAmount: parseFloat(o.total_amount || 0),
 shippingFee: parseFloat(o.shipping_fee || 0),
 paymentMethod: displayPaymentMethod,
 receiptUrl: o.receipt_url,
 paymentStatus: o.payment_status,
 status: isPendingFiado ? 'FIADO' : (isCompleted ? 'CONCLUIDO' : (o.delivery_status === 'FIADO' ? 'FIADO' : (o.delivery_status || 'PREPARANDO'))),
 time: new Date(o.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
 createdAt: o.created_at,
 requestedDiscount: !!o.requested_discount || o.receipt_url === 'SOLICITOU_DESCONTO',
 isFiado: fiadoInfo.isFiado,
 fiadoStatus: fiadoInfo.status,
 fiadoDueDate: fiadoInfo.dueDate,
 fiadoDueDateFormatted: fiadoInfo.dueDateFormatted,
 fiadoAmountOwed: fiadoInfo.amountOwed,
 fiadoUpfrontPaid: fiadoInfo.upfrontPaid,
 fiadoUpfrontMethod: fiadoInfo.upfrontMethod,
 fiadoPaidAt: fiadoInfo.paidAt,
 fiadoPaidMethod: fiadoInfo.paidMethod,
 fiadoDaysUntilDue: fiadoInfo.daysUntilDue,
 fiadoIsOverdue: fiadoInfo.isOverdue,
 fiadoIsDueToday: fiadoInfo.isDueToday,
 };
 });
 setOrders(mapped);
 saveCachedOrders(mapped);
 }
 } catch (err) {
 console.error("Erro ao buscar pedidos no Supabase:", err);
 } finally {
 clearTimeout(safetyTimer);
 setLoading(false);
 isFetchingRef.current = false;
 if (hasPendingFetchRef.current) {
 hasPendingFetchRef.current = false;
 fetchOrders();
 }
 }
 };

 useEffect(() => {
 fetchOrders();

 const handleRealtimeChange = () => {
 if (realtimeDebounceTimerRef.current) {
 clearTimeout(realtimeDebounceTimerRef.current);
 }
 realtimeDebounceTimerRef.current = setTimeout(() => {
 fetchOrders();
 }, 300);
 };

 // Inscrição em tempo real com debounce para evitar queries concorrentes em rajadas
 const subscription = supabase
 .channel(`smoking_orders_kanban_${company?.id || 'default'}`)
 .on('postgres_changes', { event: '*', schema: 'public', table: 'smoking_orders' }, handleRealtimeChange)
 .subscribe();

 return () => {
 if (realtimeDebounceTimerRef.current) {
 clearTimeout(realtimeDebounceTimerRef.current);
 }
 supabase.removeChannel(subscription);
 };
 }, [company?.id]);

 const [activeTab, setActiveTab] = useState<'kanban' | 'concluidos' | 'fiados'>('kanban');
 const [fiadoSearchQuery, setFiadoSearchQuery] = useState("");
 const [fiadoStatusFilter, setFiadoStatusFilter] = useState<'PENDENTE' | 'ATRASADOS' | 'PAGO' | 'TODOS'>('PENDENTE');
 const [processingFiadoId, setProcessingFiadoId] = useState<string | null>(null);
 const [editingFiadoId, setEditingFiadoId] = useState<string | null>(null);
 const [editFiadoDueDate, setEditFiadoDueDate] = useState<string>("");
 const [editFiadoAmount, setEditFiadoAmount] = useState<string>("");
 const [selectedFiadoPayMethod, setSelectedFiadoPayMethod] = useState<Record<string, 'PIX' | 'DINHEIRO' | 'CARTAO'>>({});

  const handleConfirmFiadoPayment = async (order: AdminOrder) => {
    const chosenMethod = selectedFiadoPayMethod[order.realId] || 'PIX';
    setProcessingFiadoId(order.realId);
    const res = await markFiadoOrderAsPaid({ orderId: order.realId, paidMethod: chosenMethod, companyId: company?.id });
    setProcessingFiadoId(null);
    if (res.success) {
      saveCompletedIds([...getCompletedIds(), order.realId]);
      invalidateFinanceCache();
      invalidateLiveClientsCache(company?.id);
      invalidateSalesHistoryCache(company?.id);
      await fetchOrders();
    } else {
      alert("Erro ao registrar pagamento do fiado: " + (res.error || "Erro desconhecido"));
    }
  };

  const handleReopenFiadoPayment = async (order: AdminOrder) => {
    if (!confirm(`Deseja marcar o fiado de ${order.clientName} novamente como PENDENTE? O valor sairá do Caixa Real até ser pago.`)) return;
    setProcessingFiadoId(order.realId);
    const res = await reopenFiadoOrder({ orderId: order.realId, companyId: company?.id });
    setProcessingFiadoId(null);
    if (res.success) {
      saveCompletedIds(getCompletedIds().filter(id => id !== order.realId));
      invalidateFinanceCache();
      invalidateLiveClientsCache(company?.id);
      invalidateSalesHistoryCache(company?.id);
      await fetchOrders();
    } else {
      alert("Erro ao reabrir fiado: " + (res.error || "Erro desconhecido"));
    }
  };

  const handleDeleteFiadoOrder = async (order: AdminOrder) => {
    const itemsListText = order.items.map(i => `${i.quantity}x ${i.flavor} (${i.model})`).join(', ');
    const amountDisplay = formatBRL(order.fiadoAmountOwed || order.totalAmount);
    if (
      !confirm(
        `Deseja realmente EXCLUIR o fiado #${order.id} (${order.clientName})?\n\n` +
        `• Valor (${amountDisplay}) será removido e não contará no Caixa Real nem nos Fiados a Receber.\n` +
        `• Os produtos (${itemsListText}) voltarão automaticamente para o estoque de origem.`
      )
    ) {
      return;
    }

    setProcessingFiadoId(order.realId);
    const res = await deleteOrderWithStockRestoration(order.realId, {
      restoreStock: true,
      companyId: company?.id,
    });
    setProcessingFiadoId(null);

    if (res.success) {
      setOrders(prev => prev.filter(o => o.realId !== order.realId));
      saveCompletedIds(getCompletedIds().filter(id => id !== order.realId));
      invalidateFinanceCache(company?.id);
      invalidateLiveClientsCache(company?.id);
      invalidateSalesHistoryCache(company?.id);
      invalidateSaleCatalogCache(company?.id);
      await fetchOrders();
    } else {
      alert("Erro ao excluir fiado e devolver ao estoque: " + (res.error || "Erro desconhecido"));
    }
  };

 const handleStartEditFiado = (order: AdminOrder) => {
   setEditingFiadoId(order.realId);
   setEditFiadoDueDate(order.fiadoDueDate || getTodaySaoPauloIso());
   setEditFiadoAmount(String((order.fiadoAmountOwed || order.totalAmount).toFixed(2)).replace('.', ','));
 };

 const handleSaveFiadoEdit = async (realId: string) => {
   const parsedAmount = parseFloat(editFiadoAmount.replace(',', '.'));
   if (!editFiadoDueDate) {
     alert("Informe a data de pagamento.");
     return;
   }
   if (isNaN(parsedAmount) || parsedAmount <= 0) {
     alert("Informe um valor válido.");
     return;
   }
   setProcessingFiadoId(realId);
   const res = await updateFiadoDetails({
     orderId: realId,
     dueDate: editFiadoDueDate,
     amountOwed: parsedAmount,
     companyId: company?.id,
   });
   setProcessingFiadoId(null);
   if (res.success) {
     setEditingFiadoId(null);
     invalidateFinanceCache();
     await fetchOrders();
   } else {
     alert("Erro ao atualizar fiado: " + (res.error || "Erro desconhecido"));
   }
 };

 const updateStatus = async (
 realId: string, 
 newDeliveryStatus: AdminOrder['status'], 
 deliveryType?: 'uber' | 'proprio',
 options?: { notifyWhatsApp?: boolean }
 ) => {
 let paymentUpdate: any = {};
 if (newDeliveryStatus === 'PREPARANDO') {
 paymentUpdate.payment_status = 'PAGO';
 } else if (newDeliveryStatus === 'AGUARDANDO_PAGAMENTO') {
 paymentUpdate.payment_status = 'PENDENTE';
 }

 if (newDeliveryStatus === 'CONCLUIDO') {
 const current = getCompletedIds();
 if (!current.includes(realId)) {
 saveCompletedIds([...current, realId]);
 }
 } else {
 const current = getCompletedIds();
 if (current.includes(realId)) {
 saveCompletedIds(current.filter(id => id !== realId));
 }
 }

 const currentOrder = orders.find(o => o.realId === realId);

 // 🛡️ TRAVA DE SEGURANÇA 1: Só dispara webhook se a transição for FORWARD a partir de PREPARANDO
 // (Impede terminantemente disparos ao clicar"← Voltar" em ENTREGUE ou reabrir pedido)
 const isForwardFromPreparing = currentOrder?.status === 'PREPARANDO' && newDeliveryStatus === 'EM_ROTA';

 // 🛡️ TRAVA DE SEGURANÇA 2: Identifica se é Envio Nacional (Sedex / Correios / PAC)
 const isNationalOrder = Boolean(
 currentOrder?.address?.includes('[ENVIO NACIONAL') ||
 currentOrder?.paymentMethod?.toLowerCase().includes('nacional')
 );

 // 🛡️ TRAVA DE SEGURANÇA 3: Consentimento explícito do operador no modal (não envia se notifyWhatsApp for false)
 const shouldNotify = options?.notifyWhatsApp === true;

 try {
 // Otimista
 setOrders(prev => prev.map(o => o.realId === realId ? { ...o, status: newDeliveryStatus } : o));

 let updatePayload: any = {
 ...paymentUpdate
 };

 if (newDeliveryStatus === 'CONCLUIDO') {
 updatePayload.delivery_status = 'CONCLUIDO';
 updatePayload.receipt_url = 'CONCLUIDO';
 } else {
 updatePayload.delivery_status = newDeliveryStatus;
 if (currentOrder?.receiptUrl === 'CONCLUIDO') {
 updatePayload.receipt_url = null;
 }
 }

 const { error } = await supabase
 .from('smoking_orders')
 .update(updatePayload)
 .eq('id', realId);

 // Se o Postgres rejeitar por causa do check constraint de delivery_status, salva como ENTREGUE com receipt_url = CONCLUIDO
 if (error && newDeliveryStatus === 'CONCLUIDO') {
 await supabase
 .from('smoking_orders')
 .update({
 delivery_status: 'ENTREGUE',
 receipt_url: 'CONCLUIDO',
 ...paymentUpdate
 })
 .eq('id', realId);
 }

 // 💨 ESTEIRA OFICIAL DE RECOMPRA AUTOMÁTICA (21 DIAS):
 // Se o pedido foi concluído/entregue, agenda imediatamente o follow-up de 3 semanas com loading
 if (newDeliveryStatus === 'CONCLUIDO' || newDeliveryStatus === 'ENTREGUE') {
   if (currentOrder) {
     scheduleOrderReplenishmentFollowUp({
       id: currentOrder.realId || currentOrder.id,
       client_name: currentOrder.clientName,
       client_phone: currentOrder.phone,
       items: currentOrder.items,
       company_id: company?.id
     }, company?.id).catch(e => console.warn('[FollowUp] Erro ao agendar recompra automática de 21d:', e));
   }
 }

 // Invalida caches do financeiro e CRM após alteração de status
 invalidateFinanceCache(company?.id);
 invalidateLiveClientsCache(company?.id);
 invalidateSalesHistoryCache(company?.id);
 invalidateSaleCatalogCache(company?.id);

 // Disparar Webhook caso despache para Rota com validação e segurança reforçada
 if (isForwardFromPreparing && !isNationalOrder && shouldNotify) {
 if (currentOrder && currentOrder.phone) {
 legacyFetch(`/api/webhook/dispatch`, {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({
 orderId: currentOrder.id,
 clientPhone: currentOrder.phone,
 deliveryType: deliveryType || 'proprio',
 isNational: false
 })
 }).catch(e => console.error('Falha ao disparar webhook de despacho:', e));
 }
 }
 } catch (err) {
 console.error(err);
 }
 };

 const handleDeleteOrder = async (realId: string) => {
 const targetOrder = orders.find(o => o.realId === realId);
 if (!targetOrder) return;
 
 if (confirm(`Deseja realmente excluir/cancelar o pedido #${targetOrder.id} (${targetOrder.clientName})? Os itens serão devolvidos ao estoque.`)) {
 const res = await deleteOrderWithStockRestoration(realId, { 
 restoreStock: true,
 companyId: company?.id 
 });
 
 if (res.success) {
 setOrders(prev => prev.filter(o => o.realId !== realId));
 saveCompletedIds(getCompletedIds().filter(id => id !== realId));
 invalidateFinanceCache(company?.id);
 invalidateLiveClientsCache(company?.id);
 invalidateSalesHistoryCache(company?.id);
 invalidateSaleCatalogCache(company?.id);
 } else {
 alert("Erro ao excluir do banco de dados:" + (res.error || 'Erro desconhecido'));
 }
 }
 };

 const handleGrantDiscount = async (realId: string) => {
 const targetOrder = orders.find(o => o.realId === realId);
 if (!targetOrder) return;

 // Aplica 10% de desconto sobre o valor dos produtos (sem considerar frete)
 const currentProductsOnly = Math.max(0, targetOrder.totalAmount - targetOrder.shippingFee);
 const discountAmount = Math.round(currentProductsOnly * 0.10 * 100) / 100;
 const newProductsOnly = Math.max(0, currentProductsOnly - discountAmount);
 
 setOrders(prev => prev.map(o => o.realId === realId ? {
 ...o,
 totalAmount: newProductsOnly + o.shippingFee,
 requestedDiscount: false
 } : o));

 await supabase
 .from('smoking_orders')
 .update({ total_amount: newProductsOnly + targetOrder.shippingFee, receipt_url: null })
 .eq('id', realId);
 };

 const handleOpenWhatsAppDiscount = (realId: string) => {
 const targetOrder = orders.find(o => o.realId === realId);
 if (!targetOrder) return;

 // Abre o WhatsApp Web diretamente no chat com o cliente para o dono negociar o desconto
 const phoneClean = targetOrder.phone.replace(/\D/g, '');
 const phoneFormatted = phoneClean.startsWith('55') ? phoneClean : `55${phoneClean}`;
 const whatsappUrl = `https://wa.me/${phoneFormatted}`;
 window.open(whatsappUrl, '_blank');

 // Remove o badge de desconto após abrir o WhatsApp (o dono vai resolver direto no chat)
 setOrders(prev => prev.map(o => o.realId === realId ? {
 ...o,
 requestedDiscount: false
 } : o));

 supabase
 .from('smoking_orders')
 .update({ receipt_url: null })
 .eq('id', realId);
 };

 const columns = [
 { title:"Aguardando Pagamento", status:"AGUARDANDO_PAGAMENTO", color:"bg-white/40 shadow-[0_0_8px_rgba(255,255,255,0.2)]" },
 { title:"Preparando", status:"PREPARANDO", color:"bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.3)]" },
 { title:"Em Rota", status:"EM_ROTA", color:"bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.3)]" },
 { title:"Entregue", status:"ENTREGUE", color:"bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.3)]" },
 ] as const;

 const activeOrders = orders.filter(o => o.status !== 'CONCLUIDO' && o.status !== 'FIADO' && !(o.isFiado && o.fiadoStatus === 'PENDENTE'));
 const allCompletedOrders = orders.filter(o => o.status === 'CONCLUIDO' && !(o.isFiado && o.fiadoStatus === 'PENDENTE'));
 const allFiadoOrders = orders.filter(o => o.isFiado);
 const pendingFiadoOrders = allFiadoOrders.filter(o => o.fiadoStatus === 'PENDENTE');
 const paidFiadoOrders = allFiadoOrders.filter(o => o.fiadoStatus === 'PAGO');
 const overdueOrTodayFiadoOrders = pendingFiadoOrders.filter(o => o.fiadoIsOverdue || o.fiadoIsDueToday);

 const totalFiadoPendingAmount = pendingFiadoOrders.reduce((sum, o) => sum + (o.fiadoAmountOwed || o.totalAmount), 0);
 const totalFiadoOverdueOrTodayAmount = overdueOrTodayFiadoOrders.reduce((sum, o) => sum + (o.fiadoAmountOwed || o.totalAmount), 0);
 const totalFiadoPaidAmount = paidFiadoOrders.reduce((sum, o) => sum + o.totalAmount, 0);

 const filteredFiadoOrders = allFiadoOrders
   .filter(o => {
     if (fiadoStatusFilter === 'PENDENTE' && o.fiadoStatus !== 'PENDENTE') return false;
     if (fiadoStatusFilter === 'ATRASADOS' && !(o.fiadoStatus === 'PENDENTE' && (o.fiadoIsOverdue || o.fiadoIsDueToday))) return false;
     if (fiadoStatusFilter === 'PAGO' && o.fiadoStatus !== 'PAGO') return false;

     if (fiadoSearchQuery.trim().length > 0) {
       const q = fiadoSearchQuery.toLowerCase();
       const matchesId = o.id.toLowerCase().includes(q);
       const matchesClient = o.clientName.toLowerCase().includes(q) || (o.phone && o.phone.toLowerCase().includes(q));
       const matchesDueDate = (o.fiadoDueDateFormatted || '').toLowerCase().includes(q) || (o.fiadoDueDate || '').includes(q);
       const matchesItems = o.items.some(i => i.model.toLowerCase().includes(q) || i.flavor.toLowerCase().includes(q));
       return matchesId || matchesClient || matchesDueDate || matchesItems;
     }
     return true;
   })
   .sort((a, b) => {
     if (a.fiadoStatus !== b.fiadoStatus) {
       return a.fiadoStatus === 'PENDENTE' ? -1 : 1;
     }
     if (a.fiadoStatus === 'PENDENTE') {
       const dateA = a.fiadoDueDate || '9999-12-31';
       const dateB = b.fiadoDueDate || '9999-12-31';
       if (dateA !== dateB) return dateA.localeCompare(dateB);
     }
     return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
   });

 // Filtro dinâmico para a aba de histórico ERP
 const filteredCompletedOrders = allCompletedOrders.filter(o => {
 const orderDate = new Date(o.createdAt);
 const now = new Date();
 
 // Filtro por Período
 if (timeFilter === 'HOJE') {
 if (orderDate.toDateString() !== now.toDateString()) return false;
 } else if (timeFilter === 'ONTEM') {
 const yesterday = new Date();
 yesterday.setDate(now.getDate() - 1);
 if (orderDate.toDateString() !== yesterday.toDateString()) return false;
 } else if (timeFilter === '7DIAS') {
 const sevenDaysAgo = new Date();
 sevenDaysAgo.setDate(now.getDate() - 7);
 if (orderDate < sevenDaysAgo) return false;
 } else if (timeFilter === '30DIAS') {
 const thirtyDaysAgo = new Date();
 thirtyDaysAgo.setDate(now.getDate() - 30);
 if (orderDate < thirtyDaysAgo) return false;
 } else if (timeFilter === '24H') {
 const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
 if (orderDate < oneDayAgo) return false;
 }

 // Filtro por Tipo de Pagamento
 if (paymentFilter !== 'TODOS') {
 if (o.paymentMethod !== paymentFilter) return false;
 }

 // Filtro por Busca Geral
 if (searchQuery.trim().length > 0) {
 const q = searchQuery.toLowerCase();
 const matchesId = o.id.toLowerCase().includes(q);
 const matchesClient = o.clientName.toLowerCase().includes(q) || (o.phone && o.phone.toLowerCase().includes(q));
 const matchesAddress = o.address && o.address.toLowerCase().includes(q);
 const matchesItems = o.items.some(i => i.model.toLowerCase().includes(q) || i.flavor.toLowerCase().includes(q));
 return matchesId || matchesClient || matchesAddress || matchesItems;
 }

 return true;
 });

 const totalCompletedAmount24h = filteredCompletedOrders.filter(o => !(o.isFiado && o.fiadoStatus === 'PENDENTE')).reduce((sum, o) => sum + o.totalAmount, 0);
 const totalCompletedItems24h = filteredCompletedOrders.reduce((sum, o) => sum + o.items.reduce((iSum, i) => iSum + i.quantity, 0), 0);
 const avgTicket24h = filteredCompletedOrders.length > 0 ? totalCompletedAmount24h / filteredCompletedOrders.length : 0;

 if (loading) {
 return (
 <div className="flex-1 flex flex-col items-center justify-center bg-background">
 <Loader2 className="size-8 text-primary animate-spin mb-2" />
 <p className="text-sm text-muted-foreground">Carregando painel de pedidos...</p>
 </div>
 );
 }

  return (
    <>
      {/* 📱 Modo Celular Dedicado (< 768px) */}
      <div className="block md:hidden h-full w-full overflow-hidden">
        <MobileOrdersLogisticsView
          orders={orders}
          loading={loading}
          onUpdateStatus={updateStatus}
          onDeleteOrder={handleDeleteOrder}
          onGrantDiscount={handleGrantDiscount}
          onOpenWhatsAppDiscount={handleOpenWhatsAppDiscount}
          onOpenManualSale={() => setIsManualSaleOpen(true)}
          onOpenPushModal={() => setIsPushModalOpen(true)}
          onOrdersChanged={() => { invalidateFinanceCache(); fetchOrders(); }}
        />
      </div>

      {/* 💻 Modo Desktop Intacto (>= 768px) */}
      <div className="hidden md:flex flex-1 flex-col h-full overflow-hidden bg-[#050505] relative">
 <header className="py-3 px-4 sm:px-6 sm:h-16 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-white/5 shrink-0 bg-[#070707]">
 <div className="flex items-center justify-between sm:block">
 <div>
 <h2 className="text-sm font-bold tracking-tight text-white">Painel de Pedidos</h2>
 <div className="flex items-center gap-1.5 mt-0.5">
 <div className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
 <span className="text-[9px] text-white/40 uppercase font-semibold tracking-wider">tempo real ativo</span>
 </div>
 </div>

 {/* Botões rápidos no mobile ao lado do título */}
 <div className="flex sm:hidden items-center gap-2">
 

 <button
 onClick={() => setIsManualSaleOpen(true)}
 className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-black text-[11px] font-bold flex items-center gap-1 transition-all shadow-[0_0_20px_rgba(255,255,255,0.2)] active:scale-95 cursor-pointer"
 >
 <Plus className="size-3.5 stroke-[3]" />
 <span>Nova Venda</span>
 </button>
 </div>
 </div>

 {/* Ações e Abas Principais */}
 <div className="flex items-center gap-2 sm:gap-3 w-full sm:w-auto">
 

 <button
 onClick={() => setIsManualSaleOpen(true)}
 className="hidden sm:flex px-3.5 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-black text-xs font-bold items-center gap-1.5 transition-all shadow-[0_0_20px_rgba(255,255,255,0.2)] hover:shadow-[0_0_25px_rgba(255,255,255,0.35)] active:scale-95 cursor-pointer"
 >
 <Plus className="size-3.5 stroke-[3]" />
 <span>Registrar Venda</span>
 </button>

 <div className="grid grid-cols-3 sm:flex items-center gap-1 bg-[#121212]/50 p-1 rounded-xl border border-white/10 w-full sm:w-auto">
 <button
 onClick={() => setActiveTab('kanban')}
 className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all text-center justify-center cursor-pointer ${
 activeTab === 'kanban' 
 ? 'bg-white/10 text-white font-bold border border-white/20 shadow-[0_0_10px_rgba(255,255,255,0.15)]' 
 : 'text-white/50 hover:text-white'
 }`}
 >
 📦 Pedidos ({activeOrders.length})
 </button>
 <button
 onClick={() => setActiveTab('concluidos')}
 className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
 activeTab === 'concluidos' 
 ? 'bg-white/10 text-white font-bold border border-white/20 shadow-[0_0_10px_rgba(255,255,255,0.15)]' 
 : 'text-white/50 hover:text-white'
 }`}
 >
 <CheckCircle2 className="size-3.5" />
 Concluídos ({allCompletedOrders.length})
 </button>
 <button
 onClick={() => setActiveTab('fiados')}
 className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
 activeTab === 'fiados' 
 ? 'bg-white/10 text-white font-bold border border-white/20 shadow-[0_0_10px_rgba(255,255,255,0.15)]' 
 : 'text-white/50 hover:text-white'
 }`}
 >
 <BookOpen className="size-3.5" />
 <span>Fiados ({pendingFiadoOrders.length})</span>
 </button>
 </div>
 </div>
 </header>

 {/* Modal de Ativação de Push Nativo no Celular */}
 <MobilePushSetupModal
 isOpen={isPushModalOpen}
 onClose={() => setIsPushModalOpen(false)}
 companyId={company?.id}
 />

 {/* Modal de Venda Manual Integrado */}
 <ManualSaleModal 
 isOpen={isManualSaleOpen} 
 companyId={company?.id}
 onClose={() => {
 setIsManualSaleOpen(false);
 fetchOrders();
 }} 
 onSaleSuccess={() => {
 setIsManualSaleOpen(false);
 fetchOrders();
 }}
 />

 {/* Conteúdo da Aba: KANBAN EM ANDAMENTO (3 ETAPAS LOGÍSTICAS REAIS) */}
 {activeTab === 'kanban' && (
 <div className="flex-1 overflow-y-auto md:overflow-hidden p-3 sm:p-6 flex flex-col gap-4 min-h-0 bg-[#070707]/30 custom-scrollbar">
 <div data-tour="kanban-pedidos" className="flex-1 grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5 xl:gap-7 min-h-0">
 {columns.filter(c => c.status !== 'AGUARDANDO_PAGAMENTO').map(col => {
 const colOrders = activeOrders.filter(o => o.status === col.status);
 return (
 <div key={col.title} className="flex flex-col md:h-full md:max-h-full min-w-0 md:min-h-0 md:overflow-hidden bg-[#0a0a0a]/60 border border-white/5 rounded-2xl p-4">
 <div className="flex items-center justify-between px-1 shrink-0 pb-3 border-b border-white/5">
 <div className="flex items-center gap-2">
 <div className={`size-2.5 rounded-full ${col.color}`} />
 <h3 className="font-bold text-white text-xs tracking-wider uppercase truncate">{col.title}</h3>
 </div>
 <span className="text-[11px] font-bold text-white/50 shrink-0 px-2 py-0.5 rounded-full bg-white/5">
 {colOrders.length}
 </span>
 </div>
 
 <div className="flex-1 flex flex-col gap-3.5 overflow-y-auto pt-3 pb-10 pr-1 custom-scrollbar min-h-0">
 {colOrders.map(order => (
 <OrderCard 
 key={order.realId} 
 order={order} 
 onUpdate={(realId, newStatus) => updateStatus(realId, newStatus)} 
 onDispatchClick={() => updateStatus(order.realId, 'EM_ROTA')}
 onDelete={handleDeleteOrder}
 onGrantDiscount={handleGrantDiscount}
 onOpenWhatsAppDiscount={handleOpenWhatsAppDiscount}
 />
 ))}
 {colOrders.length === 0 && (
 <div className="border border-dashed border-white/10 rounded-2xl py-12 px-4 text-center text-xs text-white/20 font-medium flex flex-col items-center justify-center gap-2">
 <Package className="size-6 text-white/10" />
 <span>Nenhum pedido nesta etapa</span>
 </div>
 )}
 </div>
 </div>
 )
 })}
 </div>
 </div>
 )}

 {/* Conteúdo da Aba: HISTÓRICO DE CONCLUÍDOS (ESTILO ERP) */}
 {activeTab === 'concluidos' && (
 <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-5 custom-scrollbar">
 {/* Top Banner - 3 Cards Enxutos e Objetivos */}
 <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
 <div className="bg-card border border-emerald-500/20 rounded-2xl p-4 flex flex-col justify-between">
 <span className="text-xs uppercase text-muted-foreground font-semibold tracking-wider">Receita (24h)</span>
 <div className="text-2xl font-bold text-emerald-400 mt-1">
 {formatBRL(totalCompletedAmount24h)}
 </div>
 </div>
 
 <div className="bg-card border border-border rounded-2xl p-4 flex flex-col justify-between">
 <span className="text-xs uppercase text-muted-foreground font-semibold tracking-wider">Pedidos Concluídos</span>
 <div className="text-2xl font-bold text-silver mt-1">
 {filteredCompletedOrders.length} <span className="text-xs text-muted-foreground">pedidos</span>
 </div>
 </div>

 <div className="bg-card border border-border rounded-2xl p-4 flex flex-col justify-between">
 <span className="text-xs uppercase text-muted-foreground font-semibold tracking-wider">Itens Vendidos & Ticket Médio</span>
 <div className="text-xl font-bold text-silver mt-1 flex items-baseline justify-between">
 <span>{totalCompletedItems24h} <span className="text-xs text-muted-foreground">un</span></span>
 <span className="text-sm text-emerald-400 font-semibold">TM: {formatBRL(avgTicket24h)}</span>
 </div>
 </div>
 </div>

 {/* Barra de Busca Universal + Filtros Rápidos */}
 <div className="bg-card border border-border rounded-2xl p-3 flex flex-col sm:flex-row items-center justify-between gap-3">
 {/* Campo de Busca */}
 <div className="relative flex-1 w-full sm:w-auto">
 <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
 <input 
 type="text"
 value={searchQuery}
 onChange={(e) => setSearchQuery(e.target.value)}
 placeholder="Pesquisar pedido por ID, cliente, sabor, modelo ou endereço..."
 className="w-full bg-[#0f0f0f] border border-white/10 rounded-xl pl-9 pr-4 py-2.5 text-xs text-white placeholder:text-muted-foreground focus:outline-none focus:border-emerald-500/50 transition-all shadow-inner"
 />
 </div>

 {/* Filtros Dropdown */}
 <div className="flex items-center gap-2 w-full sm:w-auto shrink-0 justify-end">
 {/* Filtro Período */}
 <div className="flex items-center gap-1.5 bg-[#0f0f0f] border border-white/10 rounded-xl px-3 py-2 text-xs text-silver">
 <Clock className="size-3.5 text-muted-foreground" />
 <select
 value={timeFilter}
 onChange={(e) => setTimeFilter(e.target.value)}
 className="bg-[#0f0f0f] text-xs text-silver focus:outline-none cursor-pointer"
 >
 <option value="24H" className="bg-[#121212]">Últimas 24h</option>
 <option value="HOJE" className="bg-[#121212]">Hoje</option>
 <option value="ONTEM" className="bg-[#121212]">Ontem</option>
 <option value="7DIAS" className="bg-[#121212]">Últimos 7 dias</option>
 <option value="30DIAS" className="bg-[#121212]">Últimos 30 dias</option>
 </select>
 </div>

 {/* Filtro Pagamento */}
 <div className="flex items-center gap-1.5 bg-[#0f0f0f] border border-white/10 rounded-xl px-3 py-2 text-xs text-silver">
 <Filter className="size-3.5 text-muted-foreground" />
 <select
 value={paymentFilter}
 onChange={(e) => setPaymentFilter(e.target.value)}
 className="bg-[#0f0f0f] text-xs text-silver focus:outline-none cursor-pointer"
 >
 <option value="TODOS" className="bg-[#121212]">Todos Pagamentos</option>
 <option value="PIX" className="bg-[#121212]">PIX</option>
 <option value="DINHEIRO" className="bg-[#121212]">Dinheiro</option>
 <option value="CARTAO" className="bg-[#121212]">Cartão</option>
 <option value="FIADO" className="bg-[#121212]">Fiado (A Receber)</option>
 </select>
 </div>
 </div>
 </div>

 {/* Tabela ERP Compacta de Pedidos Concluídos */}
 <div className="bg-card border border-border rounded-2xl overflow-hidden">
 {filteredCompletedOrders.length === 0 ? (
 <div className="py-16 text-center text-xs text-muted-foreground">
 Nenhum pedido concluído encontrado com os filtros aplicados.
 </div>
 ) : (
 <div className="overflow-x-auto">
 <table className="w-full text-left text-xs">
 <thead className="bg-elevated/40 text-muted-foreground uppercase text-[10px] tracking-wider border-b border-border">
 <tr>
 <th className="py-3 px-4 font-semibold">ID</th>
 <th className="py-3 px-3 font-semibold">Hora</th>
 <th className="py-3 px-4 font-semibold">Cliente</th>
 <th className="py-3 px-4 font-semibold">Itens Resumidos</th>
 <th className="py-3 px-4 font-semibold text-right">Total</th>
 <th className="py-3 px-4 font-semibold text-center">Pagamento</th>
 <th className="py-3 px-4 font-semibold text-right">Ações</th>
 </tr>
 </thead>
 <tbody className="divide-y divide-border/60">
 {filteredCompletedOrders.map((order) => {
 const isExpanded = expandedOrderId === order.realId;
 const isMenuOpen = activeActionMenuId === order.realId;
 const itemCount = order.items.reduce((sum, i) => sum + i.quantity, 0);

 return (
 <tr key={order.realId} className="group hover:bg-white/[0.02] transition-colors">
 <td colSpan={7} className="p-0">
 {/* Linha Principal do Pedido */}
 <div 
 onClick={() => setExpandedOrderId(isExpanded ? null : order.realId)}
 className="flex items-center justify-between py-3 px-4 cursor-pointer select-none"
 >
 <div className="flex items-center gap-3 w-full">
 {/* ID */}
 <span className=" text-silver font-semibold w-24 shrink-0">
 #{order.id}
 </span>

 {/* Hora */}
 <span className="text-muted-foreground w-16 shrink-0 flex items-center gap-1">
 <Clock className="size-3 text-muted-foreground/70" />
 {order.time}
 </span>

 {/* Cliente */}
 <div className="w-48 shrink-0 truncate">
 <span className="font-medium text-white">{order.clientName}</span>
 {order.phone && <span className="text-[10px] text-muted-foreground block truncate">{order.phone}</span>}
 </div>

 {/* Itens Resumidos */}
 <div className="flex-1 min-w-0 truncate text-muted-foreground">
 <span className="text-silver font-medium">
 {order.items.length} {order.items.length === 1 ? 'item' : 'itens'} ({itemCount} un)
 </span>
 <span className="text-[11px] ml-2 text-muted-foreground/80 truncate">
 — {order.items.map(i => `${i.quantity}x ${i.flavor}`).join(', ')}
 </span>
 </div>

 {/* Total */}
 <span className=" font-semibold text-emerald-400 text-sm w-24 text-right shrink-0">
 {formatBRL(order.totalAmount)}
 </span>

 {/* Pagamento Badge */}
 <div className="w-24 text-center shrink-0">
 <span className="inline-block px-2 py-0.5 rounded text-[10px] font-semibold uppercase bg-elevated border border-border text-silver">
 {order.isFiado
 ? order.fiadoStatus === 'PENDENTE'
 ? `FIADO (${order.fiadoDueDateFormatted || 'A Receber'})`
 : `FIADO PAGO (${order.fiadoPaidMethod || 'PIX'})`
 : (order.paymentMethod || 'PIX')}
 </span>
 </div>

 {/* Menu de Ações (⋮) */}
 <div className="w-12 flex justify-end shrink-0 relative" onClick={(e) => e.stopPropagation()}>
 <button
 onClick={() => setActiveActionMenuId(isMenuOpen ? null : order.realId)}
 className="p-1.5 rounded-lg hover:bg-white/10 text-muted-foreground hover:text-white transition-colors cursor-pointer"
 title="Opções do pedido"
 >
 <MoreVertical className="size-4" />
 </button>

 {/* Menu Dropdown de Ações */}
 {isMenuOpen && (
 <div className="absolute right-0 top-8 z-50 bg-[#121212] border border-border rounded-xl shadow-2xl py-1.5 w-44 text-xs font-medium animate-in fade-in zoom-in-95 duration-150">
 <button
 onClick={() => {
 setExpandedOrderId(isExpanded ? null : order.realId);
 setActiveActionMenuId(null);
 }}
 className="w-full text-left px-3 py-2 hover:bg-white/10 flex items-center gap-2 text-silver cursor-pointer"
 >
 <Eye className="size-3.5 text-primary" />
 Ver detalhes
 </button>

 <button
 onClick={() => {
 updateStatus(order.realId, 'ENTREGUE');
 setActiveActionMenuId(null);
 }}
 className="w-full text-left px-3 py-2 hover:bg-white/10 flex items-center gap-2 text-amber-400 cursor-pointer"
 >
 <RotateCcw className="size-3.5" />
 Reabrir pedido
 </button>

 <button
 onClick={() => {
 navigator.clipboard.writeText(`Pedido #${order.id} - ${order.clientName} - Total ${formatBRL(order.totalAmount)}`);
 alert("Resumo do pedido copiado para a área de transferência!");
 setActiveActionMenuId(null);
 }}
 className="w-full text-left px-3 py-2 hover:bg-white/10 flex items-center gap-2 text-silver cursor-pointer"
 >
 <Copy className="size-3.5 text-blue-400" />
 Duplicar dados
 </button>

 <button
 onClick={() => {
 window.print();
 setActiveActionMenuId(null);
 }}
 className="w-full text-left px-3 py-2 hover:bg-white/10 flex items-center gap-2 text-silver cursor-pointer"
 >
 <Printer className="size-3.5 text-purple-400" />
 Imprimir
 </button>

 <div className="h-px bg-border my-1" />

 <button
 onClick={() => {
 setActiveActionMenuId(null);
 handleDeleteOrder(order.realId);
 }}
 className="w-full text-left px-3 py-2 hover:bg-red-500/10 flex items-center gap-2 text-red-400 cursor-pointer"
 >
 <Trash2 className="size-3.5" />
 Excluir pedido (Restaurar estoque)
 </button>
 </div>
 )}
 </div>
 </div>
 </div>

 {/* Detalhes Expandidos (Inline Drawer) */}
 {isExpanded && (
 <div className="bg-elevated/40 border-t border-border/80 p-4 space-y-3 animate-in fade-in duration-200">
 <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
 {/* Lista de Itens */}
 <div className="bg-card/70 border border-border/60 rounded-xl p-3 space-y-2">
 <span className="text-[10px] uppercase font-semibold text-muted-foreground tracking-wider block">Itens Solicitados</span>
 <div className="space-y-1.5">
 {order.items.map((item, idx) => (
 <div key={idx} className="flex justify-between items-center text-xs">
 <span className="text-silver font-medium">{item.quantity}x {item.flavor}</span>
 <span className="text-muted-foreground text-[11px]">{item.model}</span>
 </div>
 ))}
 </div>
 </div>

 {/* Endereço e Cliente */}
 <div className="bg-card/70 border border-border/60 rounded-xl p-3 space-y-2">
 <span className="text-[10px] uppercase font-semibold text-muted-foreground tracking-wider block">Entrega</span>
 <div className="flex items-start gap-1.5 text-silver">
 <MapPin className="size-3.5 text-primary shrink-0 mt-0.5" />
 <span className="leading-snug">{order.address || 'Endereço não informado'}</span>
 </div>
 </div>

 {/* Informações Financeiras & Comprovante */}
 <div className="bg-card/70 border border-border/60 rounded-xl p-3 space-y-2 flex flex-col justify-between">
 <div>
 <span className="text-[10px] uppercase font-semibold text-muted-foreground tracking-wider block">Pagamento</span>
 <div className="flex items-center justify-between mt-1">
 <span className="text-silver font-medium">{order.paymentMethod}</span>
 <span className="text-emerald-400 font-semibold">{formatBRL(order.totalAmount)}</span>
 </div>
 </div>

 {order.receiptUrl && (
 <a 
 href={order.receiptUrl} 
 target="_blank" 
 rel="noopener noreferrer"
 className="inline-flex items-center justify-center gap-1.5 bg-elevated hover:bg-white/10 text-xs text-silver px-3 py-1.5 rounded-lg border border-border transition-colors mt-2"
 >
 <ReceiptText className="size-3.5" />
 Ver Comprovante Anexado
 </a>
 )}
 </div>
 </div>
 </div>
 )}
 </td>
 </tr>
 );
 })}
 </tbody>
 </table>
 </div>
 )}
 </div>
 </div>
 )}

 {/* Conteúdo da Aba: FIADOS (VENDAS A RECEBER & CONTROLE DE CAIXA REAL) */}
 {activeTab === 'fiados' && (
 <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-5 custom-scrollbar">
 {/* Top Banner - 2 KPIs de Fiados no padrão do sistema */}
 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
 <div className="bg-card border border-border rounded-2xl p-4 flex flex-col justify-between">
 <span className="text-xs uppercase text-muted-foreground font-semibold tracking-wider">Total a Receber em Fiados</span>
 <div className="text-2xl font-bold text-white mt-1">
 {formatBRL(totalFiadoPendingAmount)}
 </div>
 <p className="text-xs text-muted-foreground mt-1">{pendingFiadoOrders.length} {pendingFiadoOrders.length === 1 ? 'pedido pendente' : 'pedidos pendentes'}</p>
 </div>

 <div className="bg-card border border-border rounded-2xl p-4 flex flex-col justify-between">
 <span className="text-xs uppercase text-muted-foreground font-semibold tracking-wider">Fiados Concluídos (Caixa Real)</span>
 <div className="text-2xl font-bold text-emerald-400 mt-1">
 {formatBRL(totalFiadoPaidAmount)}
 </div>
 <p className="text-xs text-muted-foreground mt-1">{paidFiadoOrders.length} {paidFiadoOrders.length === 1 ? 'pedido pago' : 'pedidos pagos'}</p>
 </div>
 </div>

 {/* Barra de Busca + Filtros de Status dos Fiados */}
 <div className="bg-card border border-border rounded-2xl p-3 flex flex-col lg:flex-row items-center justify-between gap-3">
 <div className="relative flex-1 w-full">
 <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
 <input
 type="text"
 value={fiadoSearchQuery}
 onChange={(e) => setFiadoSearchQuery(e.target.value)}
 placeholder="Buscar cliente fiado por nome, telefone, data de pagamento (ex: 15/11), sabor ou ID..."
 className="w-full bg-[#0f0f0f] border border-white/10 rounded-xl pl-9 pr-4 py-2.5 text-xs text-white placeholder:text-muted-foreground focus:outline-none focus:border-emerald-500/50 transition-all shadow-inner"
 />
 </div>

 <div className="flex flex-wrap items-center gap-1.5 w-full lg:w-auto justify-end">
 <button
 onClick={() => setFiadoStatusFilter('PENDENTE')}
 className={`px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
 fiadoStatusFilter === 'PENDENTE'
 ? 'bg-white/20 text-white border border-white/30'
 : 'bg-[#0f0f0f] text-silver border border-white/10 hover:border-white/20'
 }`}
 >
 <span>A Receber ({pendingFiadoOrders.length})</span>
 </button>
 <button
 onClick={() => setFiadoStatusFilter('PAGO')}
 className={`px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
 fiadoStatusFilter === 'PAGO'
 ? 'bg-white/20 text-white border border-white/30'
 : 'bg-[#0f0f0f] text-silver border border-white/10 hover:border-white/20'
 }`}
 >
 <span>Pagos ({paidFiadoOrders.length})</span>
 </button>
 <button
 onClick={() => setFiadoStatusFilter('TODOS')}
 className={`px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
 fiadoStatusFilter === 'TODOS'
 ? 'bg-white/15 text-white border border-white/30'
 : 'bg-[#0f0f0f] text-silver border border-white/10 hover:border-white/20'
 }`}
 >
 Todos ({allFiadoOrders.length})
 </button>
 </div>
 </div>

 {/* Lista de Clientes Fiados */}
 {filteredFiadoOrders.length === 0 ? (
 <div className="bg-card border border-border rounded-2xl py-16 px-4 text-center flex flex-col items-center justify-center gap-3">
 <BookOpen className="size-10 text-amber-400/30" />
 <div className="space-y-1">
 <p className="text-sm font-bold text-white">Nenhum registro de fiado encontrado neste filtro</p>
 <p className="text-xs text-muted-foreground">
 Para lançar uma venda a fiado, clique em <b>+ Registrar Venda</b> e selecione a forma de pagamento <b>Fiado</b>.
 </p>
 </div>
 </div>
 ) : (
 <div className="space-y-3">
 {filteredFiadoOrders.map((order) => {
 const isPending = order.fiadoStatus === 'PENDENTE';
 const amountOwed = order.fiadoAmountOwed || order.totalAmount;
 const isProcessing = processingFiadoId === order.realId;
 const isEditing = editingFiadoId === order.realId;
 const cleanPhone = (order.phone || '').replace(/\D/g, '');
 const whatsappPhone = cleanPhone ? (cleanPhone.startsWith('55') ? cleanPhone : `55${cleanPhone}`) : '';
 const itemsSummary = order.items.map(i => `${i.quantity}x ${i.flavor} (${i.model})`).join(', ');
 const whatsappMessage = (order.fiadoUpfrontPaid && order.fiadoUpfrontPaid > 0)
 ? `Olá ${order.clientName}! Tudo bem? Passando para lembrar do valor restante referente ao seu pedido #${order.id} (${itemsSummary}). Foi paga a entrada de ${formatBRL(order.fiadoUpfrontPaid)} e ficou o restante de ${formatBRL(amountOwed)} combinado para ${order.fiadoDueDateFormatted || 'hoje'}. Posso te enviar a chave Pix?`
 : `Olá ${order.clientName}! Tudo bem? Passando para lembrar do pagamento referente ao seu pedido #${order.id} (${itemsSummary}) no valor de ${formatBRL(amountOwed)}, combinado para ${order.fiadoDueDateFormatted || 'hoje'}. Posso te enviar a chave Pix?`;
 const payMethodChoice = selectedFiadoPayMethod[order.realId] || 'PIX';

 return (
 <div
 key={order.realId}
 className={`bg-card border rounded-2xl p-4 sm:p-5 transition-all ${
 !isPending
 ? 'border-emerald-500/20 bg-emerald-500/[0.02]'
 : 'border-border hover:border-white/20'
 }`}
 >
 <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
 {/* Coluna 1: Cliente, Telefone & Contato Rápido */}
 <div className="space-y-2 min-w-0 flex-1">
 <div className="flex flex-wrap items-center gap-2">
 <span className="text-[11px] font-bold text-muted-foreground bg-white/5 px-2 py-0.5 rounded-md border border-white/10">
 #{order.id}
 </span>
 <h3 className="text-base font-bold text-white truncate">
 {order.clientName}
 </h3>
 {isPending ? (
 <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-white/5 border border-white/10 text-silver">
 Pendente
 </span>
 ) : (
 <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
 Pago ({order.fiadoPaidMethod || 'PIX'})
 </span>
 )}
 </div>

 {/* Telefone + Botão WhatsApp */}
 <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
 {order.phone ? (
 <>
 <span className="inline-flex items-center gap-1.5 text-xs font-medium text-silver bg-[#121212] px-3 py-1.5 rounded-xl border border-white/10">
 <Phone className="size-3.5 text-muted-foreground" />
 {order.phone}
 </span>
 <a
 href={`https://wa.me/${whatsappPhone}?text=${encodeURIComponent(whatsappMessage)}`}
 target="_blank"
 rel="noopener noreferrer"
 className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-white border border-white/10 text-xs font-semibold transition-all cursor-pointer"
 >
 <span>Chamar no WhatsApp</span>
 </a>
 </>
 ) : (
 <span className="text-xs text-muted-foreground italic">
 Sem telefone cadastrado
 </span>
 )}
 <span className="text-[11px] text-muted-foreground">
 • Pedido de {new Date(order.createdAt).toLocaleDateString('pt-BR')} às {order.time}
 </span>
 </div>

 {/* Itens Comprados */}
 <div className="text-xs text-silver/90 bg-[#0d0d0d] border border-white/5 rounded-xl px-3 py-2 flex flex-wrap items-center gap-2">
 <span className="text-[10px] uppercase font-bold text-muted-foreground">Itens:</span>
 <span>{itemsSummary}</span>
 </div>
 </div>

 {/* Coluna 2: Dia que vai pagar & Valor do Pedido */}
 <div className="flex items-center gap-3 bg-[#0f0f0f] border border-white/10 rounded-xl px-4 py-3 shrink-0">
 <div className="pr-3 border-r border-white/10">
 <span className="text-[10px] uppercase font-semibold text-muted-foreground block">
 Dia do Pagamento
 </span>
 <div className="text-sm font-bold text-white mt-0.5">
 {order.fiadoDueDateFormatted || 'Não informado'}
 </div>
 {!isPending && order.fiadoPaidAt && (
 <span className="text-[10px] text-muted-foreground block">
 Pago em {new Date(order.fiadoPaidAt).toLocaleDateString('pt-BR')}
 </span>
 )}
 </div>

 <div>
 <span className="text-[10px] uppercase font-semibold text-muted-foreground block">
 {order.fiadoUpfrontPaid && order.fiadoUpfrontPaid > 0 ? "Restante a Pagar" : "Valor a Pagar"}
 </span>
 <div className="text-lg font-bold text-amber-400 mt-0.5">
 {formatBRL(amountOwed)}
 </div>
 {(order.fiadoUpfrontPaid ?? 0) > 0 && (
 <span className="text-[10px] text-emerald-400 block font-medium">
 (Entrada: {formatBRL(order.fiadoUpfrontPaid || 0)} paga)
 </span>
 )}
 </div>
 </div>

 {/* Coluna 3: Botão de Confirmar Pagamento e Excluir Fiado */}
 <div className="flex flex-col gap-2 shrink-0 min-w-[205px]">
 {isPending ? (
 <>
 <div className="flex items-center gap-1 bg-[#0f0f0f] p-1 rounded-xl border border-white/10">
 {(['PIX', 'DINHEIRO', 'CARTAO'] as const).map((m) => (
 <button
 key={m}
 type="button"
 onClick={() => setSelectedFiadoPayMethod(prev => ({ ...prev, [order.realId]: m }))}
 className={`flex-1 py-1 rounded-lg text-[10px] font-bold transition-all cursor-pointer ${
 payMethodChoice === m
 ? 'bg-white/15 text-white border border-white/30'
 : 'text-muted-foreground hover:text-white'
 }`}
 >
 {m === 'CARTAO' ? 'Cartão' : m === 'DINHEIRO' ? 'Dinheiro' : 'Pix'}
 </button>
 ))}
 </div>
 <button
 disabled={isProcessing}
 onClick={() => handleConfirmFiadoPayment(order)}
 className="w-full py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
 >
 <CheckCircle2 className="size-4" />
 <span>{isProcessing ? 'Processando...' : 'Confirmar que foi Pago'}</span>
 </button>
 <button
 type="button"
 disabled={isProcessing}
 onClick={() => handleDeleteFiadoOrder(order)}
 className="w-full py-1.5 px-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 hover:text-rose-300 border border-rose-500/20 hover:border-rose-500/40 font-semibold text-[11px] flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
 title="Excluir este fiado, desconsiderar do financeiro e devolver os produtos ao estoque"
 >
 <Trash2 className="size-3.5" />
 <span>Excluir Fiado (Voltar Estoque)</span>
 </button>
 </>
 ) : (
 <div className="flex flex-col items-end gap-1.5">
 <div className="w-full py-2 px-3 rounded-xl bg-white/5 border border-white/10 text-zinc-300 text-xs font-semibold flex items-center justify-center gap-1.5">
 <CheckCircle2 className="size-4 text-emerald-400" />
 <span>Registrado no Caixa</span>
 </div>
 <div className="flex items-center justify-between w-full gap-2 px-1">
 <button
 type="button"
 disabled={isProcessing}
 onClick={() => handleReopenFiadoPayment(order)}
 className="text-[11px] text-muted-foreground hover:text-white flex items-center gap-1 cursor-pointer px-2 py-1 disabled:opacity-50"
 >
 <RotateCcw className="size-3" />
 <span>Desfazer</span>
 </button>
 <button
 type="button"
 disabled={isProcessing}
 onClick={() => handleDeleteFiadoOrder(order)}
 className="text-[11px] text-rose-400/80 hover:text-rose-300 flex items-center gap-1 cursor-pointer px-2 py-1 disabled:opacity-50"
 title="Excluir fiado e devolver produtos ao estoque"
 >
 <Trash2 className="size-3" />
 <span>Excluir</span>
 </button>
 </div>
 </div>
 )}
 </div>
 </div>
 </div>
 );
 })}
 </div>
 )}
 </div>
 )}

 {/* Modal de Despacho Logístico Seguro */}
 {selectedOrderForDispatch && (() => {
 const targetOrder = orders.find(o => o.realId === selectedOrderForDispatch);
 const isNational = Boolean(
 targetOrder?.address?.includes('[ENVIO NACIONAL') ||
 targetOrder?.paymentMethod?.toLowerCase().includes('nacional')
 );

 return (
 <div className="absolute inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
 <div className="bg-[#121212] border border-border rounded-2xl w-full max-w-md shadow-2xl p-6 relative animate-in fade-in zoom-in-95 duration-200">
 <button 
 onClick={() => {
 setSelectedOrderForDispatch(null);
 setIsDispatching(false);
 }}
 disabled={isDispatching}
 className="absolute top-4 right-4 text-muted-foreground hover:text-white transition-colors cursor-pointer"
 >
 <X className="size-5" />
 </button>
 
 <div className="flex items-center gap-3 mb-2">
 <div className="bg-primary/20 p-2 rounded-lg text-primary">
 <Truck className="size-5" />
 </div>
 <div>
 <h2 className="text-xl font-semibold">Despacho Logístico</h2>
 {targetOrder && (
 <p className="text-xs text-silver mt-0.5">Pedido #{targetOrder.id} • {targetOrder.clientName}</p>
 )}
 </div>
 </div>
 
 {isNational ? (
 <div className="my-4 p-3.5 bg-blue-500/10 border border-blue-500/30 rounded-xl space-y-1.5">
 <div className="flex items-center gap-2 text-blue-400 font-semibold text-xs">
 <Package className="size-4 shrink-0" />
 <span>Envio Nacional (Correios / Sedex / PAC)</span>
 </div>
 <p className="text-[11px] text-silver leading-relaxed">
 Este pedido é nacional. O disparo automático de motoboy local no WhatsApp está <b>bloqueado por segurança</b> para não confundir o cliente com mensagens de entrega imediata.
 </p>
 </div>
 ) : (
 <div className="my-4 space-y-3">
 <p className="text-sm text-muted-foreground">
 Este pedido está pronto para entrega. Escolha a modalidade de envio:
 </p>

 {/* Toggle seguro de notificação no WhatsApp */}
 <label className="flex items-start gap-2.5 p-3 rounded-xl bg-card border border-border/80 cursor-pointer hover:border-primary/40 transition-colors select-none">
 <input 
 type="checkbox"
 checked={notifyCustomerOnDispatch}
 onChange={(e) => setNotifyCustomerOnDispatch(e.target.checked)}
 disabled={isDispatching}
 className="mt-0.5 rounded border-silver/30 text-primary focus:ring-0 focus:ring-offset-0 cursor-pointer"
 />
 <div className="text-xs">
 <span className="font-semibold text-white block">
 Avisar cliente no WhatsApp agora
 </span>
 <span className="text-[11px] text-muted-foreground">
 Envia: <i>"seu pedido já saiu para entrega!"</i>
 </span>
 </div>
 </label>
 </div>
 )}

 <div className="flex flex-col gap-3 mt-2">
 {isNational ? (
 <button 
 disabled={isDispatching}
 onClick={async () => {
 setIsDispatching(true);
 await updateStatus(selectedOrderForDispatch, 'EM_ROTA', 'proprio', { notifyWhatsApp: false });
 setSelectedOrderForDispatch(null);
 setIsDispatching(false);
 }}
 className="flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-400 text-black font-bold p-3.5 rounded-xl transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-[0_0_15px_rgba(16,185,129,0.2)]"
 >
 <CheckCircle2 className="size-4" />
 {isDispatching ? 'Despachando...' : 'Confirmar Despacho (Postado nos Correios)'}
 </button>
 ) : (
 <>
 <button 
 disabled={isDispatching}
 onClick={async () => {
 setIsDispatching(true);
 await updateStatus(selectedOrderForDispatch, 'EM_ROTA', 'proprio', { notifyWhatsApp: notifyCustomerOnDispatch });
 setSelectedOrderForDispatch(null);
 setIsDispatching(false);
 }}
 className="flex items-center gap-4 bg-elevated hover:bg-white/10 border border-border p-4 rounded-xl transition-all group cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
 >
 <div className="bg-white/5 p-2 rounded-lg group-hover:bg-white/10 transition-colors">
 <Bike className="size-5 text-white" />
 </div>
 <div className="text-left">
 <h3 className="font-semibold text-white">Entregador Próprio da Casa</h3>
 <p className="text-xs text-muted-foreground mt-0.5">Motoboy exclusivo (sem rastreio)</p>
 </div>
 </button>

 <button 
 disabled={isDispatching}
 onClick={async () => {
 setIsDispatching(true);
 await updateStatus(selectedOrderForDispatch, 'EM_ROTA', 'uber', { notifyWhatsApp: notifyCustomerOnDispatch });
 setSelectedOrderForDispatch(null);
 setIsDispatching(false);
 }}
 className="flex items-center gap-4 bg-[#0F0F0F] hover:bg-[#1A1A1A] border border-[#2A2A2A] hover:border-green-500/50 p-4 rounded-xl transition-all group cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
 >
 <div className="bg-black p-2 rounded-lg">
 <div className="w-5 h-5 bg-white rounded-sm" />
 </div>
 <div className="text-left">
 <h3 className="font-semibold text-white">Uber Direct</h3>
 <p className="text-xs text-muted-foreground mt-0.5">Integração API com Rastreio em Tempo Real</p>
 </div>
 </button>
 </>
 )}
 </div>
 </div>
 </div>
 );
 })()}
      </div>
    </>
  );
}

function getRelativeTime(dateString: string): string {
 try {
 const date = new Date(dateString);
 const now = new Date();
 const diffMs = now.getTime() - date.getTime();
 const diffMin = Math.floor(diffMs / 60000);
 
 if (diffMin < 1) return"agora mesmo";
 if (diffMin < 60) return `há ${diffMin} min`;
 const diffHours = Math.floor(diffMin / 60);
 if (diffHours < 24) return `há ${diffHours} h`;
 return date.toLocaleDateString('pt-BR');
 } catch {
 return"";
 }
}

function OrderCard({ 
 order, 
 onUpdate, 
 onDispatchClick,
 onDelete,
 onGrantDiscount,
 onOpenWhatsAppDiscount
}: { 
 order: AdminOrder; 
 onUpdate: (realId: string, s: AdminOrder['status']) => void;
 onDispatchClick: () => void;
 onDelete: (realId: string) => void;
 onGrantDiscount: (realId: string) => void;
 onOpenWhatsAppDiscount: (realId: string) => void;
}) {
 const getProgressColor = (status: AdminOrder['status']) => {
 if (status === 'AGUARDANDO_PAGAMENTO') return 'bg-white/30 w-1/4';
 if (status === 'PREPARANDO') return 'bg-amber-500 w-2/4 shadow-[0_0_10px_rgba(245,158,11,0.2)]';
 if (status === 'EM_ROTA') return 'bg-blue-500 w-3/4 shadow-[0_0_10px_rgba(59,130,246,0.2)]';
 return 'bg-emerald-500 w-full shadow-[0_0_10px_rgba(16,185,129,0.2)]';
 };

 return (
 <div className="bg-[#0b0b0b] border border-[#1f1f1f] hover:border-emerald-500/30 hover:-translate-y-0.5 hover:shadow-[0_8px_30px_rgb(0,0,0,0.4)] rounded-2xl p-5 flex flex-col gap-4 transition-all duration-300 relative group">
 
 {/* Barra de Progresso Superior */}
 <div className="w-full h-1 bg-[#161616] rounded-full overflow-hidden mb-1">
 <div className={`h-full ${getProgressColor(order.status)} transition-all duration-500`} />
 </div>

 <div className="flex items-start justify-between gap-2">
 <div>
 <span className="text-[9px] uppercase tracking-wider text-white/30 font-bold">Pedido #{order.id}</span>
 <h4 className="font-bold text-base text-white/90 group-hover:text-white transition-colors mt-0.5">{order.clientName}</h4>
 {order.phone && (
 <a 
 href={`https://wa.me/${order.phone.replace(/\D/g, '')}`} 
 target="_blank" 
 rel="noopener noreferrer"
 className="inline-flex items-center gap-1 text-[11px] text-emerald-400 hover:text-emerald-300 font-semibold mt-0.5 hover:underline"
 title="Clique para abrir conversa no WhatsApp"
 >
 📱 {order.phone}
 </a>
 )}
 </div>
 <div className="flex items-center gap-2 shrink-0">
 <div className="flex items-center gap-1.5 text-white/40 text-[10px] font-semibold tracking-wider uppercase bg-[#141414] border border-[#222] px-2.5 py-1 rounded-lg shrink-0">
 <Clock className="size-3" />
 {getRelativeTime(order.createdAt)}
 </div>
 <button
 onClick={() => onDelete(order.realId)}
 className="p-1.5 text-white/30 hover:text-red-400 hover:bg-red-500/10 rounded-lg border border-transparent hover:border-red-500/20 transition-all cursor-pointer"
 title="Excluir este pedido (Devolver ao Estoque)"
 >
 <Trash2 className="size-3.5" />
 </button>
 </div>
 </div>

 {/* Badge Fiado no Card do Kanban */}
 {order.isFiado && (
 <div className="p-2.5 rounded-xl flex items-center justify-between gap-2 border border-white/10 bg-white/[0.03]">
 <div className="flex flex-col">
 <span className="font-semibold text-xs text-white">
 {order.fiadoStatus === 'PENDENTE' ? 'Venda a Fiado' : 'Fiado Quitado'}
 </span>
 <span className="text-[11px] text-muted-foreground mt-0.5">
 {order.fiadoStatus === 'PENDENTE'
 ? `Data de pagamento: ${order.fiadoDueDateFormatted || 'Não informada'}`
 : `Pago via ${order.fiadoPaidMethod || 'PIX'}`}
 </span>
 </div>
 </div>
 )}

 {/* 🏷️ MÓDULO DE DECISÃO DO DONO: ALERTA DE SOLICITAÇÃO DE DESCONTO */}
 {order.requestedDiscount && (
 <div className="bg-amber-500/10 border border-amber-500/30 p-3 rounded-xl flex flex-col gap-2 animate-pulse">
 <div className="flex items-center justify-between">
 <span className="text-amber-400 font-bold text-[11px] flex items-center gap-1.5">
 🏷️ SOLICITOU DESCONTO
 </span>
 <span className="text-[9px] text-amber-300/70 font-semibold">Decisão do Dono</span>
 </div>

 <div className="grid grid-cols-2 gap-1.5 pt-0.5">
 <button
 onClick={() => onGrantDiscount(order.realId)}
 className="bg-emerald-500 hover:bg-emerald-400 text-black text-[10px] font-bold py-2 px-2 rounded-lg transition-all text-center cursor-pointer shadow-sm active:scale-95"
 >
 🟢 10% Desconto
 </button>
 <button
 onClick={() => onOpenWhatsAppDiscount(order.realId)}
 className="bg-[#25D366] hover:bg-[#20bd5a] text-black text-[10px] font-bold py-2 px-2 rounded-lg transition-all text-center cursor-pointer shadow-sm active:scale-95"
 >
 💬 Negociar via WhatsApp
 </button>
 </div>
 </div>
 )}

 {/* Itens do Pedido */}
 <div className="flex flex-col gap-3 py-1">
 <div className="text-[9px] font-bold tracking-wider text-white/30 uppercase">Itens</div>
 {order.items.map((item, idx) => {
 const itemPrice = item.price || 0;
 const itemSubtotal = itemPrice * (item.quantity || 1);
 return (
 <div key={idx} className="flex items-center justify-between text-xs py-1 border-b border-white/5 last:border-0 gap-2">
 <div className="flex gap-2 text-xs items-center min-w-0">
 <span className="text-emerald-400 font-bold text-xs shrink-0 select-none">{item.quantity}x</span>
 <div className="flex flex-col min-w-0">
 <span className="font-semibold text-white/80 truncate">{item.flavor}</span>
 <span className="text-[10px] text-white/40 mt-0.5 truncate">{item.model}</span>
 </div>
 </div>
 {itemPrice > 0 && (
 <div className="text-right shrink-0">
 <span className=" text-xs font-semibold text-white/90">
 {formatBRL(itemSubtotal)}
 </span>
 {item.quantity > 1 && (
 <span className="text-[9px] text-white/40 block">
 ({formatBRL(itemPrice)} cada)
 </span>
 )}
 </div>
 )}
 </div>
 );
 })}
 </div>

 {/* Endereço e Taxa de Entrega */}
 <div className="flex flex-col gap-2 bg-[#121212]/40 p-3 rounded-xl border border-white/5">
 {(order.address.includes("[ENVIO NACIONAL") || order.address.includes("[NACIONAL")) && (
 <div className="flex items-center justify-between px-2 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-bold">
 <span>🇧🇷 ENVIO NACIONAL (CORREIOS)</span>
 <span className="text-[9px] text-amber-400/80 uppercase">Fora de SP</span>
 </div>
 )}
 <div className="flex items-start justify-between gap-2 text-xs text-white/60">
 <div className="flex items-start gap-2 min-w-0 flex-1">
 <MapPin className="size-3.5 shrink-0 mt-0.5 text-white/40" />
 <span className="leading-snug">{order.address}</span>
 </div>
 </div>

 {/* Badge da Taxa de Entrega */}
 <div className="flex items-center justify-between pt-1 border-t border-white/5 text-[11px]">
 <span className="text-white/40 flex items-center gap-1 font-medium">
 {(order.address.includes("[ENVIO NACIONAL") || order.address.includes("[NACIONAL")) ? (
 <>
 <Truck className="size-3 text-amber-400" /> Frete Correios:
 </>
 ) : (
 <>
 <Bike className="size-3 text-emerald-400" /> Taxa de Entrega:
 </>
 )}
 </span>
 <span className={`font-semibold px-2 py-0.5 rounded-md text-[10px] ${
 order.shippingFee > 0 
 ? 'bg-emerald-500/10 border border-emerald-500/20 text-emerald-400' 
 : 'bg-blue-500/10 border border-blue-500/20 text-blue-400'
 }`}>
 {order.shippingFee > 0 ? formatBRL(order.shippingFee) : 'Grátis'}
 </span>
 </div>
 </div>

 {/* Total e Comprovante */}
 <div className="flex items-center justify-between border-t border-[#1a1a1a] pt-3.5">
 <div className="flex flex-col">
 <span className="text-[9px] uppercase text-white/40 tracking-wider font-semibold">Total ({order.paymentMethod})</span>
 <span className=" font-bold text-base text-emerald-400 mt-0.5">{formatBRL(order.totalAmount)}</span>
 </div>
 
 {order.receiptUrl && (
 <a 
 href={order.receiptUrl} 
 target="_blank" 
 rel="noopener noreferrer" 
 className="flex items-center gap-1.5 text-[11px] font-semibold text-white/70 hover:text-white transition-colors bg-[#161616] hover:bg-[#222] px-2.5 py-1.5 rounded-lg border border-[#2e2e2e]"
 >
 <ReceiptText className="size-3.5" />
 Recibo
 </a>
 )}
 </div>

 {/* Ações baseadas no Status */}
 <div className="mt-1 flex flex-col gap-2">
 {order.status === 'AGUARDANDO_PAGAMENTO' && (
 <div className="flex flex-col gap-2">
 <button 
 onClick={() => onUpdate(order.realId, 'PREPARANDO')}
 className="w-full bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/20 text-xs font-bold py-2.5 rounded-xl transition-all cursor-pointer shadow-[0_4px_15px_rgba(16,185,129,0.05)] active:scale-[0.98]"
 >
 ✓ Confirmar Pagamento (Pix Caiu)
 </button>
 {order.phone && (
 <a
 href={`https://wa.me/${order.phone.replace(/\D/g, '')}?text=${encodeURIComponent(`Oi ${order.clientName}, tudo certo? Estou verificando o seu pagamento do pedido #${order.id}, consegue me mandar o comprovante?`)}`}
 target="_blank"
 rel="noopener noreferrer"
 className="w-full bg-[#161616] hover:bg-[#222] text-white/60 hover:text-white text-xs font-semibold py-2.5 rounded-xl border border-[#2e2e2e] transition-colors cursor-pointer flex items-center justify-center gap-2"
 >
 💬 Verificar Pix no WhatsApp
 </a>
 )}
 <button 
 onClick={() => onDelete(order.realId)}
 className="w-full bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 text-xs font-bold py-2.5 rounded-xl transition-all cursor-pointer flex items-center justify-center gap-2 active:scale-[0.98]"
 >
 <Trash2 className="size-3.5" />
 Recusar Pedido (Devolver Estoque)
 </button>
 </div>
 )}

 {order.status === 'PREPARANDO' && (
 <div className="flex gap-2">
 <button 
 onClick={() => onDelete(order.realId)}
 className="bg-[#161616] hover:bg-red-500/10 text-white/60 hover:text-red-400 text-xs font-semibold px-3 py-2.5 rounded-xl border border-[#2e2e2e] hover:border-red-500/30 transition-colors shrink-0 cursor-pointer flex items-center gap-1.5"
 title="Cancelar venda e devolver itens ao estoque"
 >
 ← Voltar
 </button>
 <button 
 onClick={() => onUpdate(order.realId, 'EM_ROTA')}
 className="flex-1 bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold py-2.5 rounded-xl transition-all shadow-[0_0_15px_rgba(16,185,129,0.15)] flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98]"
 >
 Despachar →
 </button>
 <button
 onClick={() => onDelete(order.realId)}
 className="px-3 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 text-xs font-bold py-2.5 rounded-xl transition-all cursor-pointer flex items-center justify-center shrink-0 active:scale-[0.98]"
 title="Excluir Venda (Devolver Estoque)"
 >
 <Trash2 className="size-3.5" />
 </button>
 </div>
 )}

 {order.status === 'EM_ROTA' && (
 <div className="flex gap-2">
 <button 
 onClick={() => onUpdate(order.realId, 'PREPARANDO')}
 className="bg-[#161616] hover:bg-[#222] text-white/60 hover:text-white text-xs font-semibold px-3 py-2.5 rounded-xl border border-[#2e2e2e] transition-colors shrink-0 cursor-pointer"
 title="Voltar status"
 >
 ← Voltar
 </button>
 <button 
 onClick={() => onUpdate(order.realId, 'ENTREGUE')}
 className="flex-1 bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold py-2.5 rounded-xl transition-all shadow-[0_0_15px_rgba(16,185,129,0.15)] flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98]"
 >
 ✓ Marcar Entregue
 </button>
 <button
 onClick={() => onDelete(order.realId)}
 className="px-3 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 text-xs font-bold py-2.5 rounded-xl transition-all cursor-pointer flex items-center justify-center shrink-0 active:scale-[0.98]"
 title="Excluir Venda (Devolver Estoque)"
 >
 <Trash2 className="size-3.5" />
 </button>
 </div>
 )}

 {order.status === 'ENTREGUE' && (
 <div className="flex gap-2">
 <button 
 onClick={() => onUpdate(order.realId, 'EM_ROTA')}
 className="bg-[#161616] hover:bg-[#222] text-white/60 hover:text-white text-xs font-semibold px-3 py-2.5 rounded-xl border border-[#2e2e2e] transition-colors shrink-0 cursor-pointer"
 title="Voltar para Rota"
 >
 ← Voltar
 </button>
 <button 
 onClick={() => onUpdate(order.realId, 'CONCLUIDO')}
 className="flex-1 bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold py-2.5 rounded-xl transition-all shadow-[0_0_15px_rgba(16,185,129,0.25)] flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98]"
 >
 ✓ Concluir
 </button>
 <button
 onClick={() => onDelete(order.realId)}
 className="px-3 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 text-xs font-bold py-2.5 rounded-xl transition-all cursor-pointer flex items-center justify-center shrink-0 active:scale-[0.98]"
 title="Excluir Venda (Devolver Estoque)"
 >
 <Trash2 className="size-3.5" />
 </button>
 </div>
 )}

 {order.status === 'CONCLUIDO' && (
 <div className="flex gap-2">
 <button 
 onClick={() => onUpdate(order.realId, 'ENTREGUE')}
 className="flex-1 bg-[#161616] hover:bg-[#222] text-white/50 hover:text-white text-[11px] font-semibold py-2.5 rounded-xl border border-[#2e2e2e] transition-colors cursor-pointer"
 >
 Reabrir Pedido
 </button>
 <button
 onClick={() => onDelete(order.realId)}
 className="px-3 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 text-xs font-bold py-2.5 rounded-xl transition-all cursor-pointer flex items-center justify-center shrink-0 active:scale-[0.98]"
 title="Excluir Venda (Devolver Estoque)"
 >
 <Trash2 className="size-3.5" />
 </button>
 </div>
 )}
 </div>
 </div>
 );
}
