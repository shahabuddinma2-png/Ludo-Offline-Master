import React from 'react';
import { ColorPaletteEntry, TokenStyleId } from '../types/ludo';

interface TokenGraphicProps {
  styleId: TokenStyleId;
  palette: ColorPaletteEntry;
  uid: string;
  tokenIndex?: number; // 0..3
  className?: string;
}

export const TokenGraphic: React.FC<TokenGraphicProps> = ({
  styleId,
  palette,
  uid,
  tokenIndex = 0,
  className = 'w-full h-full',
}) => {
  const gradId = `tok-grad-${uid}`;

  // Resolve family-mix into one of the 4 human characters based on tokenIndex
  const resolvedStyle: TokenStyleId =
    styleId === 'family-mix'
      ? (['human-man', 'human-woman', 'human-boy', 'human-girl'][
          tokenIndex % 4
        ] as TokenStyleId)
      : styleId;

  const carVariant = tokenIndex % 4;

  return (
    <svg viewBox="0 0 40 40" className={className}>
      <defs>
        <radialGradient id={gradId} cx="35%" cy="30%" r="72%">
          <stop offset="0%" stopColor={palette.light} />
          <stop offset="65%" stopColor={palette.main} />
          <stop offset="100%" stopColor={palette.dark} />
        </radialGradient>
      </defs>

      {/* CAR FLEET (4 distinct vehicles colored for each house) */}
      {resolvedStyle === 'car-fleet' && (
        <>
          <circle cx="20" cy="20" r="17.5" fill="#FFFFFF" />
          <circle
            cx="20"
            cy="20"
            r="15.2"
            fill={palette.softBg}
            stroke={palette.main}
            strokeWidth="2"
          />

          {/* Variant 0: Sleek Sports Coupe */}
          {carVariant === 0 && (
            <g>
              <rect x="8.5" y="13" width="4" height="3.2" rx="1" fill="#1E293B" />
              <rect x="27.5" y="13" width="4" height="3.2" rx="1" fill="#1E293B" />
              <rect x="8.5" y="24" width="4" height="3.2" rx="1" fill="#1E293B" />
              <rect x="27.5" y="24" width="4" height="3.2" rx="1" fill="#1E293B" />
              <rect
                x="7"
                y="14.5"
                width="26"
                height="11"
                rx="4.5"
                fill={`url(#${gradId})`}
                stroke={palette.dark}
                strokeWidth="1"
              />
              <rect
                x="13"
                y="16"
                width="13.5"
                height="8"
                rx="2.5"
                fill="#E0F2FE"
                stroke={palette.dark}
                strokeWidth="0.8"
              />
              <rect x="16" y="16.8" width="7" height="6.4" rx="1.5" fill={palette.main} />
              <circle cx="31.5" cy="17.2" r="1.2" fill="#FEF08A" />
              <circle cx="31.5" cy="22.8" r="1.2" fill="#FEF08A" />
            </g>
          )}

          {/* Variant 1: Classic Side-Profile Sedan */}
          {carVariant === 1 && (
            <g>
              <path
                d="M7.5 23 L8.5 18.5 L13.5 14 H24 L29 18.5 L32.5 19.5 V23.5 H7.5 Z"
                fill={`url(#${gradId})`}
                stroke={palette.dark}
                strokeWidth="1"
                strokeLinejoin="round"
              />
              <path
                d="M14.3 15.3 H23.2 L26.5 18.5 H12.2 Z"
                fill="#E0F2FE"
              />
              <line x1="19" y1="15.3" x2="19" y2="18.5" stroke={palette.dark} strokeWidth="0.9" />
              <circle cx="13" cy="24.2" r="3" fill="#1E293B" />
              <circle cx="13" cy="24.2" r="1.3" fill="#E2E8F0" />
              <circle cx="27" cy="24.2" r="3" fill="#1E293B" />
              <circle cx="27" cy="24.2" r="1.3" fill="#E2E8F0" />
              <circle cx="31.4" cy="20.8" r="1.1" fill="#FEF08A" />
            </g>
          )}

          {/* Variant 2: Rugged Jeep / SUV */}
          {carVariant === 2 && (
            <g>
              <rect
                x="8"
                y="14"
                width="22.5"
                height="10.2"
                rx="2.5"
                fill={`url(#${gradId})`}
                stroke={palette.dark}
                strokeWidth="1"
              />
              <rect x="7" y="16" width="2" height="6" rx="0.8" fill="#1E293B" />
              <rect x="11.5" y="15.3" width="6.5" height="4.2" rx="0.8" fill="#E0F2FE" />
              <rect x="19.5" y="15.3" width="6.5" height="4.2" rx="0.8" fill="#E0F2FE" />
              <line x1="12" y1="13.2" x2="25" y2="13.2" stroke={palette.dark} strokeWidth="1.4" strokeLinecap="round" />
              <circle cx="13.5" cy="24.8" r="3.2" fill="#1E293B" />
              <circle cx="13.5" cy="24.8" r="1.4" fill="#E2E8F0" />
              <circle cx="26" cy="24.8" r="3.2" fill="#1E293B" />
              <circle cx="26" cy="24.8" r="1.4" fill="#E2E8F0" />
            </g>
          )}

          {/* Variant 3: Formula Racing Car */}
          {carVariant === 3 && (
            <g>
              <rect x="10.5" y="11" width="5" height="3.2" rx="1" fill="#1E293B" />
              <rect x="24.5" y="11" width="5" height="3.2" rx="1" fill="#1E293B" />
              <rect x="10.5" y="25.8" width="5" height="3.2" rx="1" fill="#1E293B" />
              <rect x="24.5" y="25.8" width="5" height="3.2" rx="1" fill="#1E293B" />
              <rect x="7" y="14.5" width="3.5" height="11" rx="1" fill={palette.dark} />
              <path
                d="M10 15.5 L31 17.5 L33.5 20 L31 22.5 L10 24.5 Z"
                fill={`url(#${gradId})`}
                stroke={palette.dark}
                strokeWidth="0.9"
                strokeLinejoin="round"
              />
              <ellipse cx="20.5" cy="20" rx="3.4" ry="2.2" fill="#1E293B" />
              <circle cx="20.5" cy="20" r="1.4" fill="#FFFFFF" />
              <rect x="30.5" y="16" width="2.5" height="8" rx="0.8" fill={palette.light} />
            </g>
          )}
        </>
      )}

      {/* HUMAN 1: MAN (পুরুষ) */}
      {resolvedStyle === 'human-man' && (
        <>
          <circle cx="20" cy="20" r="17.5" fill="#FFFFFF" />
          <circle
            cx="20"
            cy="20"
            r="15.2"
            fill={`url(#${gradId})`}
            stroke={palette.dark}
            strokeWidth="1.2"
          />
          {/* Shoulders / Shirt */}
          <path
            d="M10.5 31 C11.5 25.5 15.2 24 20 24 C24.8 24 28.5 25.5 29.5 31"
            fill={palette.dark}
            stroke="#FFFFFF"
            strokeWidth="1.2"
          />
          {/* White Collar V */}
          <polygon points="17.2,24.2 20,28.5 22.8,24.2" fill="#FFFFFF" />
          {/* Head */}
          <circle cx="20" cy="17.5" r="5.6" fill="#FCD5B5" />
          {/* Hair */}
          <path
            d="M14.2 16.5 C14.5 11.8 25.5 11.8 25.8 16.5 C24 14.5 16 14.5 14.2 16.5 Z"
            fill="#1E293B"
          />
          {/* Eyes & Mustache */}
          <circle cx="18.1" cy="17.3" r="0.8" fill="#1E293B" />
          <circle cx="21.9" cy="17.3" r="0.8" fill="#1E293B" />
          <path d="M17.8 20.2 Q20 19.2 22.2 20.2" stroke="#1E293B" strokeWidth="1.2" strokeLinecap="round" fill="none" />
          <path d="M18.2 21.4 Q20 22.4 21.8 21.4" stroke="#9A3412" strokeWidth="0.9" strokeLinecap="round" fill="none" />
        </>
      )}

      {/* HUMAN 2: WOMAN (নারী) */}
      {resolvedStyle === 'human-woman' && (
        <>
          <circle cx="20" cy="20" r="17.5" fill="#FFFFFF" />
          <circle
            cx="20"
            cy="20"
            r="15.2"
            fill={`url(#${gradId})`}
            stroke={palette.dark}
            strokeWidth="1.2"
          />
          {/* Flowing Hair Back */}
          <path
            d="M12.5 24 C12 14.5 14.5 10.5 20 10.5 C25.5 10.5 28 14.5 27.5 24 Z"
            fill="#1E293B"
          />
          {/* Shoulders / Saree-Dress */}
          <path
            d="M10.8 31 C12 25.6 15.4 24 20 24 C24.6 24 28 25.6 29.2 31"
            fill={palette.dark}
            stroke="#FFFFFF"
            strokeWidth="1.2"
          />
          <path d="M15.5 24.5 L20 28.5 L24.5 24.5" fill="none" stroke="#FDE68A" strokeWidth="1.2" />
          {/* Head */}
          <circle cx="20" cy="17.5" r="5.3" fill="#FCD5B5" />
          {/* Hair Parting */}
          <path
            d="M14.7 16.5 C16 12.5 20 12.5 20 13.8 C20 12.5 24 12.5 25.3 16.5 C23.5 14.5 16.5 14.5 14.7 16.5 Z"
            fill="#1E293B"
          />
          {/* Bindi + Eyes + Smile */}
          <circle cx="20" cy="15.6" r="0.7" fill="#DC2626" />
          <circle cx="18.1" cy="17.6" r="0.75" fill="#1E293B" />
          <circle cx="21.9" cy="17.6" r="0.75" fill="#1E293B" />
          <path d="M18.2 20.3 Q20 21.6 21.8 20.3" stroke="#9A3412" strokeWidth="1" strokeLinecap="round" fill="none" />
        </>
      )}

      {/* HUMAN 3: BOY CHILD (বাচ্চা - ছেলে) */}
      {resolvedStyle === 'human-boy' && (
        <>
          <circle cx="20" cy="20" r="17.5" fill="#FFFFFF" />
          <circle
            cx="20"
            cy="20"
            r="15.2"
            fill={`url(#${gradId})`}
            stroke={palette.dark}
            strokeWidth="1.2"
          />
          {/* Tee Shirt */}
          <path
            d="M12 31 C13 26.2 15.8 24.8 20 24.8 C24.2 24.8 27 26.2 28 31"
            fill={palette.dark}
            stroke="#FFFFFF"
            strokeWidth="1.2"
          />
          {/* Head */}
          <circle cx="20" cy="18.8" r="5.4" fill="#FDE0C8" />
          {/* Playful Cap */}
          <path
            d="M14.3 17 C14.8 11.8 25.2 11.8 25.7 17 Z"
            fill="#FFFFFF"
            stroke={palette.dark}
            strokeWidth="1"
          />
          <path d="M14 17 H27.5" stroke={palette.dark} strokeWidth="1.8" strokeLinecap="round" />
          {/* Eyes & Big Smile */}
          <circle cx="18" cy="19" r="0.85" fill="#1E293B" />
          <circle cx="22" cy="19" r="0.85" fill="#1E293B" />
          <path d="M18 21.3 Q20 23 22 21.3" stroke="#9A3412" strokeWidth="1.1" strokeLinecap="round" fill="none" />
        </>
      )}

      {/* HUMAN 4: GIRL CHILD (বাচ্চা - মেয়ে) */}
      {resolvedStyle === 'human-girl' && (
        <>
          <circle cx="20" cy="20" r="17.5" fill="#FFFFFF" />
          <circle
            cx="20"
            cy="20"
            r="15.2"
            fill={`url(#${gradId})`}
            stroke={palette.dark}
            strokeWidth="1.2"
          />
          {/* Twin Pigtails */}
          <circle cx="13.2" cy="18.2" r="2.7" fill="#1E293B" />
          <circle cx="26.8" cy="18.2" r="2.7" fill="#1E293B" />
          <circle cx="14.5" cy="16" r="1.2" fill="#FEF08A" />
          <circle cx="25.5" cy="16" r="1.2" fill="#FEF08A" />
          {/* Dress */}
          <path
            d="M12 31 C13 26.2 15.8 24.8 20 24.8 C24.2 24.8 27 26.2 28 31"
            fill={palette.dark}
            stroke="#FFFFFF"
            strokeWidth="1.2"
          />
          {/* Head */}
          <circle cx="20" cy="18.6" r="5.3" fill="#FDE0C8" />
          {/* Bangs */}
          <path
            d="M14.7 17.6 C15.2 12.8 24.8 12.8 25.3 17.6 C23 15.8 17 15.8 14.7 17.6 Z"
            fill="#1E293B"
          />
          {/* Eyes & Smile */}
          <circle cx="18" cy="18.9" r="0.85" fill="#1E293B" />
          <circle cx="22" cy="18.9" r="0.85" fill="#1E293B" />
          <circle cx="16.4" cy="20.2" r="0.9" fill="rgba(244,63,94,0.35)" />
          <circle cx="23.6" cy="20.2" r="0.9" fill="rgba(244,63,94,0.35)" />
          <path d="M18.2 21.1 Q20 22.8 21.8 21.1" stroke="#9A3412" strokeWidth="1.1" strokeLinecap="round" fill="none" />
        </>
      )}

      {resolvedStyle === 'classic-pawn' && (
        <>
          <circle cx="20" cy="20" r="17" fill="#FFFFFF" />
          <circle
            cx="20"
            cy="20"
            r="14.5"
            fill={`url(#${gradId})`}
            stroke={palette.dark}
            strokeWidth="1.2"
          />
          <circle
            cx="20"
            cy="19.5"
            r="7.5"
            fill="rgba(255,255,255,0.22)"
            stroke="#FFFFFF"
            strokeWidth="1.8"
          />
          <circle cx="17" cy="15.5" r="2.2" fill="rgba(255,255,255,0.78)" />
        </>
      )}

      {resolvedStyle === 'royal-crown' && (
        <>
          <circle cx="20" cy="20" r="17" fill="#FEF3C7" />
          <circle
            cx="20"
            cy="20"
            r="14.5"
            fill={`url(#${gradId})`}
            stroke={palette.dark}
            strokeWidth="1.2"
          />
          <path
            d="M11.5 25.5 L13.2 15 L17.3 19.2 L20 13 L22.7 19.2 L26.8 15 L28.5 25.5 Z"
            fill="#FFFBEB"
            stroke={palette.dark}
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <rect x="12" y="26.5" width="16" height="2.2" rx="1" fill="#FDE68A" />
        </>
      )}

      {resolvedStyle === 'jewel-crest' && (
        <>
          <polygon points="20,2 35,11 35,29 20,38 5,29 5,11" fill="#FFFFFF" />
          <polygon
            points="20,4.5 32.5,12 32.5,28 20,35.5 7.5,28 7.5,12"
            fill={`url(#${gradId})`}
            stroke={palette.dark}
            strokeWidth="1"
          />
          <polygon
            points="20,9.5 27.5,20 20,30.5 12.5,20"
            fill="rgba(255,255,255,0.36)"
            stroke="#FFFFFF"
            strokeWidth="1.4"
          />
          <circle cx="20" cy="20" r="2.6" fill="#FFFFFF" />
        </>
      )}

      {resolvedStyle === 'star-medallion' && (
        <>
          <circle cx="20" cy="20" r="17" fill="#FFFFFF" />
          <circle
            cx="20"
            cy="20"
            r="14.5"
            fill={`url(#${gradId})`}
            stroke={palette.dark}
            strokeWidth="1.2"
          />
          <circle
            cx="20"
            cy="20"
            r="11.8"
            fill="none"
            stroke="rgba(255,255,255,0.45)"
            strokeWidth="1"
            strokeDasharray="2 2"
          />
          <polygon
            points="20,9.5 22.8,16.2 29.8,16.8 24.4,21.4 26.2,28.5 20,24.6 13.8,28.5 15.6,21.4 10.2,16.8 17.2,16.2"
            fill="#FFFFFF"
            stroke={palette.dark}
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
        </>
      )}

      {resolvedStyle === 'lotus-petal' && (
        <>
          <circle cx="20" cy="20" r="17" fill="#FFFDF8" />
          <circle
            cx="20"
            cy="20"
            r="14.5"
            fill={`url(#${gradId})`}
            stroke={palette.dark}
            strokeWidth="1.2"
          />
          <path
            d="M20 10.5 C23 15 23.5 20.5 20 25.5 C16.5 20.5 17 15 20 10.5 Z"
            fill="#FFFFFF"
          />
          <path
            d="M20 25.5 C23.5 23 27.5 19.5 28 14.5 C24 15.5 21.5 19 20 25.5 Z"
            fill="rgba(255,255,255,0.88)"
          />
          <path
            d="M20 25.5 C16.5 23 12.5 19.5 12 14.5 C16 15.5 18.5 19 20 25.5 Z"
            fill="rgba(255,255,255,0.88)"
          />
          <path
            d="M12.5 25.8 Q20 28.8 27.5 25.8"
            fill="none"
            stroke="#FDE68A"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </>
      )}

      {resolvedStyle === 'royal-castle' && (
        <>
          <rect x="4" y="4" width="32" height="32" rx="9" fill="#FFFFFF" />
          <rect
            x="6.2"
            y="6.2"
            width="27.6"
            height="27.6"
            rx="7"
            fill={`url(#${gradId})`}
            stroke={palette.dark}
            strokeWidth="1.2"
          />
          <path
            d="M12.5 13 h3 v2.5 h3 V13 h3 v2.5 h3 V13 h3 v5.5 l-1.5 1.5 v8 h-12 v-8 L12.5 18.5 Z"
            fill="#FFFFFF"
            stroke={palette.dark}
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
        </>
      )}

      {resolvedStyle === 'warrior-shield' && (
        <>
          <path
            d="M20 3 L34 8.5 V20 C34 28.5 27.5 34.5 20 37.5 C12.5 34.5 6 28.5 6 20 V8.5 Z"
            fill="#FFFFFF"
          />
          <path
            d="M20 5.5 L31.6 10.2 V19.8 C31.6 27 26.2 32 20 34.8 C13.8 32 8.4 27 8.4 19.8 V10.2 Z"
            fill={`url(#${gradId})`}
            stroke={palette.dark}
            strokeWidth="1"
          />
          <path
            d="M14 14.5 L20 20.5 L26 14.5 M14 20.5 L20 26.5 L26 20.5"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}

      {resolvedStyle === 'sun-chakra' && (
        <>
          <circle cx="20" cy="20" r="17" fill="#FFFFFF" />
          <circle
            cx="20"
            cy="20"
            r="14.5"
            fill={`url(#${gradId})`}
            stroke={palette.dark}
            strokeWidth="1.2"
          />
          <g stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round">
            <line x1="20" y1="9" x2="20" y2="14" />
            <line x1="20" y1="26" x2="20" y2="31" />
            <line x1="9" y1="20" x2="14" y2="20" />
            <line x1="26" y1="20" x2="31" y2="20" />
            <line x1="12.2" y1="12.2" x2="15.8" y2="15.8" />
            <line x1="24.2" y1="24.2" x2="27.8" y2="27.8" />
            <line x1="27.8" y1="12.2" x2="24.2" y2="15.8" />
            <line x1="15.8" y1="24.2" x2="12.2" y2="27.8" />
          </g>
          <circle
            cx="20"
            cy="20"
            r="5"
            fill="#FFFBEB"
            stroke={palette.dark}
            strokeWidth="1"
          />
        </>
      )}
    </svg>
  );
};
