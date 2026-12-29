import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { 
  Zap, 
  ArrowRight, 
  MessageCircle, 
  CheckCircle2, 
  Wallet, 
  TrendingUp, 
  MessageSquare, 
  Users, 
  Package, 
  Bell, 
  BarChart3, 
  ChevronDown, 
  ShieldCheck, 
  Star,
  Sparkles,
  Smartphone,
  ExternalLink,
  Flame,
  ShoppingBag,
  Store,
  Layers,
  Check,
  Clock,
  Truck,
  AlertCircle,
  RefreshCw,
  SlidersHorizontal,
  Monitor,
  Menu,
  X
} from 'lucide-react';

function InstagramIcon({ className = "size-5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5"/>
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/>
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5"/>
    </svg>
  );
}

// Componente inteligente: Se o print real existir em /prints/, exibe a imagem. Senão, exibe o mockup nativo.
function ScreenshotOrFallback({
  src,
  alt,
  fallback,
  className = "w-full rounded-2xl border border-white/20 shadow-[0_0_40px_rgba(255,255,255,0.08)]"
}: {
  src: string;
  alt: string;
  fallback?: React.ReactNode;
  className?: string;
}) {
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState(false);

  return (
    <div className="relative w-full">
      {!error && (
        <img
          src={src}
          alt={alt}
          onLoad={() => setLoaded(true)}
          onError={() => setError(true)}
          className={`${className} ${loaded ? 'block' : 'hidden'}`}
        />
      )}
      {(!loaded || error) && (fallback || (
        <div className="h-64 bg-[#0a0a0c] flex items-center justify-center text-white/40 text-xs font-mono">
          Visualização do Sistema
        </div>
      ))}
    </div>
  );
}

export function LandingPage() {
  useEffect(() => {
    document.title = 'SMK System | Gestão Completa, Catálogo Digital & Vendas';
  }, []);

  // FAQ Accordion State
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const toggleFaq = (idx: number) => {
    setOpenFaq(openFaq === idx ? null : idx);
  };

  const whatsappLink = "https://wa.me/5511977300561?text=Ol%C3%A1!%20Vi%20a%20p%C3%A1gina%20do%20SMK%20System%20e%20quero%20tirar%20algumas%20d%C3%BAvidas%20sobre%20o%20sistema.";

  return (
    <div id="topo" className="min-h-screen bg-[#050505] text-white font-sans antialiased relative selection:bg-white/20 selection:text-white overflow-x-hidden">
      
      {/* Ambient White Glowing Neons */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[900px] h-[500px] bg-white/[0.04] blur-[180px] rounded-full pointer-events-none" />
      <div className="absolute top-[1400px] left-1/4 -translate-x-1/2 w-[600px] h-[600px] bg-white/[0.02] blur-[200px] rounded-full pointer-events-none" />
      <div className="absolute top-[2800px] right-1/4 translate-x-1/2 w-[700px] h-[700px] bg-white/[0.03] blur-[220px] rounded-full pointer-events-none" />
      <div className="absolute top-[4400px] left-1/3 -translate-x-1/2 w-[700px] h-[700px] bg-white/[0.02] blur-[220px] rounded-full pointer-events-none" />

      {/* ==================================================================== */}
      {/* 1. HEADER / NAVBAR RESPONSIVA                                        */}
      {/* ==================================================================== */}
      <div className="sticky top-0 z-50 w-full backdrop-blur-xl bg-[#050505]/95 border-b border-[#161616]">
        {/* Main Navbar */}
        <header className="w-full">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3 sm:gap-4">
            
            {/* Logo Brand */}
            <a href="#topo" className="flex items-center gap-2.5 sm:gap-3 shrink-0 group">
              <div className="size-9 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center text-white shadow-[0_0_20px_rgba(255,255,255,0.2)] group-hover:scale-105 transition-transform shrink-0">
                <Zap className="size-4 fill-white" />
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="font-extrabold text-base sm:text-lg tracking-tight text-white whitespace-nowrap">
                  SMK System
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/10 border border-white/20 text-white font-semibold whitespace-nowrap hidden sm:inline-flex">
                  SaaS Pro
                </span>
              </div>
            </a>

            {/* Nav Links (Desktop) */}
            <nav className="hidden lg:flex items-center gap-3.5 xl:gap-5 2xl:gap-6 text-xs font-medium text-white/60">
              <a href="#dores" className="hidden 2xl:inline-block hover:text-white transition-colors whitespace-nowrap shrink-0">
                O Caos
              </a>
              <a href="#catalogo" className="text-white hover:text-white transition-colors font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0">
                <span>Catálogo na Bio</span>
                <span className="size-1.5 rounded-full bg-white animate-ping" />
              </a>
              <a href="#kanban" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
                Kanban & Despacho
              </a>
              <a href="#recompra" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
                CRM & Recompra
              </a>
              <a href="#estoque" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
                Estoque Parado
              </a>
              <a href="#socios" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
                Sócios
              </a>
              <a href="#case" className="hidden 2xl:inline-block hover:text-white transition-colors whitespace-nowrap shrink-0">
                Case Real
              </a>
              <a href="#planos" className="hover:text-white transition-colors font-bold text-white whitespace-nowrap shrink-0">
                Planos
              </a>
            </nav>

            {/* Action Buttons */}
            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <Link 
                to="/login" 
                className="text-xs font-bold text-white/70 hover:text-white px-3 py-2 rounded-lg hover:bg-white/5 transition-colors hidden sm:inline-flex whitespace-nowrap"
              >
                Entrar
              </Link>
              <Link 
                to="/checkout?plano=combo"
                className="bg-white hover:bg-slate-100 text-black font-extrabold px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-xl text-xs transition-all shadow-[0_0_20px_rgba(255,255,255,0.3)] hover:shadow-[0_0_30px_rgba(255,255,255,0.5)] active:scale-95 flex items-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer"
              >
                <span>Garantir Acesso</span>
                <ArrowRight className="size-3.5" />
              </Link>

              {/* Mobile Hamburger Button */}
              <button
                type="button"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="lg:hidden p-2 rounded-xl text-white/70 hover:text-white hover:bg-white/10 transition-colors shrink-0"
                aria-label="Abrir Menu de Navegação"
              >
                {mobileMenuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
              </button>
            </div>

          </div>

          {/* Mobile Menu Dropdown */}
          {mobileMenuOpen && (
            <div className="lg:hidden border-t border-white/10 bg-[#070707]/95 px-4 py-4 space-y-3 shadow-2xl backdrop-blur-2xl animate-in slide-in-from-top-2 duration-200">
              <div className="grid grid-cols-2 gap-2 text-xs font-medium">
                <a 
                  href="#dores" 
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-white/80 hover:text-white transition-colors flex items-center gap-2"
                >
                  <span>⚡</span>
                  <span>O Caos</span>
                </a>
                <a 
                  href="#catalogo" 
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-2.5 rounded-xl bg-white/10 border border-white/10 text-white font-bold transition-colors flex items-center gap-2"
                >
                  <span className="size-2 rounded-full bg-emerald-400" />
                  <span>Catálogo na Bio</span>
                </a>
                <a 
                  href="#kanban" 
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-white/80 hover:text-white transition-colors flex items-center gap-2"
                >
                  <span>📦</span>
                  <span>Kanban & Despacho</span>
                </a>
                <a 
                  href="#recompra" 
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-white/80 hover:text-white transition-colors flex items-center gap-2"
                >
                  <span>🔄</span>
                  <span>CRM & Recompra</span>
                </a>
                <a 
                  href="#estoque" 
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-white/80 hover:text-white transition-colors flex items-center gap-2"
                >
                  <span>🏷️</span>
                  <span>Estoque Parado</span>
                </a>
                <a 
                  href="#socios" 
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-white/80 hover:text-white transition-colors flex items-center gap-2"
                >
                  <span>🤝</span>
                  <span>Sócios</span>
                </a>
                <a 
                  href="#case" 
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-white/80 hover:text-white transition-colors flex items-center gap-2"
                >
                  <span>🏆</span>
                  <span>Case Real</span>
                </a>
                <Link 
                  to="/checkout?plano=combo" 
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-2.5 rounded-xl bg-white text-black font-extrabold transition-all flex items-center justify-between"
                >
                  <span>Garantir Acesso</span>
                  <ArrowRight className="size-3.5" />
                </Link>
              </div>

              <div className="pt-2 border-t border-white/10 text-xs font-bold">
                <Link 
                  to="/login" 
                  onClick={() => setMobileMenuOpen(false)}
                  className="w-full block py-2.5 text-center rounded-xl bg-white/5 hover:bg-white/10 text-white border border-white/10 transition-colors"
                >
                  Fazer Login no Meu Painel →
                </Link>
              </div>
            </div>
          )}
        </header>
      </div>

      {/* ==================================================================== */}
      {/* 3. HERO PRINCIPAL                                                    */}
      {/* ==================================================================== */}
      <section className="pt-10 pb-12 sm:pt-16 sm:pb-20 px-4 sm:px-6 relative overflow-hidden">
        <div className="max-w-5xl mx-auto text-center space-y-4 sm:space-y-6">
          
          {/* Niche Pill Badge */}
          <div className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1 sm:py-1.5 rounded-full bg-white/10 border border-white/20 text-white text-[11px] sm:text-xs font-bold shadow-[0_0_20px_rgba(255,255,255,0.15)]">
            <Zap className="size-3.5 fill-white text-white shrink-0" />
            <span className="hidden sm:inline">O 1º Sistema de Gestão & Catálogo Feito Sob Medida para Vendas Rápidas e Delivery</span>
            <span className="sm:hidden">Gestão & Catálogo Oficial para Vendas Rápidas</span>
          </div>

          {/* Main Giant Glowing Headline */}
          <h1 className="text-2xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-white leading-[1.15] max-w-4xl mx-auto">
            A ferramenta que separa quem improvisa nas vendas{' '}
            <span className="bg-gradient-to-r from-white via-slate-200 to-gray-400 bg-clip-text text-transparent underline decoration-white/30 decoration-2 underline-offset-8">
              de quem domina
            </span>{' '}
            a própria cidade.
          </h1>

          {/* Sub-headline: concisa no mobile, detalhada no desktop */}
          <p className="sm:hidden text-xs text-white/70 max-w-sm mx-auto leading-relaxed">
            Troque mensagens manuais no WhatsApp por uma vitrine interativa na sua bio e despacho organizado que vende no piloto automático.
          </p>
          <p className="hidden sm:block text-sm sm:text-base lg:text-lg text-white/70 max-w-3xl mx-auto leading-relaxed font-normal">
            Seu cliente quer rapidez, confiança e atendimento impecável. Troque as mensagens amadoras por uma vitrine interativa na sua bio, sistema de despacho organizado e uma operação que venda mais com menos esforço!
          </p>

          {/* Hero CTAs */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 sm:gap-4 pt-2 sm:pt-4">
            <Link
              to="/checkout?plano=combo"
              className="w-full sm:w-auto bg-white hover:bg-slate-100 text-black font-extrabold px-6 sm:px-8 py-3.5 sm:py-4 rounded-xl text-xs sm:text-base transition-all shadow-[0_0_35px_rgba(255,255,255,0.35)] hover:shadow-[0_0_45px_rgba(255,255,255,0.55)] flex items-center justify-center gap-2 active:scale-95 cursor-pointer text-center"
            >
              <span>Começar com SMK Pro</span>
              <ArrowRight className="size-4 shrink-0" />
            </Link>

            <a
              href={whatsappLink}
              target="_blank"
              rel="noreferrer"
              className="w-full sm:w-auto bg-[#0e1713] hover:bg-[#13231c] border border-emerald-500/40 text-emerald-400 hover:text-emerald-300 font-bold px-5 sm:px-6 py-3.5 sm:py-4 rounded-xl text-xs sm:text-base transition-all flex items-center justify-center gap-2 active:scale-95"
            >
              <MessageCircle className="size-4 fill-emerald-400/20 text-emerald-400 shrink-0" />
              <span>Tirar Dúvidas no WhatsApp</span>
            </a>
          </div>

          <div className="pt-1 sm:pt-2 text-[10px] sm:text-xs text-white/40 flex items-center justify-center gap-2 sm:gap-4 font-medium flex-wrap">
            <span className="flex items-center gap-1 sm:gap-1.5">
              <ShieldCheck className="size-3.5 sm:size-4 text-emerald-400" />
              Garantia de 7 dias
            </span>
            <span>•</span>
            <span className="flex items-center gap-1 sm:gap-1.5">
              <CheckCircle2 className="size-3.5 sm:size-4 text-emerald-400" />
              Sem fidelidade
            </span>
            <span>•</span>
            <span className="flex items-center gap-1 sm:gap-1.5">
              <Sparkles className="size-3.5 sm:size-4 text-white" />
              Liberação imediata
            </span>
          </div>

        </div>

        {/* ==================================================================== */}
        {/* HERO MOCKUP: PRINT REAL DO PAINEL FINANCEIRO                        */}
        {/* ==================================================================== */}
        <div className="max-w-6xl mx-auto mt-8 sm:mt-14 relative">
          
          <div className="absolute -inset-1 bg-gradient-to-b from-white/20 via-white/5 to-transparent rounded-3xl blur-xl opacity-70 pointer-events-none" />

          {/* Janela de Sistema em Moldura macOS com Print Real */}
          <div className="relative rounded-2xl sm:rounded-3xl border border-white/15 bg-[#0a0a0c] p-2 sm:p-3 shadow-[0_0_60px_rgba(255,255,255,0.07),0_20px_50px_rgba(0,0,0,0.8)] ring-1 ring-white/10 overflow-hidden group">
            {/* Barra Superior da Janela */}
            <div className="flex items-center justify-between px-3 py-2 border-b border-white/10 bg-black/40 rounded-t-xl mb-2 text-xs text-white/50 font-mono">
              <div className="flex items-center gap-2">
                <div className="size-3 rounded-full bg-red-500/80" />
                <div className="size-3 rounded-full bg-yellow-500/80" />
                <div className="size-3 rounded-full bg-emerald-500/80" />
                <span className="ml-2 text-[11px] text-white/40 hidden sm:inline-block">
                  app.smksystem.com.br/financeiro
                </span>
              </div>
              <div className="flex items-center gap-2 text-[10px] text-emerald-400 font-bold bg-emerald-500/10 px-2.5 py-0.5 rounded-full border border-emerald-500/20">
                <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>DRE & Caixa Real em Tempo Real</span>
              </div>
            </div>

            {/* Print Real do Financeiro */}
            <div className="rounded-xl overflow-hidden border border-white/10 relative bg-[#0a0a0c]">
              <ScreenshotOrFallback
                src="/prints/financeiro-hero.png"
                alt="Painel Financeiro Real do SMK System - DRE, Faturamento e Lucro Líquido"
                className="w-full h-auto object-cover block transition-transform duration-500 group-hover:scale-[1.01]"
              />
            </div>
          </div>
        </div>

      </section>

      {/* ==================================================================== */}
      {/* 4. AS 4 DORES DO LOJISTA (DIAGNÓSTICO BRUTAL)                       */}
      {/* ==================================================================== */}
      <section id="dores" className="py-12 sm:py-24 px-4 sm:px-6 border-t border-[#161616] bg-[#070707]">
        <div className="max-w-6xl mx-auto space-y-8 sm:space-y-12">
          
          <div className="text-center space-y-2 sm:space-y-3 max-w-3xl mx-auto">
            <span className="text-[10px] sm:text-xs font-bold uppercase tracking-widest text-white/50 font-mono">
              O Custo Oculto do Amadorismo
            </span>
            <h2 className="text-xl sm:text-4xl font-extrabold text-white tracking-tight">
              As 4 dores que travam o crescimento de qualquer loja e delivery
            </h2>
            <p className="text-xs sm:text-sm text-white/60">
              Se você se identificar com pelo menos duas dessas situações, você só precisa de uma ferramenta feita para a sua realidade.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
            
            {/* Dor 1 */}
            <div className="bg-[#0b0b0b] border border-[#1f1f1f] hover:border-white/40 p-4 sm:p-8 rounded-2xl sm:rounded-3xl transition-all duration-300 space-y-2 sm:space-y-3 group shadow-lg">
              <div className="size-10 sm:size-12 rounded-xl sm:rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-white group-hover:scale-110 transition-transform">
                <MessageSquare className="size-5 sm:size-6 text-white" />
              </div>
              <span className="text-[10px] sm:text-xs font-mono text-white/40 block">DOR #01</span>
              <h3 className="text-sm sm:text-lg font-bold text-white">O Inferno de Digitar Listas de Produtos Todo Santo Dia</h3>
              <p className="block sm:hidden text-xs text-white/70 leading-relaxed">
                Você perde 20 minutos digitando sabor por sabor no zap. O cliente pede o que já acabou e desiste irritado da compra.
              </p>
              <p className="hidden sm:block text-xs sm:text-sm text-white/60 leading-relaxed">
                Você acorda, abre o WhatsApp e tem que ir lá escrever item por item, variação por variação manualmente. Encaminha a lista para 10 clientes. Quando um deles compra, você tem que voltar na mensagem e apagar o item na mão. Se esquecer de apagar, o próximo cliente pede o mesmo produto, você tem que avisar que acabou e ele desiste irritado da compra.
              </p>
            </div>

            {/* Dor 2 */}
            <div className="bg-[#0b0b0b] border border-[#1f1f1f] hover:border-white/40 p-4 sm:p-8 rounded-2xl sm:rounded-3xl transition-all duration-300 space-y-2 sm:space-y-3 group shadow-lg">
              <div className="size-10 sm:size-12 rounded-xl sm:rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-white group-hover:scale-110 transition-transform">
                <Truck className="size-5 sm:size-6 text-white" />
              </div>
              <span className="text-[10px] sm:text-xs font-mono text-white/40 block">DOR #02</span>
              <h3 className="text-sm sm:text-lg font-bold text-white">O Caos de Despachar no Horário de Pico</h3>
              <p className="block sm:hidden text-xs text-white/70 leading-relaxed">
                Caem 4 ou 5 pedidos juntos e você se perde: não sabe se o motoboy saiu ou se entregou. O pedido atrasa e o cliente cancela.
              </p>
              <p className="hidden sm:block text-xs sm:text-sm text-white/60 leading-relaxed">
                Sua loja começa a vender 5, 8 ou 10 pedidos por dia. De repente caem 3 ou 4 clientes de uma vez no horário de pico. Sem organização visual, você se perde: não sabe se o motoboy já saiu, se está em rota ou se já entregou. Esquece de despachar um pedido porque estava embalando outro, o cliente fica esperando, reclama, perde a paciência e cancela.
              </p>
            </div>

            {/* Dor 3 */}
            <div className="bg-[#0b0b0b] border border-[#1f1f1f] hover:border-white/40 p-4 sm:p-8 rounded-2xl sm:rounded-3xl transition-all duration-300 space-y-2 sm:space-y-3 group shadow-lg">
              <div className="size-10 sm:size-12 rounded-xl sm:rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-white group-hover:scale-110 transition-transform">
                <RefreshCw className="size-5 sm:size-6 text-white" />
              </div>
              <span className="text-[10px] sm:text-xs font-mono text-white/40 block">DOR #03</span>
              <h3 className="text-sm sm:text-lg font-bold text-white">Postar Stories e Deixar o Cliente Comprar em Outra Loja</h3>
              <p className="block sm:hidden text-xs text-white/70 leading-relaxed">
                Sem saber o ciclo de recompra do cliente, você espera o pedido cair do céu e ele compra do concorrente que chamou antes.
              </p>
              <p className="hidden sm:block text-xs sm:text-sm text-white/60 leading-relaxed">
                Produtos de alto giro têm ciclo de recompra frequente. Quando o produto acaba, o cliente quer repor rápido. Mas você tem uma base com dezenas de clientes e fica apenas postando stories esperando o pedido cair do céu. Como você não sabe quando o ciclo dele vai fechar e não entra em contato proativamente, ele entra no perfil da primeira loja que encontrar e compra lá.
              </p>
            </div>

            {/* Dor 4 */}
            <div className="bg-[#0b0b0b] border border-[#1f1f1f] hover:border-white/40 p-4 sm:p-8 rounded-2xl sm:rounded-3xl transition-all duration-300 space-y-2 sm:space-y-3 group shadow-lg">
              <div className="size-10 sm:size-12 rounded-xl sm:rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-white group-hover:scale-110 transition-transform">
                <Wallet className="size-5 sm:size-6 text-white" />
              </div>
              <span className="text-[10px] sm:text-xs font-mono text-white/40 block">DOR #04</span>
              <h3 className="text-sm sm:text-lg font-bold text-white">Faturar Sem Saber o Lucro Real, Perder Fiado e Travar Estoque</h3>
              <p className="block sm:hidden text-xs text-white/70 leading-relaxed">
                Sem DRE por produto nem controle de fiado, o dinheiro some entre descontos errados, vendas a receber esquecidas e peças encalhadas.
              </p>
              <p className="hidden sm:block text-xs sm:text-sm text-white/60 leading-relaxed">
                Você vende o mês inteiro, mas no final não sabe qual foi seu lucro real por produto, quanto tem a receber no fiado nem quais sabores estão parados prendendo seu capital de giro. O SMK System calcula seu lucro líquido real automático, controla cada fiado até a quitação e aponta exatamente o que precisa girar.
              </p>
            </div>

          </div>

        </div>
      </section>

      {/* ==================================================================== */}
      {/* 5. [DESTAQUE MÁXIMO] CATÁLOGO DIGITAL OFICIAL NA BIO                */}
      {/* ==================================================================== */}
      <section id="catalogo" className="py-12 sm:py-24 px-4 sm:px-6 border-t border-[#161616] relative overflow-hidden bg-[#050505]">
        
        <div className="max-w-6xl mx-auto space-y-8 sm:space-y-16">
          
          <div className="text-center space-y-2 sm:space-y-4 max-w-3xl mx-auto">
            <div className="inline-flex items-center gap-1.5 sm:gap-2 px-3 py-1 sm:px-3.5 sm:py-1.5 rounded-full bg-white/10 border border-white/20 text-white text-[11px] sm:text-xs font-bold font-mono">
              <Sparkles className="size-3.5 text-white" />
              <span>O Maior Diferencial Para Vendas</span>
            </div>

            {/* HEADLINE ÚNICA DO CATÁLOGO */}
            <h2 className="text-2xl sm:text-5xl font-extrabold text-white tracking-tight leading-tight">
              Sua Vitrine Online na Bio:{' '}
              <span className="text-white underline decoration-white/30 decoration-2 underline-offset-8">
                Chega de digitar lista de produtos todo dia.
              </span>
            </h2>

            <p className="sm:hidden text-xs text-white/70 leading-relaxed">
              O link da sua bio vira um cardápio interativo e profissional com fotos oficiais e estoque sincronizado em tempo real.
            </p>
            <p className="hidden sm:block text-sm sm:text-base text-white/70 leading-relaxed">
              O catálogo oficial do SMK System transforma o link da sua bio em um cardápio profissional, interativo e com estoque sincronizado em tempo real. Você nunca mais vai perder 20 minutos escrevendo texto no WhatsApp.
            </p>
          </div>

          {/* Mockup Visual Centralizado do Catálogo no Smartphone */}
          <div className="flex justify-center pt-2 sm:pt-4">
            <div className="w-full max-w-[320px] sm:max-w-[360px] bg-[#0c0c0c] border-[6px] sm:border-[8px] border-[#222] rounded-[40px] sm:rounded-[48px] p-2 sm:p-3 shadow-[0_0_60px_rgba(255,255,255,0.12),0_25px_50px_rgba(0,0,0,0.85)] relative mx-auto select-none group ring-1 ring-white/10">
              {/* Speaker notch */}
              <div className="w-20 sm:w-24 h-3 sm:h-3.5 bg-[#1c1c1e] rounded-full mx-auto mb-2 flex items-center justify-center gap-1.5 shadow-inner">
                <div className="size-1 rounded-full bg-white/20" />
                <div className="w-5 sm:w-6 h-0.5 bg-white/10 rounded-full" />
              </div>

              {/* Tela do Celular com Print Real do Catálogo */}
              <div className="rounded-[30px] sm:rounded-[34px] overflow-hidden border border-white/10 relative bg-black shadow-inner">
                <ScreenshotOrFallback
                  src="/prints/catalogo-mobile.png"
                  alt="Catálogo Oficial no Celular"
                  className="w-full h-auto object-cover object-top block transition-transform duration-500 group-hover:scale-[1.02]"
                  fallback={
                    <div className="p-3 space-y-2">
                      {/* Catalog Header */}
                      <div className="space-y-1.5 pb-2.5 border-b border-white/10 text-center">
                        <div className="inline-flex items-center gap-1 text-[9px] text-white bg-white/10 border border-white/15 px-2 py-0.5 rounded-full font-bold">
                          <span>⚡ Entrega Express em 25-35min</span>
                        </div>
                        <div className="font-extrabold text-xs text-white">Catálogo Oficial da Loja</div>
                        <div className="text-[9px] text-white/50">Toque no produto para ver as opções disponíveis</div>
                      </div>

                      {/* Filter Pills */}
                      <div className="flex gap-1 py-1.5 overflow-x-auto text-[9px] font-bold no-scrollbar">
                        <span className="px-2 py-0.5 rounded-md bg-white text-black shrink-0">Todos</span>
                        <span className="px-2 py-0.5 rounded-md bg-[#1a1a1a] text-white/70 shrink-0">Ignite V50</span>
                        <span className="px-2 py-0.5 rounded-md bg-[#1a1a1a] text-white/70 shrink-0">Lost Mary</span>
                        <span className="px-2 py-0.5 rounded-md bg-[#1a1a1a] text-white/70 shrink-0">Elfbar</span>
                      </div>

                      {/* Products List inside Phone */}
                      <div className="space-y-2 pt-0.5">
                        <div className="bg-[#141414] border border-[#262626] rounded-xl p-2 flex items-center justify-between">
                          <div>
                            <div className="text-[11px] font-bold text-white">Ignite V50</div>
                            <div className="text-[9px] text-white/70 font-mono">5.000 Puffs • R$ 115,00</div>
                          </div>
                          <span className="px-2 py-0.5 rounded-md bg-white/10 text-[9px] font-bold text-white border border-white/20">
                            Escolher
                          </span>
                        </div>

                        <div className="bg-[#141414] border border-white/40 rounded-xl p-2 flex items-center justify-between">
                          <div>
                            <span className="text-[8px] bg-white text-black px-1 rounded font-black uppercase">Mais Vendido</span>
                            <div className="text-[11px] font-bold text-white mt-0.5">Lost Mary MO20000 Pro</div>
                            <div className="text-[9px] text-white/70 font-mono">20.000 Puffs • R$ 135,00</div>
                          </div>
                          <span className="px-2 py-1 rounded-md bg-white text-[9px] font-bold text-black shadow">
                            Escolher
                          </span>
                        </div>
                      </div>

                      {/* Floating Bottom Cart Bar */}
                      <div className="mt-2.5 bg-white text-black font-extrabold p-2 rounded-xl text-center text-xs flex items-center justify-between shadow-lg">
                        <div className="text-left">
                          <span className="text-[8px] block text-black/70 uppercase">Sacola (1 item)</span>
                          <span className="text-xs">R$ 135,00</span>
                        </div>
                        <span className="flex items-center gap-1 text-[10px] bg-black text-white px-2.5 py-1 rounded-lg">
                          <span>Pedir no WhatsApp</span>
                          <ArrowRight className="size-2.5" />
                        </span>
                      </div>
                    </div>
                  }
                />

                {/* Reflexo sutil de vidro da tela */}
                <div className="absolute inset-0 bg-gradient-to-tr from-transparent via-white/[0.02] to-white/[0.06] pointer-events-none" />
              </div>

              {/* Home indicator bar at bottom */}
              <div className="w-20 sm:w-24 h-1 bg-white/30 rounded-full mx-auto mt-2" />
            </div>
          </div>

          {/* Reforço do Catálogo com Print Desktop no Computador (Oculto no mobile para poupar scroll) */}
          <div className="hidden sm:block pt-14 border-t border-white/10 space-y-8">
            <div className="text-center space-y-4 max-w-4xl mx-auto">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 border border-white/20 text-white text-xs font-bold font-mono">
                <Monitor className="size-3.5 text-white" />
                <span>100% Responsivo • Celular, Tablet e Computador</span>
              </div>

              <h3 className="text-2xl sm:text-4xl lg:text-5xl font-extrabold text-white tracking-tight leading-tight">
                Enquanto você digita listas no WhatsApp,{' '}
                <span className="text-white underline decoration-white/30 decoration-2 underline-offset-8">
                  seu cliente está fazendo Pix para o seu concorrente.
                </span>
              </h3>

              <p className="text-sm sm:text-base text-white/70 max-w-3xl mx-auto leading-relaxed">
                Venda rápida exige agilidade e imediatismo. Se você demora 5 minutos para conferir estoque e atualizar sua lista, você corre o risco de perder seu cliente para a concorrência. Tanto no celular quanto no computador, seu cliente navega por fotos oficiais, escolhe o produto em 10 segundos e fecha o pedido no piloto automático.
              </p>
            </div>

            {/* Desktop Window Mockup com o Print Real do Computador */}
            <div className="rounded-2xl sm:rounded-3xl border border-white/15 bg-[#0a0a0c] p-2 sm:p-3 shadow-[0_0_60px_rgba(255,255,255,0.07),0_20px_50px_rgba(0,0,0,0.8)] ring-1 ring-white/10 overflow-hidden group">
              {/* Barra superior de Janela de Navegador */}
              <div className="flex items-center justify-between px-3 py-2 border-b border-white/10 bg-black/40 rounded-t-xl mb-2 text-xs text-white/50 font-mono">
                <div className="flex items-center gap-2">
                  <div className="size-3 rounded-full bg-red-500/80" />
                  <div className="size-3 rounded-full bg-yellow-500/80" />
                  <div className="size-3 rounded-full bg-emerald-500/80" />
                  <span className="ml-2 text-[11px] text-white/40 hidden sm:inline-block">catalogo.smksystem.com.br</span>
                </div>
                <div className="flex items-center gap-2 text-[10px] text-emerald-400 font-bold bg-emerald-500/10 px-2.5 py-0.5 rounded-full border border-emerald-500/20">
                  <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span>Catálogo Online no Ar</span>
                </div>
              </div>

              {/* Imagem Real do Catálogo Desktop */}
              <div className="rounded-xl overflow-hidden border border-white/10 relative bg-black">
                <ScreenshotOrFallback
                  src="/prints/catalogo-desktop.png"
                  alt="Catálogo Oficial no Computador"
                  className="w-full h-auto object-cover block transition-transform duration-500 group-hover:scale-[1.01]"
                />
              </div>
            </div>
          </div>

        </div>
      </section>

      {/* ==================================================================== */}
      {/* 6. A CENTRAL DE PEDIDOS EM KANBAN (ADEUS CAOS NA ENTREGA)           */}
      {/* ==================================================================== */}
      <section id="kanban" className="py-12 sm:py-24 px-4 sm:px-6 border-t border-[#161616] bg-[#070707]">
        <div className="max-w-6xl mx-auto space-y-8 sm:space-y-12">
          
          <div className="text-center space-y-2 sm:space-y-3 max-w-3xl mx-auto">
            <span className="text-[10px] sm:text-xs font-bold uppercase tracking-widest text-white/50 font-mono">
              Operação de Entrega Blindada
            </span>

            {/* HEADLINE ÚNICA DO KANBAN */}
            <h2 className="text-2xl sm:text-5xl font-extrabold text-white tracking-tight">
              Painel de Pedidos em Kanban:{' '}
              <span className="text-white underline decoration-white/30 decoration-2 underline-offset-8">
                Saiba onde cada motoboy está e nunca mais atrase uma entrega.
              </span>
            </h2>

            <p className="text-xs sm:text-sm text-white/60">
              Quando começam a cair 5 ou 10 pedidos ao mesmo tempo no fim de semana, a organização é o que separa uma loja lucrativa de uma loja cheia de cancelamentos.
            </p>
          </div>

          {/* Card Único: Acompanhe Cada Motoboy */}
          <div className="max-w-2xl mx-auto">
            <div className="bg-[#0b0b0b] border border-[#1f1f1f] p-4 sm:p-5 rounded-2xl flex items-start sm:items-center gap-3.5 sm:gap-4 hover:border-white/40 transition-colors">
              <div className="size-10 sm:size-11 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center text-white shrink-0">
                <Truck className="size-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm sm:text-base font-bold text-white">Acompanhe Cada Motoboy em Tempo Real</h3>
                <p className="text-xs text-white/70 leading-relaxed">
                  A coluna <strong>Em Rota</strong> mostra exatamente os pedidos que já saíram com o Uber Flash ou entregador próprio. Você nunca mais esquece de avisar o cliente que o motoboy chegou.
                </p>
              </div>
            </div>
          </div>

          {/* Kanban Board Visual com Moldura de Aplicação Real */}
          <div className="rounded-2xl sm:rounded-3xl border border-white/15 bg-[#0a0a0c] p-2 sm:p-3 shadow-[0_0_60px_rgba(255,255,255,0.07),0_20px_50px_rgba(0,0,0,0.8)] ring-1 ring-white/10 overflow-hidden group">
            {/* Barra superior de Janela de Sistema com os 3 botões */}
            <div className="flex items-center justify-between px-3 py-2 border-b border-white/10 bg-black/40 rounded-t-xl mb-2 text-xs text-white/50 font-mono">
              <div className="flex items-center gap-2">
                <div className="size-3 rounded-full bg-red-500/80" />
                <div className="size-3 rounded-full bg-yellow-500/80" />
                <div className="size-3 rounded-full bg-emerald-500/80" />
                <span className="ml-2 text-[11px] text-white/40 hidden sm:inline-block">app.smksystem.com.br/pedidos</span>
              </div>
              <div className="flex items-center gap-2 text-[10px] text-emerald-400 font-bold bg-emerald-500/10 px-2.5 py-0.5 rounded-full border border-emerald-500/20">
                <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>Kanban em Tempo Real</span>
              </div>
            </div>

            {/* Imagem Real do Kanban */}
            <div className="rounded-xl overflow-hidden border border-white/10 relative bg-[#0a0a0c]">
              <ScreenshotOrFallback
                src="/prints/kanban-desktop.png"
                alt="Painel de Pedidos em Kanban Real"
                className="w-full h-auto object-cover block transition-transform duration-500 group-hover:scale-[1.01]"
                fallback={
                  <div className="bg-[#0f0f0f] border border-[#222] rounded-2xl p-4 sm:p-6 space-y-4">
                    <div className="flex items-center justify-between text-xs font-mono text-white/60 border-b border-white/5 pb-3">
                      <span>FLUXO OPERACIONAL AO VIVO</span>
                      <span className="text-emerald-400">3 Fases de Despacho Rápido</span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {/* Coluna 1 */}
                      <div className="bg-[#141414] border border-[#222] rounded-xl p-3 space-y-2">
                        <div className="text-xs font-bold text-white flex justify-between">
                          <span>1. Novos Pedidos</span>
                          <span className="bg-white/10 px-1.5 py-0.5 rounded text-[10px] text-white">2</span>
                        </div>
                        <div className="bg-[#1c1c1c] p-2.5 rounded-lg text-xs space-y-1">
                          <div className="font-bold text-white">#1055 • Ignite V50 Watermelon</div>
                          <div className="text-[10px] text-white/50">Marina Silva • Pix Confirmado</div>
                        </div>
                      </div>

                      {/* Coluna 2 */}
                      <div className="bg-[#141414] border border-[#222] rounded-xl p-3 space-y-2">
                        <div className="text-xs font-bold text-white flex justify-between">
                          <span>2. Separando Itens</span>
                          <span className="bg-white/10 px-1.5 py-0.5 rounded text-[10px] text-white">1</span>
                        </div>
                        <div className="bg-[#1c1c1c] p-2.5 rounded-lg text-xs space-y-1">
                          <div className="font-bold text-white">#1054 • Lost Mary 20k Miami Mint</div>
                          <div className="text-[10px] text-white/50">Embalando c/ adesivo da loja</div>
                        </div>
                      </div>

                      {/* Coluna 3 */}
                      <div className="bg-[#141414] border border-[#222] rounded-xl p-3 space-y-2">
                        <div className="text-xs font-bold text-white flex justify-between">
                          <span>3. Em Rota (Uber/Moto)</span>
                          <span className="bg-white/10 px-1.5 py-0.5 rounded text-[10px] text-white">2</span>
                        </div>
                        <div className="bg-[#1c1c1c] p-2.5 rounded-lg text-xs space-y-1">
                          <div className="font-bold text-white">#1053 • Elfbar BC15k Blue Razz</div>
                          <div className="text-[10px] text-white/70 font-mono">🛵 Uber Flash a caminho (7 min)</div>
                        </div>
                      </div>
                    </div>
                  </div>
                }
              />
            </div>
          </div>

        </div>
      </section>

      {/* ==================================================================== */}
      {/* 7. GESTÃO DE CLIENTES & CRM PREDITIVO                                */}
      {/* ==================================================================== */}
      <section id="recompra" className="py-12 sm:py-24 px-4 sm:px-6 border-t border-[#161616] relative bg-[#050505]">
        
        <div className="max-w-6xl mx-auto space-y-8 sm:space-y-12">
          
          <div className="text-center space-y-2 sm:space-y-4 max-w-4xl mx-auto">
            <div className="inline-flex items-center gap-1.5 sm:gap-2 px-3 py-1 sm:px-3.5 sm:py-1.5 rounded-full bg-white/10 border border-white/20 text-white text-[11px] sm:text-xs font-bold font-mono">
              <Users className="size-3.5 text-white" />
              <span>Gestão de Clientes & CRM Preditivo</span>
            </div>

            {/* HEADLINE PRINCIPAL DO CRM */}
            <h2 className="text-2xl sm:text-5xl font-extrabold text-white tracking-tight leading-tight">
              Pare de atender como amador.{' '}
              <span className="text-white underline decoration-white/30 decoration-2 underline-offset-8">
                Transforme sua operação em um negócio profissional e escalável.
              </span>
            </h2>

            <p className="text-xs sm:text-base text-white/70 max-w-3xl mx-auto leading-relaxed">
              O CRM rastreia o ciclo de consumo de cada cliente para você entrar em contato na hora exata e vender antes do concorrente.
            </p>
          </div>

          {/* CRM Desktop Window Mockup com o Print Real */}
          <div className="rounded-2xl sm:rounded-3xl border border-white/15 bg-[#0a0a0c] p-2 sm:p-3 shadow-[0_0_60px_rgba(255,255,255,0.07),0_20px_50px_rgba(0,0,0,0.8)] ring-1 ring-white/10 overflow-hidden group">
            {/* Barra superior de Janela de Sistema */}
            <div className="flex items-center justify-between px-3 py-2 border-b border-white/10 bg-black/40 rounded-t-xl mb-2 text-xs text-white/50 font-mono">
              <div className="flex items-center gap-2">
                <div className="size-3 rounded-full bg-red-500/80" />
                <div className="size-3 rounded-full bg-yellow-500/80" />
                <div className="size-3 rounded-full bg-emerald-500/80" />
                <span className="ml-2 text-[11px] text-white/40 hidden sm:inline-block">app.smksystem.com.br/clientes</span>
              </div>
              <div className="flex items-center gap-2 text-[10px] text-emerald-400 font-bold bg-emerald-500/10 px-2.5 py-0.5 rounded-full border border-emerald-500/20">
                <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>Radar Preditivo de Recompra Ativo</span>
              </div>
            </div>

            {/* Imagem Real do CRM */}
            <div className="rounded-xl overflow-hidden border border-white/10 relative bg-[#0a0a0c]">
              <ScreenshotOrFallback
                src="/prints/crm-recompra.png"
                alt="Gestão de Clientes e CRM Preditivo"
                className="w-full h-auto object-cover block transition-transform duration-500 group-hover:scale-[1.01]"
              />
            </div>
          </div>

        </div>
      </section>

      {/* ==================================================================== */}
      {/* 8. RADAR DE ESTOQUE PARADO & QUEIMA INTELIGENTE                     */}
      {/* ==================================================================== */}
      <section id="estoque" className="py-12 sm:py-24 px-4 sm:px-6 border-t border-[#161616] bg-[#070707]">
        <div className="max-w-6xl mx-auto space-y-8 sm:space-y-12">
          
          <div className="text-center space-y-2 sm:space-y-3 max-w-3xl mx-auto">
            <span className="text-[10px] sm:text-xs font-bold uppercase tracking-widest text-white/50 font-mono">
              Destrave seu Capital de Giro
            </span>

            {/* HEADLINE ÚNICA DO ESTOQUE PARADO */}
            <h2 className="text-2xl sm:text-5xl font-extrabold text-white tracking-tight">
              Radar de Estoque Parado:{' '}
              <span className="text-white underline decoration-white/30 decoration-2 underline-offset-8">
                Descontos inteligentes sem queimar o lucro dos produtos que mais vendem.
              </span>
            </h2>

            <p className="text-xs sm:text-sm text-white/60 leading-relaxed">
              O maior erro é dar desconto em produtos que já vendem a preço cheio. O SMK System aponta exatamente os itens parados para você fazer caixa rápido.
            </p>
          </div>

          {/* Card Único: Localize o Dinheiro Preso */}
          <div className="max-w-2xl mx-auto">
            <div className="bg-[#0b0b0b] border border-[#1f1f1f] p-4 sm:p-5 rounded-2xl flex items-start sm:items-center gap-3.5 sm:gap-4 hover:border-white/40 transition-colors">
              <div className="size-10 sm:size-11 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center text-white shrink-0 font-bold font-mono">
                🏷️
              </div>
              <div className="space-y-1">
                <h3 className="text-sm sm:text-base font-bold text-white">Localize o Dinheiro Preso na Prateleira</h3>
                <p className="text-xs text-white/70 leading-relaxed">
                  Veja a lista de itens há mais de 15 dias sem saída e o valor total travado em dinheiro na prateleira para fazer liquidações cirúrgicas e recuperar seu capital de giro.
                </p>
              </div>
            </div>
          </div>

          {/* Prévia ilustrativa do Radar de Estoque Parado */}
          <div className="max-w-4xl mx-auto bg-[#0b0b0b] border border-[#1f1f1f] rounded-2xl sm:rounded-3xl p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10 text-xs">
              <div className="flex items-center gap-2">
                <span className="size-2 rounded-full bg-amber-400" />
                <span className="font-bold text-white">Radar de Itens sem Giro (+15 dias)</span>
              </div>
              <span className="text-[10px] font-mono uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-white/50">
                Prévia Ilustrativa
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="bg-[#121212] border border-white/10 rounded-xl p-3.5 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white">Modelo A • Sabor X</span>
                  <span className="text-[10px] font-mono text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded">22 dias</span>
                </div>
                <div className="text-[11px] text-white/50">4 un paradas • Custo preso: R$ 240,00</div>
              </div>
              <div className="bg-[#121212] border border-white/10 rounded-xl p-3.5 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white">Modelo B • Sabor Y</span>
                  <span className="text-[10px] font-mono text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded">19 dias</span>
                </div>
                <div className="text-[11px] text-white/50">3 un paradas • Custo preso: R$ 195,00</div>
              </div>
              <div className="bg-[#121212] border border-emerald-500/20 rounded-xl p-3.5 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-emerald-400">Ação Recomendada</span>
                  <span className="text-[10px] font-mono text-emerald-400">1 clique</span>
                </div>
                <div className="text-[11px] text-white/60">Ative oferta pontual só nos encalhados sem queimar sua margem principal.</div>
              </div>
            </div>
          </div>

        </div>
      </section>

      {/* ==================================================================== */}
      {/* 9. GESTÃO SIMPLES PARA SÓCIOS & DINHEIRO DA LOJA                    */}
      {/* ==================================================================== */}
      <section id="socios" className="py-12 sm:py-24 px-4 sm:px-6 border-t border-[#161616] bg-[#050505]">
        <div className="max-w-6xl mx-auto space-y-8 sm:space-y-12">
          
          <div className="text-center space-y-2 sm:space-y-3 max-w-3xl mx-auto">
            <span className="text-[10px] sm:text-xs font-bold uppercase tracking-widest text-white/50 font-mono">
              Clareza & Fim das Discussões
            </span>

            {/* HEADLINE ÚNICA DE SÓCIOS */}
            <h2 className="text-2xl sm:text-5xl font-extrabold text-white tracking-tight">
              Divisão de Sócios Sem Complicação:{' '}
              <span className="bg-gradient-to-r from-white via-slate-200 to-gray-400 bg-clip-text text-transparent">
                Saiba o que é dinheiro da empresa e quanto cada um pode retirar.
              </span>
            </h2>

            <p className="text-xs sm:text-sm text-white/60 leading-relaxed">
              Números auditados do patrimônio real da loja, quanto tem em estoque e a fatia exata de cada sócio.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8 items-center">
            
            <div className="space-y-3 sm:space-y-5 text-xs sm:text-sm text-white/70">
              
              <div className="flex gap-3">
                <CheckCircle2 className="size-5 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-white block text-sm">Caixa da Empresa Intocável</strong>
                  <span className="block sm:hidden text-xs text-white/70">Separação automática entre reposição de fornecedor e lucro limpo disponível.</span>
                  <span className="hidden sm:inline text-white/60">O sistema separa claramente o caixa de reposição (que tem que ficar na conta para comprar o próximo lote com o fornecedor) do lucro limpo disponível. Ninguém gasta o dinheiro da mercadoria.</span>
                </div>
              </div>

              <div className="flex gap-3">
                <CheckCircle2 className="size-5 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-white block text-sm">Patrimônio Real na Prateleira</strong>
                  <span className="block sm:hidden text-xs text-white/70">Cálculo em tempo real do caixa somado ao estoque físico a preço de custo.</span>
                  <span className="hidden sm:inline text-white/60">Quem investe quer saber onde o dinheiro está. O sistema calcula a soma do caixa líquido com todos os produtos físicos em estoque a preço de custo. Fica tudo visível e registrado.</span>
                </div>
              </div>

              <div className="flex gap-3">
                <CheckCircle2 className="size-5 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-white block text-sm">Fatia Automática por Sócio</strong>
                  <span className="block sm:hidden text-xs text-white/70">Divisão percentual (50/50, 60/40) com registro de cada retirada para total transparência.</span>
                  <span className="hidden sm:inline text-white/60">Se a divisão for 50/50, 60/40 ou 70/30, cada retirada fica registrada com data e valor. Acabou aquele clima chato de um sócio achar que o outro está com o dinheiro dele na mão.</span>
                </div>
              </div>

            </div>

            {/* Card Ilustrativo dos Sócios */}
            <div className="bg-[#0c0c0c] border border-[#242424] rounded-3xl p-6 space-y-5">
              <div className="flex justify-between items-center pb-3 border-b border-white/10 text-xs">
                <span className="font-bold text-white">Resumo Societário da Loja</span>
                <span className="text-[10px] font-mono uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-white/50">
                  Exemplo Ilustrativo
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="bg-[#141414] p-3 rounded-xl border border-white/5">
                  <span className="text-[10px] text-white/40 block">Caixa Líquido</span>
                  <span className="text-base font-extrabold text-emerald-400">R$ 3.420,00</span>
                </div>
                <div className="bg-[#141414] p-3 rounded-xl border border-white/5">
                  <span className="text-[10px] text-white/40 block">Estoque a Custo</span>
                  <span className="text-base font-extrabold text-white">R$ 4.850,00</span>
                </div>
              </div>

              {/* Sócios Split */}
              <div className="space-y-2 pt-2 border-t border-white/10 text-xs">
                <div className="flex justify-between p-2.5 rounded-xl bg-white/5 items-center">
                  <div>
                    <span className="font-bold text-white block">Sócio 1 (50%)</span>
                    <span className="text-[10px] text-white/50">Lucro livre para retirada</span>
                  </div>
                  <span className="font-mono font-bold text-emerald-400 text-sm">R$ 750,00</span>
                </div>

                <div className="flex justify-between p-2.5 rounded-xl bg-white/5 items-center">
                  <div>
                    <span className="font-bold text-white block">Sócio 2 (50%)</span>
                    <span className="text-[10px] text-white/50">Lucro livre para retirada</span>
                  </div>
                  <span className="font-mono font-bold text-emerald-400 text-sm">R$ 750,00</span>
                </div>
              </div>

              <div className="text-[10px] text-center text-white/40">
                🔒 Caixa de Reposição de Fornecedor: R$ 1.920,00 reservado para o próximo lote.
              </div>
            </div>

          </div>

        </div>
      </section>

      {/* ==================================================================== */}
      {/* 10. VALIDADO EM OPERAÇÃO REAL DE DELIVERY                            */}
      {/* ==================================================================== */}
      <section id="case" className="py-12 sm:py-24 px-4 sm:px-6 border-t border-[#161616] bg-[#070707] relative">
        <div className="max-w-5xl mx-auto space-y-6 sm:space-y-10 text-center">
          
          <div className="inline-flex items-center gap-1.5 sm:gap-2 px-3 py-1 sm:px-3.5 sm:py-1.5 rounded-full bg-white/5 border border-white/10 text-white/80 text-[11px] sm:text-xs font-semibold">
            <CheckCircle2 className="size-3.5 sm:size-4 text-emerald-400" />
            <span>Validado em Operação Real de Alto Giro</span>
          </div>

          {/* HEADLINE ÚNICA DO CASE REAL */}
          <h2 className="text-2xl sm:text-5xl font-extrabold text-white tracking-tight max-w-3xl mx-auto leading-tight">
            Criado por quem vive o balcão:{' '}
            <span className="text-white underline decoration-white/30 decoration-2 underline-offset-8">
              Feito na prática para operações reais de delivery de alto giro.
            </span>
          </h2>

          <p className="text-xs sm:text-sm text-white/70 max-w-2xl mx-auto leading-relaxed">
            O SMK System não nasceu em planilha teórica — cada tela foi construída e testada todos os dias na rotina real de estoque, despacho por motoboy, controle de fiado e fechamento de caixa.
          </p>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-4 pt-2 sm:pt-6">
            <div className="bg-[#0d0d0d] border border-[#1f1f1f] p-3.5 sm:p-5 rounded-xl sm:rounded-2xl">
              <div className="text-xl sm:text-3xl font-extrabold text-white">0 min</div>
              <div className="text-[10px] sm:text-[11px] text-white/50 mt-1">Digitando lista no WhatsApp</div>
            </div>
            <div className="bg-[#0d0d0d] border border-[#1f1f1f] p-3.5 sm:p-5 rounded-xl sm:rounded-2xl">
              <div className="text-xl sm:text-3xl font-extrabold text-emerald-400">Tempo Real</div>
              <div className="text-[10px] sm:text-[11px] text-white/50 mt-1">Baixa automática de estoque</div>
            </div>
            <div className="bg-[#0d0d0d] border border-[#1f1f1f] p-3.5 sm:p-5 rounded-xl sm:rounded-2xl">
              <div className="text-xl sm:text-3xl font-extrabold text-white">DRE + Fiado</div>
              <div className="text-[10px] sm:text-[11px] text-white/50 mt-1">Lucro líquido real por produto</div>
            </div>
            <div className="bg-[#0d0d0d] border border-[#1f1f1f] p-3.5 sm:p-5 rounded-xl sm:rounded-2xl">
              <div className="text-xl sm:text-3xl font-extrabold text-white">100%</div>
              <div className="text-[10px] sm:text-[11px] text-white/50 mt-1">Transparência entre sócios</div>
            </div>
          </div>

          {/* Print Real do Financeiro */}
          <div className="pt-2 sm:pt-4">
            <ScreenshotOrFallback
              src="/prints/financeiro-dre.png"
              alt="Painel Financeiro Real do SMK System"
              className="w-full max-w-4xl mx-auto rounded-xl sm:rounded-2xl border border-white/20 shadow-[0_0_50px_rgba(255,255,255,0.1)]"
              fallback={<div className="hidden" />}
            />
          </div>

        </div>
      </section>

      {/* ==================================================================== */}
      {/* 11. TABELA DE PREÇOS OFICIAL                                         */}
      {/* ==================================================================== */}
      <section id="planos" className="py-12 sm:py-24 px-4 sm:px-6 border-t border-[#161616] relative bg-[#050505]">
        <div className="max-w-5xl mx-auto space-y-8 sm:space-y-12">
          
          <div className="text-center space-y-2 sm:space-y-3 max-w-2xl mx-auto">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/20 text-white text-[11px] sm:text-xs font-bold font-mono">
              <Sparkles className="size-3.5 text-white" />
              <span>Planos Transparentes • Sem Fidelidade</span>
            </div>

            {/* HEADLINE ÚNICA DOS PLANOS */}
            <h2 className="text-2xl sm:text-5xl font-extrabold text-white tracking-tight">
              Escolha o plano ideal para a sua loja
            </h2>

            <p className="text-xs sm:text-sm text-white/60">
              Cancele quando quiser, sem multas e com <strong className="text-white">garantia incondicional de 7 dias</strong>.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8 max-w-4xl mx-auto items-stretch">
            
            {/* PLANO 1: SMK GESTÃO */}
            <div className="bg-[#0b0b0b] border border-[#1f1f1f] hover:border-white/30 rounded-2xl sm:rounded-3xl p-5 sm:p-8 flex flex-col justify-between transition-all duration-300">
              <div className="space-y-4 sm:space-y-6">
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg sm:text-xl font-bold text-white">SMK Gestão</h3>
                    <Store className="size-5 text-white/40" />
                  </div>
                  <p className="text-xs text-white/50 mt-1">Organização completa da operação interna (sem Catálogo na Bio).</p>
                </div>

                <div className="space-y-1">
                  <div className="flex items-baseline gap-1">
                    <span className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight">R$ 119</span>
                    <span className="text-white/50 text-sm font-semibold">,00 / mês</span>
                  </div>
                  <p className="text-[11px] text-emerald-400 font-semibold font-mono">
                    No cartão recorrente · ou R$ 127,00/mês no Pix
                  </p>
                </div>

                <div className="space-y-2.5 sm:space-y-3 pt-4 border-t border-white/10 text-xs sm:text-sm text-white/80">
                  <div className="flex items-center gap-2.5">
                    <Check className="size-4 text-emerald-400 shrink-0" />
                    <span>Painel Kanban de Pedidos em tempo real</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Check className="size-4 text-emerald-400 shrink-0" />
                    <span>Controle de estoque com baixa automática</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Check className="size-4 text-emerald-400 shrink-0" />
                    <span>Financeiro, DRE e Lucro Real por produto</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Check className="size-4 text-emerald-400 shrink-0" />
                    <span>Controle de Fiado e baixa de recebimentos</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Check className="size-4 text-emerald-400 shrink-0" />
                    <span>Divisão automática de sócios e reposição</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Check className="size-4 text-emerald-400 shrink-0" />
                    <span>Radar de Estoque Parado e Alerta de Recompra (CRM)</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Check className="size-4 text-emerald-400 shrink-0" />
                    <span>Suporte técnico via WhatsApp</span>
                  </div>
                </div>
              </div>

              <div className="pt-6 sm:pt-8">
                <Link
                  to="/checkout?plano=gestao"
                  className="w-full bg-[#161616] hover:bg-[#202020] border border-[#2a2a2a] text-white font-bold py-3.5 rounded-xl transition-all flex items-center justify-center gap-2 text-xs sm:text-sm active:scale-95 cursor-pointer"
                >
                  <span>Assinar SMK Gestão</span>
                  <ArrowRight className="size-4" />
                </Link>
              </div>
            </div>

            {/* PLANO 2: SMK PRO (CARRO-CHEFE / RECOMENDADO) */}
            <div className="bg-[#0d0d0d] border-2 border-white/60 rounded-2xl sm:rounded-3xl p-5 sm:p-8 flex flex-col justify-between relative shadow-[0_0_40px_rgba(255,255,255,0.15)] transition-all duration-300 group">
              
              <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 px-4 py-1 rounded-full bg-white text-black text-xs font-black uppercase tracking-wider shadow-lg flex items-center gap-1.5 whitespace-nowrap">
                <Star className="size-3 fill-black" />
                <span>Carro-Chefe • Recomendado</span>
              </div>

              <div className="space-y-6">
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-xl font-bold text-white">SMK Pro</h3>
                    <Sparkles className="size-5 text-white" />
                  </div>
                  <p className="text-xs text-white/50 mt-1">Sistema Completo + Catálogo Digital Oficial na Bio.</p>
                </div>

                <div className="space-y-1">
                  <div className="flex items-baseline gap-1">
                    <span className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight">R$ 167</span>
                    <span className="text-white/50 text-sm font-semibold">,00 / mês</span>
                  </div>
                  <p className="text-[11px] text-emerald-400 font-semibold font-mono">
                    No cartão recorrente · ou R$ 177,00/mês no Pix
                  </p>
                </div>

                <div className="space-y-2.5 sm:space-y-3 pt-4 border-t border-white/10 text-xs sm:text-sm text-white/90">
                  <div className="flex items-center gap-2.5 font-semibold text-white">
                    <CheckCircle2 className="size-4 text-emerald-400 shrink-0" />
                    <span>Tudo incluso no SMK Gestão</span>
                  </div>
                  <div className="flex items-center gap-2.5 font-semibold text-white">
                    <CheckCircle2 className="size-4 text-emerald-400 shrink-0" />
                    <span>Catálogo Digital Oficial na Bio sincronizado em tempo real</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Check className="size-4 text-emerald-400 shrink-0" />
                    <span>Carrinho pronto direto no WhatsApp</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Check className="size-4 text-emerald-400 shrink-0" />
                    <span>Fotos dos modelos e sabores sempre atualizados</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Check className="size-4 text-emerald-400 shrink-0" />
                    <span>Controle de Fiado, DRE e Lucro Real por produto</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Check className="size-4 text-emerald-400 shrink-0" />
                    <span>Suporte Prioritário VIP no WhatsApp</span>
                  </div>
                </div>
              </div>

              <div className="pt-6 sm:pt-8">
                <Link
                  to="/checkout?plano=combo"
                  className="w-full bg-white hover:bg-slate-100 text-black font-extrabold py-3.5 sm:py-4 rounded-xl transition-all shadow-[0_0_30px_rgba(255,255,255,0.3)] hover:shadow-[0_0_40px_rgba(255,255,255,0.5)] flex items-center justify-center gap-2 text-xs sm:text-sm active:scale-95 cursor-pointer"
                >
                  <span>Assinar SMK Pro com Catálogo →</span>
                </Link>
              </div>
            </div>

          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-3 pt-4 sm:pt-6 text-center">
            <span className="text-xs text-white/50">Dúvidas sobre o plano ideal para a sua loja?</span>
            <a
              href="https://wa.me/5511977300561?text=Ol%C3%A1!%20Tenho%20d%C3%BAvidas%20sobre%20os%20planos%20do%20sistema%20SMK%20System"
              target="_blank"
              rel="noreferrer"
              className="text-xs text-emerald-400 hover:text-emerald-300 font-bold flex items-center justify-center gap-1.5 transition-colors underline underline-offset-4"
            >
              <MessageCircle className="size-3.5" />
              <span>Fale com nosso time no WhatsApp</span>
            </a>
          </div>

          <div className="text-center text-[10px] sm:text-xs text-white/40 pt-2 sm:pt-4">
            Sem fidelidade, sem taxa de setup e com 7 dias de garantia incondicional em qualquer plano.
          </div>

        </div>
      </section>

      {/* ==================================================================== */}
      {/* 12. DÚVIDAS FREQUENTES (FAQ ACCORDION)                              */}
      {/* ==================================================================== */}
      <section id="duvidas" className="py-12 sm:py-20 px-4 sm:px-6 border-t border-[#161616] bg-[#070707]">
        <div className="max-w-4xl mx-auto space-y-10">
          
          <div className="text-center space-y-2">
            <span className="text-xs font-bold uppercase tracking-widest text-white/40 font-mono">Sem Letras Miúdas</span>
            <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">Dúvidas Frequentes</h2>
            <p className="text-xs sm:text-sm text-white/50">Tudo o que você precisa saber antes de transformar sua loja.</p>
          </div>

          <div className="space-y-3">
            {[
              {
                q: "Preciso instalar algum programa no computador?",
                a: "Não! O SMK System é 100% online em nuvem. Você e seus sócios podem acessar de qualquer computador, notebook, tablet ou até direto do navegador do celular."
              },
              {
                q: "Como funciona o Catálogo Digital na Bio?",
                a: "Você recebe um link exclusivo da sua loja para fixar na Bio do seu Instagram ou enviar no WhatsApp. O cliente clica, escolhe os produtos disponíveis com fotos oficiais e clica em pedir. O pedido chega montado no seu WhatsApp com endereço e valores calculados."
              },
              {
                q: "Como o catálogo atualiza quando um produto vende?",
                a: "Automaticamente! Ao aceitar o pedido no Kanban ou registrar uma venda manual, o sistema dá baixa no item vendido. O cliente nunca verá um item disponível se ele já tiver acabado na sua prateleira."
              },
              {
                q: "Como funciona o Alerta de Recompra?",
                a: "O sistema acompanha a data da última compra de cada cliente e aplica um ciclo padrão de 21 dias (configurável). Quando o cliente entra na janela de reposição, o alerta aparece no CRM para você entrar em contato no WhatsApp antes que ele compre em outra loja."
              },
              {
                q: "O sistema controla vendas no fiado e lucro real por produto?",
                a: "Sim! Você registra vendas no fiado com data de pagamento e acompanha tudo em aberto até a quitação — sem misturar com o caixa recebido. Além disso, o DRE calcula automaticamente seu lucro líquido real descontando o custo de cada produto."
              },
              {
                q: "Posso cadastrar mais de um sócio?",
                a: "Sim! Você pode cadastrar os sócios da sua loja, definir a porcentagem de cada um (ex: 50/50, 60/40) e registrar aportes ou retiradas. O sistema calcula a fatia líquida de cada sócio e protege o caixa de reposição."
              },
              {
                q: "E se eu não gostar? Como funciona a garantia?",
                a: "Você tem 7 dias de garantia incondicional. Se você achar que o sistema não facilitou a sua rotina ou não aumentou suas vendas, basta chamar no WhatsApp e devolvemos 100% do seu dinheiro, sem letras miúdas."
              }
            ].map((item, idx) => (
              <div 
                key={idx}
                className="bg-[#0b0b0b] border border-[#1f1f1f] rounded-2xl overflow-hidden transition-colors"
              >
                <button
                  onClick={() => toggleFaq(idx)}
                  className="w-full p-5 text-left flex items-center justify-between gap-4 font-bold text-xs sm:text-sm text-white hover:text-white transition-colors"
                >
                  <span>{item.q}</span>
                  <ChevronDown className={`size-4 shrink-0 transition-transform duration-200 ${openFaq === idx ? 'rotate-180 text-white' : 'text-white/40'}`} />
                </button>
                {openFaq === idx && (
                  <div className="px-5 pb-5 text-xs sm:text-sm text-white/60 leading-relaxed border-t border-white/5 pt-3">
                    {item.a}
                  </div>
                )}
              </div>
            ))}
          </div>

        </div>
      </section>

      {/* ==================================================================== */}
      {/* 13. FOOTER & CTA FINAL                                               */}
      {/* ==================================================================== */}
      <footer className="py-16 px-4 sm:px-6 border-t border-[#161616] bg-[#050505] text-center space-y-8">
        <div className="max-w-3xl mx-auto space-y-4">
          <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight">
            Sua loja já cresceu. Agora sua operação precisa acompanhar.
          </h2>
          <p className="text-xs sm:text-sm text-white/60">
            Pare de perder vendas por desorganização. Assine agora sem fidelidade e com garantia incondicional de 7 dias.
          </p>
          <div className="pt-2">
            <Link
              to="/checkout?plano=combo"
              className="inline-flex items-center gap-2 bg-white hover:bg-slate-100 text-black font-extrabold px-8 py-4 rounded-xl text-sm transition-all shadow-[0_0_30px_rgba(255,255,255,0.3)] hover:shadow-[0_0_40px_rgba(255,255,255,0.5)] active:scale-95 cursor-pointer"
            >
              <span>Começar Agora no SMK System</span>
              <ArrowRight className="size-4" />
            </Link>
          </div>
        </div>

        <div className="max-w-7xl mx-auto pt-8 border-t border-[#141414] flex flex-col sm:flex-row items-center justify-between text-xs text-white/40 gap-4">
          <div className="flex items-center gap-2 font-bold text-white/80">
            <div className="size-6 rounded-lg bg-white/10 flex items-center justify-center">
              <Zap className="size-3 fill-white text-white" />
            </div>
            <span>SMK System SaaS Pro</span>
          </div>
          <div>
            © 2026 SMK System. Todos os direitos reservados.
          </div>
          <div className="flex gap-4">
            <a href="#topo" className="hover:text-white transition-colors">Voltar ao topo ↑</a>
          </div>
        </div>
      </footer>

      {/* Floating WhatsApp Action Button */}
      <a
        href={whatsappLink}
        target="_blank"
        rel="noreferrer"
        className="fixed bottom-6 right-6 z-50 bg-[#25D366] hover:bg-[#20bd5a] text-black font-black p-3.5 rounded-full shadow-[0_0_25px_rgba(37,211,102,0.4)] hover:shadow-[0_0_35px_rgba(37,211,102,0.7)] transition-all flex items-center gap-2 group active:scale-90"
        title="Fale no WhatsApp"
      >
        <MessageCircle className="size-6 fill-black" />
        <span className="max-w-0 overflow-hidden group-hover:max-w-xs transition-all duration-300 ease-in-out whitespace-nowrap text-xs font-bold pl-0 group-hover:pr-1">
          Dúvidas? Fale Conosco
        </span>
      </a>

    </div>
  );
}
