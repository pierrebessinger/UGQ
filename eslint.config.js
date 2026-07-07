module.exports = [
  {
    languageOptions: {
      ecmaVersion: 2021,
      sourceType: "script",
      globals: {
        window: "readonly", document: "readonly", console: "readonly", location: "writable",
        URLSearchParams: "readonly", localStorage: "readonly",
        setTimeout: "readonly", clearTimeout: "readonly", fetch: "readonly",
      },
    },
    rules: {
      "no-unused-vars": ["warn", { "args": "none" }],
      "no-undef": "error",
      "no-redeclare": "error",
      "no-dupe-keys": "error",
      "no-unreachable": "error",
      "no-const-assign": "error",
      "no-dupe-args": "error",
      "no-fallthrough": "error",
    },
  },
];
