// The last core migration in each released version. Upgrade-path tests start a database at each
// of these schemas and migrate it to the latest one. Add a line when you tag a release.
export const RELEASED_SCHEMAS: Record<string, string> = {
  '0.1.0': '0001_initial',
  '0.2.0': '0001_initial',
  '0.3.0': '0001_initial',
  '0.4.0': '0001_initial',
  '0.5.0': '0001_initial',
  '0.9.0': '0002_ai_summaries',
  '1.0.0': '0002_ai_summaries',
};
