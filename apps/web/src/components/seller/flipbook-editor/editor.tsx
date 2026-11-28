'use client';

import {
  FLIPBOOK_COVER_STYLES,
  FLIPBOOK_MUSIC,
  FLIPBOOK_PAGE_SOUNDS,
  FLIPBOOK_RULES,
  FLIPBOOK_THEMES,
  FLIPBOOK_WELCOME_LANGUAGES,
  type FlipbookConfig,
  type FlipbookPage,
  type FlipbookThemeId,
  updateFlipbookSchema,
  welcomeMessage,
} from '@digimart/shared';
import {
  Badge,
  Button,
  buttonClasses,
  Card,
  Input,
  Select,
  Switch,
  Textarea,
  useToast,
} from '@digimart/ui';
import { useMutation } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  FileUp,
  ImagePlus,
  Music,
  Sparkles,
  Trash2,
  Type,
  Package,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useRef, useState } from 'react';
import { FlipbookViewer } from '@/components/flipbook/viewer';
import { clientApi, errorMessage, unwrap } from '@/lib/client-api';
import { FlipbookAudio } from '@/lib/flipbook/sound';
import { pdfToImages } from '@/lib/flipbook/pdf';
import { playWelcome } from '@/lib/flipbook/welcome';
import type { SellerFlipbook } from '@/lib/seller';
import { uploadErrorMessage, useCloudinaryUpload, validateFile } from '@/lib/uploads';
import { SharePanel } from './share-panel';

const newId = () =>
  `p${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-3)}`;

const TYPE_LABEL: Record<FlipbookPage['type'], string> = {
  cover: 'Cover',
  text: 'Text page',
  products: 'Products',
  image: 'Image page',
  contact: 'Contact page',
};

const SOUND_LABEL = {
  paper: 'Paper',
  soft: 'Soft',
  book: 'Book with a thud',
  none: 'No sound',
} as const;
const MUSIC_LABEL = {
  none: 'No music',
  calm: 'Calm',
  warm: 'Warm',
  bright: 'Bright',
  custom: 'My own music file',
} as const;
const COVER_LABEL = {
  image: 'Full image',
  split: 'Colour and image',
  plain: 'Colour only',
} as const;

interface Props {
  initial: SellerFlipbook;
  origin: string;
}

export function FlipbookEditor({ initial, origin }: Props) {
  const toast = useToast();
  const [saved, setSaved] = useState(initial);
  const [title, setTitle] = useState(initial.title);
  const [pages, setPages] = useState<FlipbookPage[]>(initial.pages);
  const [config, setConfig] = useState<FlipbookConfig>(initial.config);
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const uploadImage = useCloudinaryUpload('company');
  const uploadAudio = useCloudinaryUpload('audio');
  const pdfInput = useRef<HTMLInputElement>(null);

  const locked = saved.planTier < saved.minTier;
  const dirty = useMemo(
    () =>
      JSON.stringify({ title, pages, config }) !==
        JSON.stringify({ title: saved.title, pages: saved.pages, config: saved.config }) ||
      !saved.exists,
    [title, pages, config, saved],
  );
  const parsed = updateFlipbookSchema.safeParse({ title, pages, config });
  const live = saved.status === 'PUBLISHED';
  const productName = useMemo(
    () => new Map(saved.products.map((p) => [p.id, p.name])),
    [saved.products],
  );

  const save = useMutation({
    mutationFn: () =>
      unwrap(clientApi.PUT('/api/v1/seller/flipbook', { body: { title, pages, config } as never })),
    onSuccess: (data) => {
      setSaved(data as unknown as SellerFlipbook);
      toast.show({ title: 'Flipbook saved', variant: 'success' });
    },
    onError: (error) => toast.show({ title: errorMessage(error), variant: 'error' }),
  });
  const publish = useMutation({
    mutationFn: async () => {
      if (dirty)
        await unwrap(
          clientApi.PUT('/api/v1/seller/flipbook', { body: { title, pages, config } as never }),
        );
      return unwrap(clientApi.POST('/api/v1/seller/flipbook/publish'));
    },
    onSuccess: (data) => {
      setSaved(data as unknown as SellerFlipbook);
      toast.show({ title: 'Your flipbook is live', variant: 'success' });
    },
    onError: (error) => toast.show({ title: errorMessage(error), variant: 'error' }),
  });
  const unpublish = useMutation({
    mutationFn: () => unwrap(clientApi.DELETE('/api/v1/seller/flipbook/publish')),
    onSuccess: (data) => {
      setSaved(data as unknown as SellerFlipbook);
      toast.show({ title: 'Flipbook taken offline', variant: 'info' });
    },
    onError: (error) => toast.show({ title: errorMessage(error), variant: 'error' }),
  });

  const patchPage = (id: string, change: Partial<FlipbookPage>) =>
    setPages((list) => list.map((p) => (p.id === id ? ({ ...p, ...change } as FlipbookPage) : p)));
  const move = (index: number, by: -1 | 1) =>
    setPages((list) => {
      const to = index + by;
      if (to < 0 || to >= list.length) return list;
      const next = [...list];
      [next[index], next[to]] = [next[to]!, next[index]!];
      return next;
    });
  const remove = (id: string) => setPages((list) => list.filter((p) => p.id !== id));
  const add = (page: FlipbookPage) => {
    if (pages.length >= FLIPBOOK_RULES.MAX_PAGES) {
      toast.show({
        title: `A flipbook can have up to ${FLIPBOOK_RULES.MAX_PAGES} pages.`,
        variant: 'error',
      });
      return;
    }
    // New pages go before a closing contact page, so the book still ends on it.
    setPages((list) => {
      const last = list.at(-1);
      return last?.type === 'contact' ? [...list.slice(0, -1), page, last] : [...list, page];
    });
    setOpenId(page.id);
  };

  const upload = async (file: File, purpose: 'company' | 'audio') => {
    const problem = validateFile(file, purpose);
    if (problem) throw new Error(problem);
    return (purpose === 'audio' ? uploadAudio : uploadImage)(file, () => undefined);
  };

  const uploadWelcome = async (file: File) => {
    setBusy('welcome');
    try {
      const audio = await upload(file, 'audio');
      setConfig((c) => ({ ...c, welcome: { ...c.welcome, audio } }));
    } catch (error) {
      toast.show({ title: uploadErrorMessage(error), variant: 'error' });
    } finally {
      setBusy(null);
    }
  };

  const uploadMusic = async (file: File) => {
    setBusy('audio');
    try {
      const musicFile = await upload(file, 'audio');
      setConfig((c) => ({ ...c, musicFile }));
    } catch (error) {
      toast.show({ title: uploadErrorMessage(error), variant: 'error' });
    } finally {
      setBusy(null);
    }
  };

  const rebuild = async () => {
    if (
      pages.length > 1 &&
      !window.confirm('Rebuild the pages from your catalogue? Your current pages will be replaced.')
    )
      return;
    setBusy('auto');
    try {
      const built = (await unwrap(
        clientApi.POST('/api/v1/seller/flipbook/auto-pages'),
      )) as unknown as FlipbookPage[];
      setPages(built);
      toast.show({ title: 'Pages built from your catalogue', variant: 'success' });
    } catch (error) {
      toast.show({ title: errorMessage(error), variant: 'error' });
    } finally {
      setBusy(null);
    }
  };

  const importPdf = async (file: File) => {
    if (!/\.pdf$/i.test(file.name)) {
      toast.show({ title: 'Choose a PDF file.', variant: 'error' });
      return;
    }
    if (file.size > 40 * 1024 * 1024) {
      toast.show({ title: 'That PDF is larger than 40 MB.', variant: 'error' });
      return;
    }
    setBusy('pdf');
    try {
      setProgress('Reading the PDF…');
      const images = await pdfToImages(file, (done, total) =>
        setProgress(`Converting page ${done} of ${total}…`),
      );
      const added: FlipbookPage[] = [];
      for (const [i, image] of images.entries()) {
        setProgress(`Uploading page ${i + 1} of ${images.length}…`);
        added.push({
          id: newId(),
          type: 'image',
          image: await uploadImage(image, () => undefined),
        });
      }
      setPages((list) => {
        const room = FLIPBOOK_RULES.MAX_PAGES - list.length;
        return [...list, ...added.slice(0, Math.max(0, room))];
      });
      toast.show({ title: `${added.length} PDF pages added`, variant: 'success' });
    } catch (error) {
      toast.show({ title: uploadErrorMessage(error), variant: 'error' });
    } finally {
      setBusy(null);
      setProgress(null);
      if (pdfInput.current) pdfInput.current.value = '';
    }
  };

  const company = {
    name: saved.company.name,
    slug: saved.slug,
    logo: saved.company.logo,
    city: saved.company.city,
    state: saved.company.state,
  };
  const previewProducts = useMemo(
    () =>
      saved.products.map((p) => ({
        id: p.id,
        slug: p.id,
        name: p.name,
        image: p.image,
        brand: null,
        priceLabel: null,
      })),
    [saved.products],
  );

  return (
    <div className="flex flex-col gap-6">
      {locked ? (
        <Card className="flex flex-col gap-2 border-l-4 border-accent p-5">
          <p className="font-semibold text-navy">Flipbooks are part of the Export Package</p>
          <p className="text-sm text-teal">
            You are on {saved.planName ?? 'the Free plan'}. You can look around, but saving and
            publishing need an Export Package or above.
          </p>
          <Link
            href="/seller/billing"
            className={buttonClasses({ variant: 'accent', size: 'sm', className: 'w-fit' })}
          >
            See plans
          </Link>
        </Card>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Badge variant={live ? 'success' : 'neutral'}>{live ? 'Live' : 'Draft'}</Badge>
        {dirty ? (
          <span className="text-sm text-muted">Unsaved changes</span>
        ) : (
          <span className="text-sm text-muted">All changes saved</span>
        )}
        <div className="ml-auto flex flex-wrap gap-2">
          {live ? (
            <>
              <Link
                href={saved.publicPath}
                target="_blank"
                className={buttonClasses({ variant: 'neutral', size: 'sm' })}
              >
                <BookOpen aria-hidden="true" className="size-4" /> Open
              </Link>
              <Button
                size="sm"
                variant="neutral"
                loading={unpublish.isPending}
                onClick={() => unpublish.mutate()}
              >
                Take offline
              </Button>
            </>
          ) : null}
          <Button
            size="sm"
            variant="neutral"
            disabled={locked || !dirty || !parsed.success}
            loading={save.isPending}
            onClick={() => save.mutate()}
          >
            Save draft
          </Button>
          {!live ? (
            <Button
              size="sm"
              variant="primary"
              disabled={
                locked ||
                !parsed.success ||
                (saved.blockers.some((b) => b.code !== 'NO_PAGES') && !locked)
              }
              loading={publish.isPending}
              onClick={() => publish.mutate()}
            >
              Publish
            </Button>
          ) : (
            <Button
              size="sm"
              variant="primary"
              disabled={locked || !dirty || !parsed.success}
              loading={save.isPending}
              onClick={() => save.mutate()}
            >
              Update live flipbook
            </Button>
          )}
        </div>
      </div>
      {!live && saved.blockers.filter((b) => b.code !== 'NO_PAGES').length > 0 && !locked ? (
        <ul className="list-disc pl-5 text-sm text-danger-strong">
          {saved.blockers
            .filter((b) => b.code !== 'NO_PAGES')
            .map((b) => (
              <li key={b.code}>{b.message}</li>
            ))}
        </ul>
      ) : null}
      {!parsed.success ? (
        <p role="alert" className="text-sm text-danger-strong">
          {parsed.error.issues[0]?.message ?? 'Check your pages.'}
        </p>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <div className="flex flex-col gap-5">
          <Card className="flex flex-col gap-3 p-5">
            <Input
              label="Flipbook title"
              value={title}
              maxLength={FLIPBOOK_RULES.TITLE_MAX}
              onChange={(e) => setTitle(e.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="neutral"
                leftIcon={<Sparkles className="size-4" />}
                loading={busy === 'auto'}
                onClick={() => void rebuild()}
              >
                Build from my products
              </Button>
              <Button
                size="sm"
                variant="neutral"
                leftIcon={<FileUp className="size-4" />}
                loading={busy === 'pdf'}
                onClick={() => pdfInput.current?.click()}
              >
                Import a PDF
              </Button>
              <input
                ref={pdfInput}
                type="file"
                accept="application/pdf"
                className="sr-only"
                aria-label="Import a PDF brochure"
                onChange={(e) => e.target.files?.[0] && void importPdf(e.target.files[0])}
              />
            </div>
            {progress ? (
              <p role="status" className="text-sm text-teal">
                {progress}
              </p>
            ) : null}
          </Card>

          <Card className="flex flex-col gap-3 p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-navy">
                Pages ({pages.length}/{FLIPBOOK_RULES.MAX_PAGES})
              </h2>
            </div>
            <ol className="flex flex-col gap-2">
              {pages.map((page, index) => (
                <li key={page.id} className="rounded-control bg-surface shadow-neu-raised-sm">
                  <div className="flex items-center gap-2 p-2">
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1 text-left"
                      aria-expanded={openId === page.id}
                      onClick={() => setOpenId(openId === page.id ? null : page.id)}
                    >
                      <span className="w-6 text-sm text-muted">{index + 1}</span>
                      <span className="truncate text-sm font-medium text-navy">
                        {TYPE_LABEL[page.type]}
                        <span className="font-normal text-muted">
                          {' '}
                          · {summary(page, productName)}
                        </span>
                      </span>
                    </button>
                    <IconAction
                      label="Move up"
                      disabled={index === 0}
                      onClick={() => move(index, -1)}
                    >
                      <ArrowUp className="size-4" />
                    </IconAction>
                    <IconAction
                      label="Move down"
                      disabled={index === pages.length - 1}
                      onClick={() => move(index, 1)}
                    >
                      <ArrowDown className="size-4" />
                    </IconAction>
                    <IconAction label="Delete page" onClick={() => remove(page.id)}>
                      <Trash2 className="size-4" />
                    </IconAction>
                  </div>
                  {openId === page.id ? (
                    <div className="flex flex-col gap-3 border-t border-edge p-3">
                      <PageFields
                        page={page}
                        products={saved.products}
                        patch={(c) => patchPage(page.id, c)}
                        upload={(f) => upload(f, 'company')}
                        onError={(e) =>
                          toast.show({ title: uploadErrorMessage(e), variant: 'error' })
                        }
                      />
                    </div>
                  ) : null}
                </li>
              ))}
            </ol>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                size="sm"
                variant="ghost"
                leftIcon={<Type className="size-4" />}
                onClick={() => add({ id: newId(), type: 'text', heading: 'New page', body: '' })}
              >
                Text
              </Button>
              <Button
                size="sm"
                variant="ghost"
                leftIcon={<Package className="size-4" />}
                onClick={() =>
                  saved.products[0] &&
                  add({
                    id: newId(),
                    type: 'products',
                    productIds: saved.products.slice(0, 1).map((p) => p.id),
                  })
                }
                disabled={saved.products.length === 0}
              >
                Products
              </Button>
              <Button
                size="sm"
                variant="ghost"
                leftIcon={<ImagePlus className="size-4" />}
                onClick={() =>
                  add({ id: newId(), type: 'contact', heading: 'Get in touch', note: '' })
                }
              >
                Contact
              </Button>
            </div>
            <p className="text-xs text-muted">
              Add an image page by choosing Import a PDF, or open a cover or image page to upload a
              picture.
            </p>
          </Card>

          <Card className="flex flex-col gap-3 p-5">
            <h2 className="text-lg font-semibold text-navy">Look</h2>
            <div className="grid grid-cols-5 gap-2" role="radiogroup" aria-label="Colour theme">
              {(Object.keys(FLIPBOOK_THEMES) as FlipbookThemeId[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={config.theme === id}
                  aria-label={FLIPBOOK_THEMES[id].label}
                  title={FLIPBOOK_THEMES[id].label}
                  onClick={() => setConfig({ ...config, theme: id })}
                  className={`h-12 rounded-control border-2 ${config.theme === id ? 'border-brand' : 'border-transparent'}`}
                  style={{
                    background: `linear-gradient(135deg, ${FLIPBOOK_THEMES[id].cover} 55%, ${FLIPBOOK_THEMES[id].accent} 55%)`,
                  }}
                />
              ))}
            </div>
            <Select
              label="Cover style"
              value={config.coverStyle}
              onChange={(e) =>
                setConfig({ ...config, coverStyle: e.target.value as FlipbookConfig['coverStyle'] })
              }
              options={FLIPBOOK_COVER_STYLES.map((v) => ({ value: v, label: COVER_LABEL[v] }))}
            />
          </Card>

          <Card className="flex flex-col gap-3 p-5">
            <h2 className="flex items-center gap-2 text-lg font-semibold text-navy">
              <Music aria-hidden="true" className="size-5" /> Sound
            </h2>
            <div className="flex items-end gap-2">
              <Select
                className="flex-1"
                label="Page-turn sound"
                value={config.pageSound}
                onChange={(e) =>
                  setConfig({ ...config, pageSound: e.target.value as FlipbookConfig['pageSound'] })
                }
                options={FLIPBOOK_PAGE_SOUNDS.map((v) => ({ value: v, label: SOUND_LABEL[v] }))}
              />
              <Button
                size="sm"
                variant="neutral"
                onClick={() => {
                  const a = new FlipbookAudio();
                  a.playTurn(config.pageSound);
                  setTimeout(() => a.dispose(), 1500);
                }}
              >
                Test
              </Button>
            </div>
            <Select
              label="Background music"
              value={config.music}
              onChange={(e) =>
                setConfig({ ...config, music: e.target.value as FlipbookConfig['music'] })
              }
              options={FLIPBOOK_MUSIC.map((v) => ({ value: v, label: MUSIC_LABEL[v] }))}
            />
            {config.music === 'custom' ? (
              <div className="flex flex-col gap-1">
                <label className="text-sm font-medium text-navy" htmlFor="fb-audio">
                  Your music file (MP3, M4A, OGG or WAV, up to 5 MB)
                </label>
                <input
                  id="fb-audio"
                  type="file"
                  accept="audio/*"
                  className="text-sm"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void uploadMusic(file);
                  }}
                />
                {busy === 'audio' ? (
                  <p role="status" className="text-sm text-teal">
                    Uploading…
                  </p>
                ) : null}
                {config.musicFile ? (
                  <p className="text-sm text-brand-strong">Music file added.</p>
                ) : null}
              </div>
            ) : null}
            {config.music !== 'none' ? (
              <label className="flex flex-col gap-1 text-sm font-medium text-navy">
                Music volume
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={config.musicVolume}
                  onChange={(e) => setConfig({ ...config, musicVolume: Number(e.target.value) })}
                />
              </label>
            ) : null}
            <p className="text-xs text-muted">
              Visitors can switch sound off. Sound only starts after they tap or press a key.
            </p>
          </Card>
          <Card className="flex flex-col gap-3 p-5">
            <h2 className="text-lg font-semibold text-navy">Welcome message</h2>
            <Switch
              label="Start screen with a spoken welcome"
              description="Visitors tap Open catalogue, hear the welcome, and the book opens."
              checked={config.welcome.enabled}
              onChange={(enabled) =>
                setConfig({ ...config, welcome: { ...config.welcome, enabled } })
              }
            />
            {config.welcome.enabled ? (
              <>
                <Textarea
                  label="What to say"
                  rows={2}
                  maxLength={200}
                  value={config.welcome.text}
                  placeholder={welcomeMessage(company.name, config.welcome)}
                  hint="Leave empty for the standard greeting. Use {company} for your company name."
                  onChange={(e) =>
                    setConfig({ ...config, welcome: { ...config.welcome, text: e.target.value } })
                  }
                />
                <Select
                  label="Language"
                  value={config.welcome.language}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      welcome: {
                        ...config.welcome,
                        language: e.target.value as FlipbookConfig['welcome']['language'],
                      },
                    })
                  }
                  options={FLIPBOOK_WELCOME_LANGUAGES.map((v) => ({
                    value: v,
                    label: v === 'hi-IN' ? 'Hindi' : 'English (India)',
                  }))}
                />
                <div className="flex flex-col gap-1">
                  <label className="text-sm font-medium text-navy" htmlFor="fb-welcome-audio">
                    Or upload your own recording (MP3, M4A, OGG or WAV, up to 5 MB)
                  </label>
                  <input
                    id="fb-welcome-audio"
                    type="file"
                    accept="audio/*"
                    className="text-sm"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void uploadWelcome(file);
                    }}
                  />
                  {busy === 'welcome' ? (
                    <p role="status" className="text-sm text-teal">
                      Uploading…
                    </p>
                  ) : null}
                  {config.welcome.audio ? (
                    <p className="text-sm text-brand-strong">
                      Your recording will play instead of the computer voice.{' '}
                      <button
                        type="button"
                        className="underline"
                        onClick={() =>
                          setConfig({ ...config, welcome: { ...config.welcome, audio: null } })
                        }
                      >
                        Remove
                      </button>
                    </p>
                  ) : null}
                </div>
                <Button
                  size="sm"
                  variant="neutral"
                  onClick={() =>
                    playWelcome({
                      message: welcomeMessage(company.name, config.welcome),
                      language: config.welcome.language,
                      audioUrl: config.welcome.audio?.url,
                    })
                  }
                >
                  Hear the welcome
                </Button>
                <p className="text-xs text-muted">
                  Without a recording, each visitor hears their own device&apos;s voice, so it
                  sounds a little different on every phone or computer.
                </p>
              </>
            ) : null}
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          <h2 className="text-lg font-semibold text-navy">Preview</h2>
          <Card className="overflow-hidden p-3">
            {pages.length > 0 ? (
              <FlipbookViewer
                embed={false}
                startMuted
                pages={pages}
                config={config}
                company={company}
                products={previewProducts}
              />
            ) : (
              <p className="p-8 text-center text-teal">Add a page to see your flipbook.</p>
            )}
          </Card>
          <p className="text-xs text-muted">The preview is muted until you press the speaker.</p>
        </div>
      </div>

      {live ? <SharePanel origin={origin} path={saved.publicPath} /> : null}
    </div>
  );
}

function summary(page: FlipbookPage, names: Map<string, string>): string {
  switch (page.type) {
    case 'cover':
      return page.title;
    case 'text':
    case 'contact':
      return page.heading;
    case 'image':
      return page.caption || 'Picture';
    case 'products':
      return page.productIds.map((id) => names.get(id) ?? 'Product').join(', ');
  }
}

function IconAction({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="inline-flex size-8 items-center justify-center rounded-full text-teal hover:shadow-neu-raised-sm disabled:opacity-30"
    >
      {children}
    </button>
  );
}

function PageFields({
  page,
  products,
  patch,
  upload,
  onError,
}: {
  page: FlipbookPage;
  products: SellerFlipbook['products'];
  patch: (change: Partial<FlipbookPage>) => void;
  upload: (file: File) => Promise<{ url: string; publicId: string }>;
  onError: (error: unknown) => void;
}) {
  const pick = async (
    file: File | undefined,
    set: (image: { url: string; publicId: string }) => void,
  ) => {
    if (!file) return;
    try {
      set(await upload(file));
    } catch (error) {
      onError(error);
    }
  };
  if (page.type === 'cover') {
    return (
      <>
        <Input
          label="Title"
          value={page.title}
          maxLength={FLIPBOOK_RULES.TITLE_MAX}
          onChange={(e) => patch({ title: e.target.value })}
        />
        <Input
          label="Subtitle"
          value={page.subtitle ?? ''}
          maxLength={160}
          onChange={(e) => patch({ subtitle: e.target.value })}
        />
        <FileField
          label="Cover picture"
          has={Boolean(page.image)}
          onFile={(f) => void pick(f, (image) => patch({ image }))}
          onClear={() => patch({ image: undefined })}
        />
      </>
    );
  }
  if (page.type === 'text') {
    return (
      <>
        <Input
          label="Heading"
          value={page.heading}
          maxLength={FLIPBOOK_RULES.TITLE_MAX}
          onChange={(e) => patch({ heading: e.target.value })}
        />
        <Textarea
          label="Text"
          rows={6}
          value={page.body}
          maxLength={FLIPBOOK_RULES.TEXT_MAX}
          onChange={(e) => patch({ body: e.target.value })}
        />
      </>
    );
  }
  if (page.type === 'contact') {
    return (
      <>
        <Input
          label="Heading"
          value={page.heading}
          maxLength={FLIPBOOK_RULES.TITLE_MAX}
          onChange={(e) => patch({ heading: e.target.value })}
        />
        <Textarea
          label="Note"
          rows={3}
          value={page.note ?? ''}
          maxLength={400}
          onChange={(e) => patch({ note: e.target.value })}
        />
        <p className="text-xs text-muted">
          Visitors get a button to enquire on your Digimart 360 page. Your phone and email stay
          private.
        </p>
      </>
    );
  }
  if (page.type === 'image') {
    return (
      <>
        <Input
          label="Caption"
          value={page.caption ?? ''}
          maxLength={200}
          onChange={(e) => patch({ caption: e.target.value })}
        />
        <FileField
          label="Replace picture"
          has
          onFile={(f) => void pick(f, (image) => patch({ image }))}
        />
      </>
    );
  }
  return (
    <>
      <Input
        label="Heading (optional)"
        value={page.heading ?? ''}
        maxLength={FLIPBOOK_RULES.TITLE_MAX}
        onChange={(e) => patch({ heading: e.target.value })}
      />
      <fieldset className="flex max-h-56 flex-col gap-1 overflow-auto">
        <legend className="mb-1 text-sm font-medium text-navy">
          Products on this page (up to {FLIPBOOK_RULES.MAX_PRODUCTS_PER_PAGE})
        </legend>
        {products.map((product) => {
          const checked = page.productIds.includes(product.id);
          return (
            <label key={product.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={checked}
                disabled={
                  !checked && page.productIds.length >= FLIPBOOK_RULES.MAX_PRODUCTS_PER_PAGE
                }
                onChange={() => {
                  const next = checked
                    ? page.productIds.filter((id) => id !== product.id)
                    : [...page.productIds, product.id];
                  if (next.length > 0) patch({ productIds: next });
                }}
              />
              <span className="truncate">{product.name}</span>
            </label>
          );
        })}
      </fieldset>
    </>
  );
}

function FileField({
  label,
  has,
  onFile,
  onClear,
}: {
  label: string;
  has: boolean;
  onFile: (file: File | undefined) => void;
  onClear?: () => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-sm font-medium text-navy">
        {label}
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="mt-1 block text-sm"
          onChange={(e) => onFile(e.target.files?.[0])}
        />
      </label>
      {has && onClear ? (
        <button
          type="button"
          className="w-fit text-sm text-danger-strong underline"
          onClick={onClear}
        >
          Remove picture
        </button>
      ) : null}
    </div>
  );
}
