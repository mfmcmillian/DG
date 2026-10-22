// The hall's word about the playtest: for a while we are asking players what
// they think, a wearable says thank you, and these are the three steps. Shown
// once a visit over the hall until the hero has done all three or asks not to
// see it again; Settings can bring it back. Same dark card as the Gravecaller
// reveal, so it reads as the game speaking, not a pop-up from outside.

import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { MenuAction, menuColors } from './menuUi'
import { t } from './i18n'
import { COUNTED_SECTIONS, dismissFeedbackNotice, FEEDBACK_SECTIONS, feedbackNoticeOpen, getFeedbackStatus, hideFeedbackNotice } from './playtestFeedback'

const { white, muted, gold } = menuColors
const veil = Color4.create(0.01, 0.015, 0.025, 0.86)
const sheet = Color4.create(0.025, 0.035, 0.07, 0.98)
const doneGreen = Color4.create(0.45, 0.85, 0.5, 1)

export function FeedbackNotice({ width, height, scale: s }: { width: number; height: number; scale: number }) {
  if (!feedbackNoticeOpen()) return null
  const status = getFeedbackStatus()
  const cardWidth = Math.min(600 * s, width * 0.86)
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 0, top: 0 }, width, height,
    justifyContent: 'center', alignItems: 'center', pointerFilter: 'block' }}
    uiBackground={{ color: veil }}>
    <UiEntity uiTransform={{ width: cardWidth, padding: { top: 30 * s, bottom: 26 * s, left: 34 * s, right: 34 * s },
      flexDirection: 'column', alignItems: 'center', borderRadius: 10 * s, borderWidth: 2 * s, borderColor: gold, pointerFilter: 'block' }}
      uiBackground={{ color: sheet }}>
      <Label value={t('HELP SHAPE DUNGEONS OF ANTROM')} color={gold} font="serif" fontSize={15 * s} textAlign="middle-center" textWrap="nowrap"
        uiTransform={{ width: '100%', height: 22 * s, pointerFilter: 'none' }} />
      <Label value={t('A wearable for your feedback')} color={white} font="serif" fontSize={32 * s} textAlign="middle-center" textWrap="nowrap"
        uiTransform={{ width: '100%', height: 46 * s, margin: { top: 6 * s }, pointerFilter: 'none' }} />
      <Label value={t('For a little while we are asking players what they think of the game. As a thank-you for helping, you will receive a free wearable. Three steps, and two quick questions after each:')}
        color={muted} font="sans-serif" fontSize={14 * s} textAlign="middle-center" textWrap="wrap"
        uiTransform={{ width: '100%', height: 64 * s, margin: { top: 10 * s, bottom: 14 * s }, pointerFilter: 'none' }} />
      {COUNTED_SECTIONS.map((section, i) => {
        const done = status.done.includes(section)
        return <UiEntity key={`fb-step-${section}`} uiTransform={{ width: '100%', height: 30 * s, flexDirection: 'row', alignItems: 'center', pointerFilter: 'none' }}>
          <Label value={done ? '✓' : `${i + 1}.`} color={done ? doneGreen : gold} font="sans-serif" fontSize={16 * s} textAlign="middle-center" textWrap="nowrap"
            uiTransform={{ width: 30 * s, height: '100%', flexShrink: 0, pointerFilter: 'none' }} />
          <Label value={t(FEEDBACK_SECTIONS[section].step)} color={done ? doneGreen : white} font="sans-serif" fontSize={16 * s} textAlign="middle-left" textWrap="nowrap"
            uiTransform={{ flexGrow: 1, height: '100%', pointerFilter: 'none' }} />
        </UiEntity>
      })}
      <UiEntity uiTransform={{ width: '100%', flexDirection: 'row', justifyContent: 'center', alignItems: 'center', margin: { top: 22 * s }, pointerFilter: 'none' }}>
        <MenuAction id="feedback-notice-hide" text={t("Don't show this again")} onClick={hideFeedbackNotice} width={200} height={44} scale={s} fontSize={14} accent="gold" />
        <UiEntity uiTransform={{ width: 14 * s, pointerFilter: 'none' }} />
        <MenuAction id="feedback-notice-ok" text={t('Got it')} onClick={dismissFeedbackNotice} width={160} height={44} scale={s} fontSize={15} accent="gold" primary />
      </UiEntity>
    </UiEntity>
  </UiEntity>
}
