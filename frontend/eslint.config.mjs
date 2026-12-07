import nextCoreWebVitals from "eslint-config-next/core-web-vitals";

const config = [
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "coverage/**",
      "playwright-report/**",
      "test-results/**",
    ],
  },
  ...nextCoreWebVitals,
  {
    rules: {
      // This project uses the App Router; there is no pages/ directory.
      "@next/next/no-html-link-for-pages": "off",
    },
  },
];

export default config;
