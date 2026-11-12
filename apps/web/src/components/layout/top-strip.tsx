import { Globe, Smartphone } from 'lucide-react';

/** Thin flat strip above the navbar. Language/currency and the app link are placeholders (Later). */
export function TopStrip() {
  return (
    <div className="hidden border-b border-shadow-dark text-xs text-navy md:block">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-1.5 lg:px-6">
        <p>Get best quotes from verified suppliers</p>
        <div className="flex items-center gap-5 text-teal">
          <span className="inline-flex items-center gap-1.5">
            <Globe aria-hidden="true" className="size-3.5" />
            English · ₹ INR
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Smartphone aria-hidden="true" className="size-3.5" />
            Android app coming soon
          </span>
        </div>
      </div>
    </div>
  );
}
