import {
  ConversationSkeleton,
  HeadingSkeleton,
  PublicPageSkeleton,
} from '@/components/loading/skeletons';

export default function Loading() {
  return (
    <PublicPageSkeleton label="Loading the conversation">
      <HeadingSkeleton />
      <ConversationSkeleton />
    </PublicPageSkeleton>
  );
}
