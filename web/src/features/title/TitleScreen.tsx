import { useState } from 'react'
import { APP_TITLE, ART_CONTRACT_VERSION, CONTENT_VERSION, EPISODE_SUBTITLE, SAVE_SCHEMA_VERSION } from '../../app/env'
import { Modal } from '../../shared/components/Modal'
import { assetUrl } from '../../shared/assets/assetCatalog'
import './title.css'

interface TitleScreenProps {
  muted: boolean
  onToggleSound: () => void
  canContinue: boolean
  archiveEnabled: boolean
  onNewGame: () => void
  onContinue: () => void
  onArchive: () => void
  onSettings: () => void
}

export function TitleScreen({
  muted,
  onToggleSound,
  canContinue,
  archiveEnabled,
  onNewGame,
  onContinue,
  onArchive,
  onSettings,
}: TitleScreenProps) {
  const [infoOpen, setInfoOpen] = useState(false)

  return (
    <section className="anl-title" aria-labelledby="anl-title-name">
      <img className="anl-title__bg" src={assetUrl('ev_front_base') ?? undefined} alt="" />
      <div className="anl-title__layout">
        <div className="anl-title__copy">
          <p className="anl-title__eyebrow">{EPISODE_SUBTITLE.replace(' — ', '   /   ')}</p>
          <h1 id="anl-title-name" className="anl-title__name" aria-label={APP_TITLE}>
            AI는 거짓말을<br />하지 않는다
          </h1>
          <p className="anl-title__tagline">
            비가 쏟아지던 밤, 로보택시는 왜 멈추지 못했을까?
          </p>
          <button type="button" className="anl-button title-audio" aria-pressed={!muted} onClick={onToggleSound}>
            {muted ? '소리 켜기' : '소리 켜짐 · 끄기'}
          </button>
        </div>
        <ul className="anl-title__menu">
          <li className="anl-title__item">
            <button type="button" className={canContinue ? 'anl-menu-button' : 'anl-menu-button anl-menu-button--primary'} onClick={onNewGame}>
              <span>새 게임</span>
              <span className="anl-menu-button__hint">처음부터 조사 시작</span>
            </button>
          </li>
          <li className="anl-title__item">
            <button type="button" className={canContinue ? 'anl-menu-button anl-menu-button--primary' : 'anl-menu-button'} onClick={onContinue} disabled={!canContinue}>
              <span>이어하기</span>
              <span className="anl-menu-button__hint">저장 기록</span>
            </button>
            {!canContinue ? <p className="anl-title__reason">저장된 진행이 없습니다.</p> : null}
          </li>
          <li className="anl-title__item">
            <button type="button" className="anl-menu-button" onClick={onArchive} disabled={!archiveEnabled}>
              <span>사건 기록</span>
              <span className="anl-menu-button__hint">{archiveEnabled ? '완료한 조사 다시 보기' : '1화 완료 후 열림'}</span>
            </button>
          </li>
          <li className="anl-title__item">
            <button type="button" className="anl-menu-button" onClick={onSettings}>
              <span>설정</span>
              <span className="anl-menu-button__hint">대사 속도와 소리</span>
            </button>
          </li>
          <li className="anl-title__item">
            <button type="button" className="anl-menu-button" onClick={() => setInfoOpen(true)}>
              <span>정보</span>
              <span className="anl-menu-button__hint">버전·라이선스</span>
            </button>
          </li>
        </ul>
      </div>
      <div className="title-source">NV-017　·　전방 영상</div>
      <time className="title-time" dateTime="2032-10-18T23:42:17.221+09:00">2032. 10. 18　/　23:42:17.221</time>
      {infoOpen ? (
        <Modal title="정보" onClose={() => setInfoOpen(false)}>
          <p>《{APP_TITLE}》 {EPISODE_SUBTITLE}</p>
          <p>콘텐츠 버전 {CONTENT_VERSION} · 아트 계약 {ART_CONTRACT_VERSION} · 저장 스키마 v{SAVE_SCHEMA_VERSION}</p>
          <p>
            이 작품의 인물·회사·사건·조사기관은 허구입니다. 게임 실행 중 외부 AI API·인터넷 조회를 사용하지 않습니다.
          </p>
          <p>
            글꼴　<a href="/fonts/NanumGothic-OFL.txt" target="_blank" rel="noreferrer">나눔고딕</a> · <a href="/fonts/NanumMyeongjo-OFL.txt" target="_blank" rel="noreferrer">나눔명조</a> (SIL OFL 1.1)
            <br />아이콘　<a href="/icons/Lucide-LICENSE.txt" target="_blank" rel="noreferrer">Lucide</a>
          </p>
        </Modal>
      ) : null}
    </section>
  )
}
