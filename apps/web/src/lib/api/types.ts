import type { paths } from './schema';

type Body<P extends keyof paths, M extends keyof paths[P]> = paths[P][M] extends {
  requestBody?: { content: { 'application/json': infer T } };
}
  ? T
  : never;
export type FiatCode = Body<'/api/v1/setup', 'post'>['baseCurrency'];
export type UnitCode = Body<'/api/v1/platforms/{id}/holdings', 'post'>['unit'];

type Json<P extends keyof paths, M extends keyof paths[P]> = paths[P][M] extends {
  responses: { 200: { content: { 'application/json': infer T } } };
}
  ? T
  : never;

export type GoalList = Json<'/api/v1/goals', 'get'>;
export type Goal = GoalList['items'][number];
export type PlatformList = Json<'/api/v1/platforms', 'get'>;
export type Platform = PlatformList['items'][number];
export type Holding = Platform['holdings'][number];
export type CheckinForm = Json<'/api/v1/checkins/{month}/form', 'get'>;
export type Summary = Json<'/api/v1/summary', 'get'>;
export type Review = Json<'/api/v1/checkins/{month}/review', 'post'>;
export type ReviewGoal = Review['goals'][number];
export type Prices = Json<'/api/v1/prices', 'get'>;
export type Settings = Json<'/api/v1/settings', 'get'>;
export type ServerInfo = Json<'/api/v1/server-info', 'get'>;
