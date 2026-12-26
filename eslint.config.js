import js from "@eslint/js";
import ts from "typescript-eslint";
export default [
  {
    ignores: [
      "**/dist/**",
      "**/coverage/**",
      ".tmp/**",
      "**/src/generated/**",
      "**/.agents/**",
      "**/.claude/**",
      "**/.windsurf/**",
    ],
  },
  js.configs.recommended,
  ...ts.configs.recommended,
];
