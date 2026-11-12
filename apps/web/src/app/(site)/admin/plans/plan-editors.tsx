'use client';

import {
  Badge,
  Button,
  Input,
  Modal,
  PlanBadge,
  Select,
  Switch,
  Table,
  TBody,
  Td,
  Textarea,
  Th,
  THead,
} from '@digimart/ui';
import { Pencil, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { FormFooter, useAdminSave } from '@/components/admin/collection-manager';
import type { AdminCreditPack, AdminPlan } from '@/lib/admin';
import { rupees } from '@/lib/billing-format';
import { clientApi, unwrap } from '@/lib/client-api';

const n = (value: number) => new Intl.NumberFormat('en-IN').format(value);
/** "11999" or "11,999.50" (rupees) → paise; NaN when invalid. */
const toPaise = (value: string) => Math.round(Number(value.replace(/,/g, '')) * 100);
const toInt = (value: string) => Number.parseInt(value.replace(/,/g, ''), 10);

/* ───────────── plans ───────────── */

function PlanForm({
  plan,
  onDone,
  onCancel,
}: {
  plan: AdminPlan | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [code, setCode] = useState(plan?.code ?? '');
  const [name, setName] = useState(plan?.name ?? '');
  const [description, setDescription] = useState(plan?.description ?? '');
  const [price, setPrice] = useState(plan ? String(plan.pricePaise / 100) : '');
  const [durationDays, setDuration] = useState(String(plan?.durationDays ?? 365));
  const [productLimit, setProducts] = useState(String(plan?.productLimit ?? ''));
  const [creditsPerTerm, setCredits] = useState(String(plan?.creditsPerTerm ?? 0));
  const [featuredSlots, setFeatured] = useState(String(plan?.featuredSlots ?? 0));
  const [premiumBadge, setPremium] = useState(plan?.premiumBadge ?? false);
  const [tier, setTier] = useState(String(plan?.tier ?? 0));
  const [features, setFeatures] = useState((plan?.features ?? []).join('\n'));
  const [isActive, setActive] = useState(plan?.isActive ?? true);
  const free = plan?.code === 'free';

  const { submit, pending, errors, formError } = useAdminSave(async () => {
    const body = {
      name,
      description,
      pricePaise: toPaise(price),
      durationDays: toInt(durationDays),
      productLimit: toInt(productLimit),
      creditsPerTerm: toInt(creditsPerTerm),
      featuredSlots: toInt(featuredSlots),
      premiumBadge,
      tier: Number(tier),
      features: features
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
      isActive,
    };
    return plan
      ? unwrap(
          clientApi.PATCH('/api/v1/admin/plans/{id}', { params: { path: { id: plan.id } }, body }),
        )
      : unwrap(clientApi.POST('/api/v1/admin/plans', { body: { ...body, code } }));
  }, onDone);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    submit(undefined);
  };

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="Name"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={errors.name}
        />
        <Input
          label="Code"
          required
          value={code}
          disabled={Boolean(plan)}
          onChange={(e) => setCode(e.target.value.toLowerCase())}
          error={errors.code}
          hint={plan ? 'Codes never change (payments refer to them).' : 'e.g. gold'}
        />
      </div>
      <Input
        label="Short description"
        value={description}
        maxLength={300}
        onChange={(e) => setDescription(e.target.value)}
        error={errors.description}
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <Input
          label="Price per term (₹, excl. GST)"
          inputMode="decimal"
          required
          disabled={free}
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          error={errors.pricePaise}
        />
        <Input
          label="Term (days)"
          inputMode="numeric"
          value={durationDays}
          onChange={(e) => setDuration(e.target.value)}
          error={errors.durationDays}
        />
        <Input
          label="Product limit"
          inputMode="numeric"
          required
          value={productLimit}
          onChange={(e) => setProducts(e.target.value)}
          error={errors.productLimit}
        />
        <Input
          label="Lead credits per term"
          inputMode="numeric"
          value={creditsPerTerm}
          onChange={(e) => setCredits(e.target.value)}
          error={errors.creditsPerTerm}
        />
        <Input
          label="Featured product slots"
          inputMode="numeric"
          value={featuredSlots}
          onChange={(e) => setFeatured(e.target.value)}
          error={errors.featuredSlots}
        />
      </div>
      <Textarea
        label="Extra selling points (one per line)"
        rows={3}
        value={features}
        onChange={(e) => setFeatures(e.target.value)}
        error={errors.features}
        hint="Limits, credits and badges are listed automatically on /pricing."
      />
      <Select
        label="Visibility tier"
        value={tier}
        onChange={(e) => setTier(e.target.value)}
        error={errors.tier}
        options={[
          { value: '0', label: 'None (no badge)' },
          { value: '1', label: 'Silver: Silver badge on cards' },
          { value: '2', label: 'Gold: badge, homepage Featured Products, search boost' },
          { value: '3', label: 'Platinum: as Gold, plus the Premium Brands strip' },
        ]}
        hint="Sellers on this plan get the tier's benefits at once when you change it."
      />
      <Switch label="Premium supplier badge" checked={premiumBadge} onChange={setPremium} />
      <Switch
        label="On sale"
        description={
          free
            ? 'The free plan is always available.'
            : 'Hidden plans keep their current subscribers.'
        }
        checked={isActive}
        disabled={free}
        onChange={setActive}
      />
      <p className="text-xs text-muted">
        New prices apply to new purchases. Limits apply to current subscribers at once.
      </p>
      <FormFooter pending={pending} formError={formError} onCancel={onCancel} />
    </form>
  );
}

export function PlansEditor({ plans }: { plans: AdminPlan[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<AdminPlan | 'new' | null>(null);
  const close = () => setEditing(null);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex justify-end">
        <Button variant="primary" onClick={() => setEditing('new')}>
          <Plus aria-hidden="true" className="size-4" />
          Add plan
        </Button>
      </div>
      <Table caption="Plans">
        <THead>
          <tr>
            <Th>Plan</Th>
            <Th className="text-right">Price / term</Th>
            <Th className="text-right">Products</Th>
            <Th className="text-right">Credits</Th>
            <Th className="text-right">Featured</Th>
            <Th className="text-right">Subscribers</Th>
            <Th>
              <span className="sr-only">Edit</span>
            </Th>
          </tr>
        </THead>
        <TBody>
          {plans.map((plan) => (
            <tr key={plan.id}>
              <Td>
                <span className="font-medium">{plan.name}</span>{' '}
                <code className="text-xs text-muted">{plan.code}</code>
                <span className="mt-1 flex flex-wrap gap-1">
                  {plan.tier > 0 ? <PlanBadge plan={{ tier: plan.tier, name: plan.name }} /> : null}
                  {plan.premiumBadge ? <Badge variant="premium" /> : null}
                  {plan.isActive ? null : <Badge variant="warning">Not on sale</Badge>}
                </span>
              </Td>
              <Td className="whitespace-nowrap text-right">
                {plan.isFree ? 'Free' : rupees(plan.pricePaise)}
                <span className="block text-xs text-muted">{plan.durationDays} days</span>
              </Td>
              <Td className="text-right">{n(plan.productLimit)}</Td>
              <Td className="text-right">
                {n(plan.creditsPerTerm)}
                {plan.creditsPerTerm ? (
                  <span className="block text-xs text-muted">{n(plan.creditsPerMonth)}/month</span>
                ) : null}
              </Td>
              <Td className="text-right">{plan.featuredSlots}</Td>
              <Td className="text-right">{n(plan.activeSubscribers)}</Td>
              <Td>
                <Button size="sm" variant="ghost" onClick={() => setEditing(plan)}>
                  <Pencil aria-hidden="true" className="size-4" />
                  Edit<span className="sr-only"> {plan.name}</span>
                </Button>
              </Td>
            </tr>
          ))}
        </TBody>
      </Table>
      <Modal
        open={editing !== null}
        onClose={close}
        size="lg"
        title={editing === 'new' ? 'Add plan' : `Edit ${editing?.name ?? ''}`}
      >
        {editing !== null ? (
          <PlanForm
            plan={editing === 'new' ? null : editing}
            onCancel={close}
            onDone={() => {
              close();
              router.refresh();
            }}
          />
        ) : null}
      </Modal>
    </div>
  );
}

/* ───────────── packs ───────────── */

function PackForm({
  pack,
  onDone,
  onCancel,
}: {
  pack: AdminCreditPack | null;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [code, setCode] = useState(pack?.code ?? '');
  const [name, setName] = useState(pack?.name ?? '');
  const [credits, setCredits] = useState(String(pack?.credits ?? ''));
  const [price, setPrice] = useState(pack ? String(pack.pricePaise / 100) : '');
  const [isActive, setActive] = useState(pack?.isActive ?? true);

  const { submit, pending, errors, formError } = useAdminSave(async () => {
    const body = { name, credits: toInt(credits), pricePaise: toPaise(price), isActive };
    return pack
      ? unwrap(
          clientApi.PATCH('/api/v1/admin/credit-packs/{id}', {
            params: { path: { id: pack.id } },
            body,
          }),
        )
      : unwrap(clientApi.POST('/api/v1/admin/credit-packs', { body: { ...body, code } }));
  }, onDone);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit(undefined);
      }}
      className="flex flex-col gap-4"
      noValidate
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="Name"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={errors.name}
        />
        <Input
          label="Code"
          required
          value={code}
          disabled={Boolean(pack)}
          onChange={(e) => setCode(e.target.value.toLowerCase())}
          error={errors.code}
          hint={pack ? 'Codes never change.' : 'e.g. credits-50'}
        />
        <Input
          label="Credits"
          inputMode="numeric"
          required
          value={credits}
          onChange={(e) => setCredits(e.target.value)}
          error={errors.credits}
        />
        <Input
          label="Price (₹, excl. GST)"
          inputMode="decimal"
          required
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          error={errors.pricePaise}
        />
      </div>
      <Switch label="On sale" checked={isActive} onChange={setActive} />
      <FormFooter pending={pending} formError={formError} onCancel={onCancel} />
    </form>
  );
}

export function PacksEditor({ packs }: { packs: AdminCreditPack[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<AdminCreditPack | 'new' | null>(null);
  const close = () => setEditing(null);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex justify-end">
        <Button variant="primary" onClick={() => setEditing('new')}>
          <Plus aria-hidden="true" className="size-4" />
          Add credit pack
        </Button>
      </div>
      <Table caption="Credit packs">
        <THead>
          <tr>
            <Th>Pack</Th>
            <Th className="text-right">Credits</Th>
            <Th className="text-right">Price</Th>
            <Th className="text-right">Per credit</Th>
            <Th className="text-right">Sold</Th>
            <Th>
              <span className="sr-only">Edit</span>
            </Th>
          </tr>
        </THead>
        <TBody>
          {packs.map((pack) => (
            <tr key={pack.id}>
              <Td>
                <span className="font-medium">{pack.name}</span>{' '}
                <code className="text-xs text-muted">{pack.code}</code>
                {pack.isActive ? null : (
                  <span className="mt-1 block">
                    <Badge variant="warning">Not on sale</Badge>
                  </span>
                )}
              </Td>
              <Td className="text-right">{n(pack.credits)}</Td>
              <Td className="whitespace-nowrap text-right">{rupees(pack.pricePaise)}</Td>
              <Td className="whitespace-nowrap text-right">{rupees(pack.perCreditPaise)}</Td>
              <Td className="text-right">{n(pack.sold)}</Td>
              <Td>
                <Button size="sm" variant="ghost" onClick={() => setEditing(pack)}>
                  <Pencil aria-hidden="true" className="size-4" />
                  Edit<span className="sr-only"> {pack.name}</span>
                </Button>
              </Td>
            </tr>
          ))}
        </TBody>
      </Table>
      <Modal
        open={editing !== null}
        onClose={close}
        title={editing === 'new' ? 'Add credit pack' : `Edit ${editing?.name ?? ''}`}
      >
        {editing !== null ? (
          <PackForm
            pack={editing === 'new' ? null : editing}
            onCancel={close}
            onDone={() => {
              close();
              router.refresh();
            }}
          />
        ) : null}
      </Modal>
    </div>
  );
}
