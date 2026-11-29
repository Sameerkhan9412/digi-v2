'use client';

import {
  type FlipbookConfig,
  type FlipbookPage,
  type FlipbookProduct,
  type RenderedPage,
  renderedPages,
  welcomeMessage,
} from '@digimart/shared';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { type PointerEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  bookShift,
  type BookMode,
  leafZ,
  leavesOf,
  nextFlipped,
  pageLabel,
} from '@/lib/flipbook/book';
import { FlipbookAudio } from '@/lib/flipbook/sound';
import { playWelcome, stopWelcome } from '@/lib/flipbook/welcome';
import { type BookCompany, PageView, themeStyle } from './page-view';

const TURN_MS = 900;

interface ViewerProps {
  pages: FlipbookPage[];
  config: FlipbookConfig;
  company: BookCompany;
  products: FlipbookProduct[];
  /** Fills the frame (embeds, previews) instead of sizing to the viewport. */
  embed?: boolean;
  /** The editor's preview never makes sound until the exporter presses the speaker. */
  startMuted?: boolean;
}

/**
 * The flipbook: pages turn in 3D with a sound, on a spread (desktop) or one page at a time
 * (phones). Arrow keys, swipes, clicks on a page and the buttons all turn pages.
 */
export function FlipbookViewer({
  pages,
  config,
  company,
  products,
  embed = false,
  startMuted = false,
}: ViewerProps) {
  const [mode, setMode] = useState<BookMode>('double');
  const [flipped, setFlipped] = useState(0);
  const [turning, setTurning] = useState<number | null>(null);
  const [soundOn, setSoundOn] = useState(!startMuted);
  // A start screen asks for the first tap, which is what lets the browser play the welcome.
  const needsStart = config.welcome.enabled && !startMuted;
  const [started, setStarted] = useState(!needsStart);
  const [fullscreen, setFullscreen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const audio = useRef<FlipbookAudio | null>(null);
  const musicStarted = useRef(false);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => setStarted(!needsStart), [needsStart]);

  const rendered: RenderedPage[] = useMemo(() => renderedPages(pages), [pages]);
  const leaves = useMemo(() => leavesOf(rendered, mode), [rendered, mode]);
  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const total = rendered.length;

  useEffect(() => {
    const query = window.matchMedia('(min-width: 720px)');
    const apply = () => setMode(query.matches ? 'double' : 'single');
    apply();
    query.addEventListener('change', apply);
    return () => query.removeEventListener('change', apply);
  }, []);

  // A mode change (resize, rotate) restarts at the cover so leaves never point at the wrong page.
  useEffect(() => setFlipped(0), [mode]);
  // Editing pages in the preview can shorten the book under the reader.
  useEffect(() => setFlipped((f) => Math.min(f, leaves.length)), [leaves.length]);

  useEffect(() => {
    audio.current = new FlipbookAudio();
    return () => {
      if (timer.current) clearTimeout(timer.current);
      stopWelcome();
      audio.current?.dispose();
      audio.current = null;
    };
  }, []);

  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  // Changing the music or its volume in the editor's preview applies at once.
  useEffect(() => {
    musicStarted.current = false;
    audio.current?.stopMusic();
  }, [config.music, config.musicFile?.url]);
  useEffect(() => audio.current?.setVolume(config.musicVolume), [config.musicVolume]);

  const unlock = useCallback(() => {
    if (!soundOn || musicStarted.current || config.music === 'none') return;
    musicStarted.current = true;
    audio.current?.startMusic(config.music, config.musicVolume, config.musicFile?.url);
  }, [soundOn, config.music, config.musicVolume, config.musicFile?.url]);

  const go = useCallback(
    (delta: 1 | -1) => {
      if (!started) return;
      const target = nextFlipped(flipped, leaves.length, delta);
      if (target === flipped) return;
      unlock();
      if (soundOn) audio.current?.playTurn(config.pageSound);
      setTurning(delta === 1 ? flipped : target);
      setFlipped(target);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setTurning(null), TURN_MS);
    },
    [started, flipped, leaves.length, soundOn, unlock, config.pageSound],
  );

  /** Jumps straight to a leaf (the page slider). */
  const goTo = useCallback(
    (target: number) => {
      if (!started) return;
      const clamped = Math.max(0, Math.min(target, leaves.length));
      if (clamped === flipped) return;
      unlock();
      if (soundOn) audio.current?.playTurn(config.pageSound);
      setTurning(clamped > flipped ? flipped : clamped);
      setFlipped(clamped);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setTurning(null), TURN_MS);
    },
    [started, flipped, leaves.length, soundOn, unlock, config.pageSound],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight' || event.key === 'PageDown') go(1);
      if (event.key === 'ArrowLeft' || event.key === 'PageUp') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go]);

  const begin = () => {
    setStarted(true);
    setSoundOn(true);
    musicStarted.current = false;
    if (config.music !== 'none') {
      musicStarted.current = true;
      audio.current?.startMusic(config.music, config.musicVolume, config.musicFile?.url);
    }
    playWelcome({
      message: welcomeMessage(company.name, config.welcome),
      language: config.welcome.language,
      audioUrl: config.welcome.audio?.url,
    });
  };

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    if (next) {
      musicStarted.current = false;
      if (config.music !== 'none') {
        musicStarted.current = true;
        audio.current?.startMusic(config.music, config.musicVolume, config.musicFile?.url);
      }
      audio.current?.playTurn(config.pageSound);
    } else {
      stopWelcome();
      audio.current?.stopMusic();
      musicStarted.current = false;
    }
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void root.current?.requestFullscreen?.();
  };

  const onPointerDown = (event: PointerEvent) => {
    swipe.current = { x: event.clientX, y: event.clientY };
  };
  const onPointerUp = (event: PointerEvent) => {
    const start = swipe.current;
    swipe.current = null;
    if (!start) return;
    const dx = event.clientX - start.x;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(event.clientY - start.y) * 1.5)
      go(dx < 0 ? 1 : -1);
  };

  const shift = bookShift(flipped, leaves.length, mode);
  const sizeStyle =
    mode === 'double'
      ? {
          width: embed
            ? 'min(100%, calc((100cqh - 90px) * 1.5))'
            : 'min(100%, calc((100svh - 380px) * 1.5), 1100px)',
          aspectRatio: '3 / 2',
        }
      : {
          width: embed
            ? 'min(100%, calc((100cqh - 90px) * 0.75))'
            : 'min(100%, calc((100svh - 380px) * 0.75), 560px)',
          aspectRatio: '3 / 4',
        };

  const faceClick = (side: 'front' | 'back') => (event: React.MouseEvent) => {
    if ((event.target as HTMLElement).closest('a')) return;
    go(side === 'front' ? 1 : -1);
  };

  return (
    <div
      ref={root}
      className={`flex flex-col items-center justify-center gap-4 ${embed ? 'h-full min-h-[360px]' : 'min-h-[70vh]'} ${fullscreen ? 'bg-[#0b1d22] p-4' : ''}`}
      style={{ ...themeStyle(config.theme), containerType: embed ? 'size' : undefined }}
    >
      <div
        className="relative select-none"
        style={{ ...sizeStyle, perspective: '2400px' }}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        role="group"
        aria-roledescription="flipbook"
        aria-label={`${company.name} catalogue`}
      >
        <div
          className="absolute inset-0"
          style={{
            transformStyle: 'preserve-3d',
            transform: `translateX(${shift}%)`,
            transition: `transform ${TURN_MS}ms cubic-bezier(0.645, 0.045, 0.355, 1)`,
          }}
        >
          {leaves.map((leaf, index) => {
            const isFlipped = flipped > index;
            return (
              <div
                key={`${mode}-${leaf.front.id}`}
                className="fb-leaf absolute top-0 h-full"
                style={{
                  left: mode === 'double' ? '50%' : 0,
                  width: mode === 'double' ? '50%' : '100%',
                  transformOrigin: 'left center',
                  transformStyle: 'preserve-3d',
                  transform: isFlipped ? 'rotateY(-180deg)' : 'rotateY(0deg)',
                  transition: `transform ${TURN_MS}ms cubic-bezier(0.645, 0.045, 0.355, 1)`,
                  zIndex: leafZ(index, flipped, leaves.length, turning === index),
                }}
              >
                <div
                  className={`absolute inset-0 cursor-pointer overflow-hidden rounded-r-[6px] ${index === flipped ? 'shadow-[0_18px_16px_-16px_rgba(0,0,0,0.45)]' : ''}`}
                  style={{ backfaceVisibility: 'hidden' }}
                  onClick={faceClick('front')}
                >
                  <PageView
                    page={leaf.front}
                    config={config}
                    company={company}
                    products={productMap}
                    number={pageNumber(rendered, leaf.front)}
                  />
                  <span className="pointer-events-none absolute inset-y-0 left-0 w-[8%] bg-gradient-to-r from-black/20 to-transparent" />
                </div>
                {leaf.back ? (
                  <div
                    className={`absolute inset-0 cursor-pointer overflow-hidden rounded-l-[6px] ${index === flipped - 1 ? 'shadow-[0_18px_16px_-16px_rgba(0,0,0,0.45)]' : ''}`}
                    style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}
                    onClick={faceClick('back')}
                  >
                    <PageView
                      page={leaf.back}
                      config={config}
                      company={company}
                      products={productMap}
                      number={pageNumber(rendered, leaf.back)}
                    />
                    <span className="pointer-events-none absolute inset-y-0 right-0 w-[8%] bg-gradient-to-l from-black/20 to-transparent" />
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
        {!started ? (
          <div
            className="absolute inset-0 z-[1000] flex items-center justify-center rounded-[10px] px-6 text-center text-white"
            style={{ background: 'var(--fb-cover)' }}
          >
            <div className="flex max-w-md flex-col items-center gap-4">
              <p className="text-sm uppercase tracking-[0.25em] opacity-80">Welcome to</p>
              <h2 className="font-heading text-3xl font-bold leading-tight sm:text-4xl">
                {company.name}
              </h2>
              <span className="block h-1 w-16" style={{ background: 'var(--fb-accent)' }} />
              <button
                type="button"
                onClick={begin}
                className="mt-2 inline-flex items-center gap-2 rounded-full px-7 py-3.5 text-base font-semibold text-white shadow-lg transition-transform hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
                style={{ background: 'var(--fb-accent)' }}
              >
                <BookOpen aria-hidden="true" className="size-5" />
                Open catalogue
              </button>
              <p className="text-xs opacity-75">Sound on · tap to start</p>
            </div>
          </div>
        ) : null}
      </div>

      <div
        className={`flex w-full max-w-md flex-col items-center gap-1 rounded-[28px] bg-surface/90 px-3 backdrop-blur py-2 shadow-neu-raised-sm ${embed ? '' : 'sticky bottom-[88px] z-30 md:bottom-4'}`}
      >
        <div className="flex items-center gap-2">
          <ControlButton label="Previous page" onClick={() => go(-1)} disabled={flipped === 0}>
            <ChevronLeft className="size-5" />
          </ControlButton>
          <span
            className="min-w-[9.5rem] text-center text-sm tabular-nums text-navy"
            aria-live="polite"
          >
            {pageLabel(
              flipped,
              leaves.length,
              total - (rendered.at(-1)?.type === 'blank' ? 1 : 0),
              mode,
            )}
          </span>
          <ControlButton
            label="Next page"
            onClick={() => go(1)}
            disabled={flipped >= leaves.length}
          >
            <ChevronRight className="size-5" />
          </ControlButton>
          <span className="mx-1 h-5 w-px bg-edge" aria-hidden="true" />
          <ControlButton
            label={soundOn ? 'Turn sound off' : 'Turn sound on'}
            onClick={toggleSound}
            pressed={soundOn}
          >
            {soundOn ? <Volume2 className="size-5" /> : <VolumeX className="size-5" />}
          </ControlButton>
          <ControlButton
            label={fullscreen ? 'Exit full screen' : 'Full screen'}
            onClick={toggleFullscreen}
          >
            {fullscreen ? <Minimize2 className="size-5" /> : <Maximize2 className="size-5" />}
          </ControlButton>
        </div>
        <input
          type="range"
          min={0}
          max={leaves.length}
          step={1}
          value={flipped}
          disabled={!started}
          onChange={(event) => goTo(Number(event.target.value))}
          aria-label="Jump to a page"
          className="h-5 w-full cursor-pointer accent-[var(--fb-accent,#009A5E)] disabled:opacity-40"
        />
      </div>
      <style>{`@media (prefers-reduced-motion: reduce){.fb-leaf{transition:none!important}}`}</style>
    </div>
  );
}

/** Content pages are numbered from the first page after the cover. */
function pageNumber(pages: RenderedPage[], page: RenderedPage): number | undefined {
  if (page.type === 'cover' || page.type === 'blank') return undefined;
  const index = pages.findIndex((p) => p.id === page.id);
  return index > 0 ? index + 1 : undefined;
}

function ControlButton({
  label,
  onClick,
  disabled,
  pressed,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  pressed?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex size-10 items-center justify-center rounded-full text-navy transition-shadow hover:shadow-neu-raised-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-40"
    >
      {children}
    </button>
  );
}
