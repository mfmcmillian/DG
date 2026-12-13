import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { connectionNotice, connectionReportState, dismissConnectionReport, reportConnectionBug, retryConnectionProbe } from './multiplayer'
import { heroLoadProblem, retryHeroLoad } from './heroSave'
import { MenuAction } from './menuUi'

export function ConnectionReportUi() {
  const report = connectionReportState()
  const notice = connectionNotice()
  const problem = heroLoadProblem()
  if (!report.open && !notice && !problem) return null
  return <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 12, left: '25%' }, width: '50%',
    padding: 14, flexDirection: 'column', alignItems: 'center', pointerFilter: 'block' }}
    uiBackground={{ color: Color4.create(.035, .045, .06, .98) }}>
    <Label value={notice || (report.open ? 'Connection recovered' : 'Champion loading delayed')}
      fontSize={20} color={Color4.create(.85,.7,.4,1)} uiTransform={{ width: '100%', height: 44 }} />
    {(report.open || problem) && <Label value={report.status || problem || 'The game server stopped responding. Please report this bug.'}
      fontSize={16} textWrap="wrap" uiTransform={{ width: '100%', height: 54 }} />}
    {report.open && <Label value={`Report code: ${report.code}`} fontSize={13} uiTransform={{ width: '100%', height: 22 }} />}
    <UiEntity uiTransform={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', width: '100%' }}>
      {report.open && !report.status && <MenuAction id="connection-report" text="Report this bug" onClick={reportConnectionBug} width={170} height={42} scale={1} primary />}
      <MenuAction id="connection-retry" text="Retry connection" onClick={() => { retryConnectionProbe(); retryHeroLoad() }} width={170} height={42} scale={1} />
      {report.open && <MenuAction id="connection-dismiss" text="Dismiss" onClick={dismissConnectionReport} width={100} height={42} scale={1} />}
    </UiEntity>
    {report.status.startsWith('Report queued') && <Label value="If you must reload, take a screenshot of this report code first."
      fontSize={13} textWrap="wrap" uiTransform={{ width: '100%', height: 32 }} />}
  </UiEntity>
}
