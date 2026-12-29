import { useEffect, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { Check, ChevronLeft, ChevronRight, X } from 'lucide-react';
import styles from './AnswerPill.module.css';

// Furthest the handle can travel from the centre: (280px pill - 44px handle) / 2 - 6px edge.
const MAX_TRAVEL = 112;
const ANSWER_AT = MAX_TRAVEL / 2;
// Movement below this is a tap, so the In/Out buttons still work.
const DRAG_START_PX = 4;
const CONFIRM_MS = 650;
const LEAVE_MS = 450;

/**
 * Floating slider for the signed-in user's own answer: right = in, left = out.
 *
 * `pending` flips to false as soon as an answer is stored, so the component must
 * stay mounted to play its exit: ask -> confirm -> leave -> gone.
 */
function AnswerPill({ pending, onAnswer, t }) {
    const [phase, setPhase] = useState(pending ? 'ask' : 'gone');
    const [answer, setAnswer] = useState(null);
    const [offset, setOffset] = useState(0);
    const [dragging, setDragging] = useState(false);
    const startXRef = useRef(null);
    const movedRef = useRef(false);

    // Needs an answer (again), or was answered somewhere else, e.g. on the player's row.
    if (phase === 'gone' && pending) {
        setPhase('ask');
        setAnswer(null);
        setOffset(0);
        setDragging(false);
    } else if (phase === 'ask' && !pending) {
        setPhase('leave');
        setDragging(false);
    }

    useEffect(() => {
        if (phase !== 'confirm' && phase !== 'leave') return undefined;
        const timer = phase === 'confirm'
            ? setTimeout(() => setPhase('leave'), CONFIRM_MS)
            : setTimeout(() => setPhase('gone'), LEAVE_MS);
        return () => clearTimeout(timer);
    }, [phase]);

    if (phase === 'gone') return null;

    const submit = (value) => {
        if (phase !== 'ask') return;
        setAnswer(value);
        setPhase('confirm');
        setOffset(0);
        onAnswer(value);
    };

    const travelFor = (e) => Math.max(-MAX_TRAVEL, Math.min(MAX_TRAVEL, e.clientX - startXRef.current));

    const onPointerDown = (e) => {
        if (phase !== 'ask' || startXRef.current !== null || e.button > 0) return;
        startXRef.current = e.clientX;
        movedRef.current = false;
    };

    const onPointerMove = (e) => {
        if (startXRef.current === null || phase !== 'ask') return;
        const travel = travelFor(e);
        if (!movedRef.current) {
            if (Math.abs(travel) < DRAG_START_PX) return;
            movedRef.current = true;
            setDragging(true);
            // Captured only once it is a drag: capturing on press would swallow taps on the buttons.
            try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* noop */ }
        }
        setOffset(travel);
    };

    const endDrag = (e, cancelled) => {
        if (startXRef.current === null) return;
        const travel = travelFor(e);
        startXRef.current = null;
        setDragging(false);
        if (!movedRef.current) return;
        if (!cancelled && Math.abs(travel) >= ANSWER_AT) submit(travel > 0 ? 'in' : 'out');
        else setOffset(0);
    };

    // A drag that ends over a button also fires a click there; keyboard clicks have detail 0.
    const onButton = (value) => (e) => {
        if (movedRef.current && e.detail !== 0) return;
        submit(value);
    };

    const side = answer || (offset > 0 ? 'in' : offset < 0 ? 'out' : undefined);
    const armed = Boolean(answer) || Math.abs(offset) >= ANSWER_AT;
    // Full colour exactly when the answer locks in, so the white word is readable from that point.
    const fill = armed ? 1 : (Math.abs(offset) / ANSWER_AT) ** 2;

    // The word being slid away from fades, so only the chosen one is left when the answer locks in.
    const fadeFor = (value) => (offset !== 0 && side !== value
        ? { opacity: Math.max(0, 1 - Math.abs(offset) / ANSWER_AT) }
        : undefined);

    return (
        <div className={styles.anchor}>
            <div
                role="group"
                aria-label={t('areYouPlaying')}
                className={styles.pill}
                data-phase={phase}
                data-side={side}
                data-armed={armed}
                data-dragging={dragging}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={(e) => endDrag(e, false)}
                onPointerCancel={(e) => endDrag(e, true)}
            >
                <span className={styles.fill} style={{ opacity: fill }} />
                <button type="button" className={`${styles.option} ${styles.out}`} style={fadeFor('out')} disabled={phase !== 'ask'} onClick={onButton('out')}>
                    {t('outCount')}
                </button>
                <button type="button" className={`${styles.option} ${styles.in}`} style={fadeFor('in')} disabled={phase !== 'ask'} onClick={onButton('in')}>
                    {t('inCount')}
                </button>
                <span className={styles.handle} style={{ transform: `translateX(${offset}px)` }} aria-hidden="true">
                    {armed && side === 'in' && <Check size={24} strokeWidth={3} />}
                    {armed && side === 'out' && <X size={24} strokeWidth={3} />}
                    {!armed && <><ChevronLeft size={18} strokeWidth={2.75} /><ChevronRight size={18} strokeWidth={2.75} /></>}
                </span>
            </div>
            <span role="status" className={styles.srOnly}>
                {answer && t(answer === 'in' ? 'inCount' : 'outCount')}
            </span>
        </div>
    );
}

AnswerPill.propTypes = {
    pending: PropTypes.bool.isRequired,
    onAnswer: PropTypes.func.isRequired,
    t: PropTypes.func.isRequired,
};

export default AnswerPill;
