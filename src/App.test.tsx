import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { App } from './App';

describe('App walking skeleton', () => {
  it('renders active tenant queue and mTLS status', () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: 'DisputeIQ' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Istio Ambient mTLS: STRICT');
    expect(screen.getByText('NET-ALPHA-9042')).toBeInTheDocument();
    expect(screen.queryByText('NET-BETA-3310')).not.toBeInTheDocument();
  });

  it('isolates disputes when switching active tenant', () => {
    render(<App />);

    const select = screen.getByLabelText('Active Tenant');
    fireEvent.change(select, { target: { value: '22222222-2222-2222-2222-222222222222' } });

    expect(screen.getByText('NET-BETA-3310')).toBeInTheDocument();
    expect(screen.queryByText('NET-ALPHA-9042')).not.toBeInTheDocument();
  });

  it('files a new dispute into the active tenant queue', () => {
    render(<App />);

    fireEvent.change(screen.getByLabelText('External Reference'), {
      target: { value: 'NET-ALPHA-9901' },
    });
    fireEvent.change(screen.getByLabelText('Merchant Name'), {
      target: { value: 'Acme Cloud Services' },
    });
    fireEvent.change(screen.getByLabelText('Cardholder Claim'), {
      target: { value: 'Unauthorized renewal charge.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Dispute' }));

    expect(screen.getByText('NET-ALPHA-9901')).toBeInTheDocument();
    expect(screen.getByText('Acme Cloud Services')).toBeInTheDocument();
  });

  it('redacts PAN/PII in the Evidence IDP lab and replays DLQ notifications', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: 'Load Sample Receipt' }));
    fireEvent.click(screen.getByRole('button', { name: 'Extract & Redact Evidence' }));

    expect(screen.getByText(/Masked 1 PAN\(s\)/)).toBeInTheDocument();
    expect(screen.getAllByText(/\*\*\*\*-\*\*\*\*-\*\*\*\*-1111/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/4111-1111-1111-1111/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Simulate DLQ Failure' }));
    expect(screen.getByText(/document\.evidence\.extracted\.v1\.dlq/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Replay DLQ' }));
    expect(
      screen.getByText(
        /Replayed document\.evidence\.extracted\.v1 from document\.evidence\.extracted\.v1\.dlq/,
      ),
    ).toBeInTheDocument();
  });
});
