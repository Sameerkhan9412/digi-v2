import { APP_NAME } from '@digimart/shared';
import { cn } from '@digimart/ui';
import Image from 'next/image';
import Link from 'next/link';

/** The logo image on a raised neumorphic pill (brief: use the file, never redraw it). */
export function Logo({ className, priority = false }: { className?: string; priority?: boolean }) {
  return (
    <Link
      href="/"
      aria-label={`${APP_NAME} home`}
      className={cn(
        'inline-flex shrink-0 items-center rounded-full bg-white px-3 py-1.5 shadow-neu-raised-sm transition-shadow duration-200 ease-neu hover:shadow-neu-raised sm:px-4',
        className,
      )}
    >
      <Image
        src="/logo.png"
        alt=""
        width={256}
        height={87}
        priority={priority}
        className="h-8 w-auto sm:h-9"
      />
    </Link>
  );
}
