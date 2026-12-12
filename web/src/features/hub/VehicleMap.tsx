import type { GameState } from '../../core/state/gameState'
import type { ContentIndex } from '../../core/content/contentIndex'
import { investigationLead } from '../investigation/leads'

const targets = [
  { id: 's210', name: '제동 기록', side: 'front' },
  { id: 's220', name: '후방 카메라', side: 'rear' },
  { id: 's230', name: '정비 이력', side: 'service' },
]

interface MapProps {
  state: GameState
  index: ContentIndex
  active: boolean
  enter: (id: string) => void
}

export function VehicleMap({ state, index, active, enter }: MapProps) {
  return <div className="vehicle-map" role="group" aria-label="NV-017 차량 조사 지도">
    <svg viewBox="0 0 1000 278" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="bodywork" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="#597487"/><stop offset=".17" stopColor="#24394d"/>
          <stop offset=".52" stopColor="#11263a"/><stop offset=".84" stopColor="#24394d"/><stop offset="1" stopColor="#6b8397"/>
        </linearGradient>
        <linearGradient id="glass">
          <stop stopColor="#0a1e2b"/><stop offset=".42" stopColor="#254960"/><stop offset=".45" stopColor="#163348"/><stop offset="1" stopColor="#071724"/>
        </linearGradient>
        <linearGradient id="sensor">
          <stop stopColor="#67e2d0" stopOpacity=".4"/><stop offset="1" stopColor="#67e2d0" stopOpacity="0"/>
        </linearGradient>
      </defs>
      <g fill="none" stroke="#58738a" opacity=".45">
        <path d="M0 139H1000 M500 0V278" strokeDasharray="7 10"/>
        <path d="M222 22H241M222 22V41M778 22H759M778 22V41M222 256H241M222 256V237M778 256H759M778 256V237"/>
      </g>
      <path d="M738 139L897 64V214Z" fill="url(#sensor)"/>
      <g fill="none" stroke="#59c4bf" strokeWidth="1.6">
        {[26,48,70].map(r => <path key={r} d={`M${730+r} ${139-r*.48}q${r*.24} ${r*.48} 0 ${r*.96}`}/>)}
      </g>
      <g stroke="#7993a5" strokeWidth="1.4">
        {[312,626].flatMap(x => [37,217].map(y =>
          <rect key={x+'-'+y} x={x} y={y} width="78" height="24" fill="#050e18" rx="7"/>))}
        <path fill="url(#bodywork)" d="M264 88Q268 59 307 53L415 43H658Q715 43 729 64Q741 89 741 139T729 214Q715 235 658 235H415L307 225Q268 219 264 190Q255 139 264 88Z"/>
        <path d="M359 56L426 49H626L702 57L637 77H430ZM359 222L426 229H626L702 221L637 201H430Z" fill="#07131e"/>
        <path d="M431 65Q380 139 431 213L370 202Q339 139 370 76Z M623 67Q650 139 623 211L686 193Q712 139 686 85Z" fill="url(#glass)"/>
        <path d="M357 73L284 90Q269 139 284 188L357 205Q317 139 357 73Z" fill="none"/>
        <rect x="447" y="83" width="154" height="112" rx="26" fill="#101f2e"/>
        <path d="M416 48L395 26L381 29L391 47M416 230L395 252L381 249L391 231" fill="#294357"/>
      </g>
      <g fill="none" strokeLinecap="round" strokeWidth="5">
        <path d="M272 94Q276 65 316 61M272 184Q276 213 316 217" stroke="#d1f2ff"/>
        <path d="M725 76L733 109M725 202L733 169" stroke="#ec996e"/>
      </g>
      <g fill="none" stroke="#8bdaca" strokeWidth="1.5">
        <path d="M325 98H239L202 67H143 M702 139H881 M508 179L545 250H746L787 218H892"/>
        <path d="M325 98V139H702M508 139V179" opacity=".52" strokeDasharray="3 6"/>
        {[[325,98],[702,139],[508,179]].map(([x,y]) =>
          <g key={x}><circle cx={x} cy={y} r="12" fill="#103636"/><circle cx={x} cy={y} r="5" fill="#9df6df"/></g>)}
      </g>
    </svg>
    <span className="vehicle-map__plate" aria-hidden="true">NV-017</span>
    {targets.map(({id, name, side}) => {
      const lead = investigationLead(id, state, index)
      return <button key={id} data-vehicle-target={id} data-complete={lead.completed && !lead.followUp}
        type="button" className={'vehicle-target vehicle-target--' + side}
        disabled={!active || lead.locked} onClick={() => enter(id)}>
        <span>{lead.followUp ? '추가 질문' : lead.completed ? '확인' : '조사'}</span>
        {name}
      </button>
    })}
  </div>
}
