import { z } from 'zod';

/** Archive des briefings relue depuis le stockage de l'appareil. */
const line = z.object({
  text: z.string(),
  url: z.string().startsWith('https://').optional(),
  lang: z.enum(['en', 'fr']).optional(),
});

export const briefingArchiveSchema = z.array(
  z.object({
    id: z.string(),
    kind: z.enum(['opening', 'catchup', 'manual']),
    session: z.string().nullable(),
    openedAt: z.number().nullable(),
    generatedAt: z.number(),
    headline: z.string(),
    sections: z.array(z.object({ title: z.string(), lines: z.array(line) })),
    gaps: z.array(z.string()),
    sources: z.array(z.string()),
    marks: z.object({ openInterest: z.number().nullable(), gold: z.number().nullable() }),
  }),
);
