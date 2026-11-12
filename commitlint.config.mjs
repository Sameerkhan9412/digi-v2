/** Conventional commits: feat(api): ..., fix(web): ..., chore(infra): ... */
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [
      1,
      'always',
      [
        'api',
        'worker',
        'web',
        'shared',
        'ui',
        'api-client',
        'config',
        'infra',
        'ci',
        'docs',
        'deps',
        'repo',
      ],
    ],
  },
};
