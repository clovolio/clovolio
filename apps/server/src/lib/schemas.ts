/** Shared TypeBox schemas. */
import { Type } from 'typebox';
import { ASSET_CLASSES, fiatUnits, UNITS } from '@clovolio/core';

export const Id = Type.String({ minLength: 1, maxLength: 64 });
export const MonthParam = Type.String({
  pattern: /^\d{4}-(0[1-9]|1[0-2])$/.source,
  description: 'YYYY-MM',
});
export const Decimal = Type.String({
  pattern: /^-?\d+(\.\d+)?$/.source,
  maxLength: 64,
  description: 'Decimal string',
});
export const PositiveDecimal = Type.String({ pattern: /^\d+(\.\d+)?$/.source, maxLength: 64 });
export const Version = Type.Integer({ minimum: 1 });
export const Name = Type.String({ minLength: 1, maxLength: 120 });
export const Email = Type.String({
  minLength: 3,
  maxLength: 254,
  pattern: /^[^\s@]+@[^\s@]+$/.source,
});
export const Language = Type.Union([Type.Literal('en'), Type.Literal('id')]);
export const AssetClassT = Type.Enum([...ASSET_CLASSES]);
export const UnitT = Type.Enum(Object.keys(UNITS));
export const FiatT = Type.Enum(fiatUnits());
export const Role = Type.Union([Type.Literal('owner'), Type.Literal('viewer')]);

export const ErrorBody = Type.Object({
  error: Type.Object({
    code: Type.String(),
    message: Type.String(),
    details: Type.Optional(Type.Unknown()),
  }),
});
export const Ok = Type.Object({ ok: Type.Literal(true) });
export const IdParams = Type.Object({ id: Id });
export const MonthParams = Type.Object({ month: MonthParam });
