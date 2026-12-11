/**
 * Syncs the database schema with the Drizzle schema (no migrations, see Decisions.md 004).
 *
 * Wraps `drizzle-kit push` because the CLI exits with code 0 even when a statement fails or it needs
 * an interactive prompt (there is no TTY in the container). Without this wrapper the server would
 * start and seed on top of a half-applied schema.
 */
const proc = Bun.spawn(["bunx", "drizzle-kit", "push", "--force"], {
  stdin: "ignore",
  stdout: "pipe",
  stderr: "pipe",
});

const [stdout, stderr, exitCode] = await Promise.all([
  new Response(proc.stdout).text(),
  new Response(proc.stderr).text(),
  proc.exited,
]);
const output = stdout + stderr;
process.stdout.write(output);

if (exitCode !== 0 || /error/i.test(output)) {
  console.error(
    "db:push failed. If the schema changed in a way push can't apply, reset the database: docker compose down -v",
  );
  process.exit(1);
}

export {};
