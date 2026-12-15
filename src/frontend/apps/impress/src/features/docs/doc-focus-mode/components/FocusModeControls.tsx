import { useTranslation } from 'react-i18next';
import styled, { keyframes } from 'styled-components';

import { useFocusModeStore } from '../stores/useFocusModeStore';

import { PixelTreeIcon } from './PixelTreeIcon';

const settle = keyframes`
  0%, 80% { opacity: 1; }
  100% { opacity: 0.3; }
`;

const Bar = styled.div`
  position: fixed;
  bottom: 16px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 30;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 8px 6px 12px;
  border: 1px solid #2a3a4d;
  border-radius: 6px;
  background: rgb(11 17 30 / 92%);
  color: #c9d3e2;
  font-size: 13px;
  line-height: 1;
  white-space: nowrap;
  opacity: 0.3;
  transition: opacity 200ms ease-out;
  /* Fully visible on arrival, so that the way out is seen once */
  animation: ${settle} 5s ease-out;

  &:hover,
  &:focus-within {
    opacity: 1;
    animation: none;
  }

  @media (prefers-reduced-motion: reduce) {
    animation: none;
    transition: none;
  }
`;

const Label = styled.span`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: #8fb39a;
`;

const BarButton = styled.button`
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 10px;
  border: 1px solid #2a3a4d;
  border-radius: 4px;
  background: #162132;
  color: inherit;
  font: inherit;
  cursor: pointer;

  &:hover {
    background: #1f2e44;
  }

  &:focus-visible {
    outline: 2px solid #8fb39a;
    outline-offset: 1px;
  }

  &[aria-pressed='true'] {
    color: #e3b3a4;
  }
`;

const Key = styled.kbd`
  padding: 2px 5px;
  border: 1px solid #3a4c63;
  border-radius: 3px;
  font: inherit;
  font-size: 11px;
  color: #9fb0c6;
`;

const Volume = styled.input`
  width: 84px;
  accent-color: #8fb39a;
  cursor: pointer;
`;

export const FocusModeControls = () => {
  const { t } = useTranslation();
  const isMuted = useFocusModeStore((state) => state.isMuted);
  const volume = useFocusModeStore((state) => state.volume);
  const setMuted = useFocusModeStore((state) => state.setMuted);
  const setVolume = useFocusModeStore((state) => state.setVolume);
  const exit = useFocusModeStore((state) => state.exit);

  return (
    <Bar
      className="--docs--focus-mode-controls"
      role="toolbar"
      aria-label={t('Focus mode', {
        description: 'Accessible name of the small bar shown in focus mode',
      })}
    >
      <Label>
        <PixelTreeIcon width={16} height={16} />
        {t('Focus mode', {
          description: 'Label of the small bar shown in focus mode',
        })}
      </Label>
      <BarButton
        type="button"
        aria-pressed={isMuted}
        onClick={() => setMuted(!isMuted)}
        data-testid="focus-mode-mute"
      >
        {isMuted
          ? t('Music off', {
              description:
                'Focus mode toggle, shown while the music is muted; pressing it turns the music back on',
            })
          : t('Music on', {
              description:
                'Focus mode toggle, shown while the music plays; pressing it mutes the music',
            })}
      </BarButton>
      <Volume
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={isMuted ? 0 : volume}
        onChange={(event) => setVolume(Number(event.target.value))}
        aria-label={t('Music volume', {
          description: 'Accessible name of the focus mode volume slider',
        })}
        data-testid="focus-mode-volume"
      />
      <BarButton type="button" onClick={exit} data-testid="focus-mode-exit">
        {t('Exit', {
          description: 'Button leaving the focus mode',
        })}
        <Key>
          {t('Esc', {
            description:
              'Name of the Escape key, shown next to the Exit button',
          })}
        </Key>
      </BarButton>
    </Bar>
  );
};
