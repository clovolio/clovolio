// The last core migration in each released version. Upgrade-path tests start a database at each
// of these schemas and migrate it to the latest one. Nothing is released yet: the first release
// is 1.0.0. When you tag it, add `'1.0.0': '<last migration>'` here and the migration hashes to
// checksums.json (see DEVELOPMENT.md).
export const RELEASED_SCHEMAS: Record<string, string> = {};
