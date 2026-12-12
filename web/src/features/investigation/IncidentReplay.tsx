import { useEffect, useState } from 'react'
import type { ContentIndex } from '../../core/content/contentIndex'
import type { GameState } from '../../core/state/gameState'
import { Sources, ZoomFrame } from './EvidenceTrail'

const moments = [
  { id: 'detect', label: '보행자 판정', image: 'ev_front_base', related: ['ev03','ev04'] },
  { id: 'request', label: '긴급제동 요청', image: 'ev_front_base', related: ['ev09'] },
  { id: 'limit', label: '후방 입력과 강도 제한', image: 'ev_rear_empty', related: ['ev12','ev13','ev14'] },
  { id: 'weak_apply', label: '약한 감속', image: 'ev_cabin_base', related: ['ev05'] },
  { id: 'strong_apply', label: '강한 감속', image: 'cg_emergency_before', related: ['ev05','ev10'] },
  { id: 'impact', label: '충돌', image: '', related: ['ev08'] },
]

function recording(index: ContentIndex) {
  const { kinematics: data, eventLog } = index.graph
  return moments.map(moment => {
    const event = eventLog.find(item => item.id === moment.id)!
    const before = -event.relativeMs / 1000
    const strong = Math.max(0, data.strongDurationSeconds - before)
    const weak = Math.min(data.weakDurationSeconds, Math.max(0, data.weakDurationSeconds + data.strongDurationSeconds - before))
    const speed = data.speedKmh - 3.6 * (weak * data.weakDeceleration + strong * data.strongDeceleration)
    return {
      ...moment, before, speed, time: before.toFixed(2),
      ids: [event.firstEvidenceId, ...moment.related],
    }
  })
}

export function ReplayTrace({ index, pin }: { index: ContentIndex; pin: number }) {
  const rows = recording(index)
  const first = rows[0]!
  const now = rows[pin] ?? first
  const range = first.speed - index.graph.kinematics.historicalImpactKmh
  const points = rows.map(row => ({
    x: 8 + 344 * (1 - row.before / first.before),
    y: 7 + 44 * (first.speed - row.speed) / range,
  }))
  const cursor = points[pin] ?? points[0]!
  const line = points.map(p => p.x + ',' + p.y)
  return <div className="replay-trace" aria-label="사고 직전 속도 변화">
    <div><span>추정 속도</span><strong>{now.speed.toFixed(1)} km/h</strong></div>
    <svg viewBox="0 0 360 60" role="img" aria-label={now.label + ' 시점의 속도선'}>
      <path d="M8 7H352M8 29H352M8 51H352" stroke="#2c4655" strokeDasharray="4 4" />
      <polyline points={line.join(' ')} stroke="#4a6879" fill="none" strokeWidth={2} />
      <polyline points={line.slice(0,pin+1).join(' ')} stroke="#6de2cd" fill="none" strokeWidth={3} />
      <path d={'M' + cursor.x + ' 2V58'} stroke="#ffc16d" strokeDasharray="3 3" />
      <circle cx={cursor.x} cy={cursor.y} r="4.5" fill="#ffcc87" />
    </svg>
    <div><span>{first.time}초 전</span><span>충돌 시점</span></div>
  </div>
}

export function IncidentReplay({ state, index, initial = 0 }: {state: GameState; index: ContentIndex; initial?: number}) {
  const rows = recording(index)
  const last = rows.length - 1
  const [pin, setPin] = useState(initial)
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    if (!playing) return
    const pause = () => { if (document.hidden) setPlaying(false) }
    const timer = window.setTimeout(() => {
      if (document.hidden || pin + 1 >= last) setPlaying(false)
      if (!document.hidden) setPin(Math.min(pin + 1, last))
    }, 1700)
    document.addEventListener('visibilitychange', pause)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', pause)
    }
  }, [playing, pin, last])
  const select = (position: number) => {
    setPlaying(false)
    setPin(position)
  }
  const { label, time, image, ids, id } = rows[pin]!
  const clock = pin === last ? '충돌 시점' : '충돌 ' + time + '초 전'
  const traceNotes = [
    '전방 카메라가 보행자를 인식했다. 차량의 분류 점수는 94.7%였다.',
    '차량이 긴급제동을 요청했다. 요청값은 −8.1 m/s²였다.',
    '조정기가 후방 신호를 근거로 −2.0 m/s²까지만 허용했다.',
    '차내 경고가 켜진 뒤 속도선이 완만하게 내려가기 시작했다.',
    '0.54초 전 제한이 풀렸다. 작동 지연 뒤 실제 감속이 약 −6.2 m/s²에 달했다.',
    '차량이 횡단보도에 도달했다. 여기서 주행 기록이 끝난다.',
  ]
  return <section className="case-replay" data-moment={id}>
    <div>
      <div className="case-frame" onClick={() => setPlaying(false)}>
        {image && <ZoomFrame key={id} image={image} label={label} focus="58% 46%"
          marked={pin <= 2 || (pin === 3 && !!state.getBranchValue('s120_warning'))} />}
        <strong aria-live="polite">{clock} · {label}</strong>
      </div>
      <ReplayTrace index={index} pin={pin} />
      <div className="case-controls trial-controls">
        <button type="button" className="anl-button" onClick={() => {
          if (pin === last) setPin(0)
          setPlaying(!playing)
        }}>{playing ? '멈춤' : '기록 순서대로 재생'}</button>
        <button type="button" className="anl-button" onClick={() => select(0)}>처음으로</button>
      </div>
    </div>
    <div>
      <input type="range" min={0} max={last} value={pin} aria-label="사고 재구성 시각"
        aria-valuetext={clock + ' · ' + label}
        onChange={event => select(event.currentTarget.valueAsNumber)} />
      <div className="case-controls">
        {rows.map((row,i) => <button key={row.id} className="anl-candidate" type="button"
          aria-pressed={pin === i} onClick={() => select(i)}>{row.time}초 · {row.label}</button>)}
      </div>
      <p className="replay-fact">{traceNotes[pin]}</p>
      {pin === 0 && state.getBranchValue('s110_signal') && <p className="pin-text">현장에서 맞춘 보행 신호 · 충돌 당시 통행 허용</p>}
      {pin === 2 && state.isTopicVisited('s220_radar_restored') && <p className="pin-text">복원한 전송 기록 · 같은 순간에 센서 경고도 전달됨</p>}
      {pin === 3 && state.getBranchValue('s120_warning') && <p className="pin-text">승객이 찍은 경고 · 약한 감속보다 0.05초 앞섰다.</p>}
      {pin === 4 && state.isPuzzleSolved('p05') && <p className="pin-text">수첩의 두 구간 · 제동 요청에서 강한 감속까지 1.36초</p>}
      <div key={id} onClickCapture={() => setPlaying(false)}>
        <Sources state={state} index={index} ids={ids} />
      </div>
    </div>
  </section>
}
