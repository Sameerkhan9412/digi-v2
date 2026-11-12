import { Badge, EmptyState, Select, Table, TBody, Td, Th, THead } from '@digimart/ui';
import { Users } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AdminHeader, FilterTabs, ListSearch } from '@/components/admin/list-chrome';
import { PageLinks } from '@/components/catalog/page-links';
import { StatusBadge } from '@/components/dashboard/status-badge';
import { getAdminUsers } from '@/lib/admin';
import { getCurrentUser } from '@/lib/auth/session';
import { formatDate, timeAgo } from '@/lib/format';
import { enumParam, hrefWith, pageParam, type SearchParams, textParam } from '@/lib/list-params';
import { BlockControl, RoleSelect } from './user-controls';

export const metadata: Metadata = { title: 'Users' };

const ROLES = ['BUYER', 'SELLER', 'ADMIN'] as const;

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const role = enumParam(params, 'role', ROLES);
  const blocked = enumParam(params, 'blocked', ['true'] as const);
  const q = textParam(params, 'q');
  const page = pageParam(params);
  const [{ data, meta }, me] = await Promise.all([
    getAdminUsers({ role, blocked, q, page, limit: 25, sort: 'newest' }),
    getCurrentUser(),
  ]);
  const href = (next: { blocked?: string; page?: number }) =>
    hrefWith('/admin/users', { role, blocked: next.blocked, q, page: next.page });

  return (
    <div className="flex flex-col gap-5">
      <AdminHeader
        title="Users"
        description={`${new Intl.NumberFormat('en-IN').format(meta.total)} in this view`}
      />
      <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
        <FilterTabs
          label="Filter users"
          tabs={[
            { label: 'Everyone', href: href({}), active: !blocked },
            { label: 'Blocked', href: href({ blocked: 'true' }), active: blocked === 'true' },
          ]}
        />
        <ListSearch
          label="Search users"
          placeholder="Name, email, phone or company"
          value={q}
          keep={{ blocked }}
        >
          <Select
            label="Role"
            hideLabel
            name="role"
            defaultValue={role ?? ''}
            options={[
              { value: '', label: 'All roles' },
              { value: 'BUYER', label: 'Buyers' },
              { value: 'SELLER', label: 'Sellers' },
              { value: 'ADMIN', label: 'Admins' },
            ]}
          />
        </ListSearch>
      </div>

      {data.length === 0 ? (
        <EmptyState icon={<Users />} title="No users match" description="Try another search." />
      ) : (
        <Table caption="Users">
          <THead>
            <tr>
              <Th>User</Th>
              <Th>Company</Th>
              <Th>Role</Th>
              <Th>Last sign-in</Th>
              <Th>Joined</Th>
              <Th>
                <span className="sr-only">Block</span>
              </Th>
            </tr>
          </THead>
          <TBody>
            {data.map((user) => {
              const name = user.name ?? user.email;
              const self = user.id === me?.id;
              return (
                <tr key={user.id} className="align-top">
                  <Td className="min-w-56">
                    <span className="block font-medium">{user.name ?? '—'}</span>
                    <span className="block text-xs text-muted">{user.email}</span>
                    {user.phone ? (
                      <span className="block text-xs text-muted">{user.phone}</span>
                    ) : null}
                    {user.isBlocked ? (
                      <span className="mt-1 block">
                        <Badge variant="danger">Blocked</Badge>
                        {user.blockedReason ? (
                          <span className="ml-2 text-xs text-danger-strong">
                            {user.blockedReason}
                          </span>
                        ) : null}
                      </span>
                    ) : null}
                  </Td>
                  <Td>
                    {user.company ? (
                      <>
                        <Link
                          href={`/admin/sellers/${user.company.id}`}
                          className="hover:text-brand-strong"
                        >
                          {user.company.name}
                        </Link>
                        <span className="block">
                          <StatusBadge kind="company" status={user.company.status} />
                        </span>
                      </>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </Td>
                  <Td>
                    <RoleSelect
                      id={user.id}
                      name={name}
                      role={user.role}
                      hasCompany={Boolean(user.company)}
                      self={self}
                    />
                  </Td>
                  <Td className="whitespace-nowrap text-muted">
                    {user.lastLoginAt ? timeAgo(user.lastLoginAt) : 'Never'}
                  </Td>
                  <Td className="whitespace-nowrap text-muted">{formatDate(user.createdAt)}</Td>
                  <Td>
                    <div className="flex flex-col items-start gap-1">
                      <BlockControl
                        id={user.id}
                        name={name}
                        blocked={user.isBlocked}
                        companyName={user.company?.name ?? null}
                        self={self}
                      />
                      <Link
                        href={`/admin/activity?entityType=user&entityId=${user.id}`}
                        className="text-xs text-teal hover:underline"
                      >
                        History
                      </Link>
                    </div>
                  </Td>
                </tr>
              );
            })}
          </TBody>
        </Table>
      )}
      <PageLinks
        page={meta.page}
        pageCount={meta.pageCount}
        hrefFor={(p) => href({ blocked, page: p })}
      />
    </div>
  );
}
