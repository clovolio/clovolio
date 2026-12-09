import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type Api, type TestApp, makeApp, setupOwner, viewerClient } from './helpers.ts';

let t: TestApp;
let api: Api;
let householdId: string;
beforeEach(async () => {
  t = await makeApp();
  ({ api, householdId } = await setupOwner(t.app));
});
afterEach(async () => t.close());

async function create(body: Record<string, unknown>) {
  const r = await api('POST', '/assets', body);
  expect(r.statusCode, r.body).toBe(201);
  return r.json().id as string;
}

describe('illiquid assets', () => {
  it('starts at the purchase value and follows the kind’s default yearly rate', async () => {
    const car = await create({
      name: 'Suzuki Fronx',
      kind: 'vehicle',
      currency: 'IDR',
      acquiredMonth: '2025-12',
      value: '259000000',
    });
    const list = (await api('GET', '/assets')).json();
    expect(list).toMatchObject({ baseCurrency: 'IDR', month: '2026-12' });
    expect(list.items).toMatchObject([
      {
        id: car,
        kind: 'vehicle',
        ratePct: '-15',
        acquiredMonth: '2025-12',
        soldMonth: null,
        value: '220150000',
        valueBase: '220150000',
        // A year since the purchase value: time to check it.
        checkDue: true,
        values: [{ month: '2025-12', value: '259000000', source: 'purchase' }],
      },
    ]);
    expect(list.totalBase).toBe('220150000');
  });

  it('a yearly check or a typed value restarts the line; the purchase cannot be removed', async () => {
    const house = await create({
      name: 'Rumah Takeran',
      kind: 'property',
      currency: 'IDR',
      ratePct: '5',
      acquiredMonth: '2025-04',
      value: '1350000000',
    });
    const put = await api('PUT', `/assets/${house}/values/2026-12`, {
      value: '1400000000',
      source: 'check',
    });
    expect(put.statusCode, put.body).toBe(200);
    let a = (await api('GET', '/assets')).json().items[0];
    expect(a).toMatchObject({ value: '1400000000', checkDue: false });
    expect(a.values.map((v: { source: string }) => v.source)).toEqual(['purchase', 'check']);
    // Correcting the purchase keeps it the purchase.
    await api('PUT', `/assets/${house}/values/2025-04`, { value: '1300000000', source: 'typed' });
    a = (await api('GET', '/assets')).json().items[0];
    expect(a.values[0]).toEqual({ month: '2025-04', value: '1300000000', source: 'purchase' });
    expect((await api('DELETE', `/assets/${house}/values/2025-04`)).json().error.code).toBe(
      'purchase_value',
    );
    expect((await api('DELETE', `/assets/${house}/values/2026-12`)).statusCode).toBe(200);
  });

  it('has no value from the month it was sold', async () => {
    const car = await create({
      name: 'Old motorbike',
      kind: 'vehicle',
      currency: 'IDR',
      ratePct: '0',
      acquiredMonth: '2024-01',
      value: '20000000',
    });
    expect(
      (await api('PATCH', `/assets/${car}`, { version: 1, soldMonth: '2023-12' })).json().error
        .code,
    ).toBe('invalid_month');
    expect(
      (await api('PATCH', `/assets/${car}`, { version: 1, soldMonth: '2026-06' })).statusCode,
    ).toBe(200);
    const a = (await api('GET', '/assets')).json();
    expect(a.items[0]).toMatchObject({ soldMonth: '2026-06', value: null, checkDue: false });
    expect(a.totalBase).toBe('0');
    expect((await api('PATCH', `/assets/${car}`, { version: 1, name: 'x' })).statusCode).toBe(409);
  });

  it('rejects bad values, rates and months', async () => {
    const base = { name: 'Thing', kind: 'other', currency: 'IDR', acquiredMonth: '2026-01' };
    expect((await api('POST', '/assets', { ...base, value: '0' })).json().error.code).toBe(
      'invalid_amount',
    );
    expect((await api('POST', '/assets', { ...base, value: '1.5' })).json().error.code).toBe(
      'invalid_amount',
    );
    expect(
      (await api('POST', '/assets', { ...base, value: '1', ratePct: '-100' })).json().error.code,
    ).toBe('invalid_rate');
    expect(
      (await api('POST', '/assets', { ...base, value: '1', acquiredMonth: '2027-01' })).json().error
        .code,
    ).toBe('future_month');
    const id = await create({ ...base, value: '1000' });
    expect(
      (await api('PUT', `/assets/${id}/values/2025-12`, { value: '1', source: 'typed' })).json()
        .error.code,
    ).toBe('invalid_month');
    expect((await api('DELETE', `/assets/${id}`)).statusCode).toBe(200);
    expect((await api('GET', '/assets')).json().items).toEqual([]);
  });

  it('is for owners only', async () => {
    const viewer = await viewerClient(t, householdId);
    expect((await viewer('GET', '/assets')).statusCode).toBe(403);
  });
});
