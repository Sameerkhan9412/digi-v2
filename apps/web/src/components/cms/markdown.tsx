import { Fragment, type ReactNode } from 'react';

/**
 * Renders the small Markdown subset used by CMS pages (#/## headings, paragraphs, "- " lists,
 * **bold**). Builds React elements, never HTML strings, so content is always escaped. The admin
 * page editor previews with this same component (ADR-0012: no HTML, no sanitiser needed).
 */
function inline(text: string): ReactNode[] {
  return text
    .split(/(\*\*[^*]+\*\*)/g)
    .map((part, index) =>
      part.startsWith('**') && part.endsWith('**') ? (
        <strong key={index}>{part.slice(2, -2)}</strong>
      ) : (
        <Fragment key={index}>{part}</Fragment>
      ),
    );
}

export function Markdown({ source }: { source: string }) {
  const blocks = source.replace(/\r\n/g, '\n').split(/\n{2,}/);
  return (
    <div className="flex flex-col gap-4 text-[15px] leading-relaxed">
      {blocks.map((block, index) => {
        const trimmed = block.trim();
        if (!trimmed) return null;
        if (trimmed.startsWith('## '))
          return (
            <h3 key={index} className="mt-4 text-lg font-semibold">
              {inline(trimmed.slice(3))}
            </h3>
          );
        if (trimmed.startsWith('# '))
          return (
            <h2 key={index} className="mt-2 text-xl font-semibold">
              {inline(trimmed.slice(2))}
            </h2>
          );
        const lines = trimmed.split('\n');
        if (lines.every((line) => line.trim().startsWith('- '))) {
          return (
            <ul key={index} className="list-disc pl-6">
              {lines.map((line, i) => (
                <li key={i}>{inline(line.trim().slice(2))}</li>
              ))}
            </ul>
          );
        }
        return (
          <p key={index}>
            {lines.map((line, i) => (
              <Fragment key={i}>
                {i > 0 ? <br /> : null}
                {inline(line)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
