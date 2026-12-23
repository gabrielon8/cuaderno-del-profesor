import { describe, expect, it } from 'vitest';
import { hasMiDia } from './midia';

const empty = { workouts: {}, expenses: {}, shopping: {}, settings: {} };

describe('Mi día solo para quien lo usa', () => {
  it('un cuaderno nuevo (o solo de cole) no lo enseña', () => {
    expect(hasMiDia(empty as any)).toBe(false);
    expect(hasMiDia({ ...empty, settings: { imprimir: {}, profile: {} } } as any)).toBe(false);
  });
  it('con datos propios sí', () => {
    expect(hasMiDia({ ...empty, workouts: { a: {} } } as any)).toBe(true);
    expect(hasMiDia({ ...empty, settings: { rutina_full_body_a: {} } } as any)).toBe(true);
  });
});
