#!/usr/bin/env node
/**
 * 릴리스 번들 경계 검사 (BL02).
 * `npm run build` 후 dist/에 테스트 지원 UI 문자열이 남아 있지 않은지 확인한다.
 * 개발 모드 전용 모듈이 import.meta.env.DEV 분기로 제거되었는지 검증하는 용도다.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const distDir = join(root, 'dist')

const FORBIDDEN_MARKERS = [
  '정답 행동 실행',
  'LoadScenarioFixture',
  '개발 패널',
  '개발 전용',
]

function walk(dir) {
  const entries = []
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    const stat = statSync(full)
    if (stat.isDirectory()) entries.push(...walk(full))
    else entries.push(full)
  }
  return entries
}

let distStat
try {
  distStat = statSync(distDir)
} catch {
  console.error('FAIL: dist/가 없습니다. 먼저 `npm run build`를 실행하세요.')
  process.exit(1)
}
if (!distStat.isDirectory()) {
  console.error('FAIL: dist/가 디렉터리가 아닙니다.')
  process.exit(1)
}

const files = walk(distDir)
// 코드 번들만 검사한다. dist/content의 정본 JSON은 UI 문자열을 포함할 수 있는 데이터다.
const textExtensions = ['.js', '.mjs', '.css', '.html']
let failures = 0
let totalBytes = 0

for (const file of files) {
  const stat = statSync(file)
  totalBytes += stat.size
  if (!textExtensions.some((extension) => file.endsWith(extension))) continue
  const text = readFileSync(file, 'utf8')
  for (const marker of FORBIDDEN_MARKERS) {
    if (text.includes(marker)) {
      console.error(`FAIL: ${relative(root, file)} 에 금지 문자열 "${marker}" 발견`)
      failures += 1
    }
  }
}

const workerPath = join(distDir, 'sw.js')
try {
  const worker = readFileSync(workerPath, 'utf8')
  const prefix = 'const PRECACHE_RESOURCES = '
  const start = worker.indexOf(prefix)
  const end = worker.indexOf('\n\nself.addEventListener', start)
  if (start < 0 || end < 0) throw new Error('precache 목록을 찾을 수 없음')
  const resources = JSON.parse(worker.slice(start + prefix.length, end))
  const expected = new Set(files.filter(file => file !== workerPath).map(file => {
    const path = relative(distDir, file).replaceAll('\\', '/')
    return path === 'index.html' ? './' : './' + path
  }))
  if (!Array.isArray(resources) || resources.length !== expected.size || new Set(resources).size !== expected.size)
    throw new Error('선캐시 중복 또는 누락')
  for (const path of resources) {
    if (!expected.has(path)) throw new Error('배포 파일과 다른 선캐시 경로 ' + path)
  }
  const uiAssets = ['fonts/NanumMyeongjo-korean.woff2', 'fonts/NanumMyeongjo-latin.woff2',
    'fonts/NanumMyeongjo-OFL.txt', 'icons/Lucide-LICENSE.txt',
    ...readdirSync(join(root, 'public/icons')).filter(name => name.endsWith('.svg')).map(name => 'icons/' + name)]
  for (const path of uiAssets) {
    if (!expected.has('./' + path)) throw new Error('UI 자산 누락 ' + path)
  }
  if (expected.size !== 73 + uiAssets.length) throw new Error('기존 1화 선캐시 구성 변경')
  if (!worker.includes('ignoreVary: true')) throw new Error('폰트 Vary 캐시 대응 누락')
  if (worker.includes('skipWaiting')) throw new Error('열린 탭 캐시를 깨뜨리는 skipWaiting 사용')
  console.log('PASS: 서비스워커 ' + expected.size + '개 선캐시·안전한 업데이트 수명주기 확인')
} catch (error) {
  console.error(`FAIL: 서비스워커 릴리스 계약 위반: ${String(error)}`)
  failures += 1
}

console.log(`검사 파일 ${files.length}개, 총 ${(totalBytes / 1024 / 1024).toFixed(2)}MB`)
if (failures > 0) {
  console.error(`FAIL: 릴리스 경계 위반 ${failures}건`)
  process.exit(1)
}
console.log('PASS: 릴리스 번들에 테스트 지원 문자열이 없다.')
