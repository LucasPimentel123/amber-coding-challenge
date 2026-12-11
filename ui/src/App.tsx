import { useEffect, useState } from "react";

type Status =
  | { state: "loading" }
  | { state: "ok"; message: string }
  | { state: "error"; error: string };

export function App() {
  const [status, setStatus] = useState<Status>({ state: "loading" });

  useEffect(() => {
    fetch("/api/hello")
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body = (await res.json()) as { message: string };
        setStatus({ state: "ok", message: body.message });
      })
      .catch((error: unknown) => {
        setStatus({ state: "error", error: error instanceof Error ? error.message : String(error) });
      });
  }, []);

  return (
    <main style={{ fontFamily: "system-ui, sans-serif", padding: 32 }}>
      <h1>Amber Coding Challenge</h1>
      {status.state === "loading" && <p>Calling the API…</p>}
      {status.state === "ok" && (
        <p>
          API says: <strong>{status.message}</strong>
        </p>
      )}
      {status.state === "error" && <p style={{ color: "crimson" }}>API error: {status.error}</p>}
    </main>
  );
}
