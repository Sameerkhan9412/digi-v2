import { z } from 'zod';

export const categoryNodeSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  icon: z.string().nullable(),
  image: z.string().nullable(),
  isTrending: z.boolean(),
  children: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      slug: z.string(),
      icon: z.string().nullable(),
      image: z.string().nullable(),
      isTrending: z.boolean(),
    }),
  ),
});
export type CategoryNode = z.output<typeof categoryNodeSchema>;

export const categoryTreeSchema = z.array(categoryNodeSchema);
export type CategoryTree = z.output<typeof categoryTreeSchema>;
