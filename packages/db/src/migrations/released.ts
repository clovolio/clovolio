// The last core migration in each released version. Upgrade-path tests start a database at each
// of these schemas and migrate it to the latest one. When you tag a release, add
// `'<version>': '<last migration>'` here and the migration hashes to checksums.json (see
// DEVELOPMENT.md).
export const RELEASED_SCHEMAS: Record<string, string> = {
  '1.0.0': '0004_life_event_facts',
};
