'use client';

import {
  Button,
  EmptyState,
  IconButton,
  Modal,
  Switch,
  Table,
  TBody,
  Td,
  Th,
  THead,
  useToast,
} from '@digimart/ui';
import { useMutation } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import { ApiError, errorMessage } from '@/lib/client-api';

export interface CollectionApi {
  setActive: (id: string, isActive: boolean) => Promise<unknown>;
  remove: (id: string) => Promise<unknown>;
  reorder: (ids: string[]) => Promise<unknown>;
}

export interface Column<T> {
  header: string;
  cell: (item: T) => ReactNode;
  className?: string;
}

/**
 * Admin table for an ordered collection (banners, brands, testimonials, stats, FAQs):
 * add and edit in a dialog, show/hide, move up/down, delete with confirmation. Dense data
 * stays in a flat table (design system rule).
 */
export function CollectionManager<T extends { id: string; isActive: boolean }>({
  noun,
  items,
  columns,
  label,
  api,
  renderForm,
  emptyHint,
}: {
  /** "banner" → "Add banner". */
  noun: string;
  items: T[];
  columns: Column<T>[];
  label: (item: T) => string;
  api: CollectionApi;
  /** The add/edit form; call `done()` after a successful save, `cancel()` to close. */
  renderForm: (item: T | null, actions: { done: () => void; cancel: () => void }) => ReactNode;
  emptyHint: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [editing, setEditing] = useState<T | 'new' | null>(null);
  const [deleting, setDeleting] = useState<T | null>(null);

  const onError = (error: unknown) => toast.show({ title: errorMessage(error), variant: 'error' });
  const refresh = () => router.refresh();

  const toggle = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      api.setActive(id, isActive),
    onSuccess: refresh,
    onError,
  });
  const move = useMutation({
    mutationFn: (ids: string[]) => api.reorder(ids),
    onSuccess: refresh,
    onError,
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.remove(id),
    onSuccess: () => {
      toast.show({ title: `Deleted ${deleting ? label(deleting) : noun}`, variant: 'success' });
      setDeleting(null);
      refresh();
    },
  });

  const swap = (index: number, to: number) => {
    const ids = items.map((item) => item.id);
    const [moved] = ids.splice(index, 1);
    if (moved === undefined) return;
    ids.splice(to, 0, moved);
    move.mutate(ids);
  };

  const close = () => setEditing(null);
  const done = () => {
    close();
    toast.show({ title: 'Saved', variant: 'success' });
    refresh();
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <Button variant="primary" onClick={() => setEditing('new')}>
          <Plus aria-hidden="true" className="size-4" />
          Add {noun}
        </Button>
      </div>
      {items.length === 0 ? (
        <EmptyState title={`No ${noun}s yet`} description={emptyHint} />
      ) : (
        <Table caption={`${noun}s`}>
          <THead>
            <tr>
              <Th>Order</Th>
              {columns.map((column) => (
                <Th key={column.header} className={column.className}>
                  {column.header}
                </Th>
              ))}
              <Th>Shown</Th>
              <Th>
                <span className="sr-only">Actions</span>
              </Th>
            </tr>
          </THead>
          <TBody>
            {items.map((item, index) => (
              <tr key={item.id} className="align-top">
                <Td>
                  <div className="flex gap-1">
                    <IconButton
                      label={`Move ${label(item)} up`}
                      icon={<ArrowUp />}
                      size="sm"
                      variant="ghost"
                      disabled={index === 0 || move.isPending}
                      onClick={() => swap(index, index - 1)}
                    />
                    <IconButton
                      label={`Move ${label(item)} down`}
                      icon={<ArrowDown />}
                      size="sm"
                      variant="ghost"
                      disabled={index === items.length - 1 || move.isPending}
                      onClick={() => swap(index, index + 1)}
                    />
                  </div>
                </Td>
                {columns.map((column) => (
                  <Td key={column.header} className={column.className}>
                    {column.cell(item)}
                  </Td>
                ))}
                <Td>
                  <Switch
                    label={`Show ${label(item)}`}
                    className="[&>span:first-child]:sr-only"
                    checked={item.isActive}
                    disabled={toggle.isPending}
                    onChange={(isActive) => toggle.mutate({ id: item.id, isActive })}
                  />
                </Td>
                <Td>
                  <div className="flex gap-1">
                    <IconButton
                      label={`Edit ${label(item)}`}
                      icon={<Pencil />}
                      size="sm"
                      variant="ghost"
                      onClick={() => setEditing(item)}
                    />
                    <IconButton
                      label={`Delete ${label(item)}`}
                      icon={<Trash2 />}
                      size="sm"
                      variant="ghost"
                      onClick={() => setDeleting(item)}
                    />
                  </div>
                </Td>
              </tr>
            ))}
          </TBody>
        </Table>
      )}

      <Modal
        open={editing !== null}
        onClose={close}
        size="lg"
        title={editing === 'new' ? `Add ${noun}` : `Edit ${noun}`}
      >
        {editing !== null
          ? renderForm(editing === 'new' ? null : editing, { done, cancel: close })
          : null}
      </Modal>
      <Modal
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        size="sm"
        title={`Delete this ${noun}?`}
        description={
          deleting ? `“${label(deleting)}” is removed for good. Hide it instead to keep it.` : ''
        }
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

/**
 * Submit helper for admin forms: runs the save, maps API field errors onto the form and keeps
 * a top-level message for everything else.
 */
export function useAdminSave<B>(save: (body: B) => Promise<unknown>, onDone: () => void) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: save,
    onMutate: () => {
      setErrors({});
      setFormError(null);
    },
    onSuccess: onDone,
    onError: (error) => {
      if (error instanceof ApiError && error.details.length > 0) setErrors(error.fieldErrors());
      else setFormError(errorMessage(error));
    },
  });
  return {
    submit: (body: B) => mutation.mutate(body),
    pending: mutation.isPending,
    errors,
    formError,
  };
}

/** Error banner + Save button row for admin dialogs. */
export function FormFooter({
  pending,
  formError,
  onCancel,
}: {
  pending: boolean;
  formError: string | null;
  onCancel: () => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      {formError ? (
        <p role="alert" className="text-sm text-danger-strong">
          {formError}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-3">
        <Button type="button" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" loading={pending} loadingLabel="Saving">
          Save
        </Button>
      </div>
    </div>
  );
}
