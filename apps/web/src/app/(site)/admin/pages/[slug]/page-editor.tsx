'use client';

import { Button, Card, Input, Switch, Tabs, Textarea, useToast } from '@digimart/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useAdminSave } from '@/components/admin/collection-manager';
import { Markdown } from '@/components/cms/markdown';
import type { AdminPage } from '@/lib/admin';
import { clientApi, unwrap } from '@/lib/client-api';

/** Edit a static page with a live preview rendered by the same component as the site. */
export function PageEditor({ page }: { page: AdminPage }) {
  const router = useRouter();
  const toast = useToast();
  const [title, setTitle] = useState(page.title);
  const [body, setBody] = useState(page.body);
  const [metaDescription, setMeta] = useState(page.metaDescription ?? '');
  const [isPublished, setPublished] = useState(page.isPublished);
  const [view, setView] = useState('write');

  const dirty =
    title !== page.title ||
    body !== page.body ||
    metaDescription !== (page.metaDescription ?? '') ||
    isPublished !== page.isPublished;

  const { submit, pending, errors, formError } = useAdminSave(
    () =>
      unwrap(
        clientApi.PATCH('/api/v1/admin/pages/{slug}', {
          params: { path: { slug: page.slug } },
          body: { title, body, metaDescription, isPublished },
        }),
      ),
    () => {
      toast.show({
        title: 'Page saved',
        description: `/${page.slug} is updated.`,
        variant: 'success',
      });
      router.refresh();
    },
  );

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit(undefined);
      }}
      className="flex flex-col gap-5"
      noValidate
    >
      <Card elevation="raised-sm" className="flex flex-col gap-4">
        <Input
          label="Title"
          required
          maxLength={120}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          error={errors.title}
        />
        <Input
          label="Search description"
          maxLength={200}
          value={metaDescription}
          onChange={(e) => setMeta(e.target.value)}
          error={errors.metaDescription}
          hint={`${metaDescription.length}/200. Shown by Google under the page title.`}
        />
        <Switch
          label="Published"
          description="Hidden pages return “Page not found” to visitors."
          checked={isPublished}
          onChange={setPublished}
        />
      </Card>

      <Card elevation="raised-sm" className="flex flex-col gap-4">
        <Tabs
          label="Editor view"
          value={view}
          onChange={setView}
          tabs={[
            {
              id: 'write',
              label: 'Write',
              content: (
                <Textarea
                  label="Content"
                  required
                  rows={18}
                  maxLength={50_000}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  error={errors.body}
                  textareaClassName="font-mono text-sm"
                  hint="# Heading, ## Subheading, blank line between paragraphs, “- ” for list items, **bold**."
                />
              ),
            },
            {
              id: 'preview',
              label: 'Preview',
              content: (
                <div className="rounded-control p-5 shadow-neu-inset">
                  <h1 className="mb-4 text-3xl font-semibold">{title}</h1>
                  <Markdown source={body.replace(/^#\s+.*\n+/, '')} />
                </div>
              ),
            },
          ]}
        />
      </Card>

      <div className="flex flex-wrap items-center justify-end gap-3">
        {formError ? (
          <p role="alert" className="mr-auto text-sm text-danger-strong">
            {formError}
          </p>
        ) : null}
        {dirty ? <span className="text-sm text-muted">Unsaved changes</span> : null}
        <Button
          type="submit"
          variant="primary"
          loading={pending}
          loadingLabel="Saving"
          disabled={!dirty}
        >
          Save page
        </Button>
      </div>
    </form>
  );
}
