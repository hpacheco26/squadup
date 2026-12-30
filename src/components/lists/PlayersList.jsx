import React from 'react';
import PropTypes from 'prop-types';
import SwipePlayer from '../SwipePlayer';
import useLanguageStore from '../../store/languageStore';

// `canSwipe(player)` decides who may move whom; rows that fail it are read-only.
const PlayersList = ({ players, leftSwipe, rightSwipe, statusLabel, rightActionType, highlightId, canSwipe = () => true }) => {
    const { t } = useLanguageStore();
    function handleLeftSwiped(player) {
        if(leftSwipe) {
            leftSwipe(player.id);
        }
    }
    function handleRightSwiped(player) {        
        if(rightSwipe) {
            rightSwipe(player.id);
        }
    }
    return (
        <div>
            {players.length === 0 ? (
                <p></p>
            ) : (
                <>
                    {statusLabel === '?' && (
                        <p style={{ textAlign: 'center', fontSize: '0.7rem', color: 'var(--c-text-muted)', marginBottom: '4px' }}>{t('slideToConfirm')}</p>
                    )}
                    {players.map(player => {
                        const swipeable = canSwipe(player);
                        return (
                            <SwipePlayer
                                key={player.id}
                                player={player}
                                playerStatus={statusLabel}
                                onLeft={swipeable && leftSwipe ? () => handleLeftSwiped(player) : undefined}
                                onRight={swipeable && rightSwipe ? () => handleRightSwiped(player) : undefined}
                                rightActionType={rightActionType}
                                highlight={player.id === highlightId}
                            />
                        );
                    })}
                </>
            )}
        </div>
    );
};

PlayersList.propTypes = {
    players: PropTypes.arrayOf(PropTypes.object).isRequired,
    leftSwipe: PropTypes.func,
    rightSwipe: PropTypes.func,
    statusLabel: PropTypes.string,
    rightActionType: PropTypes.string,
    highlightId: PropTypes.string,
    canSwipe: PropTypes.func,
};

export default PlayersList;
