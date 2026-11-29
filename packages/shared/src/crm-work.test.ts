import { describe, expect, it } from 'vitest';
import { outcomeEffect } from './crm-work';

describe('outcomeEffect', () => {
  it('moves a new lead to contacted when the customer picks up', () => {
    expect(outcomeEffect('CONNECTED', 'NEW')).toMatchObject({
      contacted: true,
      status: 'CONTACTED',
    });
    expect(outcomeEffect('CONNECTED', 'INTERESTED').status).toBeNull();
  });
  it('does not count an unanswered call as first contact or move the lead', () => {
    for (const outcome of ['NO_ANSWER', 'BUSY', 'SWITCHED_OFF', 'WRONG_NUMBER'] as const) {
      expect(outcomeEffect(outcome, 'NEW')).toMatchObject({ contacted: false, status: null });
    }
  });
  it('maps conversations to statuses', () => {
    expect(outcomeEffect('INTERESTED', 'NEW')).toMatchObject({
      contacted: true,
      status: 'INTERESTED',
    });
    expect(outcomeEffect('NOT_INTERESTED', 'CONTACTED').status).toBe('LOST');
    expect(outcomeEffect('CALLBACK_REQUESTED', 'NEW')).toMatchObject({
      status: 'FOLLOW_UP',
      followUpKind: 'CALLBACK',
    });
    expect(outcomeEffect('FOLLOW_UP_REQUIRED', 'NEW')).toMatchObject({
      status: 'FOLLOW_UP',
      followUpKind: 'FOLLOW_UP',
    });
    expect(outcomeEffect('PAYMENT_PENDING', 'INTERESTED').status).toBe('PAYMENT_PENDING');
    expect(outcomeEffect('CONVERTED', 'PAYMENT_PENDING').status).toBe('CONVERTED');
  });
  it('do not contact closes the lead and stops all calls', () => {
    expect(outcomeEffect('DO_NOT_CONTACT', 'NEW')).toMatchObject({
      status: 'DO_NOT_CONTACT',
      doNotContact: true,
    });
  });
  it('leaves a converted or lost lead alone unless the call closes it', () => {
    expect(outcomeEffect('INTERESTED', 'CONVERTED').status).toBeNull();
    expect(outcomeEffect('CALLBACK_REQUESTED', 'LOST').status).toBeNull();
    expect(outcomeEffect('DO_NOT_CONTACT', 'CONVERTED').status).toBe('DO_NOT_CONTACT');
  });
});
