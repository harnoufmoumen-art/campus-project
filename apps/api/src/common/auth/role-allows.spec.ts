import { roleAllows } from './decorators';

describe('roleAllows', () => {
  it('lets a role through when it is listed', () => {
    expect(roleAllows('TECHNICIAN', ['TECHNICIAN'])).toBe(true);
    expect(roleAllows('REPORTER', ['TECHNICIAN'])).toBe(false);
  });

  it('always lets SUPER_ADMIN through', () => {
    expect(roleAllows('SUPER_ADMIN', ['REPORTER'])).toBe(true);
  });

  it('lets MANAGER act as reporter, technician and supervisor', () => {
    expect(roleAllows('MANAGER', ['REPORTER'])).toBe(true);
    expect(roleAllows('MANAGER', ['TECHNICIAN'])).toBe(true);
    expect(roleAllows('MANAGER', ['SUPERVISOR', 'ADMIN'])).toBe(true);
  });

  it('keeps admin-only and background-only actions closed to MANAGER', () => {
    expect(roleAllows('MANAGER', ['ADMIN'])).toBe(false);
    expect(roleAllows('MANAGER', ['SUPER_ADMIN'])).toBe(false);
    expect(roleAllows('MANAGER', ['system'])).toBe(false);
  });
});
