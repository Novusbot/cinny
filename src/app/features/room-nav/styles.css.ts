/*
Cinny Project
Copyright 2021-present Ajay Bura
SPDX-License-Identifier: AGPL-3.0-only
https://cinny.in

Please see LICENSE file in root of repository for full details.
*/

import { style } from '@vanilla-extract/css';
import { color, config, toRem } from 'folds';

export const CategoryButton = style({
  flexGrow: 1,
});
export const CategoryButtonIcon = style({
  opacity: config.opacity.P400,
});

export const ThreadNavItems = style({
  marginLeft: toRem(27.5),
  marginBottom: config.space.S100,

  position: 'relative',

  selectors: {
    '&::before': {
      content: '',
      display: 'block',
      borderLeft: `${config.borderWidth.B500} solid ${color.Background.ContainerLine}`,

      position: 'absolute',
      top: 0,
      left: toRem(-8),
      bottom: toRem(20),
    },
  },
});

export const ThreadNavItem = style({
  position: 'relative',
  minHeight: toRem(28),
  paddingLeft: toRem(4),

  selectors: {
    '&::before': {
      content: '',
      display: 'block',
      border: `0 solid ${color.Background.ContainerLine}`,
      borderLeftWidth: config.borderWidth.B500,
      borderBottomWidth: config.borderWidth.B500,

      borderBottomLeftRadius: toRem(4),
      width: toRem(8),
      height: toRem(8),

      position: 'absolute',
      top: '50%',
      left: toRem(-8),
      transform: `translateY(calc(-50% - ${toRem(3)}))`,
    },
  },
});

export const ThreadViewMoreChip = style({
  marginLeft: toRem(8),
  marginBottom: config.space.S200,
});

export const RoomTile = style({
  position: 'relative',
  paddingTop: '8px',
  paddingBottom: '10px',
  selectors: {
    '&::after': {
      content: "''",
      position: 'absolute',
      bottom: 0,
      right: 0,
      left: '56px',
      height: '1px',
      backgroundColor: 'rgba(128, 128, 128, 0.15)',
    },
  },
});

export const MessagePreview = style({
  display: '-webkit-box',
  WebkitLineClamp: 2,
  WebkitBoxOrient: 'vertical',
  overflow: 'hidden',
  fontSize: toRem(12.5),
  fontWeight: config.fontWeight.W400,
  lineHeight: 1.25,
  marginTop: '2px',
  wordBreak: 'break-word',
});

export const PreviewText = style({
  color: '#8E8E93',
  opacity: 0.75,
  fontWeight: config.fontWeight.W400,
});

export const SenderPrefix = style({
  color: '#8E8E93',
  fontWeight: config.fontWeight.W400,
});

export const SenderName = style({
  color: '#8E8E93',
  fontWeight: config.fontWeight.W400,
});

export const SenderAvatar = style({
  width: '16px',
  height: '16px',
  borderRadius: '50%',
  objectFit: 'cover',
  display: 'inline-block',
  verticalAlign: 'sub',
  marginRight: '4px',
  flexShrink: 0,
});

export const SenderInitials = style({
  width: '16px',
  height: '16px',
  borderRadius: '50%',
  backgroundColor: 'rgba(128, 128, 128, 0.25)',
  color: color.Background.OnContainer,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontSize: '9px',
  fontWeight: config.fontWeight.W600,
  lineHeight: 1,
  verticalAlign: 'sub',
  marginRight: '4px',
  flexShrink: 0,
});

export const MetaColumn = style({
  alignSelf: 'stretch',
  marginLeft: 'auto',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-end',
  justifyContent: 'space-between',
  flexShrink: 0,
  paddingTop: toRem(2),
  paddingBottom: toRem(2),
});

export const Timestamp = style({
  fontSize: toRem(11),
  lineHeight: 1.2,
  color: '#8E8E93',
  whiteSpace: 'nowrap',
  flexShrink: 0,
});
