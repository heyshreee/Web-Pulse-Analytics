import js from '@eslint/js';
import globals from 'globals';
export default [
  js.configs.recommended,
  { languageOptions: { globals: globals.node } },
  { files: ['src/browser.js', 'src/consent.js'], languageOptions: { globals: globals.browser } },
];
