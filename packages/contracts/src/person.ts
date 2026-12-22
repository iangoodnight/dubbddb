import { z } from 'zod';

import { idSchema, labelSchema, languageTagSchema } from './catalog.ts';
import type { ReadonlyDeep } from './readonly.ts';

/**
 * What kind of name an alias is, in the catalog's order: a name in the person's
 * native script, a romanization, a stage name, or another name.
 */
const aliasKindSchema = z.enum(['native', 'romanized', 'stage', 'other']);

/** Another name for a person. */
const personAliasSchema = z
  .object({
    kind: aliasKindSchema.meta({
      description:
        'What kind of name it is: in the native script, romanized, a stage name, or another name.',
      examples: ['native'],
    }),
    language: languageTagSchema.meta({
      description: 'The BCP 47 tag of its language and script.',
      examples: ['ja'],
    }),
    name: labelSchema.meta({ description: 'The name.', examples: ['藤波空'] }),
  })
  .meta({ description: 'Another name for a person.', id: 'PersonAlias' });

/**
 * The body of `GET /v1/people/{id}`: someone who voices characters, with their
 * other names in the catalog's order.
 */
export const personSchema = z
  .object({
    aliases: z.array(personAliasSchema).meta({
      description:
        'Other names for the person: native-script names first, then romanized, stage, and other names.',
    }),
    id: idSchema.meta({
      description: "The person's id.",
      examples: ['0194d3a2-6f1b-7c3e-9a5d-2b4c6e8f0a1d'],
    }),
    name: labelSchema.meta({
      description: 'The name the catalog lists the person under.',
      examples: ['Sora Fujinami'],
    }),
    nameLanguage: languageTagSchema.meta({
      description: 'The BCP 47 tag of the language and script of `name`.',
      examples: ['ja-Latn'],
    }),
  })
  .meta({
    description: 'Someone who voices characters, with their other names.',
    id: 'Person',
  });

/** Someone who voices characters, as `GET /v1/people/{id}` returns them. */
export type Person = ReadonlyDeep<z.infer<typeof personSchema>>;
