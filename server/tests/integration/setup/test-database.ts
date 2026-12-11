const TEST_DATABASE_SUFFIX = "_test";

function parseDatabaseUrl(databaseUrl: string | undefined): URL {
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not set: integration tests derive their database from it");
  }
  return new URL(databaseUrl);
}

function databaseName(url: URL): string {
  return url.pathname.slice(1);
}

export function toTestDatabaseUrl(databaseUrl: string | undefined): string {
  const url = parseDatabaseUrl(databaseUrl);
  if (!databaseName(url).endsWith(TEST_DATABASE_SUFFIX)) {
    url.pathname = `/${databaseName(url)}${TEST_DATABASE_SUFFIX}`;
  }
  return url.toString();
}

export function testDatabaseName(testDatabaseUrl: string): string {
  return databaseName(parseDatabaseUrl(testDatabaseUrl));
}

export function maintenanceDatabaseUrl(testDatabaseUrl: string): string {
  const url = parseDatabaseUrl(testDatabaseUrl);
  url.pathname = "/postgres";
  return url.toString();
}

export function assertTestDatabase(databaseUrl: string | undefined): asserts databaseUrl is string {
  const name = databaseName(parseDatabaseUrl(databaseUrl));
  if (!name.endsWith(TEST_DATABASE_SUFFIX)) {
    throw new Error(`Refusing to run integration tests against "${name}": not a test database`);
  }
}
