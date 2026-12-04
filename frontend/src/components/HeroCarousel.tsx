import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useStoreConfig } from "@/lib/useStoreConfig";

const SLIDE_INTERVAL_MS = 3300;
const TRANSITION_MS = 700;
const BANNER_ASPECT = "1024 / 416";

const WHOLESALE_MESSAGE =
  "Salve! Vi o banner 'Quer revender?' no catálogo da Smoking Pods e quero receber a lista de ATACADO (a partir de 10 peças).";

function useStoreLinks() {
  const { config } = useStoreConfig();
  const storeName = config?.store_name || "Smoking Pods";
  const isOfficialSmokingPods =
    !config?.store_slug ||
    ["smoking-pods", "smoking-pods-01", "smokingpods"].includes(config.store_slug.toLowerCase()) ||
    storeName.toLowerCase().includes("smoking pods");

  const vipGroupUrl = (config as any)?.vip_group_url || "https://chat.whatsapp.com/Bk2rFAAgHlvKgc8pQANqYg";
  const rawPhone = config?.whatsapp_number?.replace(/\D/g, "") || "";
  const whatsappNumber = rawPhone.length >= 10 ? (rawPhone.startsWith("55") ? rawPhone : `55${rawPhone}`) : null;

  const indicateUrl = whatsappNumber
    ? `https://wa.me/${whatsappNumber}?text=${encodeURIComponent("Quero 5 reais off, tô indicando 5 amigos")}`
    : "#";
  const wholesaleUrl = whatsappNumber
    ? `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(WHOLESALE_MESSAGE)}`
    : null;

  return { isOfficialSmokingPods, vipGroupUrl, indicateUrl, wholesaleUrl };
}

/* ───────────────────────── Slide 1: Black Friday (Canva) ───────────────────────── */
function BlackFridaySlide({
  vipGroupUrl,
  indicateUrl,
  blockClick,
}: {
  vipGroupUrl: string;
  indicateUrl: string;
  blockClick: () => boolean;
}) {
  const guard = (e: React.MouseEvent) => {
    if (blockClick()) e.preventDefault();
  };
  return (
    <div className="relative w-full h-full">
      <img
        src="/black-friday-banner.jpg"
        alt="Black Friday Smoking Pods"
        draggable={false}
        className="w-full h-full object-cover block select-none pointer-events-none"
      />
      <a
        href={vipGroupUrl}
        onClick={guard}
        target="_blank"
        rel="noopener noreferrer"
        draggable={false}
        className="absolute left-[43%] top-[43%] w-[26.5%] h-[13.5%] rounded-full cursor-pointer transition-all duration-200 hover:ring-2 hover:ring-emerald-400/80 hover:bg-emerald-500/10 active:scale-95 z-20"
        title="Entrar no Grupo VIP do WhatsApp"
        aria-label="Entrar no Grupo VIP"
      />
      <a
        href={indicateUrl}
        onClick={guard}
        target="_blank"
        rel="noopener noreferrer"
        draggable={false}
        className="absolute left-[43%] top-[56.5%] w-[26.5%] h-[13.5%] rounded-full cursor-pointer transition-all duration-200 hover:ring-2 hover:ring-emerald-400/80 hover:bg-emerald-500/10 active:scale-95 z-20"
        title="Indicar amigos e garantir R$ 5 OFF"
        aria-label="Aqui para Indicar"
      />
    </div>
  );
}

/* ───────────────────────── Slide 2: Smoking Atacado — Quer Revender? (Inspirado no estilo SMK, limpo e de alto impacto) ───────────────────────── */
function WhatsAppIcon({ size }: { size: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      style={{ width: size, height: size }}
      className="shrink-0"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M17.47 14.38c-.3-.15-1.75-.86-2.02-.96-.27-.1-.47-.15-.67.15-.2.3-.77.96-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48 0 1.46 1.07 2.88 1.21 3.07.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.75-.72 2-1.41.25-.69.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35zM12.04 21.5h-.01a9.43 9.43 0 0 1-4.8-1.31l-.35-.2-3.57.94.95-3.48-.22-.36a9.4 9.4 0 0 1-1.44-5.02c0-5.2 4.24-9.44 9.45-9.44a9.38 9.38 0 0 1 6.68 2.77 9.38 9.38 0 0 1 2.76 6.68c0 5.21-4.24 9.43-9.45 9.43zm8.04-17.47A11.3 11.3 0 0 0 12.04.7C5.77.7.67 5.8.67 12.06c0 2 .52 3.96 1.52 5.68L.57 23.3l5.7-1.5a11.33 11.33 0 0 0 5.77 1.47h.01c6.27 0 11.37-5.1 11.37-11.37 0-3.04-1.18-5.9-3.34-8.05z" />
    </svg>
  );
}

function ResellerSlide({
  wholesaleUrl,
  blockClick,
}: {
  wholesaleUrl: string | null;
  blockClick: () => boolean;
}) {
  return (
    <a
      href={wholesaleUrl || "#"}
      onClick={(e) => {
        if (blockClick()) {
          e.preventDefault();
          return;
        }
        if (!wholesaleUrl) {
          e.preventDefault();
          alert("WhatsApp de atendimento não configurado.");
        }
      }}
      target={wholesaleUrl ? "_blank" : undefined}
      rel={wholesaleUrl ? "noopener noreferrer" : undefined}
      draggable={false}
      aria-label="Smoking Atacado — Quero revender pelo WhatsApp"
      className="group/rs relative block w-full h-full overflow-hidden bg-[#040506] select-none cursor-pointer"
      style={{ containerType: "inline-size" }}
    >
      {/* Atmosfera escura SMK com iluminação esmeralda discreta para diferenciar do banner anterior */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage:
            "radial-gradient(ellipse at 22% 35%, rgba(37,211,102,0.18), transparent 52%), radial-gradient(ellipse at 82% 55%, rgba(255,255,255,0.11), transparent 50%), linear-gradient(135deg, rgba(255,255,255,0.03) 0%, transparent 60%)",
        }}
      />
      <div
        className="absolute inset-0 opacity-[0.04] pointer-events-none"
        style={{
          backgroundImage: "radial-gradient(#ffffff 0.9px, transparent 0.9px)",
          backgroundSize: "18px 18px",
        }}
      />

      {/* Embalagens Smoking Pods emoldurando sutilmente os cantos (sem poluir o centro) */}
      <img
        src="/packaging-1.png"
        alt=""
        draggable={false}
        className="absolute pointer-events-none z-10 opacity-85"
        style={{
          width: "10.5cqw",
          left: "-3cqw",
          bottom: "-3.5cqw",
          transform: "rotate(-18deg)",
          filter: "drop-shadow(0 10px 24px rgba(0,0,0,0.9))",
        }}
      />
      <img
        src="/packaging-3.png"
        alt=""
        draggable={false}
        className="absolute pointer-events-none z-10 opacity-80"
        style={{
          width: "8.2cqw",
          right: "1.2cqw",
          top: "-4.5cqw",
          transform: "rotate(22deg)",
          filter: "drop-shadow(0 8px 20px rgba(0,0,0,0.85))",
        }}
      />
      <img
        src="/packaging-2.png"
        alt=""
        draggable={false}
        className="absolute pointer-events-none z-10 opacity-75"
        style={{
          width: "9.5cqw",
          right: "-2.8cqw",
          bottom: "-4.5cqw",
          transform: "rotate(-16deg)",
          filter: "drop-shadow(0 10px 24px rgba(0,0,0,0.9))",
        }}
      />

      {/* Conteúdo Principal — 2 Blocos Limpos e de Alto Impacto */}
      <div
        className="relative z-20 h-full w-full flex items-center justify-between"
        style={{ padding: "0 7.5cqw 0 8.5cqw", gap: "4.5cqw" }}
      >
        {/* Bloco Esquerdo: Destaque Máximo para SMOKING ATACADO + QUER REVENDER? */}
        <div className="flex flex-col items-start justify-center" style={{ maxWidth: "54cqw" }}>
          {/* Selo de Destaque SMOKING ATACADO */}
          <span
            className="inline-flex items-center rounded-full font-black uppercase"
            style={{
              fontSize: "1.45cqw",
              letterSpacing: "0.22em",
              padding: "0.45cqw 1.45cqw",
              gap: "0.75cqw",
              background: "rgba(37, 211, 102, 0.14)",
              border: "0.14cqw solid rgba(74, 222, 128, 0.45)",
              color: "#6ee7b7",
              boxShadow: "0 0 22px rgba(37, 211, 102, 0.18)",
            }}
          >
            <span
              className="rounded-full bg-[#25D366] shrink-0"
              style={{ width: "0.7cqw", height: "0.7cqw", boxShadow: "0 0 8px #25D366" }}
            />
            <span>Smoking Atacado</span>
          </span>

          {/* Headline Principal limpa e gigante */}
          <h2
            className="font-black uppercase tracking-tight"
            style={{
              fontSize: "6.4cqw",
              lineHeight: 0.9,
              marginTop: "1.25cqw",
              backgroundImage: "linear-gradient(180deg, #ffffff 18%, #e4e4e7 62%, #a1a1aa 100%)",
              WebkitBackgroundClip: "text",
              color: "transparent",
            }}
          >
            QUER
            <br />
            REVENDER?
          </h2>

          {/* Subtítulo direto ao ponto */}
          <p
            className="text-white/70 font-medium"
            style={{ fontSize: "1.75cqw", marginTop: "1.1cqw", lineHeight: 1.3 }}
          >
            Agora no atacado{" "}
            <strong className="text-white font-extrabold">a partir de 10 peças</strong> para sua loja ou revenda.
          </p>

          {/* CTA Único e Irresistível */}
          <span
            className="inline-flex items-center justify-center rounded-full bg-[#25D366] text-black font-black uppercase transition-all duration-250 group-hover/rs:scale-[1.04] group-hover/rs:brightness-110 group-active/rs:scale-95"
            style={{
              marginTop: "1.8cqw",
              padding: "1.05cqw 2.4cqw",
              gap: "0.9cqw",
              fontSize: "1.7cqw",
              letterSpacing: "0.04em",
              boxShadow: "0 0 28px rgba(37, 211, 102, 0.42)",
            }}
          >
            <WhatsAppIcon size="2.1cqw" />
            <span>Quero revender</span>
          </span>
        </div>

        {/* Bloco Direito: Card Prata Metálico Escovado (assinatura SMK que você aprovou) */}
        <div
          className="shrink-0 flex flex-col items-center justify-center text-center"
          style={{
            width: "30.5cqw",
            borderRadius: "1.8cqw",
            padding: "2.3cqw 1.9cqw",
            background: "linear-gradient(180deg, #f4f4f5 0%, #ffffff 24%, #b4b4bc 58%, #8f8f98 85%, #686872 100%)",
            boxShadow: "0 14px 36px rgba(0,0,0,0.8), inset 0 1px 0 rgba(255,255,255,0.85)",
          }}
        >
          <div
            className="font-black uppercase leading-[1.15] tracking-tight text-black"
            style={{ fontSize: "1.65cqw" }}
          >
            ATACADO A PARTIR
            <br />
            DE 10 PEÇAS
          </div>

          <div
            style={{
              width: "56%",
              height: "0.14cqw",
              background: "rgba(9,9,11,0.4)",
              margin: "1.25cqw 0",
            }}
          />

          <div
            className="font-extrabold uppercase leading-[1.2] tracking-tight"
            style={{ fontSize: "1.42cqw", color: "#18181b" }}
          >
            LISTA DE PREÇOS
            <br />
            E INFO SÓ NO ZAP
          </div>

          <div
            className="font-black uppercase tracking-tight"
            style={{
              fontSize: "1.65cqw",
              color: "#4ade80",
              marginTop: "1.15cqw",
              textShadow: "0 1px 6px rgba(0,0,0,0.65)",
            }}
          >
            CLIQUE E REVENDA
          </div>
        </div>
      </div>
    </a>
  );
}

/* ───────────────────────── Carrossel Principal (3,3s p/ esquerda + clique manual) ───────────────────────── */
export function HeroCarousel() {
  const { isOfficialSmokingPods, vipGroupUrl, indicateUrl, wholesaleUrl } = useStoreLinks();

  const dragMovedRef = useRef(false);
  const blockClick = useCallback(() => dragMovedRef.current, []);

  const slides: { key: string; node: ReactNode }[] = useMemo(() => {
    const list = [
      {
        key: "black-friday",
        node: <BlackFridaySlide vipGroupUrl={vipGroupUrl} indicateUrl={indicateUrl} blockClick={blockClick} />,
      },
    ];
    if (isOfficialSmokingPods) {
      list.push({
        key: "revenda",
        node: <ResellerSlide wholesaleUrl={wholesaleUrl} blockClick={blockClick} />,
      });
    }
    return list;
  }, [isOfficialSmokingPods, vipGroupUrl, indicateUrl, wholesaleUrl, blockClick]);

  const count = slides.length;
  const hasLoop = count > 1;
  // Clone do primeiro slide no final para o slide sempre correr para a esquerda sem voltar para trás
  const renderSlides = hasLoop ? [...slides, { key: `${slides[0].key}-clone`, node: slides[0].node }] : slides;

  const [index, setIndex] = useState(0);
  const [animate, setAnimate] = useState(true);
  const [paused, setPaused] = useState(false);
  const [dragOffset, setDragOffset] = useState(0);

  const viewportRef = useRef<HTMLDivElement>(null);
  const dragStartX = useRef<number | null>(null);
  const draggingRef = useRef(false);

  const goTo = useCallback((i: number) => {
    setAnimate(true);
    setIndex(i);
  }, []);

  const next = useCallback(() => {
    if (!hasLoop) return;
    setAnimate(true);
    setIndex((i) => (i >= count ? 1 : i + 1));
  }, [hasLoop, count]);

  const prev = useCallback(() => {
    if (!hasLoop) return;
    setIndex((i) => {
      if (i <= 0) {
        setAnimate(false);
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            setAnimate(true);
            setIndex(count - 1);
          });
        });
        return count;
      }
      setAnimate(true);
      return i - 1;
    });
  }, [hasLoop, count]);

  // Auto-play a cada 3,3 segundos
  useEffect(() => {
    if (!hasLoop || paused) return;
    const t = setTimeout(next, SLIDE_INTERVAL_MS);
    return () => clearTimeout(t);
  }, [index, paused, hasLoop, next]);

  // Reset invisível do clone para o slide real 0
  const handleTransitionEnd = (e: React.TransitionEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || e.propertyName !== "transform") return;
    if (hasLoop && index === count) {
      setAnimate(false);
      setIndex(0);
    }
  };

  useEffect(() => {
    if (!animate) {
      const id = requestAnimationFrame(() => requestAnimationFrame(() => setAnimate(true)));
      return () => cancelAnimationFrame(id);
    }
  }, [animate]);

  // Pausa quando a aba não está visível
  useEffect(() => {
    const onVis = () => setPaused(document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // Swipe / arrastar no touch ou mouse
  const onPointerDown = (e: React.PointerEvent) => {
    if (!hasLoop) return;
    dragStartX.current = e.clientX;
    draggingRef.current = true;
    dragMovedRef.current = false;
    setPaused(true);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!draggingRef.current || dragStartX.current === null) return;
    const dx = e.clientX - dragStartX.current;
    if (Math.abs(dx) > 8) dragMovedRef.current = true;
    setDragOffset(dx);
  };
  const endDrag = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    const width = viewportRef.current?.offsetWidth || 1;
    const threshold = Math.min(80, width * 0.15);
    if (dragOffset <= -threshold) next();
    else if (dragOffset >= threshold) prev();
    setDragOffset(0);
    dragStartX.current = null;
    setPaused(false);
    setTimeout(() => {
      dragMovedRef.current = false;
    }, 50);
  };

  const activeDot = hasLoop ? index % count : 0;

  return (
    <div className="mt-6 sm:mt-8 max-w-5xl xl:max-w-6xl mx-auto w-full px-2 sm:px-4">
      <div
        ref={viewportRef}
        className="group/carousel relative rounded-2xl sm:rounded-3xl overflow-hidden border border-white/15 shadow-[0_12px_48px_rgba(0,0,0,0.85)] bg-black touch-pan-y"
        style={{ aspectRatio: BANNER_ASPECT }}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => {
          endDrag();
          setPaused(false);
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <div
          className="flex h-full"
          onTransitionEnd={handleTransitionEnd}
          style={{
            transform: `translateX(calc(${-index * 100}% + ${dragOffset}px))`,
            transition:
              animate && dragOffset === 0
                ? `transform ${TRANSITION_MS}ms cubic-bezier(0.65, 0, 0.35, 1)`
                : "none",
          }}
        >
          {renderSlides.map((s, i) => (
            <div key={`${s.key}-${i}`} className="w-full h-full shrink-0" aria-hidden={hasLoop && i !== index}>
              {s.node}
            </div>
          ))}
        </div>

        {/* Setas minimalistas para navegação manual */}
        {hasLoop && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                prev();
              }}
              onPointerDown={(e) => e.stopPropagation()}
              aria-label="Banner anterior"
              className="absolute left-2 sm:left-3 top-1/2 -translate-y-1/2 z-30 size-7 sm:size-9 rounded-full bg-black/45 hover:bg-black/75 border border-white/15 backdrop-blur-sm text-white/80 hover:text-white flex items-center justify-center transition-all duration-200 sm:opacity-0 sm:group-hover/carousel:opacity-100 cursor-pointer active:scale-95"
            >
              <ChevronLeft className="size-4 sm:size-5" />
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                next();
              }}
              onPointerDown={(e) => e.stopPropagation()}
              aria-label="Próximo banner"
              className="absolute right-2 sm:right-3 top-1/2 -translate-y-1/2 z-30 size-7 sm:size-9 rounded-full bg-black/45 hover:bg-black/75 border border-white/15 backdrop-blur-sm text-white/80 hover:text-white flex items-center justify-center transition-all duration-200 sm:opacity-0 sm:group-hover/carousel:opacity-100 cursor-pointer active:scale-95"
            >
              <ChevronRight className="size-4 sm:size-5" />
            </button>
          </>
        )}

        {/* Indicadores minimalistas clicáveis */}
        {hasLoop && (
          <div className="absolute bottom-2 sm:bottom-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1.5 rounded-full bg-black/55 backdrop-blur-sm px-2.5 py-1 border border-white/10">
            {slides.map((s, i) => (
              <button
                key={s.key}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  goTo(i);
                }}
                onPointerDown={(e) => e.stopPropagation()}
                aria-label={`Ver banner ${i + 1}`}
                className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                  activeDot === i ? "w-5 bg-white" : "w-1.5 bg-white/35 hover:bg-white/65"
                }`}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
