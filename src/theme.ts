// Shared design tokens, lifted from the values already used across the screens.
// New code should import these; existing screens keep their inline values until
// they are touched for other reasons.

export const colors = {
  bg: '#0c0c0c',
  surface: '#141414',
  raised: '#1c1c1c',
  border: '#2a2a2a',
  borderLoud: '#383838',

  text: '#efefef',
  textMuted: '#888888',
  textFaint: '#505050',

  gold: '#c4a882',
  goldDeep: '#8a6840',
  goldWash: '#1a1410',

  green: '#3ecf8e',
  greenWash: '#091f14',
  amber: '#f5a623',
  amberWash: '#1c1100',
  violet: '#a78bfa',
  violetWash: '#130f1e',
  blue: '#60a5fa',
  blueWash: '#0c1a2e',
} as const

export const fonts = {
  display: 'BebasNeue_400Regular',
  serif: 'PlayfairDisplay_600SemiBold',
  serifRegular: 'PlayfairDisplay_400Regular',
  serifItalic: 'PlayfairDisplay_400Regular_Italic',
  sans: 'DMSans_400Regular',
  sansMedium: 'DMSans_500Medium',
  mono: 'DMMono_400Regular',
  monoMedium: 'DMMono_500Medium',
} as const

/** A question with no entry and no session for this many days has gone quiet. */
export const DORMANT_AFTER_DAYS = 14
