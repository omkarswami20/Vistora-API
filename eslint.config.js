const js = require('@eslint/js');
const globals = require('globals');
const prettier = require('eslint-config-prettier');

// ---- Layering: routes -> controller -> service -> repository -> db -------------------------
// Each layer may only know the layer below it, and the modules are wired together with
// dependency injection (index.js), never by importing each other's internals. These rules turn
// that convention into a failing build, so it survives ten years of new contributors.
const requiresFile = (suffix) =>
  `CallExpression[callee.name='require'][arguments.0.value=/\\.${suffix}$/]`;

const forbid = (suffix, message) => ({ selector: requiresFile(suffix), message });

// ../other-module/anything: a module may not reach into another module's files.
// (../../utils, ../../validators and ./local files are fine.)
const noCrossModule = {
  selector: "CallExpression[callee.name='require'][arguments.0.value=/^\\.\\.\\/[^./][^/]*\\//]",
  message:
    "Do not import another module's files. Receive what you need by dependency injection " +
    '(see the module index.js) or share it through src/utils or src/validators.',
};

const layer = (files, ...selectors) => ({
  files: [files],
  rules: { 'no-restricted-syntax': ['error', ...selectors, noCrossModule] },
});

module.exports = [
  { ignores: ['node_modules/', 'coverage/', 'Vistoro-Api/', 'neon.ts'] },
  js.configs.recommended,
  {
    languageOptions: {
      sourceType: 'commonjs',
      ecmaVersion: 2023,
      globals: { ...globals.node },
    },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', ignoreRestSiblings: true }],
      eqeqeq: ['error', 'always'],
      'no-var': 'error',
      'prefer-const': 'error',
    },
  },

  layer(
    'src/modules/**/*.routes.js',
    forbid('service', 'Routes must not call services. Go through the controller.'),
    forbid('repository', 'Routes must not touch repositories.'),
  ),
  layer(
    'src/modules/**/*.controller.js',
    forbid('repository', 'Controllers must not touch repositories. Call the service.'),
    forbid('routes', 'A controller must not depend on the routes above it.'),
  ),
  layer(
    'src/modules/**/*.service.js',
    forbid('controller', 'A service must not depend on the HTTP layer above it.'),
    forbid('routes', 'A service must not depend on the HTTP layer above it.'),
    forbid('repository', 'Services receive their repository by injection; do not import it.'),
    {
      selector: "CallExpression[callee.name='require'][arguments.0.value='fastify']",
      message: 'Services know nothing about HTTP or Fastify.',
    },
  ),
  layer(
    'src/modules/**/*.repository.js',
    forbid('service', 'A repository must not depend on the business layer above it.'),
    forbid('controller', 'A repository must not depend on the HTTP layer above it.'),
    forbid('routes', 'A repository must not depend on the HTTP layer above it.'),
  ),

  // Shared code must not depend on feature modules or on the plugins that use it.
  {
    files: ['src/utils/**/*.js', 'src/validators/**/*.js', 'src/config/**/*.js'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "CallExpression[callee.name='require'][arguments.0.value=/\\/(modules|plugins)\\//]",
          message: 'Shared code (utils, validators, config) must not depend on modules or plugins.',
        },
      ],
    },
  },

  // Tests: Node's built-in test runner globals are imported explicitly, nothing extra needed.
  prettier,
];
