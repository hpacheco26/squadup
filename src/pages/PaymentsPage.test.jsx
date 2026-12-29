import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PaymentsPage from './PaymentsPage';

const mocks = vi.hoisted(() => ({ report: null, markPlayerPaid: vi.fn() }));

vi.mock('react-router-dom', () => ({ useParams: () => ({ groupId: 'g1' }), useNavigate: () => vi.fn() }));
vi.mock('../components/bars/AppHeaderBar', () => ({ default: () => null }));
vi.mock('../store/authStore', () => ({ default: () => ({ user: { uid: 'member' } }) }));
vi.mock('../store/languageStore', () => ({ default: () => ({ t: (key) => key }) }));
vi.mock('../store/groupStore', () => {
  const group = {
    id: 'g1', adminId: 'admin', treasuryPlayerId: 'a', treasuryPhone: '910000000',
    players: [{ id: 'a', userId: 'admin', firstName: 'Ana' }, { id: 'c', userId: 'member', firstName: 'Carla' }],
  };
  return { default: () => ({ group, subscribeToGroup: () => () => {} }) };
});
vi.mock('../api/gameDebtService', () => ({
  default: {
    subscribeToGameDebtsByGroup: (_id, callback) => { mocks.report = callback; return () => {}; },
    markPlayerPaid: mocks.markPlayerPaid,
    deleteGameDebt: vi.fn(),
  },
}));

afterEach(cleanup);

const owe = (id, paid) => ({ id, debts: { c: { amount: 10, paid } } });

describe('PaymentsPage "Paid" button', () => {
  it('is locked only while saving, so the next debt can be paid without reloading', async () => {
    let finishSaving;
    mocks.markPlayerPaid.mockImplementation(() => new Promise((resolve) => { finishSaving = resolve; }));
    render(<PaymentsPage />);
    act(() => mocks.report([owe('d1', false)]));
    fireEvent.click(screen.getByRole('button', { name: 'paid' }));
    expect(screen.getByRole('button', { name: 'paid' })).toBeDisabled();

    await act(async () => { finishSaving(); });
    act(() => mocks.report([owe('d1', true)]));
    expect(screen.queryByRole('button', { name: 'paid' })).toBeNull();

    act(() => mocks.report([owe('d1', true), owe('d2', false)]));
    expect(screen.getByRole('button', { name: 'paid' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'paid' }));
    expect(mocks.markPlayerPaid).toHaveBeenLastCalledWith('d2', 'c', 'g1');
  });
});
