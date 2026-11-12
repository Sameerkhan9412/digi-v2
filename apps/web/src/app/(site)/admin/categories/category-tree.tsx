'use client';

import {
  Badge,
  Button,
  cn,
  IconButton,
  Input,
  Modal,
  Table,
  TBody,
  Td,
  Th,
  THead,
  useToast,
} from '@digimart/ui';
import { useMutation } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, FolderPlus, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import type { AdminCategory } from '@/lib/admin';
import { clientApi, errorMessage, unwrap } from '@/lib/client-api';
import { CategoryForm } from './category-form';

type Editing = { item: AdminCategory | null; parentId: string | null } | null;

const bySort = (a: AdminCategory, b: AdminCategory) =>
  a.sortOrder - b.sortOrder || a.name.localeCompare(b.name);

/**
 * Two-level category tree as a flat table: top-level rows followed by their indented
 * subcategories. Reorder within a level, add, edit, hide or delete.
 */
export function CategoryTree({ categories }: { categories: AdminCategory[] }) {
  const router = useRouter();
  const toast = useToast();
  const [editing, setEditing] = useState<Editing>(null);
  const [deleting, setDeleting] = useState<AdminCategory | null>(null);
  const [filter, setFilter] = useState('');

  const { roots, children } = useMemo(() => {
    const map = new Map<string, AdminCategory[]>();
    for (const category of categories) {
      if (!category.parentId) continue;
      map.set(category.parentId, [...(map.get(category.parentId) ?? []), category]);
    }
    for (const list of map.values()) list.sort(bySort);
    return { roots: categories.filter((c) => !c.parentId).sort(bySort), children: map };
  }, [categories]);

  const needle = filter.trim().toLowerCase();
  const matches = (c: AdminCategory) =>
    !needle || c.name.toLowerCase().includes(needle) || c.slug.includes(needle);

  const reorder = useMutation({
    mutationFn: (input: { parentId: string | null; ids: string[] }) =>
      unwrap(clientApi.POST('/api/v1/admin/categories/reorder', { body: input })),
    onSuccess: () => router.refresh(),
    onError: (error) => toast.show({ title: errorMessage(error), variant: 'error' }),
  });
  const remove = useMutation({
    mutationFn: (id: string) =>
      unwrap(clientApi.DELETE('/api/v1/admin/categories/{id}', { params: { path: { id } } })),
    onSuccess: () => {
      toast.show({ title: `Deleted ${deleting?.name ?? 'category'}`, variant: 'success' });
      setDeleting(null);
      router.refresh();
    },
  });

  const move = (siblings: AdminCategory[], index: number, to: number) => {
    const ids = siblings.map((c) => c.id);
    const [moved] = ids.splice(index, 1);
    if (moved === undefined) return;
    ids.splice(to, 0, moved);
    reorder.mutate({ parentId: siblings[0]?.parentId ?? null, ids });
  };

  const row = (category: AdminCategory, siblings: AdminCategory[], index: number) => {
    const child = Boolean(category.parentId);
    return (
      <tr key={category.id} className={cn(!category.isActive && 'opacity-70')}>
        <Td>
          <div className={cn('flex gap-1', child && 'pl-6')}>
            <IconButton
              label={`Move ${category.name} up`}
              icon={<ArrowUp />}
              size="sm"
              variant="ghost"
              disabled={index === 0 || reorder.isPending || Boolean(needle)}
              onClick={() => move(siblings, index, index - 1)}
            />
            <IconButton
              label={`Move ${category.name} down`}
              icon={<ArrowDown />}
              size="sm"
              variant="ghost"
              disabled={index === siblings.length - 1 || reorder.isPending || Boolean(needle)}
              onClick={() => move(siblings, index, index + 1)}
            />
          </div>
        </Td>
        <Td>
          <div className={cn('flex min-w-64 items-center gap-3', child && 'pl-6')}>
            <span className="relative size-10 shrink-0 overflow-hidden rounded-control bg-white shadow-neu-inset">
              {category.image ? (
                <Image
                  src={category.image.thumb}
                  alt=""
                  fill
                  unoptimized
                  sizes="40px"
                  className="object-cover"
                />
              ) : null}
            </span>
            <span className="min-w-0">
              <span className={cn('block', child ? 'font-normal' : 'font-semibold')}>
                {child ? '↳ ' : ''}
                {category.name}
              </span>
              <span className="block text-xs text-muted">/{category.slug}</span>
            </span>
          </div>
        </Td>
        <Td>
          <span className="flex flex-wrap gap-1">
            {category.isTrending ? <Badge variant="premium">Trending</Badge> : null}
            {category.isActive ? null : <Badge variant="warning">Hidden</Badge>}
          </span>
        </Td>
        <Td className="text-right">{category.productCount}</Td>
        <Td className="text-xs text-teal">
          {category.specTemplate.length > 0 ? category.specTemplate.join(', ') : '—'}
        </Td>
        <Td>
          <div className="flex gap-1">
            <IconButton
              label={`Edit ${category.name}`}
              icon={<Pencil />}
              size="sm"
              variant="ghost"
              onClick={() => setEditing({ item: category, parentId: category.parentId })}
            />
            {child ? null : (
              <IconButton
                label={`Add a subcategory to ${category.name}`}
                icon={<FolderPlus />}
                size="sm"
                variant="ghost"
                onClick={() => setEditing({ item: null, parentId: category.id })}
              />
            )}
            <IconButton
              label={`Delete ${category.name}`}
              icon={<Trash2 />}
              size="sm"
              variant="ghost"
              onClick={() => {
                remove.reset();
                setDeleting(category);
              }}
            />
          </div>
        </Td>
      </tr>
    );
  };

  const visibleRoots = roots.filter(
    (root) => matches(root) || (children.get(root.id) ?? []).some(matches),
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <Input
          label="Find a category"
          hideLabel
          placeholder="Find a category"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          leftIcon={<Search aria-hidden="true" className="size-4" />}
        />
        <Button variant="primary" onClick={() => setEditing({ item: null, parentId: null })}>
          <Plus aria-hidden="true" className="size-4" />
          Add top-level category
        </Button>
      </div>

      <Table caption="Category tree">
        <THead>
          <tr>
            <Th>Order</Th>
            <Th>Category</Th>
            <Th>Flags</Th>
            <Th className="text-right">Products</Th>
            <Th>Spec labels</Th>
            <Th>
              <span className="sr-only">Actions</span>
            </Th>
          </tr>
        </THead>
        <TBody>
          {visibleRoots.flatMap((root) => {
            const kids = children.get(root.id) ?? [];
            return [
              row(root, roots, roots.indexOf(root)),
              ...kids
                .filter((kid) => !needle || matches(kid) || matches(root))
                .map((kid) => row(kid, kids, kids.indexOf(kid))),
            ];
          })}
        </TBody>
      </Table>
      {needle ? (
        <p className="text-xs text-muted">Clear the search to reorder categories.</p>
      ) : null}

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        size="lg"
        title={
          editing?.item
            ? `Edit ${editing.item.name}`
            : editing?.parentId
              ? `Add a subcategory to ${roots.find((r) => r.id === editing.parentId)?.name ?? ''}`
              : 'Add a top-level category'
        }
      >
        {editing ? (
          <CategoryForm
            item={editing.item}
            parentId={editing.parentId}
            topLevel={roots}
            actions={{
              cancel: () => setEditing(null),
              done: () => {
                setEditing(null);
                toast.show({ title: 'Category saved', variant: 'success' });
                router.refresh();
              },
            }}
          />
        ) : null}
      </Modal>
      <Modal
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        size="sm"
        title={`Delete ${deleting?.name ?? 'category'}?`}
        description="Only empty categories can be deleted. To keep its URL and history, switch Active off instead."
        footer={
          <>
            <Button onClick={() => setDeleting(null)}>Cancel</Button>
            <Button
              variant="danger"
              loading={remove.isPending}
              loadingLabel="Deleting"
              onClick={() => deleting && remove.mutate(deleting.id)}
            >
              Delete
            </Button>
          </>
        }
      >
        {remove.isError ? (
          <p role="alert" className="text-sm text-danger-strong">
            {errorMessage(remove.error)}
          </p>
        ) : null}
      </Modal>
    </div>
  );
}
