import { base } from './base.mjs';

/** NestJS apps: decorators and DI need type imports to stay as values for metadata. */
export function nest({ tsconfigRootDir }) {
  return [
    ...base({ tsconfigRootDir }),
    {
      rules: {
        // emitDecoratorMetadata needs constructor-injected classes imported as values.
        '@typescript-eslint/consistent-type-imports': 'off',
        '@typescript-eslint/no-extraneous-class': 'off',
      },
    },
  ];
}
