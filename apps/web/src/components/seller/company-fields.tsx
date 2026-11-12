'use client';

import { BUSINESS_TYPE_LABELS, BUSINESS_TYPES, type BusinessType } from '@digimart/shared';
import { Input, Select, Switch, Textarea } from '@digimart/ui';
import { useId } from 'react';
import { EMPLOYEE_RANGES, INDIAN_STATES, TURNOVER_RANGES } from '@/lib/india';
import type { SellerCompany } from '@/lib/seller';

/** Form state for the company profile: plain strings, converted on submit. */
export interface CompanyDraft {
  name: string;
  businessType: BusinessType;
  yearEstablished: string;
  employeeCount: string;
  annualTurnover: string;
  gstNumber: string;
  panNumber: string;
  iecCode: string;
  isExporter: boolean;
  exportCountries: string;
  contactPerson: string;
  email: string;
  phone: string;
  website: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  about: string;
}

export type CompanyErrors = Partial<Record<keyof CompanyDraft | 'logo' | 'banner', string>>;

export function emptyDraft(defaults: Partial<CompanyDraft> = {}): CompanyDraft {
  return {
    name: '',
    businessType: 'MANUFACTURER',
    yearEstablished: '',
    employeeCount: '',
    annualTurnover: '',
    gstNumber: '',
    panNumber: '',
    iecCode: '',
    isExporter: false,
    exportCountries: '',
    contactPerson: '',
    email: '',
    phone: '',
    website: '',
    address: '',
    city: '',
    state: '',
    pincode: '',
    about: '',
    ...defaults,
  };
}

export function draftFrom(company: SellerCompany): CompanyDraft {
  return {
    name: company.name,
    businessType: company.businessType,
    yearEstablished: company.yearEstablished ? String(company.yearEstablished) : '',
    employeeCount: company.employeeCount ?? '',
    annualTurnover: company.annualTurnover ?? '',
    gstNumber: company.gstNumber ?? '',
    panNumber: company.panNumber ?? '',
    iecCode: company.iecCode ?? '',
    isExporter: company.isExporter,
    exportCountries: company.exportCountries.join(', '),
    contactPerson: company.contactPerson ?? '',
    email: company.email ?? '',
    phone: company.phone ?? '',
    website: company.website ?? '',
    address: company.address ?? '',
    city: company.city,
    state: company.state,
    pincode: company.pincode ?? '',
    about: company.about ?? '',
  };
}

const orNull = (value: string) => (value.trim() ? value.trim() : null);

/** API payload: empty optional fields become null (cleared), numbers and lists are parsed. */
export function payloadFrom(draft: CompanyDraft) {
  const year = draft.yearEstablished.trim();
  return {
    name: draft.name.trim(),
    businessType: draft.businessType,
    yearEstablished: year ? Number(year) : null,
    employeeCount: orNull(draft.employeeCount),
    annualTurnover: orNull(draft.annualTurnover),
    gstNumber: orNull(draft.gstNumber),
    panNumber: orNull(draft.panNumber),
    iecCode: orNull(draft.iecCode),
    isExporter: draft.isExporter,
    exportCountries: draft.isExporter
      ? draft.exportCountries
          .split(',')
          .map((c) => c.trim())
          .filter(Boolean)
      : [],
    contactPerson: orNull(draft.contactPerson),
    email: orNull(draft.email),
    phone: orNull(draft.phone),
    website: orNull(draft.website),
    address: orNull(draft.address),
    city: draft.city.trim(),
    state: draft.state.trim(),
    pincode: orNull(draft.pincode),
    about: orNull(draft.about),
  };
}

/** Fields per wizard step, for step-by-step validation. */
export const STEP_FIELDS: (keyof CompanyDraft)[][] = [
  [
    'name',
    'businessType',
    'yearEstablished',
    'employeeCount',
    'annualTurnover',
    'gstNumber',
    'panNumber',
    'iecCode',
    'isExporter',
    'exportCountries',
  ],
  ['contactPerson', 'email', 'phone', 'website', 'address', 'city', 'state', 'pincode'],
  ['about'],
];

/** Maps Zod or API issues (`path`) onto form fields. */
export function errorsFrom(issues: { path: string; message: string }[]): CompanyErrors {
  const errors: CompanyErrors = {};
  for (const issue of issues) {
    const key = issue.path.split('.')[0] as keyof CompanyErrors;
    errors[key] ??= issue.message;
  }
  return errors;
}

type SetField = <K extends keyof CompanyDraft>(key: K, value: CompanyDraft[K]) => void;

interface SectionProps {
  draft: CompanyDraft;
  set: SetField;
  errors: CompanyErrors;
}

export function BusinessFields({ draft, set, errors }: SectionProps) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Input
        label="Company name"
        required
        maxLength={120}
        className="sm:col-span-2"
        value={draft.name}
        onChange={(e) => set('name', e.target.value)}
        error={errors.name}
        autoComplete="organization"
      />
      <Select
        label="Business type"
        required
        options={BUSINESS_TYPES.map((type) => ({ value: type, label: BUSINESS_TYPE_LABELS[type] }))}
        value={draft.businessType}
        onChange={(e) => set('businessType', e.target.value as BusinessType)}
      />
      <Input
        label="Year established"
        inputMode="numeric"
        maxLength={4}
        placeholder="2004"
        value={draft.yearEstablished}
        onChange={(e) => set('yearEstablished', e.target.value.replace(/\D/g, ''))}
        error={errors.yearEstablished}
      />
      <Select
        label="Employees"
        options={EMPLOYEE_RANGES.map((r) => ({ value: r, label: r }))}
        placeholder="Select"
        value={draft.employeeCount}
        onChange={(e) => set('employeeCount', e.target.value)}
      />
      <Select
        label="Annual turnover"
        options={TURNOVER_RANGES.map((r) => ({ value: r, label: r }))}
        placeholder="Select"
        value={draft.annualTurnover}
        onChange={(e) => set('annualTurnover', e.target.value)}
      />
      <Input
        label="GST number (GSTIN)"
        maxLength={15}
        placeholder="24AAACS1234A1Z5"
        hint="Shown on your profile. Verified sellers get a GST badge."
        value={draft.gstNumber}
        onChange={(e) => set('gstNumber', e.target.value.toUpperCase())}
        error={errors.gstNumber}
        autoCapitalize="characters"
      />
      <Input
        label="PAN"
        maxLength={10}
        placeholder="AAACS1234A"
        hint="Never shown publicly."
        value={draft.panNumber}
        onChange={(e) => set('panNumber', e.target.value.toUpperCase())}
        error={errors.panNumber}
        autoCapitalize="characters"
      />
      <Input
        label="IEC (optional)"
        maxLength={10}
        hint="Importer-Exporter Code, for exporters."
        value={draft.iecCode}
        onChange={(e) => set('iecCode', e.target.value.toUpperCase())}
        error={errors.iecCode}
        autoCapitalize="characters"
      />
      <div className="flex flex-col gap-3 sm:col-span-2">
        <Switch
          label="We export"
          description="Show an Exporter badge and list the countries you ship to."
          checked={draft.isExporter}
          onChange={(value) => set('isExporter', value)}
        />
        {draft.isExporter ? (
          <Input
            label="Export countries"
            placeholder="UAE, Kenya, USA"
            hint="Separate countries with commas."
            value={draft.exportCountries}
            onChange={(e) => set('exportCountries', e.target.value)}
            error={errors.exportCountries}
          />
        ) : null}
      </div>
    </div>
  );
}

export function ContactFields({ draft, set, errors }: SectionProps) {
  const statesId = useId();
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Input
        label="Contact person"
        maxLength={80}
        autoComplete="name"
        value={draft.contactPerson}
        onChange={(e) => set('contactPerson', e.target.value)}
        error={errors.contactPerson}
      />
      <Input
        label="Business mobile"
        type="tel"
        autoComplete="tel"
        placeholder="98250 12345"
        value={draft.phone}
        onChange={(e) => set('phone', e.target.value)}
        error={errors.phone}
      />
      <Input
        label="Business email"
        type="email"
        autoComplete="email"
        hint="Buyers see it masked until they contact you."
        value={draft.email}
        onChange={(e) => set('email', e.target.value)}
        error={errors.email}
      />
      <Input
        label="Website (optional)"
        type="url"
        placeholder="https://"
        value={draft.website}
        onChange={(e) => set('website', e.target.value)}
        error={errors.website}
      />
      <Textarea
        label="Address"
        rows={2}
        maxLength={300}
        className="sm:col-span-2"
        autoComplete="street-address"
        value={draft.address}
        onChange={(e) => set('address', e.target.value)}
        error={errors.address}
      />
      <Input
        label="City"
        required
        maxLength={80}
        autoComplete="address-level2"
        value={draft.city}
        onChange={(e) => set('city', e.target.value)}
        error={errors.city}
      />
      <Input
        label="State"
        required
        list={statesId}
        maxLength={80}
        autoComplete="address-level1"
        value={draft.state}
        onChange={(e) => set('state', e.target.value)}
        error={errors.state}
      />
      <datalist id={statesId}>
        {INDIAN_STATES.map((state) => (
          <option key={state} value={state} />
        ))}
      </datalist>
      <Input
        label="Pincode"
        inputMode="numeric"
        maxLength={6}
        autoComplete="postal-code"
        value={draft.pincode}
        onChange={(e) => set('pincode', e.target.value.replace(/\D/g, ''))}
        error={errors.pincode}
      />
    </div>
  );
}

export function AboutField({ draft, set, errors }: SectionProps) {
  return (
    <Textarea
      label="About your business"
      rows={6}
      maxLength={4000}
      hint="What you make or sell, key customers, certifications and capacity. 3–6 sentences works well."
      value={draft.about}
      onChange={(e) => set('about', e.target.value)}
      error={errors.about}
    />
  );
}
