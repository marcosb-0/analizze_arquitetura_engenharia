import { describe, expect, it } from 'vitest';
import { isValidCnpj } from './format';

describe('isValidCnpj', () => {
  it('confere os dígitos verificadores', () => {
    expect(isValidCnpj('11.222.333/0001-81')).toBe(true);
    expect(isValidCnpj('11.222.333/0001-80')).toBe(false);
    expect(isValidCnpj('00.000.000/0000-00')).toBe(false);
    expect(isValidCnpj('123')).toBe(false);
  });
});
