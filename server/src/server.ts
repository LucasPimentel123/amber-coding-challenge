import app, { recoverQuotations, recoverNegotiations } from "./app";

await recoverQuotations();
await recoverNegotiations();

export default {
  port: Number(process.env.PORT ?? 3000),
  fetch: app.fetch,
};
