import { defineConfig } from "vite-plus";

export default defineConfig({
  run: {
    tasks: {
      build: {
        command: "astro build",
      },
      typecheck: {
        command: "astro check",
        cache: { input: [{ auto: true }, "!.astro/**"] },
      },
      test: {
        command: "vp test run",
        cache: {
          input: [
            { auto: true },
            "!.astro/**",
            "!**/node_modules/.vite/**",
            "!**/node_modules/.vitest-cache/**",
          ],
          output: [],
          untrackedEnv: ["GITHUB_ACTIONS", "GITHUB_STEP_SUMMARY"],
        },
      },
    },
  },
});
