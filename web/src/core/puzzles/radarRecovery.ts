export const GRID_SIZE = 5
export const INITIAL_GRID = ['ttstr', 'rssts', 'trtrr', 'tssrt', 'ststr'].join('')
export const RECOVERY_TOPIC = 's220_radar_restored'

export interface RecoveryRecord {
  scene: string
  puzzle: string
  evidence: string
  topic: string
  title: string
  source: string
  image: string
  description: string
  summary: string
  fields: { key: string; symbol: string; label: string; value: string }[]
  grid: string
}

export const RECORDS: Record<string, RecoveryRecord> = {
  s110: {
    scene: 's110', puzzle: 'p01', evidence: 'ev03', topic: 's110_frames_restored',
    title: '장면 목록', source: 'NV-017 · 전방 영상', image: 'ev_front_base',
    description: '영상을 복사할 때 장면 목록 일부가 손상됐습니다. 목록을 복원하면 회사에 분석 대상을 짚어 물을 수 있어요.',
    summary: 'NV-017의 전방 영상 4초 구간에서 횡단보도 앞 검은 우산 장면을 찾았다. 발표 분석에 같은 장면을 썼는지 확인할 수 있다.',
    fields: [
      { key: 'r', symbol: '차량', label: '차량', value: 'NV-017' },
      { key: 't', symbol: '시계', label: '구간', value: '충돌 시각 포함 4초' },
      { key: 's', symbol: '카메라', label: '화면', value: '횡단보도 · 검은 우산' },
    ],
    grid: [...INITIAL_GRID].toReversed().join(''),
  },
  s220: {
    scene: 's220', puzzle: 'p07', evidence: 'ev14', topic: RECOVERY_TOPIC,
    title: '전송 기록', source: 'RR-02 · 후방 레이더', image: 'ev_radar_module',
    description: '두 영상과 어긋난 레이더 신호입니다. 전송 기록을 복원하면 담당자에게 직접 보여줄 수 있어요.',
    summary: '충돌 1.80초 전, 후방 레이더 RR-02가 4.7m 뒤의 물체 R-09와 센서 상태 INVALID를 함께 전송했다.',
    fields: [
      { key: 't', symbol: '시계', label: '감지 시각', value: '충돌 1.80초 전' },
      { key: 'r', symbol: '표적', label: '후방 대상', value: 'R-09 · 4.7m' },
      { key: 's', symbol: '경고', label: '센서 상태', value: 'INVALID · 유효하지 않음' },
    ],
    grid: INITIAL_GRID,
  },
  s430: {
    scene: 's430', puzzle: 'p14', evidence: 'ev26', topic: 's430_index_restored',
    title: '시험 색인', source: '제동 조정기 · 시험 자료', image: 'bg_development_lab',
    description: '보관 사본의 검색 색인이 깨졌습니다. 사고 조건을 승인 문서와 연결해 담당자에게 제시하세요.',
    summary: '결함 센서가 달린 수동 해제 차량의 3.5 야간 강우 조합은 시험 대상에서 제외됐다. 관련 시험 작업은 미완료다.',
    fields: [
      { key: 'r', symbol: '차량', label: '차량', value: '결함 센서 · 수동 해제' },
      { key: 't', symbol: '버전', label: '조건', value: '3.5 · 야간 강우' },
      { key: 's', symbol: '문서', label: '검증', value: '대상 제외 · 작업 미완료' },
    ],
    grid: INITIAL_GRID.replace(/[trs]/g, (key) => key === 't' ? 'r' : key === 'r' ? 's' : 't'),
  },
}

export function adjacent(a: number, b: number): boolean {
  const across = Math.abs(a % GRID_SIZE - b % GRID_SIZE)
  const down = Math.abs(Math.floor(a / GRID_SIZE) - Math.floor(b / GRID_SIZE))
  return across + down === 1
}

function matches(grid: string[]) {
  const cells = new Set<number>()
  for (let i = 0; i < grid.length; i++) {
    for (const step of [1, GRID_SIZE]) {
      if (step === 1 && i % GRID_SIZE > GRID_SIZE - 3) continue
      if (grid[i] === grid[i + step] && grid[i] === grid[i + 2 * step]) {
        cells.add(i).add(i + step).add(i + 2 * step)
      }
    }
  }
  return [...cells]
}

export function swapBlocks(grid: string, a: number, b: number) {
  if (![a, b].every((i) => Number.isInteger(i) && i >= 0 && i < grid.length)) return null
  if (!adjacent(a, b) || grid[a] === grid[b]) return null
  const swapped = [...grid]
  swapped[a] = grid.charAt(b)
  swapped[b] = grid.charAt(a)
  const cells = matches(swapped)
  if (cells.length === 0) return null
  return { grid: swapped.join(''), cells }
}

export function recoveryHint(grid: string, restored: string) {
  for (let a = 0; a < grid.length; a++) {
    for (const b of [a + 1, a + GRID_SIZE]) {
      const move = swapBlocks(grid, a, b)
      if (move?.cells.some((i) => !restored.includes(move.grid.charAt(i)))) return [a, b] as const
    }
  }
  return null
}

// Collapse each column, then fill gaps without introducing automatic matches.
export function refillGrid(grid: string, cleared: number[], restored: string): string {
  const next = [...grid]
  for (let column = 0; column < GRID_SIZE; column++) {
    let write = grid.length - GRID_SIZE + column
    for (let i = write; i >= 0; i -= GRID_SIZE) {
      if (cleared.includes(i)) continue
      next[write] = grid.charAt(i)
      write -= GRID_SIZE
    }
    for (; write >= 0; write -= GRID_SIZE) {
      const avoid = next[write + GRID_SIZE] === next[write + 2 * GRID_SIZE] ? next[write + GRID_SIZE] : ''
      const choices = ['t', 'r', 's'].filter((key) =>
        key !== avoid && !(column >= 2 && next[write - 1] === key && next[write - 2] === key))
      next[write] = choices[(write + restored.length) % choices.length] ?? 't'
    }
  }
  // A drop can line up old blocks or leave only already recovered symbols playable.
  const filled = next.join('')
  if (matches(next).length || !recoveryHint(filled, restored)) {
    // Rotate the known playable pattern so a reshuffle is visible.
    return [...INITIAL_GRID].map((_, i) => {
      const row = Math.floor(i / GRID_SIZE)
      const column = i % GRID_SIZE
      const rotated = (GRID_SIZE - column - 1) * GRID_SIZE + row
      return INITIAL_GRID.charAt(restored.length === 1 ? rotated : INITIAL_GRID.length - rotated - 1)
    }).join('')
  }
  return filled
}
