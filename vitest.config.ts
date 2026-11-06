import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "happy-dom",
    environmentOptions: {
      happyDOM: {
        url: "https://shop.example/products/linen-shirt",
      },
    },
    include: ["tests/**/*.test.ts"],
    fileParallelism: false,
  },
});
