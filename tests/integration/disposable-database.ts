/**
 * For suites that empty whole tables. The name check keeps a TEST_DATABASE_URL that was
 * copied from DATABASE_URL from wiping a development or production database.
 */
export function requireDisposableDatabaseUrl(): string {
  const value = process.env['TEST_DATABASE_URL'];
  if (value === undefined) {
    throw new Error('TEST_DATABASE_URL is required for this PostgreSQL suite');
  }
  const databaseName = URL.parse(value)?.pathname.slice(1) ?? '';
  if (!databaseName.includes('test')) {
    throw new Error(
      `This suite deletes every row, so the database name must contain "test", not "${databaseName}"`,
    );
  }
  return value;
}
