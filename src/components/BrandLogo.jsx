import PropTypes from 'prop-types';
import useThemeStore from '../store/themeStore';
import wordmarkLight from '../assets/wordmark-light.png';
import wordmarkDark from '../assets/wordmark-dark.png';
import markLight from '../assets/mark-light.png';
import markDark from '../assets/mark-dark.png';

const IMAGES = {
    wordmark: { light: wordmarkLight, dark: wordmarkDark, alt: 'Swipe In' },
    // Decorative: always shown next to the wordmark.
    mark: { light: markLight, dark: markDark, alt: '' },
};

/** Swipe In title (`wordmark`) or S symbol (`mark`) in the version that suits the current theme. */
const BrandLogo = ({ variant = 'wordmark', height }) => {
    const darkMode = useThemeStore((s) => s.darkMode);
    const image = IMAGES[variant];
    return (
        <img
            src={darkMode ? image.dark : image.light}
            alt={image.alt}
            style={{ display: 'block', height, width: 'auto', maxWidth: 'none' }}
        />
    );
};

BrandLogo.propTypes = {
    variant: PropTypes.oneOf(['wordmark', 'mark']),
    height: PropTypes.number.isRequired,
};

export default BrandLogo;
