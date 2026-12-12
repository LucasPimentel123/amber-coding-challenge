const BATCH_SIZE = 1000;

export async function inBatches<T, R>({
  items,
  run,
}: {
  items: T[];
  run: (batch: T[]) => Promise<R[]>;
}): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    results.push(...(await run(items.slice(i, i + BATCH_SIZE))));
  }
  return results;
}
