'use client';

import { Input, Select, Switch, Textarea } from '@digimart/ui';
import { useState } from 'react';
import { CollectionManager, FormFooter, useAdminSave } from '@/components/admin/collection-manager';
import type { AdminFaq } from '@/lib/admin';
import { clientApi, unwrap } from '@/lib/client-api';
import { AUDIENCE_LABEL } from './constants';

type Audience = AdminFaq['audience'];

function FaqForm({
  item,
  audience: defaultAudience,
  actions,
}: {
  item: AdminFaq | null;
  audience: Audience;
  actions: { done: () => void; cancel: () => void };
}) {
  const [audience, setAudience] = useState<Audience>(item?.audience ?? defaultAudience);
  const [question, setQuestion] = useState(item?.question ?? '');
  const [answer, setAnswer] = useState(item?.answer ?? '');
  const [isActive, setActive] = useState(item?.isActive ?? true);

  const { submit, pending, errors, formError } = useAdminSave(async () => {
    const body = { audience, question, answer, isActive };
    return item
      ? unwrap(
          clientApi.PATCH('/api/v1/admin/faqs/{id}', { params: { path: { id: item.id } }, body }),
        )
      : unwrap(clientApi.POST('/api/v1/admin/faqs', { body }));
  }, actions.done);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(undefined);
      }}
      className="flex flex-col gap-4"
      noValidate
    >
      <Select
        label="Section"
        value={audience}
        onChange={(e) => setAudience(e.target.value as Audience)}
        options={(Object.keys(AUDIENCE_LABEL) as Audience[]).map((value) => ({
          value,
          label: `For ${AUDIENCE_LABEL[value].toLowerCase()}`,
        }))}
      />
      <Input
        label="Question"
        required
        maxLength={200}
        value={question}
        onChange={(e) => setQuestion(e.target.value)}
        error={errors.question}
      />
      <Textarea
        label="Answer"
        required
        maxLength={4000}
        rows={6}
        value={answer}
        onChange={(e) => setAnswer(e.target.value)}
        error={errors.answer}
        hint="Plain text. **bold** and lines starting with “- ” for lists also work."
      />
      <Switch label="Show on the Help page" checked={isActive} onChange={setActive} />
      <FormFooter pending={pending} formError={formError} onCancel={actions.cancel} />
    </form>
  );
}

/** FAQs for one section of /help, ordered within that section. */
export function FaqsManager({ audience, items }: { audience: Audience; items: AdminFaq[] }) {
  return (
    <CollectionManager
      noun="question"
      items={items}
      label={(f) => f.question}
      emptyHint="Questions added here appear on the Help page."
      api={{
        setActive: (id, isActive) =>
          unwrap(
            clientApi.PATCH('/api/v1/admin/faqs/{id}', {
              params: { path: { id } },
              body: { isActive },
            }),
          ),
        remove: (id) =>
          unwrap(clientApi.DELETE('/api/v1/admin/faqs/{id}', { params: { path: { id } } })),
        // The API orders all FAQs at once; keep the other sections' order unchanged.
        reorder: async (ids) => {
          const all = await unwrap(clientApi.GET('/api/v1/admin/faqs'));
          const others = all.filter((faq) => faq.audience !== audience).map((faq) => faq.id);
          return unwrap(
            clientApi.POST('/api/v1/admin/faqs/reorder', { body: { ids: [...others, ...ids] } }),
          );
        },
      }}
      columns={[
        {
          header: 'Question',
          cell: (f) => (
            <span className="block min-w-64 max-w-prose">
              <span className="block font-medium">{f.question}</span>
              <span className="line-clamp-2 block text-xs text-muted">{f.answer}</span>
            </span>
          ),
        },
      ]}
      renderForm={(item, actions) => <FaqForm item={item} audience={audience} actions={actions} />}
    />
  );
}
