import base from "../../eslint.config.base.js";

export default [
  ...base,
  {
    // Business rules stay plain TypeScript: no framework, database, broker or outer layer.
    files: ["src/domain/**/*.ts"],
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [{ regex: "^(?!\\./)", message: "Domain code may only import other domain files." }] }],
    },
  },
];
