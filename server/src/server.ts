import app, { recoverQuotations } from "./app";

await recoverQuotations();

export default {
  port: Number(process.env.PORT ?? 3000),
  fetch: app.fetch,
};
