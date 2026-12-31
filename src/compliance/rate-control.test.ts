import { describe, expect, it } from 'vitest';
import { rateControl, type ControlEvidence } from './rate-control';

const SCRIPT_ONLY: ControlEvidence = {
  technical: true,
  needsEvidence: false,
  checks: ['pass', 'pass'],
  checksLeftOut: false,
  review: null,
  reviewByAi: false,
};
const WITH_EVIDENCE: ControlEvidence = { ...SCRIPT_ONLY, needsEvidence: true, review: 'compliant' };
const NON_TECHNICAL: ControlEvidence = { ...SCRIPT_ONLY, technical: false, checks: [] };

describe('a technical control', () => {
  it('is Compliant when every check passed', () => {
    expect(rateControl(SCRIPT_ONLY)).toEqual({ status: 'compliant', reason: '' });
  });

  it('is Not compliant when one check failed, even if others are missing', () => {
    expect(rateControl({ ...WITH_EVIDENCE, checks: ['pass', 'fail', null] })).toEqual({
      status: 'not_compliant',
      reason: '1 failed check',
    });
  });

  it.each([
    ['a check has no result', { checks: ['pass' as const, null] }, '1 check without a result'],
    ['a check could not finish', { checks: ['error' as const] }, '1 check without a result'],
    ['it has no checks', { checks: [] }, 'No checks for these devices'],
    ['checks were left out', { checksLeftOut: true }, 'Some types of checks were left out'],
  ])('is not fully assessed when %s', (_case, change, reason) => {
    expect(rateControl({ ...SCRIPT_ONLY, ...change })).toEqual({ status: 'incomplete', reason });
  });

  it('also needs its documents when evidence is required', () => {
    expect(rateControl(WITH_EVIDENCE).status).toBe('compliant');
    expect(rateControl({ ...WITH_EVIDENCE, review: 'partial' }).status).toBe('partial');
    expect(rateControl({ ...WITH_EVIDENCE, review: 'not_compliant' }).status).toBe('not_compliant');
    expect(rateControl({ ...WITH_EVIDENCE, review: null }).status).toBe('incomplete');
  });
});

describe('a non-technical control', () => {
  it.each(['compliant', 'partial', 'not_compliant'] as const)('takes its result: %s', (review) => {
    expect(rateControl({ ...NON_TECHNICAL, review }).status).toBe(review);
  });

  it('is not fully assessed without a result, and ignores checks', () => {
    expect(rateControl({ ...NON_TECHNICAL, checks: ['fail'] })).toEqual({
      status: 'incomplete',
      reason: 'Documents not reviewed',
    });
  });
});
