import { describe, expect, it } from 'vitest';
import { linkToRoute } from './push-links';

describe('linkToRoute', () => {
  it('opens the conversation for message and enquiry links', () => {
    expect(linkToRoute('/messages/t1')).toBe('/thread/t1');
    expect(linkToRoute('/seller/enquiries/e9')).toBe('/thread/e9');
  });
  it('opens the seller tab for other seller pages', () => {
    expect(linkToRoute('/seller')).toBe('/seller');
    expect(linkToRoute('/seller/leads')).toBe('/seller');
    expect(linkToRoute('/seller/enquiries?status=NEW')).toBe('/seller');
  });
  it('falls back to the messages tab', () => {
    expect(linkToRoute(null)).toBe('/messages');
    expect(linkToRoute('/pricing?renew=gold')).toBe('/messages');
    expect(linkToRoute('/buyer/quotations/q1')).toBe('/messages');
  });
});
