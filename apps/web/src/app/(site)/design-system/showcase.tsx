'use client';

import { formatINR } from '@digimart/shared';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Checkbox,
  colors,
  contrastRatio,
  Drawer,
  DropdownMenu,
  EmptyState,
  IconButton,
  Input,
  LoadingRegion,
  LoadMore,
  Modal,
  OtpInput,
  Pagination,
  PlanBadge,
  RadioGroup,
  Rating,
  Select,
  Skeleton,
  SkeletonText,
  StatTile,
  Stepper,
  Switch,
  Table,
  Tabs,
  TBody,
  Td,
  Textarea,
  Th,
  THead,
  Tooltip,
  useToast,
} from '@digimart/ui';
import {
  Bell,
  Building2,
  Heart,
  Mail,
  Package,
  Pencil,
  Search,
  Send,
  Share2,
  Trash2,
  Users,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';

function Section({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="scroll-mt-40 border-t border-shadow-dark py-10 first:border-t-0 first:pt-0"
    >
      <h2 id={id} className="text-2xl font-semibold">
        {title}
      </h2>
      {description ? <p className="mt-1 max-w-3xl text-sm text-muted">{description}</p> : null}
      <div className="mt-6">{children}</div>
    </section>
  );
}

const SWATCHES: { token: keyof typeof colors; use: string; on?: keyof typeof colors }[] = [
  { token: 'surface', use: 'The one background for page, cards, inputs' },
  { token: 'navy', use: 'Body text, headings' },
  { token: 'teal', use: 'Secondary text, icons' },
  { token: 'muted', use: 'Captions, placeholders' },
  { token: 'edge', use: 'Input and control borders' },
  { token: 'brand', use: 'Icons, focus ring, large text' },
  { token: 'brandStrong', use: 'Links, primary buttons', on: 'white' },
  { token: 'accent', use: 'Decorative highlights' },
  { token: 'accentStrong', use: 'Main CTAs', on: 'white' },
  { token: 'dangerStrong', use: 'Errors, destructive', on: 'white' },
  { token: 'warning', use: 'Warning badges', on: 'navy' },
  { token: 'shadowDark', use: 'Bottom-right shadow, dividers' },
];

export function Showcase() {
  const toast = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [otp, setOtp] = useState('');
  const [page, setPage] = useState(3);
  const [step, setStep] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  const [shown, setShown] = useState(20);

  return (
    <div>
      <nav aria-label="Design system sections" className="mb-10 flex flex-wrap gap-2">
        {[
          'colours',
          'elevation',
          'typography',
          'buttons',
          'forms',
          'navigation',
          'data-display',
          'feedback',
          'overlays',
        ].map((id) => (
          <a
            key={id}
            href={`#${id}`}
            className="rounded-full bg-surface px-3 py-1.5 text-sm text-teal shadow-neu-raised-sm hover:text-navy"
          >
            {id.replace('-', ' ')}
          </a>
        ))}
      </nav>

      <Section
        id="colours"
        title="Colour tokens"
        description="Sampled from the logo. Ratios are measured against the surface (or the stated text colour) and checked in CI."
      >
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {SWATCHES.map(({ token, use, on }) => {
            const value = colors[token];
            const ratio = on
              ? contrastRatio(colors[on], value)
              : contrastRatio(value, colors.surface);
            return (
              <li
                key={token}
                className="overflow-hidden rounded-card bg-surface shadow-neu-raised-sm"
              >
                <div
                  className="flex h-16 items-end p-2 text-xs font-semibold"
                  style={{ background: value, color: on ? colors[on] : undefined }}
                >
                  {on ? 'Aa' : null}
                </div>
                <div className="p-3 text-xs">
                  <p className="font-semibold text-navy">{token}</p>
                  <p className="font-mono text-muted">{value}</p>
                  <p className="mt-1 text-teal">{use}</p>
                  <p className="mt-1 text-muted">
                    {ratio.toFixed(1)}:1 {on ? `(${on} text)` : '(on surface)'}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      </Section>

      <Section
        id="elevation"
        title="Elevation"
        description="Raised for cards and buttons, inset for inputs and pressed states, flat for dense data."
      >
        <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
          {(['raised', 'raised-sm', 'inset', 'flat'] as const).map((elevation) => (
            <Card
              key={elevation}
              elevation={elevation}
              className="flex h-28 items-center justify-center text-sm font-medium"
            >
              neu-{elevation}
            </Card>
          ))}
        </div>
      </Section>

      <Section
        id="typography"
        title="Typography"
        description="Poppins for headings, Inter for body text at 15–16px with a 1.5 line height."
      >
        <div className="flex flex-col gap-3">
          <p className="font-heading text-4xl font-semibold">Your Gateway to Global Trade</p>
          <p className="font-heading text-2xl font-semibold">Verified suppliers across India</p>
          <p className="max-w-2xl">
            Body text: compare quotes from manufacturers in Rajkot, Surat and Tiruppur. Prices are
            shown in INR, for example {formatINR(1250000)} per tonne.
          </p>
          <p className="text-sm text-muted">Caption text in the muted token.</p>
          <a href="#typography" className="text-brand-strong underline underline-offset-4">
            Link in brand-strong
          </a>
        </div>
      </Section>

      <Section
        id="buttons"
        title="Buttons"
        description="Raised at rest, lift on hover, press into an inset. Primary and accent are solid fills so the main action is obvious."
      >
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center gap-3">
            <Button>Neutral</Button>
            <Button variant="primary">Primary</Button>
            <Button variant="accent">Get Best Price</Button>
            <Button variant="accent-outline">Sell</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger" leftIcon={<Trash2 aria-hidden="true" className="size-4" />}>
              Delete
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm" variant="primary">
              Small
            </Button>
            <Button variant="primary">Medium</Button>
            <Button
              size="lg"
              variant="accent"
              rightIcon={<Send aria-hidden="true" className="size-4" />}
            >
              Post Requirement
            </Button>
            <Button variant="primary" loading loadingLabel="Saving">
              Saving
            </Button>
            <Button disabled>Disabled</Button>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <IconButton label="Search" icon={<Search />} />
            <IconButton label="Notifications" icon={<Bell />} badge={3} />
            <IconButton label="Save" icon={<Heart />} />
            <IconButton label="Share" icon={<Share2 />} variant="ghost" />
            <Tooltip content="Edit product">
              <IconButton label="Edit" icon={<Pencil />} />
            </Tooltip>
          </div>
        </div>
      </Section>

      <Section
        id="forms"
        title="Form controls"
        description="Inset fields with a visible border. Errors use colour, an icon and text together."
      >
        <div className="grid gap-6 md:grid-cols-2">
          <Input
            label="Company name"
            placeholder="Shree Ganesh Engineering Works"
            hint="As on your GST certificate"
          />
          <Input
            label="Email"
            type="email"
            leftIcon={<Mail />}
            defaultValue="sales@"
            error="Enter a valid email address"
          />
          <Select
            label="Business type"
            placeholder="Select…"
            options={[
              { value: 'MANUFACTURER', label: 'Manufacturer' },
              { value: 'EXPORTER', label: 'Exporter' },
              { value: 'WHOLESALER', label: 'Wholesaler' },
            ]}
          />
          <Input label="Disabled" disabled defaultValue="Read only" />
          <Textarea
            label="Requirement details"
            placeholder="Quantity, specifications, delivery city…"
            className="md:col-span-2"
          />
          <div className="flex flex-col gap-4">
            <Checkbox label="Verified suppliers only" defaultChecked />
            <Checkbox label="Exporters only" description="Companies with an IEC code" />
          </div>
          <RadioGroup
            legend="Sort by"
            name="sort"
            orientation="horizontal"
            defaultValue="relevance"
            options={[
              { value: 'relevance', label: 'Relevance' },
              { value: 'newest', label: 'Newest' },
              { value: 'price', label: 'Price' },
            ]}
          />
          <Switch
            label="Email me new buy leads"
            description="Daily digest for your categories"
            defaultChecked
          />
          <OtpInput
            label="Verification code"
            value={otp}
            onChange={setOtp}
            onComplete={(value) => toast.show({ title: `Code ${value} entered`, variant: 'info' })}
          />
        </div>
      </Section>

      <Section
        id="navigation"
        title="Navigation"
        description="Tabs use an inset track with a raised active tab; arrow keys move between tabs."
      >
        <div className="flex flex-col gap-8">
          <Tabs
            label="Search type"
            tabs={[
              {
                id: 'products',
                label: 'Products/Services',
                content: <p className="text-sm text-teal">Product results…</p>,
              },
              {
                id: 'companies',
                label: 'Companies',
                content: <p className="text-sm text-teal">Company results…</p>,
              },
              {
                id: 'leads',
                label: 'Buy Leads',
                content: <p className="text-sm text-teal">Open requirements…</p>,
              },
            ]}
          />
          <div className="flex flex-col gap-4">
            <Stepper
              current={step}
              steps={[
                { label: 'Business details', description: 'Name, type, GST' },
                { label: 'Contact & address', description: 'City, state, pincode' },
                { label: 'Logo & about', description: 'Brand your profile' },
              ]}
            />
            <div className="flex gap-3">
              <Button size="sm" onClick={() => setStep((s) => Math.max(0, s - 1))}>
                Back
              </Button>
              <Button
                size="sm"
                variant="primary"
                onClick={() => setStep((s) => Math.min(3, s + 1))}
              >
                Next
              </Button>
            </div>
          </div>
          <Pagination page={page} pageCount={20} onPageChange={setPage} />
          <LoadMore
            hasMore={shown < 60}
            loading={loadingMore}
            shown={shown}
            total={60}
            onLoadMore={() => {
              setLoadingMore(true);
              window.setTimeout(() => {
                setShown((s) => s + 20);
                setLoadingMore(false);
              }, 600);
            }}
          />
          <DropdownMenu
            trigger="Actions"
            triggerClassName="inline-flex h-11 items-center rounded-control bg-surface px-5 font-medium shadow-neu-raised-sm hover:shadow-neu-raised"
            align="start"
            items={[
              {
                label: 'Edit',
                icon: <Pencil />,
                onSelect: () => toast.show({ title: 'Edit selected' }),
              },
              {
                label: 'Share',
                icon: <Share2 />,
                onSelect: () => toast.show({ title: 'Share selected' }),
              },
              'separator',
              {
                label: 'Delete',
                icon: <Trash2 />,
                danger: true,
                onSelect: () => toast.show({ title: 'Delete selected', variant: 'error' }),
              },
            ]}
          />
        </div>
      </Section>

      <Section id="data-display" title="Data display">
        <div className="flex flex-col gap-8">
          <div className="flex flex-wrap items-center gap-3">
            <Badge variant="verified" />
            <Badge variant="gst" />
            <Badge variant="exporter" />
            <Badge variant="premium" />
            <PlanBadge plan={{ tier: 1, name: 'Silver' }} />
            <PlanBadge plan={{ tier: 2, name: 'Gold' }} />
            <PlanBadge plan={{ tier: 3, name: 'Platinum' }} />
            <Badge variant="success">Active</Badge>
            <Badge variant="warning">Pending</Badge>
            <Badge variant="danger">Rejected</Badge>
            <Badge>Draft</Badge>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <Rating value={4.3} count={128} showValue />
            <Rating value={3.5} size="sm" />
            <div className="flex items-center gap-3">
              <Avatar name="Priya Sharma" />
              <Avatar name="Rajesh Patel" size="lg" />
              <Avatar size="sm" />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatTile
              label="Product views this month"
              value="12,480"
              icon={<Package />}
              hint="+18% vs last month"
            />
            <StatTile label="Enquiries" value="86" icon={<Users />} />
            <StatTile label="Verified suppliers" value="50K+" icon={<Building2 />} />
          </div>
          <Card elevation="raised" padding="lg" interactive as="article" className="max-w-sm">
            <h3 className="font-semibold">Card</h3>
            <p className="mt-1 text-sm text-muted">
              Raised surface with 16px radius. Interactive cards lift on hover.
            </p>
          </Card>
          <Table caption="Recent enquiries">
            <THead>
              <tr>
                <Th>Buyer</Th>
                <Th>Product</Th>
                <Th>Quantity</Th>
                <Th>Status</Th>
              </tr>
            </THead>
            <TBody>
              <tr>
                <Td>Priya Sharma, Mumbai</Td>
                <Td>1121 Steam Basmati Rice</Td>
                <Td>2,000 kg</Td>
                <Td>
                  <Badge variant="warning">New</Badge>
                </Td>
              </tr>
              <tr>
                <Td>Arjun Reddy, Hyderabad</Td>
                <Td>Fe 500D TMT Bar 12 mm</Td>
                <Td>25 tonne</Td>
                <Td>
                  <Badge variant="success">Quoted</Badge>
                </Td>
              </tr>
            </TBody>
          </Table>
        </div>
      </Section>

      <Section
        id="feedback"
        title="Feedback"
        description="Skeletons shimmer softly (and stop under reduced motion); empty states always offer a next step."
      >
        <div className="grid gap-6 md:grid-cols-2">
          <LoadingRegion label="Loading products">
            <Card className="flex gap-4">
              <Skeleton className="size-20 shrink-0 rounded-card" />
              <SkeletonText lines={3} className="flex-1" />
            </Card>
          </LoadingRegion>
          <EmptyState
            title="No products match"
            description="Try a different keyword, or post your requirement and let suppliers come to you."
            action={<Button variant="accent">Post Requirement</Button>}
          />
          <div className="flex flex-wrap gap-3">
            <Button
              onClick={() =>
                toast.show({
                  title: 'Quotation sent',
                  description: 'The buyer has been notified.',
                  variant: 'success',
                })
              }
            >
              Success toast
            </Button>
            <Button
              onClick={() =>
                toast.show({
                  title: 'Could not send',
                  description: 'Check your connection.',
                  variant: 'error',
                })
              }
            >
              Error toast
            </Button>
            <Button
              onClick={() =>
                toast.show({ title: 'Heads up', description: 'Your plan renews in 7 days.' })
              }
            >
              Info toast
            </Button>
          </div>
        </div>
      </Section>

      <Section
        id="overlays"
        title="Overlays"
        description="Native dialogs: focus is trapped, Esc and the backdrop close them, and focus returns to the trigger."
      >
        <div className="flex flex-wrap gap-3">
          <Button variant="accent" onClick={() => setModalOpen(true)}>
            Get Best Price
          </Button>
          <Button onClick={() => setDrawerOpen(true)}>Open filters drawer</Button>
        </div>
        <Modal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          title="Get the best price"
          description="The supplier usually responds within 24 hours."
          footer={
            <>
              <Button variant="ghost" onClick={() => setModalOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="accent"
                onClick={() => {
                  setModalOpen(false);
                  toast.show({ title: 'Enquiry sent', variant: 'success' });
                }}
              >
                Send enquiry
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-4">
            <Input label="Quantity" placeholder="e.g. 500" inputMode="numeric" />
            <Textarea label="Requirement details" rows={3} />
          </div>
        </Modal>
        <Drawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          title="Filters"
          side="right"
          footer={
            <Button variant="primary" fullWidth onClick={() => setDrawerOpen(false)}>
              Show results
            </Button>
          }
        >
          <div className="flex flex-col gap-5">
            <Checkbox label="Verified suppliers only" />
            <Checkbox label="Exporters only" />
            <Select
              label="State"
              placeholder="All states"
              options={[
                { value: 'GJ', label: 'Gujarat' },
                { value: 'MH', label: 'Maharashtra' },
                { value: 'TN', label: 'Tamil Nadu' },
              ]}
            />
          </div>
        </Drawer>
      </Section>
    </div>
  );
}
