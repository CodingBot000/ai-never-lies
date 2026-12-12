import { useEffect, useState } from 'react'
import type { GameSessionApi } from '../../app/useGameSession'
import type { ContentIndex } from '../../core/content/contentIndex'
import type { GameState } from '../../core/state/gameState'
import { assetUrl } from '../../shared/assets/assetCatalog'
import { Sources } from '../investigation/SceneInvestigation'

interface RecordsProps {
  api: GameSessionApi
  index: ContentIndex
  state: GameState
}

export function BrakeTimeline({ api, index, state }: RecordsProps) {
  const draft = state.getDraft('p05', false)
  const marks = draft?.placedCards ?? []
  const marked = (key: string) => marks.some((card) => card.value === key)
  const offset = Number(marks.find((card) => card.slot === 'offset')?.value ?? (marked('impact') ? 0 : -1))
  const aligned = offset === 0
  const weak = marked('weak_apply')
  const strong = marked('strong_apply')
  const setOffset = (value: number) => api.run('PlaceCard', { slot: 'offset', value: String(value) })
  const pin = (id: string) => api.run('PlaceCard', { slot: 'pin_' + id, value: id })
  const interval = index.graph.kinematics.requestToStrongMs / 1000
  return <div className="brake-study">
    <div className="case-frame">
      <img src={assetUrl('ev_front_base') ?? undefined} alt="횡단보도에 접근하는 차량의 시야" />
      <strong>NV-017 · 충돌 직전 주행 기록</strong>
    </div>
    <section className="case-paper">
      <div className="brake-clocks">
        <div>판단 기록 <span>충돌</span></div>
        <div style={{ transform: 'translateX(' + offset * 12 + '%)' }}>속도 기록 <span>충돌</span></div>
      </div>
      <input type="range" min={-1} max={1} step={1} aria-label="두 기록의 충돌 시각 정렬"
        aria-valuetext={aligned ? '시각 일치' : offset < 0 ? '앞쪽' : '뒤쪽'} value={offset}
        onChange={(event) => setOffset(event.currentTarget.valueAsNumber)} />
      {!aligned && <button type="button" className="anl-button" onClick={() => setOffset(0)}>두 충돌 지점 맞추기</button>}
      <p role="status">{!aligned ? '막대를 옮겨 두 충돌 표시를 맞춰 보세요.' :
        strong && weak ? '경고를 들은 때와 몸이 쏠린 때가 달랐습니다. 두 구간을 수첩에 붙이세요.' :
        strong ? '강한 감속 앞의 완만한 구간에도 변화가 있나요?' :
        weak ? '속도가 더 가파르게 줄어든 구간을 짚어 보세요.' : '시각 일치 · 속도선의 기울기가 다른 두 구간을 눌러 보세요.'}</p>
    </section>
    {aligned && <section className="case-paper brake-study__chart">
      <strong>보행자 판정 1.84초 전 → 긴급제동 요청 1.82초 전</strong>
      <div className="speed-trace" aria-label="제동 요청 직후부터 충돌까지 속도 변화">
        <button type="button" aria-pressed={weak} data-pin="weak_apply" onClick={() => pin('weak_apply')}>
          {weak ? '1.74초 전 · 약한 감속' : '완만한 구간'}
        </button>
        <button type="button" aria-pressed={strong} data-pin="strong_apply" onClick={() => pin('strong_apply')}>
          {strong ? '0.46초 전 · 강한 감속' : '가파른 구간'}
        </button>
      </div>
      <div className="case-controls speed-caption"><span>47.0 km/h</span><span>충돌 · 27.5 km/h</span></div>
      {strong && <p>요청부터 강한 감속까지 <strong>{interval}초</strong></p>}
      {weak && strong && <blockquote>강나리　“몸이 앞으로 쏠리거나 하는 게 없었어요. 마지막 순간 전까지는요.”</blockquote>}
      <Sources state={state} index={index} ids={['ev06','ev08','ev09']} />
    </section>}
  </div>
}

export function TrialDistance({ caseId, index }: { caseId: string; index: ContentIndex }) {
  const data = index.graph.kinematics
  const distance = data.historicalDistanceMeters
  const stopped = caseId === 'gate_restored'
  const blocked = caseId === 'dispatch_blocked'
  const end = stopped ? data.fullBrakeStopMeters : distance
  const percent = (meters: number) => (meters / distance * 100) + '%'
  const v = data.speedKmh / 3.6
  const coast = data.actuatorDelaySeconds
  const weak = stopped ? 0 : data.weakDurationSeconds
  const duration = coast + weak + (stopped ? v / data.strongDeceleration : data.strongDurationSeconds)
  const [time, setTime] = useState(duration)
  const [startAt, setStartAt] = useState(0)
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    if (!playing) return
    const start = performance.now() - startAt * 2000
    let frame = 0
    const tick = (now: number) => {
      const elapsed = Math.min(duration, Math.max(0, (now - start) / 2000))
      setTime(elapsed)
      if (elapsed >= duration) setPlaying(false)
      else frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    const pause = () => { if (document.hidden) setPlaying(false) }
    document.addEventListener('visibilitychange', pause)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', pause)
    }
  }, [playing, duration, startAt])
  const duringWeak = Math.min(weak, Math.max(0, time - coast))
  const duringStrong = Math.max(0, time - coast - weak)
  const travelled = v * time - data.weakDeceleration * duringWeak * (duringWeak / 2 + duringStrong)
    - data.strongDeceleration * duringStrong ** 2 / 2
  const position = blocked ? 0 : time >= duration ? end : Math.min(end, travelled)
  return <div className="trial-distance">
    <div className="trial-road" aria-hidden="true">
      {!blocked && <span style={{ width: percent(position) }} />}
      {stopped && <i style={{ left: percent(data.stopDistanceMinMeters), width: percent(data.stopDistanceMaxMeters - data.stopDistanceMinMeters) }} />}
      <b style={{ left: percent(position) }} />
    </div>
    {!blocked && <div className="case-controls trial-controls">
      <button type="button" className="anl-button" onClick={() => {
        if (!playing) {
          setStartAt(time >= duration ? 0 : time)
          if (time >= duration) setTime(0)
        }
        setPlaying(!playing)
      }}>{playing ? '멈춤' : time < duration ? '이어서 재생' : '이동 경로 재생'}</button>
      {time < duration && <button type="button" className="anl-button" onClick={() => {
        setPlaying(false)
        setTime(duration)
      }}>결과 바로 보기</button>}
      <span>{position.toFixed(2)}m</span>
    </div>}
    {blocked ? '운행중지 유지 · 출발하지 않음' : stopped ?
      `약 ${end.toFixed(2)}m에서 정지 가능 · 추정 범위 ${data.stopDistanceMinMeters}~${data.stopDistanceMaxMeters}m` :
      `충돌 지점 ${distance.toFixed(2)}m 도달 · 약 ${data.historicalImpactKmh.toFixed(1)}km/h`}
  </div>
}
