import PropTypes from 'prop-types';

// Slanted bars with the same lean as the letters in the Swipe In title.
const BAR = { width: 12, step: 19, lean: 0.38, base: 62 };
const MARKS = {
    wins: { color: '#5fb088', heights: [20, 36, 54], width: 72, viewBox: '0 0 92 64' },
    losses: { color: '#cf8b90', heights: [54, 36, 20], width: 72, viewBox: '0 0 92 64' },
    // Tally marks, crossed by the swipe from the logo
    games: { color: 'var(--c-text)', heights: [48, 48, 48, 48], width: 74, viewBox: '0 0 104 64', swipe: true },
};

const barPath = (height, index) => {
    const x = 4 + index * BAR.step;
    const top = x + height * BAR.lean;
    return `M${x} ${BAR.base}L${top} ${BAR.base - height}H${top + BAR.width}L${x + BAR.width} ${BAR.base}Z`;
};

/** Faint background drawing for a highlight card. The card needs `position: relative` and `overflow: hidden`. */
const HighlightMark = ({ kind }) => {
    const { color, heights, width, viewBox, swipe } = MARKS[kind];
    return (
        <svg
            aria-hidden="true"
            width={width}
            viewBox={viewBox}
            style={{ position: 'absolute', right: -8, bottom: -4, opacity: swipe ? 0.22 : 0.3, pointerEvents: 'none' }}
        >
            {heights.map((height, i) => (
                <path key={i} d={barPath(height, i)} fill={color} stroke={color} strokeWidth="2" strokeLinejoin="round" />
            ))}
            {swipe && <path d="M-2 50C26 44 66 26 104 12C70 32 30 50 -2 58Z" fill="var(--c-primary)" />}
        </svg>
    );
};

HighlightMark.propTypes = {
    kind: PropTypes.oneOf(['wins', 'losses', 'games']).isRequired,
};

export default HighlightMark;
