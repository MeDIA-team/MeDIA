import js from "@eslint/js"
import stylistic from "@stylistic/eslint-plugin"
import { defineConfig, globalIgnores } from "eslint/config"
import reactHooks from "eslint-plugin-react-hooks"
import tseslint from "typescript-eslint"

export default defineConfig([
  // A failed end-to-end run writes traces and copies of the sources to `test-results/`.
  globalIgnores([
    "build/",
    ".react-router/",
    "node_modules/",
    ".claude/",
    "test-results/",
    "playwright-report/",
    "coverage/",
  ]),
  {
    files: ["**/*.{js,ts,tsx}"],
    extends: [
      js.configs.recommended,
      ...tseslint.configs.strictTypeChecked,
      ...tseslint.configs.stylisticTypeChecked,
      stylistic.configs.customize({
        indent: 2,
        quotes: "double",
        semi: false,
        jsx: true,
        braceStyle: "1tbs",
        arrowParens: true,
      }),
    ],
    languageOptions: {
      parserOptions: {
        // eslint.config.js is JavaScript, so tsconfig.json does not include the file.
        projectService: { allowDefaultProject: ["eslint.config.js"] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", {
        argsIgnorePattern: "^_",
        varsIgnorePattern: "^_",
        ignoreRestSiblings: true,
      }],
      "@typescript-eslint/restrict-template-expressions": ["error", {
        allowNumber: true,
      }],
      // A loader throws a `Response` for a redirect and for a 404, so that the code
      // after the throw does not run.
      "@typescript-eslint/only-throw-error": ["error", {
        allow: [{ from: "lib", name: "Response" }],
      }],
      // With `verbatimModuleSyntax`, TypeScript emits `import { type X } from "m"` as
      // `import {} from "m"`, and the script loads `m` for nothing.
      "@typescript-eslint/no-import-type-side-effects": "error",
    },
  },
  {
    // Without a `unit`, `fc.string()` creates only printable ASCII characters, so a
    // property never meets a tab character, a newline character, or Japanese text.
    files: ["**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": ["error", {
        selector: "CallExpression[callee.object.name='fc'][callee.property.name='string']:not(:has(Property[key.name='unit']))",
        message: "Give fc.string() a unit. Use \"binary\" or \"grapheme\" for text that a person or a data parser writes, and \"grapheme-ascii\" only if the value is always ASCII.",
      }],
    },
  },
  {
    files: ["app/**/*.tsx"],
    extends: [reactHooks.configs.flat.recommended],
  },
])
