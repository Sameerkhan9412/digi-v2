'use client';

import { DOMAIN_RULES, customDomainSchema } from '@digimart/shared';
import { Badge, Button, Input, useToast } from '@digimart/ui';
import { useMutation } from '@tanstack/react-query';
import { Check, Copy, ExternalLink, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ApiError, clientApi, errorMessage, unwrap } from '@/lib/client-api';
import { formatDate } from '@/lib/format';
import type { SellerSite } from '@/lib/seller';
import { relativeName } from '@/lib/sites/domain';
import { Panel } from './parts';

type DomainStatus = NonNullable<SellerSite['domain']>;

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label={`Copy ${label}`}
      leftIcon={copied ? <Check /> : <Copy />}
      onClick={() => {
        void navigator.clipboard
          .writeText(text)
          .then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          })
          .catch(() => undefined);
      }}
    >
      {copied ? 'Copied' : 'Copy'}
    </Button>
  );
}

/** One DNS record: its type, the name to enter and the value, each copyable. */
function Record({
  title,
  type,
  name,
  shortName,
  value,
}: {
  title: string;
  type: string;
  name: string;
  shortName: string;
  value: string;
}) {
  return (
    <div className="rounded-card bg-surface p-4 shadow-neu-inset">
      <h4 className="font-medium">{title}</h4>
      <dl className="mt-3 grid gap-x-4 gap-y-3 text-sm sm:grid-cols-[6rem_minmax(0,1fr)]">
        <dt className="text-muted">Type</dt>
        <dd className="font-mono font-semibold text-navy">{type}</dd>
        <dt className="text-muted">Name</dt>
        <dd className="flex min-w-0 flex-wrap items-center gap-x-2">
          <code className="break-all font-mono text-navy">{name}</code>
          <CopyButton text={name} label={`${type} record name`} />
          <span className="basis-full text-xs text-muted">
            If your provider adds your domain for you, enter <code>{shortName}</code> instead.
          </span>
        </dd>
        <dt className="text-muted">Value</dt>
        <dd className="flex min-w-0 flex-wrap items-center gap-x-2">
          <code className="break-all font-mono text-navy">{value}</code>
          <CopyButton text={value} label={`${type} record value`} />
        </dd>
      </dl>
    </div>
  );
}

function Records({ domain }: { domain: DomainStatus }) {
  return (
    <div className="flex flex-col gap-4">
      <Record
        title="1. Prove you own the domain"
        type="TXT"
        name={domain.txt.name}
        shortName={relativeName(domain.domain, DOMAIN_RULES.TXT_PREFIX)}
        value={domain.txt.value}
      />
      {domain.isApex ? (
        domain.serverIp ? (
          <Record
            title="2. Send visitors to your website"
            type="A"
            name={domain.domain}
            shortName="@"
            value={domain.serverIp}
          />
        ) : (
          <p className="rounded-card bg-surface p-4 text-sm text-navy shadow-neu-inset">
            <strong>2. Send visitors to your website.</strong> A bare domain such as {domain.domain}{' '}
            cannot use a CNAME record. Connect the <code>www.</code> version instead (for example{' '}
            <code>www.{domain.domain}</code>), or ask your DNS provider for an ALIAS or ANAME record
            pointing to <code>{domain.cnameTarget}</code>.
          </p>
        )
      ) : (
        <Record
          title="2. Send visitors to your website"
          type="CNAME"
          name={domain.domain}
          shortName={relativeName(domain.domain)}
          value={domain.cnameTarget}
        />
      )}
      <p className="text-sm text-muted">
        If you use Cloudflare, set the record to &ldquo;DNS only&rdquo; (grey cloud) so the secure
        certificate can be issued.
      </p>
    </div>
  );
}

/** Connect, verify and remove the seller's own domain. */
export function DomainPanel({
  site,
  onChange,
}: {
  site: SellerSite;
  onChange: (site: SellerSite) => void | Promise<void>;
}) {
  const toast = useToast();
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const domain = site.domain;

  const connect = useMutation({
    mutationFn: (value: string) =>
      unwrap(clientApi.POST('/api/v1/seller/site/domain', { body: { domain: value } })),
    onSuccess: async (next) => {
      setInput('');
      await onChange(next);
      toast.show({ title: 'Domain added. Now add the DNS records below.', variant: 'success' });
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : errorMessage(e)),
  });

  const verify = useMutation({
    mutationFn: () => unwrap(clientApi.POST('/api/v1/seller/site/domain/verify')),
    onSuccess: async (next) => {
      await onChange(next);
      if (next.domain?.status === 'VERIFIED') {
        toast.show({ title: 'Domain verified', variant: 'success' });
      }
    },
    onError: (e) => toast.show({ title: errorMessage(e), variant: 'error' }),
  });

  const remove = useMutation({
    mutationFn: () => unwrap(clientApi.DELETE('/api/v1/seller/site/domain')),
    onSuccess: async (next) => {
      setConfirmRemove(false);
      await onChange(next);
      toast.show({ title: 'Domain disconnected', variant: 'success' });
    },
    onError: (e) => toast.show({ title: errorMessage(e), variant: 'error' }),
  });

  function submit() {
    const parsed = customDomainSchema.safeParse(input);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Enter a domain such as www.yourcompany.com.');
      return;
    }
    setError(null);
    connect.mutate(parsed.data);
  }

  return (
    <Panel
      title="Your own domain"
      description="Show your website on your own address, such as www.yourcompany.com. Your Digimart 360 address keeps working."
    >
      {!site.canConnectDomain ? (
        <p className="text-sm text-navy">
          Connecting your own domain needs a Gold plan or above.{' '}
          <Link href="/seller/billing" className="font-medium text-brand-strong hover:underline">
            See plans
          </Link>
        </p>
      ) : !domain ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <Input
            label="Domain"
            inputMode="url"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="www.yourcompany.com"
            hint="A domain you own. Using the www version works with every DNS provider."
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setError(null);
            }}
            error={error}
          />
          <div>
            <Button type="submit" variant="primary" loading={connect.isPending}>
              Connect domain
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-navy">{domain.domain}</span>
              <Badge variant={domain.status === 'VERIFIED' ? 'success' : 'warning'}>
                {domain.status === 'VERIFIED' ? 'Verified' : 'Waiting for DNS'}
              </Badge>
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {domain.status === 'PENDING' ? (
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<RefreshCw />}
                  loading={verify.isPending}
                  onClick={() => verify.mutate()}
                >
                  Check now
                </Button>
              ) : null}
              {confirmRemove ? (
                <>
                  <Button
                    variant="accent"
                    size="sm"
                    loading={remove.isPending}
                    onClick={() => remove.mutate()}
                  >
                    Yes, disconnect
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setConfirmRemove(false)}>
                    Cancel
                  </Button>
                </>
              ) : (
                <Button variant="neutral" size="sm" onClick={() => setConfirmRemove(true)}>
                  Disconnect
                </Button>
              )}
            </div>
          </div>

          {domain.status === 'VERIFIED' ? (
            <p role="status" className="text-sm text-navy">
              Your domain is verified, and your website now opens on it. The secure certificate is
              issued automatically the first time someone visits.{' '}
              {site.state === 'LIVE' ? (
                <a
                  href={`https://${domain.domain}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-brand-strong hover:underline"
                >
                  Open {domain.domain}
                  <ExternalLink aria-hidden="true" className="size-3.5" />
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              ) : null}
            </p>
          ) : (
            <p className="text-sm text-navy">
              Add these records at the company where you manage your domain (your domain registrar
              or DNS provider). We check every few minutes for the next{' '}
              {DOMAIN_RULES.AUTO_CHECK_HOURS} hours, and you can press <strong>Check now</strong>{' '}
              after saving them. DNS changes can take up to a few hours to spread.
            </p>
          )}

          <Records domain={domain} />

          {domain.status === 'PENDING' && domain.error ? (
            <p role="alert" className="text-sm text-danger-strong">
              {domain.error}
              {domain.checkedAt ? ` (last checked ${formatDate(domain.checkedAt)})` : ''}
            </p>
          ) : null}
        </div>
      )}
    </Panel>
  );
}
