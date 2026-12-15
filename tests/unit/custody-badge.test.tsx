import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CustodyStatusBadge, getCustodyState } from '../../apps/web/src/components/ui/custody-badge';

describe('CustodyStatusBadge & getCustodyState', () => {
  it('shows Passport Held • By Hand when officeHoldsPassport is true and deliveryMethod is BY_HAND', () => {
    render(
      <CustodyStatusBadge
        compact
        custody={{
          officeHoldsPassport: true,
          officeHoldsDocs: true,
          deliveryMethod: 'BY_HAND',
          barcodeCode: 'FF-DOC-TEST1',
        }}
      />,
    );
    expect(screen.getByText(/Passport Held • By Hand/i)).toBeTruthy();
  });

  it('shows Delivered • By Hand when deliveredDate is set', () => {
    render(
      <CustodyStatusBadge
        compact
        custody={{
          officeHoldsPassport: false,
          officeHoldsDocs: false,
          deliveredDate: '2026-12-15T00:00:00Z',
          deliveryMethod: 'BY_HAND',
        }}
      />,
    );
    expect(screen.getByText(/Delivered • By Hand/i)).toBeTruthy();
    expect(getCustodyState({ deliveredDate: '2026-12-15T00:00:00Z' })).toBe('DELIVERED');
  });

  it('returns NOT_IN_OFFICE when custody is null', () => {
    expect(getCustodyState(null)).toBe('NOT_IN_OFFICE');
  });
});
