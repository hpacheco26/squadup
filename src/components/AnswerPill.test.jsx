import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AnswerPill from './AnswerPill';
import en from '../i18n/en';
import pt from '../i18n/pt';

const t = (key) => en[key];
const pill = () => screen.queryByRole('group', { name: 'Are you playing?' });
const wait = (ms) => act(() => { vi.advanceTimersByTime(ms); });

// jsdom has no PointerEvent, so clientX has to go through a MouseEvent.
const pointer = (type, clientX) => fireEvent(pill(), new MouseEvent(type, { bubbles: true, clientX }));
const drag = (distance, end = 'pointerup') => {
  pointer('pointerdown', 200);
  pointer('pointermove', 200 + distance / 2);
  pointer('pointermove', 200 + distance);
  pointer(end, 200 + distance);
};

const setup = (pending = true) => {
  const onAnswer = vi.fn();
  const view = render(<AnswerPill pending={pending} onAnswer={onAnswer} t={t} />);
  return { onAnswer, setPending: (value) => view.rerender(<AnswerPill pending={value} onAnswer={onAnswer} t={t} />) };
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('AnswerPill', () => {
  it.each([[80, 'in'], [-80, 'out'], [400, 'in']])('answers when slid %i px', (distance, answer) => {
    const { onAnswer } = setup();
    drag(distance);
    expect(onAnswer.mock.calls).toEqual([[answer]]);
  });

  it.each([[80, 'In', 'Out'], [-80, 'Out', 'In']])('leaves only the chosen word when slid %i px', (distance, chosen, other) => {
    setup();
    pointer('pointerdown', 200);
    pointer('pointermove', 200 + distance / 4);
    expect(Number(screen.getByRole('button', { name: other }).style.opacity)).toBeLessThan(1);
    pointer('pointermove', 200 + distance);
    expect(screen.getByText(other, { selector: 'button' })).toHaveStyle({ opacity: 0 });
    expect(screen.getByText(chosen, { selector: 'button' }).style.opacity).toBe('');
    pointer('pointercancel', 200);
    expect(screen.getByText(other, { selector: 'button' }).style.opacity).toBe('');
  });

  it('springs back without answering on a short or cancelled slide', () => {
    const { onAnswer } = setup();
    drag(40);
    drag(100, 'pointercancel');
    expect(onAnswer).not.toHaveBeenCalled();
    expect(pill()).toHaveAttribute('data-phase', 'ask');
  });

  it('ignores the click a short slide leaves behind, but not the next tap', () => {
    const { onAnswer } = setup();
    drag(40);
    const button = screen.getByRole('button', { name: 'In' });
    fireEvent.click(button, { detail: 1 });
    expect(onAnswer).not.toHaveBeenCalled();
    pointer('pointerdown', 200);
    pointer('pointerup', 200);
    fireEvent.click(button, { detail: 1 });
    expect(onAnswer).toHaveBeenCalledWith('in');
  });

  it('answers once, stays for the exit animation, then disappears', () => {
    const { onAnswer, setPending } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Out' }));
    setPending(false);
    fireEvent.click(screen.getByRole('button', { name: 'In' }));
    expect(onAnswer.mock.calls).toEqual([['out']]);
    expect(pill()).toHaveAttribute('data-phase', 'confirm');
    expect(screen.getByRole('status')).toHaveTextContent('Out');
    wait(700);
    expect(pill()).toHaveAttribute('data-phase', 'leave');
    wait(500);
    expect(pill()).toBeNull();
  });

  it('is hidden when already answered and shows when an answer is needed again', () => {
    const { setPending } = setup(false);
    expect(pill()).toBeNull();
    setPending(true);
    expect(pill()).toHaveAttribute('data-phase', 'ask');
  });

  it('fades out when the answer is given elsewhere', () => {
    const { onAnswer, setPending } = setup();
    setPending(false);
    expect(pill()).toHaveAttribute('data-phase', 'leave');
    wait(500);
    expect(pill()).toBeNull();
    expect(onAnswer).not.toHaveBeenCalled();
  });

  it('has its question in both languages', () => {
    expect(en.areYouPlaying).toBeTruthy();
    expect(pt.areYouPlaying).toBeTruthy();
  });
});
