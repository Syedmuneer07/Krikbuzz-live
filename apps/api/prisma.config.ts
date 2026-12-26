import { defineConfig } from "prisma/config";
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/commands.ts seed",
  },
  datasource: { url: process.env.DIRECT_URL },
});
