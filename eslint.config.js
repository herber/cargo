const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  { ignores: ['node_modules', 'dist', 'docs', 'supabase', '.court', 'src/build'] },
  js.configs.recommended,
  {
    languageOptions: { sourceType: 'commonjs', globals: { ...globals.node, ...globals.browser } },
    rules: {
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
      // One file, one topic.
      'max-lines': ['error', { max: 300, skipBlankLines: true, skipComments: true }]
    }
  }
];
